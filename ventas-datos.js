// Registro, lectura y anulación de ventas en Firestore.
import { collection, doc, getDocsFromServer, orderBy, query, runTransaction, serverTimestamp, where }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

export const MEDIOS_PAGO = ["Efectivo", "Yape", "Plin", "Transferencia", "Tarjeta"];

export const ENLACE_RESENA = "https://g.page/r/CWcybsT_5c3KECE/review";

export const soles = (monto) => `S/ ${Number(monto || 0).toFixed(2)}`;

export const redondear = (monto) => Math.round((monto + Number.EPSILON) * 100) / 100;

export const calcularTotal = (items) =>
  redondear(items.reduce((suma, i) => suma + redondear(i.cantidad * i.precioUnitario), 0));

// Error con un mensaje que se puede mostrar tal cual al vendedor.
export class ErrorVenta extends Error {}

export const nuevoIdVenta = (db) => doc(collection(db, "ventas")).id;

// Guarda la venta, descuenta el stock y avanza el correlativo: se hace todo o nada.
// Reintentar con el mismo idVenta no duplica la venta.
//   items: [{ productoId, cantidad, precioUnitario }]
export async function registrarVenta(db, datos) {
  for (let intento = 1; ; intento++) {
    try {
      return await intentarVenta(db, datos);
    } catch (error) {
      // Si otra venta cambia el mismo stock a la vez, las reglas pueden responder
      // "permission-denied"; al reintentar se lee el stock actualizado.
      if (error.code !== "permission-denied" || intento === 3) throw error;
      await new Promise(seguir => setTimeout(seguir, 200 * intento));
    }
  }
}

function intentarVenta(db, { idVenta, personal, items, cliente, celular, medioPago, delivery, observaciones }) {
  if (!items.length) throw new ErrorVenta("El carrito está vacío.");
  for (const i of items) {
    if (!Number.isInteger(i.cantidad) || i.cantidad < 1) throw new ErrorVenta("Hay una cantidad no válida.");
    if (!(i.precioUnitario > 0)) throw new ErrorVenta("Hay un precio no válido.");
  }

  return runTransaction(db, async (tx) => {
    const refVenta = doc(db, "ventas", idVenta);
    const previa = await tx.get(refVenta);
    if (previa.exists()) return { ...previa.data(), yaRegistrada: true };

    const refCorrelativo = doc(db, "comprobante", "comprobante_NotaVenta");
    const comprobante = await tx.get(refCorrelativo);
    if (!comprobante.exists()) throw new ErrorVenta("Falta crear comprobante_NotaVenta en Firestore.");

    const refs = items.map(i => doc(db, "productos", i.productoId));
    const productos = await Promise.all(refs.map(ref => tx.get(ref)));

    const detalles = items.map((item, n) => {
      if (!productos[n].exists()) throw new ErrorVenta("Un producto del carrito ya no existe.");
      const p = productos[n].data();
      const stock = p.stock || 0;
      if (stock < item.cantidad) throw new ErrorVenta(`Stock insuficiente de "${p.nombre}": quedan ${stock}.`);
      const precioUnitario = redondear(item.precioUnitario);
      return {
        productoId: item.productoId,
        productoNombre: p.nombre,
        marcaNombre: p.marcaNombre || "",
        cantidad: item.cantidad,
        precioOriginal: p.precioVenta || 0,
        precioUnitario,
        subtotal: redondear(item.cantidad * precioUnitario)
      };
    });

    const { abreviatura = "NV", corrComprobante = 1, correlativo = 0 } = comprobante.data();
    const reinicia = correlativo >= 99999;
    const serie = reinicia ? corrComprobante + 1 : corrComprobante;
    const numero = reinicia ? 1 : correlativo + 1;

    const venta = {
      numeroFactura: `${abreviatura}${String(serie).padStart(3, "0")}-${String(numero).padStart(5, "0")}`,
      clienteNombre: cliente || "Cliente",
      clienteCelular: celular || "",
      usuario: personal.nombre,
      usuarioCorreo: personal.correo,
      total: calcularTotal(detalles),
      medioPago,
      delivery: Boolean(delivery),
      observaciones: observaciones || "",
      estado: true,
      estadoVenta: "valida",
      detalles
    };

    tx.set(refVenta, { ...venta, fechaVenta: serverTimestamp() });
    tx.update(refCorrelativo, { corrComprobante: serie, correlativo: numero });
    refs.forEach((ref, n) => tx.update(ref, {
      stock: productos[n].data().stock - items[n].cantidad,
      actualizado: serverTimestamp()
    }));
    return venta;
  });
}

// Mensaje con el detalle de la venta para enviar al cliente.
export function textoVenta(venta) {
  const fecha = (venta.fechaVenta?.toDate?.() || venta.fechaVenta || new Date())
    .toLocaleString("es-PE", { dateStyle: "short", timeStyle: "short" });
  return [
    "*LizaChick Store*",
    `Nota de venta ${venta.numeroFactura}`,
    fecha,
    `Cliente: ${venta.clienteNombre}`,
    "",
    ...venta.detalles.map(d => `${d.cantidad} x ${d.productoNombre} - ${soles(d.subtotal)}`),
    "",
    `*Total: ${soles(venta.total)}*`,
    `Pago: ${venta.medioPago}${venta.delivery ? " · Delivery" : ""}`,
    "",
    "¡Gracias por tu compra!",
    `Cuéntanos cómo te fue: ${ENLACE_RESENA}`
  ].join("\n");
}

// Los celulares de Perú (9 dígitos) necesitan el prefijo 51. Sin número, WhatsApp pide elegir el contacto.
export function enlaceWhatsApp(celular, texto) {
  const digitos = (celular || "").replace(/\D/g, "");
  const numero = /^9\d{8}$/.test(digitos) ? `51${digitos}` : digitos.length >= 10 ? digitos : "";
  return `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`;
}

// ---------- Reportes ----------

export const esValida = (venta) => (venta.estadoVenta || "valida") === "valida";

// Rango [desde, hasta) del día, la semana (lunes a domingo) o el mes que contiene la fecha.
export function rangoPeriodo(periodo, fecha) {
  const [a, m, d] = [fecha.getFullYear(), fecha.getMonth(), fecha.getDate()];
  if (periodo === "mes") return { desde: new Date(a, m, 1), hasta: new Date(a, m + 1, 1) };
  if (periodo === "semana") {
    const lunes = d - (fecha.getDay() + 6) % 7;
    return { desde: new Date(a, m, lunes), hasta: new Date(a, m, lunes + 7) };
  }
  return { desde: new Date(a, m, d), hasta: new Date(a, m, d + 1) };
}

// Ventas del rango, de la más reciente a la más antigua, con fechaVenta como Date.
export async function leerVentas(db, { desde, hasta }) {
  const consulta = query(collection(db, "ventas"),
    where("fechaVenta", ">=", desde), where("fechaVenta", "<", hasta), orderBy("fechaVenta", "desc"));
  const { docs } = await getDocsFromServer(consulta);
  return docs.map(documento => {
    const datos = documento.data();
    return { ...datos, id: documento.id, fechaVenta: datos.fechaVenta.toDate() };
  });
}

const clavesDia = (f) => `${f.getFullYear()}-${f.getMonth()}-${f.getDate()}`;

// Totales del periodo. Las ventas erróneas o devueltas no suman.
export function resumirVentas(ventas, { desde, hasta }) {
  const validas = ventas.filter(esValida);
  const total = redondear(validas.reduce((suma, v) => suma + v.total, 0));
  const medios = new Map();
  const productos = new Map();
  const dias = new Map();

  for (const v of validas) {
    medios.set(v.medioPago, redondear((medios.get(v.medioPago) || 0) + v.total));
    const dia = clavesDia(v.fechaVenta);
    dias.set(dia, redondear((dias.get(dia) || 0) + v.total));
    for (const d of v.detalles) {
      const p = productos.get(d.productoId) || { nombre: d.productoNombre, valor: 0 };
      p.valor += d.cantidad;
      productos.set(d.productoId, p);
    }
  }

  const porDia = [];
  for (let f = new Date(desde); f < hasta; f = new Date(f.getFullYear(), f.getMonth(), f.getDate() + 1)) {
    porDia.push({ fecha: f, valor: dias.get(clavesDia(f)) || 0 });
  }
  const mayorAMenor = (a, b) => b.valor - a.valor;
  return {
    total,
    cantidad: validas.length,
    promedio: validas.length ? redondear(total / validas.length) : 0,
    anuladas: ventas.length - validas.length,
    porDia,
    medios: [...medios].map(([nombre, valor]) => ({ nombre, valor })).sort(mayorAMenor),
    productos: [...productos.values()].sort(mayorAMenor).slice(0, 5)
  };
}

// Marca la venta como "erronea" o "devuelta" y, si se pide, repone el stock. No borra nada.
// Devuelve los nombres de los productos cuyo stock no se pudo reponer porque ya no existen.
export function anularVenta(db, { idVenta, estadoVenta, motivo, reponerStock, personal }) {
  if (!motivo) throw new ErrorVenta("Escribe el motivo.");

  return runTransaction(db, async (tx) => {
    const refVenta = doc(db, "ventas", idVenta);
    const venta = (await tx.get(refVenta)).data();
    if (!venta) throw new ErrorVenta("La venta no existe.");
    if (!esValida(venta)) throw new ErrorVenta("Esta venta ya estaba anulada.");

    const detalles = reponerStock ? venta.detalles : [];
    const refs = detalles.map(d => doc(db, "productos", d.productoId));
    const productos = await Promise.all(refs.map(ref => tx.get(ref)));

    tx.update(refVenta, {
      estado: false,
      estadoVenta,
      motivoAnulacion: `${motivo} (${reponerStock ? "stock repuesto" : "stock no repuesto"})`,
      anuladoPor: personal.correo,
      fechaAnulacion: serverTimestamp()
    });

    const sinReponer = [];
    productos.forEach((producto, n) => {
      if (!producto.exists()) return sinReponer.push(detalles[n].productoNombre);
      tx.update(refs[n], {
        stock: (producto.data().stock || 0) + detalles[n].cantidad,
        actualizado: serverTimestamp()
      });
    });
    return sinReponer;
  });
}
