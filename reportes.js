import { db, protegerPagina } from "./auth.js";
import { ErrorVenta, anularVenta, esValida, leerVentas, rangoPeriodo, resumirVentas, soles }
  from "./ventas-datos.js";
import { conectarEnvio } from "./comprobante-pdf.js";

const $ = (id) => document.getElementById(id);
const POR_PAGINA = 30;
const ESTADOS = { erronea: "✕ Errónea", devuelta: "↩ Devuelta" };

let personal;
let periodo = "dia";
let ventas = [];
let visibles = POR_PAGINA;
let consultaActual = 0;
let ventaPorAnular = null;
let anulando = false;

// Crea un elemento; el contenido siempre entra como texto, nunca como HTML.
function crear(etiqueta, propiedades = {}, ...hijos) {
  const elemento = Object.assign(document.createElement(etiqueta), propiedades);
  elemento.append(...hijos);
  return elemento;
}

const formatoFecha = (fecha, opciones) => fecha.toLocaleDateString("es-PE", opciones);
const diaCorto = (fecha) => formatoFecha(fecha, { weekday: "short", day: "numeric", month: "short" });

function mostrarError(id, texto) {
  $(id).textContent = texto;
  $(id).classList.toggle("hidden", !texto);
}

// ---------- Carga ----------

function fechaElegida() {
  const [a, m, d] = $("fecha").value.split("-").map(Number);
  return a ? new Date(a, m - 1, d) : new Date();
}

async function cargar() {
  const consulta = ++consultaActual;
  const rango = rangoPeriodo(periodo, fechaElegida());
  mostrarError("error", "");
  $("datos").style.opacity = 0.5;
  try {
    const leidas = await leerVentas(db, rango);
    if (consulta !== consultaActual) return; // ya se eligió otro periodo
    ventas = leidas;
    visibles = POR_PAGINA;
    pintar(rango);
  } catch (error) {
    if (consulta !== consultaActual) return;
    console.error(error);
    mostrarError("error", "No se pudieron cargar las ventas. Lo que ves puede ser de otro periodo; revisa tu conexión y toca Actualizar.");
  }
  $("datos").style.opacity = 1;
}

// ---------- Dashboard ----------

function pintar(rango) {
  const ultimo = new Date(rango.hasta.getFullYear(), rango.hasta.getMonth(), rango.hasta.getDate() - 1);
  const largo = { day: "numeric", month: "long", year: "numeric" };
  $("rango").textContent = periodo === "dia"
    ? formatoFecha(rango.desde, { weekday: "long", ...largo })
    : `Del ${formatoFecha(rango.desde, largo)} al ${formatoFecha(ultimo, largo)}`;

  const resumen = resumirVentas(ventas, rango);
  $("kpiTotal").textContent = soles(resumen.total);
  $("kpiCantidad").textContent = resumen.cantidad;
  $("kpiPromedio").textContent = soles(resumen.promedio);
  $("kpiAnuladas").textContent = resumen.anuladas;

  $("panelDias").classList.toggle("hidden", periodo === "dia");
  if (periodo !== "dia") pintarDias(resumen.porDia);
  pintarBarras($("medios"), resumen.medios, soles);
  pintarBarras($("masVendidos"), resumen.productos, String);
  pintarHistorial();
}

function pintarDias(dias) {
  const maximo = Math.max(...dias.map(d => d.valor));
  const mejor = dias.find(d => d.valor === maximo);
  const reposo = maximo ? `Mejor día: ${diaCorto(mejor.fecha)}, ${soles(maximo)}` : "Sin ventas en este periodo";
  const leer = (texto) => { $("lecturaDia").textContent = texto; };
  leer(reposo);
  $("maximoDia").textContent = maximo ? soles(maximo) : "";

  $("columnas").replaceChildren(...dias.map(({ fecha, valor }) => {
    const texto = `${diaCorto(fecha)}: ${soles(valor)}`;
    const columna = crear("div", { className: "columna", tabIndex: 0 });
    columna.setAttribute("role", "img");
    columna.setAttribute("aria-label", texto);
    if (valor > 0) {
      const barra = crear("i");
      barra.style.height = `max(2px, ${(valor / maximo) * 100}%)`;
      columna.append(barra);
    }
    columna.onpointerenter = columna.onfocus = () => leer(texto);
    columna.onpointerleave = columna.onblur = () => leer(reposo);
    return columna;
  }));

  $("etiquetasDia").replaceChildren(...dias.map(({ fecha }, n) => crear("span", {
    className: "flex-1 min-w-0 text-center whitespace-nowrap",
    textContent: periodo === "semana" ? formatoFecha(fecha, { weekday: "short" }) : n % 5 === 0 ? fecha.getDate() : ""
  })));

  $("tablaDias").replaceChildren(...dias.filter(d => d.valor > 0).map(({ fecha, valor }) =>
    crear("tr", {}, crear("td", { textContent: diaCorto(fecha) }), crear("td", { className: "text-right tabular-nums", textContent: soles(valor) }))));
}

function pintarBarras(contenedor, filas, formato) {
  if (!filas.length) {
    contenedor.replaceChildren(crear("p", { className: "text-sm text-gray-500", textContent: "Sin ventas en este periodo." }));
    return;
  }
  const maximo = filas[0].valor;
  contenedor.replaceChildren(...filas.map(({ nombre, valor }) => {
    const barra = crear("div", { className: "barra" });
    barra.style.width = `${(valor / maximo) * 100}%`;
    return crear("div", { className: "text-sm" },
      crear("div", { className: "flex justify-between gap-3 mb-1" },
        crear("span", { className: "truncate", textContent: nombre, title: nombre }),
        crear("span", { className: "font-medium whitespace-nowrap tabular-nums", textContent: formato(valor) })),
      barra);
  }));
}

// ---------- Historial ----------

function pintarHistorial() {
  const filas = ventas.slice(0, visibles).map(filaVenta);
  if (!filas.length) filas.push(crear("p", { className: "panel text-sm text-gray-500 text-center", textContent: "No hay ventas en este periodo." }));
  $("historial").replaceChildren(...filas);
  const hayMas = ventas.length > visibles;
  $("verMas").classList.toggle("hidden", !hayMas);
  $("verMas").classList.toggle("block", hayMas);
}

function filaVenta(venta) {
  const valida = esValida(venta);
  const hora = venta.fechaVenta.toLocaleString("es-PE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

  const resumen = crear("summary", { className: "cursor-pointer flex justify-between items-start gap-3" },
    crear("div", { className: "min-w-0" },
      crear("p", { className: "font-medium" }, venta.numeroFactura, " · ", venta.clienteNombre),
      crear("p", { className: "text-xs text-gray-500", textContent: `${hora} · ${venta.usuario} · ${venta.medioPago}${venta.delivery ? " · Delivery" : ""}` })),
    crear("div", { className: "text-right whitespace-nowrap" },
      crear("p", { className: `font-semibold tabular-nums ${valida ? "" : "line-through text-gray-500"}`, textContent: soles(venta.total) }),
      ...(valida ? [] : [crear("p", { className: "text-xs font-medium text-red-700", textContent: ESTADOS[venta.estadoVenta] || venta.estadoVenta })])));

  const detalle = crear("div", { className: "mt-3 pt-3 border-t border-gray-200 text-sm space-y-1" },
    ...venta.detalles.map(d => crear("div", { className: "flex justify-between gap-3" },
      crear("span", { textContent: `${d.cantidad} x ${d.productoNombre}${d.precioUnitario !== d.precioOriginal ? ` (lista: ${soles(d.precioOriginal)})` : ""}` }),
      crear("span", { className: "whitespace-nowrap tabular-nums", textContent: soles(d.subtotal) }))));

  if (venta.observaciones) detalle.append(crear("p", { className: "text-gray-600", textContent: `Observaciones: ${venta.observaciones}` }));

  if (valida) {
    const whatsapp = crear("a", {
      target: "_blank", rel: "noopener", className: "text-green-700 underline", textContent: "WhatsApp + PDF"
    });
    const compartir = crear("button", { className: "text-green-700 underline", textContent: "Compartir PDF" });
    const descarga = crear("button", { className: "text-gray-700 underline", textContent: "Descargar PDF" });
    conectarEnvio(venta, { whatsapp, compartir, descarga }, (mensaje) => mostrarError("error", mensaje));
    const acciones = crear("div", { className: "flex flex-wrap gap-x-5 gap-y-2 pt-2" }, whatsapp, compartir, descarga);
    if (personal.rol === "admin") acciones.append(crear("button", {
      className: "text-red-700 underline", textContent: "Anular", onclick: () => abrirAnular(venta)
    }));
    detalle.append(acciones);
  } else {
    detalle.append(crear("p", { className: "text-red-700", textContent: `Motivo: ${venta.motivoAnulacion}` }),
      crear("p", { className: "text-xs text-gray-500", textContent: `Anulada por ${venta.anuladoPor}` }));
  }
  return crear("details", { className: "panel" }, resumen, detalle);
}

// ---------- Anulación ----------

function abrirAnular(venta) {
  ventaPorAnular = venta;
  $("formAnular").reset();
  mostrarError("errorAnular", "");
  $("ventaAnular").textContent = `${venta.numeroFactura} · ${venta.clienteNombre} · ${soles(venta.total)}`;
  $("anular").showModal();
}

async function confirmarAnulacion(evento) {
  evento.preventDefault();
  if (anulando) return;
  anulando = true;
  mostrarError("errorAnular", "");
  $("formAnular").inert = true;
  $("confirmarAnular").textContent = "Anulando...";
  try {
    const sinReponer = await anularVenta(db, {
      idVenta: ventaPorAnular.id,
      estadoVenta: $("formAnular").elements.tipo.value,
      motivo: $("motivo").value.trim(),
      reponerStock: $("reponer").checked,
      personal
    });
    $("anular").close();
    await cargar();
    if (sinReponer.length) mostrarError("error", `La venta se anuló, pero estos productos ya no existen y no se repuso su stock: ${sinReponer.join(", ")}.`);
  } catch (error) {
    console.error(error);
    mostrarError("errorAnular", error instanceof ErrorVenta ? error.message
      : error.code === "permission-denied" ? "No se pudo anular: solo el administrador puede hacerlo, y una sola vez por venta."
      : "No se pudo confirmar la anulación. Revisa tu conexión y vuelve a intentar.");
  }
  anulando = false;
  $("formAnular").inert = false;
  $("confirmarAnular").textContent = "Anular venta";
}

// ---------- Inicio ----------

document.querySelectorAll(".periodo").forEach(boton => boton.addEventListener("click", () => {
  periodo = boton.dataset.periodo;
  document.querySelectorAll(".periodo").forEach(b => b.setAttribute("aria-pressed", b === boton));
  cargar();
}));
$("fecha").addEventListener("change", cargar);
$("actualizar").addEventListener("click", cargar);
$("verMas").addEventListener("click", () => { visibles += POR_PAGINA; pintarHistorial(); });
$("formAnular").addEventListener("submit", confirmarAnulacion);
$("cancelarAnular").addEventListener("click", () => $("anular").close());
$("anular").addEventListener("cancel", (e) => { if (anulando) e.preventDefault(); });

const hoy = new Date();
$("fecha").value = [hoy.getFullYear(), hoy.getMonth() + 1, hoy.getDate()].map(n => String(n).padStart(2, "0")).join("-");

try {
  personal = await protegerPagina();
  $("usuario").textContent = personal.nombre;
  $("verificando").classList.add("hidden");
  $("contenido").classList.remove("hidden");
  await cargar();
} catch (error) {
  console.error(error);
  $("verificandoTexto").textContent = "No se pudo verificar tu acceso. Recarga la página.";
}
