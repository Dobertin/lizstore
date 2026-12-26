// Registro de ventas en Firestore.
import { collection, doc, runTransaction, serverTimestamp }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

export const MEDIOS_PAGO = ["Efectivo", "Yape", "Plin", "Transferencia", "Tarjeta"];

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
