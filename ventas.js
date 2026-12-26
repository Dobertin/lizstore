import { db, protegerPagina } from "./auth.js";
import { cargarCatalogo, filtrarProductos, llenarFiltro } from "./catalogo.js";
import { MEDIOS_PAGO, ErrorVenta, calcularTotal, nuevoIdVenta, redondear, registrarVenta } from "./ventas-datos.js";

const $ = (id) => document.getElementById(id);
const soles = (monto) => `S/ ${Number(monto || 0).toFixed(2)}`;
const POR_PAGINA = 48;

let personal;
let catalogo = [];
let resultados = [];
let visibles = POR_PAGINA;
let idVenta = null; // se conserva entre reintentos para no duplicar la venta
let guardando = false;
const carrito = new Map(); // productoId -> { producto, cantidad, precioUnitario }

// Crea un elemento; el contenido siempre entra como texto, nunca como HTML.
function crear(etiqueta, propiedades = {}, ...hijos) {
  const elemento = Object.assign(document.createElement(etiqueta), propiedades);
  elemento.append(...hijos);
  return elemento;
}

let temporizadorAviso;
function avisar(texto) {
  $("aviso").textContent = texto;
  $("aviso").classList.remove("hidden");
  clearTimeout(temporizadorAviso);
  temporizadorAviso = setTimeout(() => $("aviso").classList.add("hidden"), 2500);
}

// ---------- Productos ----------

async function actualizarCatalogo() {
  catalogo = await cargarCatalogo(db);
  llenarFiltro($("categoria"), catalogo, "categoriaNombre", "Todas las categorías");
  llenarFiltro($("marca"), catalogo, "marcaNombre", "Todas las marcas");
  llenarFiltro($("genero"), catalogo, "genero", "Todos los géneros");
  // El carrito debe usar el stock recién leído
  for (const item of carrito.values()) {
    item.producto = catalogo.find(p => p.id === item.producto.id) || item.producto;
  }
  filtrar(false);
}

function filtrar(volverAlInicio = true) {
  if (volverAlInicio) visibles = POR_PAGINA;
  resultados = filtrarProductos(catalogo, {
    search: $("search").value,
    categoria: $("categoria").value,
    marca: $("marca").value,
    genero: $("genero").value,
    orden: $("orden").value
  });
  pintarProductos();
}

function pintarProductos() {
  $("productos").replaceChildren(...resultados.slice(0, visibles).map(tarjeta));
  $("cantidad").textContent = `${resultados.length} productos`;
  $("estadoLista").textContent = "No se encontraron productos.";
  $("estadoLista").classList.toggle("hidden", resultados.length > 0);
  const hayMas = resultados.length > visibles;
  $("verMas").classList.toggle("hidden", !hayMas);
  $("verMas").classList.toggle("block", hayMas);
}

function tarjeta(p) {
  const stock = p.stock || 0;
  const enCarrito = carrito.get(p.id)?.cantidad || 0;

  const imagen = crear("img", { alt: "", loading: "lazy", className: "w-full h-32 object-cover bg-gray-100" });
  imagen.onerror = () => { imagen.onerror = null; imagen.removeAttribute("src"); };
  if (p.imagenUrl) imagen.src = p.imagenUrl;

  const boton = crear("button", {
    type: "button",
    disabled: stock <= enCarrito,
    className: "mt-2 w-full py-2 bg-gray-800 hover:bg-gray-900 disabled:bg-gray-300 text-white rounded-lg text-sm font-medium",
    textContent: stock <= 0 ? "Sin stock" : enCarrito ? `Agregar (${enCarrito})` : "Agregar",
    onclick: () => agregar(p)
  });

  return crear("article", { className: "bg-white border border-gray-200 rounded-xl overflow-hidden flex flex-col" },
    imagen,
    crear("div", { className: "p-3 flex flex-col flex-1" },
      crear("p", { className: "text-sm font-medium line-clamp-2", textContent: p.nombre }),
      crear("p", { className: "text-xs text-gray-500 mb-2", textContent: [p.marcaNombre, p.capacidad].filter(Boolean).join(" · ") }),
      crear("div", { className: "mt-auto flex justify-between items-baseline" },
        crear("span", { className: "font-semibold", textContent: soles(p.precioVenta) }),
        crear("span", { className: `text-xs ${stock < 5 ? "text-red-600" : "text-gray-500"}`, textContent: `Stock: ${stock}` })),
      boton));
}

// ---------- Carrito ----------

const itemsVenta = () => [...carrito.values()].map(i => ({
  productoId: i.producto.id, cantidad: i.cantidad, precioUnitario: i.precioUnitario
}));

function agregar(producto) {
  const item = carrito.get(producto.id);
  if (item) item.cantidad++;
  else carrito.set(producto.id, { producto, cantidad: 1, precioUnitario: producto.precioVenta || 0 });
  avisar(`Agregado: ${producto.nombre}`);
  pintarTodo();
}

function pintarTodo() {
  pintarProductos();
  pintarCarrito();
}

function pintarTotales() {
  const total = soles(calcularTotal(itemsVenta()));
  const unidades = [...carrito.values()].reduce((suma, i) => suma + i.cantidad, 0);
  $("total").textContent = total;
  $("carritoResumen").textContent = unidades ? `${unidades} · ${total}` : "Vacío";
  $("confirmar").disabled = guardando || !unidades;
  $("vaciar").disabled = guardando || !unidades;
}

function pintarCarrito() {
  const filas = [...carrito.values()].map(filaCarrito);
  if (!filas.length) filas.push(crear("p", { className: "text-gray-500 text-sm py-4 text-center", textContent: "Agrega productos para empezar." }));
  $("items").replaceChildren(...filas);
  pintarTotales();
}

function filaCarrito(item) {
  const { producto } = item;
  const subtotal = crear("span", { className: "font-semibold whitespace-nowrap" });
  const original = crear("p", { className: "text-xs text-amber-700" });

  const refrescar = () => {
    subtotal.textContent = soles(redondear(item.cantidad * item.precioUnitario));
    original.textContent = item.precioUnitario !== producto.precioVenta ? `Precio de lista: ${soles(producto.precioVenta)}` : "";
    pintarTotales();
  };

  const cantidad = crear("input", {
    type: "number", min: 1, max: producto.stock, step: 1, required: true, value: item.cantidad, className: "campo mt-1",
    oninput: () => { item.cantidad = Math.max(0, Math.trunc(cantidad.valueAsNumber) || 0); refrescar(); },
    onchange: pintarProductos
  });
  const precio = crear("input", {
    type: "number", min: 0.01, step: 0.01, required: true, value: item.precioUnitario.toFixed(2), className: "campo mt-1",
    oninput: () => { item.precioUnitario = redondear(precio.valueAsNumber || 0); refrescar(); }
  });
  const quitar = crear("button", {
    type: "button", textContent: "Quitar", className: "text-xs text-red-600 underline",
    onclick: () => { carrito.delete(producto.id); pintarTodo(); }
  });

  refrescar();
  return crear("div", { className: "border border-gray-200 rounded-lg p-3" },
    crear("div", { className: "flex justify-between gap-3 text-sm" },
      crear("span", { className: "font-medium", textContent: producto.nombre }), subtotal),
    crear("div", { className: "grid grid-cols-2 gap-3 mt-2 text-xs text-gray-600" },
      crear("label", {}, `Cantidad (stock ${producto.stock || 0})`, cantidad),
      crear("label", {}, "Precio unitario S/", precio)),
    crear("div", { className: "flex justify-between mt-2" }, original, quitar));
}

// ---------- Registro ----------

function mostrarError(texto) {
  $("errorVenta").textContent = texto;
  $("errorVenta").classList.toggle("hidden", !texto);
}

async function confirmarVenta(evento) {
  evento.preventDefault();
  if (guardando) return;

  guardando = true;
  mostrarError("");
  $("formVenta").inert = true;
  $("confirmar").textContent = "Registrando...";
  idVenta ??= nuevoIdVenta(db);

  let venta;
  try {
    venta = await registrarVenta(db, {
      idVenta,
      personal,
      items: itemsVenta(),
      cliente: $("cliente").value.trim(),
      celular: $("celular").value.trim(),
      medioPago: $("medioPago").value,
      delivery: $("delivery").checked,
      observaciones: $("observaciones").value.trim()
    });
  } catch (error) {
    console.error(error);
    mostrarError(error instanceof ErrorVenta ? error.message
      : error.code === "permission-denied" ? "No tienes permiso para registrar la venta. Avisa al administrador."
      : "No se pudo confirmar la venta. Revisa tu conexión y vuelve a intentar; no se registrará dos veces.");
  }

  guardando = false;
  $("formVenta").inert = false;
  $("confirmar").textContent = "Registrar venta";

  if (venta) {
    idVenta = null;
    carrito.clear();
    $("formVenta").reset();
    $("carrito").close();
    mostrarComprobante(venta);
  }
  // Se refresca el stock tanto si se vendió como si faltó stock
  await actualizarCatalogo().catch(console.error);
  pintarCarrito();
}

function textoVenta(venta) {
  const fecha = (venta.fechaVenta?.toDate?.() || new Date())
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
    "¡Gracias por tu compra!"
  ].join("\n");
}

// Los celulares de Perú (9 dígitos) necesitan el prefijo 51. Sin número, WhatsApp pide elegir el contacto.
function enlaceWhatsApp(celular, texto) {
  const digitos = (celular || "").replace(/\D/g, "");
  const numero = /^9\d{8}$/.test(digitos) ? `51${digitos}` : digitos.length >= 10 ? digitos : "";
  return `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`;
}

function mostrarComprobante(venta) {
  const texto = textoVenta(venta);
  $("tituloComprobante").textContent = venta.yaRegistrada ? "La venta ya estaba registrada" : "Venta registrada";
  $("textoComprobante").textContent = texto.replaceAll("*", "");
  $("enviarWhatsApp").href = enlaceWhatsApp(venta.clienteCelular, texto);
  $("comprobante").showModal();
}

// ---------- Inicio ----------

let temporizadorBusqueda;
$("search").addEventListener("input", () => {
  clearTimeout(temporizadorBusqueda);
  temporizadorBusqueda = setTimeout(filtrar, 250);
});
["categoria", "marca", "genero", "orden"].forEach(id => $(id).addEventListener("change", () => filtrar()));
$("limpiarFiltros").addEventListener("click", () => {
  ["search", "categoria", "marca", "genero"].forEach(id => { $(id).value = ""; });
  $("orden").value = "asc";
  filtrar();
});
$("verMas").addEventListener("click", () => { visibles += POR_PAGINA; pintarProductos(); });

$("abrirCarrito").addEventListener("click", () => { mostrarError(""); $("carrito").showModal(); });
$("cerrarCarrito").addEventListener("click", () => $("carrito").close());
$("carrito").addEventListener("cancel", (e) => { if (guardando) e.preventDefault(); });
$("vaciar").addEventListener("click", () => {
  if (confirm("¿Quitar todos los productos?")) { carrito.clear(); pintarTodo(); }
});
$("formVenta").addEventListener("submit", confirmarVenta);
$("otraVenta").addEventListener("click", () => $("comprobante").close());
$("medioPago").append(...MEDIOS_PAGO.map(m => new Option(m, m)));

try {
  personal = await protegerPagina();
  $("vendedor").textContent = personal.nombre;
  $("verificando").classList.add("hidden");
  $("contenido").classList.remove("hidden");
  pintarTotales();
  pintarCarrito();
  try {
    await actualizarCatalogo();
  } catch (error) {
    console.error(error);
    $("estadoLista").textContent = "No se pudieron cargar los productos. Recarga la página.";
  }
} catch (error) {
  console.error(error);
  $("verificandoTexto").textContent = "No se pudo verificar tu acceso. Recarga la página.";
}
