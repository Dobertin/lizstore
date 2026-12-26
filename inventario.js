import { db, protegerPagina } from "./auth.js";
import { cargarCatalogo, filtrarProductos, llenarFiltro } from "./catalogo.js";
import { reducirFoto, subirFoto } from "./imagenes.js";
import { ErrorProducto, crearProducto, editarProducto, leerProducto, nuevoIdProducto, renombrarValor, valorExistente }
  from "./productos-datos.js";

const $ = (id) => document.getElementById(id);
const soles = (monto) => `S/ ${Number(monto || 0).toFixed(2)}`;
const POR_PAGINA = 40;
const SIN_FOTO = "sin-imagen.svg";
const campos = $("formProducto").elements;

let catalogo = [];
let visibles = POR_PAGINA;
let ocupado = false;
let edicion = null; // { id, original, foto, fotoUrl }; original es null si es nuevo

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
  temporizadorAviso = setTimeout(() => $("aviso").classList.add("hidden"), 3500);
}

function mostrarError(id, texto) {
  $(id).textContent = texto;
  $(id).classList.toggle("hidden", !texto);
}

function mensajeError(error) {
  console.error(error);
  if (error instanceof ErrorProducto) return error.message;
  if (["permission-denied", "storage/unauthorized"].includes(error.code)) return "No tienes permiso para este cambio. Revisa que las reglas de Firebase estén publicadas.";
  return "No se pudo confirmar el cambio. Revisa tu conexión y vuelve a intentar.";
}

const valores = (campo) => [...new Set(catalogo.map(p => p[campo]).filter(Boolean))].sort();

// ---------- Lista ----------

async function actualizarCatalogo() {
  catalogo = await cargarCatalogo(db, { incluirOcultos: true });
  llenarFiltro($("categoria"), catalogo, "categoriaNombre", "Todas las categorías");
  llenarFiltro($("marca"), catalogo, "marcaNombre", "Todas las marcas");
  const opciones = (campo) => valores(campo).map(v => new Option(v, v));
  $("listaCategorias").replaceChildren(...opciones("categoriaNombre"));
  $("listaMarcas").replaceChildren(...opciones("marcaNombre"));
  $("listaGeneros").replaceChildren(...opciones("genero"));
  $("nuevo").disabled = $("abrirRenombrar").disabled = false;
  pintarLista();
}

const VISTAS = {
  agotados: p => !(p.stock > 0),
  sinFoto: p => !p.imagenUrl,
  ocultos: p => p.estado === false
};

function pintarLista() {
  const resultados = filtrarProductos(catalogo, {
    search: $("search").value, categoria: $("categoria").value, marca: $("marca").value
  }).filter(VISTAS[$("ver").value] || (() => true))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));

  $("lista").replaceChildren(...resultados.slice(0, visibles).map(fila));
  $("cantidad").textContent = `${resultados.length} productos`;
  $("estadoLista").textContent = "No se encontraron productos.";
  $("estadoLista").classList.toggle("hidden", resultados.length > 0);
  const hayMas = resultados.length > visibles;
  $("verMas").classList.toggle("hidden", !hayMas);
  $("verMas").classList.toggle("block", hayMas);
}

function fila(p) {
  const foto = crear("img", { src: p.imagenUrl || SIN_FOTO, alt: "", loading: "lazy", className: "w-14 h-14 object-cover rounded-lg bg-gray-100 shrink-0" });
  foto.onerror = () => { foto.onerror = null; foto.src = SIN_FOTO; };
  return crear("button", {
    type: "button", onclick: () => abrirEdicion(p.id),
    className: "w-full text-left bg-white border border-gray-200 hover:border-gray-400 rounded-xl p-3 flex items-center gap-3"
  }, foto,
  crear("span", { className: "flex-1 min-w-0" },
    crear("span", { className: "block text-sm font-medium line-clamp-2", textContent: p.nombre }),
    crear("span", { className: "block text-xs text-gray-500", textContent: [p.marcaNombre, p.categoriaNombre, p.estado === false && "Oculto"].filter(Boolean).join(" · ") })),
  crear("span", { className: "text-right whitespace-nowrap" },
    crear("span", { className: "block text-sm font-semibold", textContent: soles(p.precioVenta) }),
    crear("span", { className: `block text-xs ${p.stock > 0 ? "text-gray-500" : "text-red-600"}`, textContent: `Stock: ${p.stock || 0}` })));
}

// ---------- Alta y edición ----------

function abrirEditor(id, original) {
  edicion = { id, original, foto: null, fotoUrl: null };
  $("formProducto").reset();
  $("guardar").disabled = false;
  mostrarError("errorEditor", "");
  $("tituloEditor").textContent = original ? "Editar producto" : "Nuevo producto";
  $("vistaFoto").src = original?.imagenUrl || SIN_FOTO;
  campos.estado.checked = original?.estado !== false;
  if (original) {
    ["nombre", "categoriaNombre", "marcaNombre", "genero", "capacidad", "familiaOlfativa", "descripcion", "precioVenta", "precioCatalogo", "stock"]
      .forEach(campo => { campos[campo].value = original[campo] ?? ""; });
  }
  $("editor").showModal();
  $("editor").scrollTop = 0;
}

async function abrirEdicion(id) {
  if (ocupado) return;
  ocupado = true;
  try {
    abrirEditor(id, await leerProducto(db, id)); // se lee de nuevo para partir del stock real
  } catch (error) {
    avisar(error instanceof ErrorProducto ? error.message : "No se pudo abrir el producto. Revisa tu conexión.");
    console.error(error);
  }
  ocupado = false;
}

async function elegirFoto(entrada) {
  const archivo = entrada.files[0];
  const actual = edicion;
  actual.archivo = archivo;
  actual.foto = actual.fotoUrl = null;
  mostrarError("errorEditor", "");
  $("vistaFoto").src = actual.original?.imagenUrl || SIN_FOTO;
  if (!archivo) return;
  $("guardar").disabled = true;
  try {
    const foto = await reducirFoto(archivo);
    if (actual !== edicion || archivo !== actual.archivo) return;
    actual.foto = foto;
    $("vistaFoto").src = URL.createObjectURL(foto);
  } catch (error) {
    console.error(error);
    mostrarError("errorEditor", "No se pudo leer esa foto. Prueba con una imagen JPG, PNG o WebP.");
  } finally {
    entrada.value = ""; // permite volver a elegir o tomar la misma foto
    if (actual === edicion && archivo === actual.archivo) $("guardar").disabled = false;
  }
}

const texto = (campo) => campos[campo].value.trim();
const numero = (campo) => Number(campos[campo].value || 0);

function leerFormulario() {
  const { original } = edicion;
  // Un valor que no se tocó se conserva igual; uno nuevo se une al existente si solo varía en la escritura.
  const elegir = (campo) => texto(campo) === (original?.[campo] ?? "") ? texto(campo) : valorExistente(texto(campo), valores(campo));
  return {
    nombre: texto("nombre"),
    categoriaNombre: elegir("categoriaNombre"),
    marcaNombre: elegir("marcaNombre"),
    genero: elegir("genero"),
    capacidad: texto("capacidad"),
    familiaOlfativa: texto("familiaOlfativa"),
    descripcion: texto("descripcion"),
    precioVenta: numero("precioVenta"),
    precioCatalogo: numero("precioCatalogo"),
    stock: numero("stock"),
    estado: campos.estado.checked,
    imagenUrl: edicion.fotoUrl || original?.imagenUrl || ""
  };
}

async function guardarProducto(evento) {
  evento.preventDefault();
  if (ocupado) return;
  ocupado = true;
  mostrarError("errorEditor", "");
  $("formProducto").inert = true;
  $("guardar").textContent = "Guardando...";
  try {
    // Si falla el guardado después de subir la foto, el reintento reutiliza la misma
    if (edicion.foto && !edicion.fotoUrl) edicion.fotoUrl = await subirFoto(edicion.foto);
    const producto = leerFormulario();
    if (edicion.original) await editarProducto(db, edicion.id, edicion.original, producto);
    else await crearProducto(db, edicion.id, producto);
    $("editor").close();
    avisar(`Guardado: ${producto.nombre}`);
    await actualizarCatalogo().catch(console.error);
  } catch (error) {
    mostrarError("errorEditor", mensajeError(error));
  }
  ocupado = false;
  $("formProducto").inert = false;
  $("guardar").textContent = "Guardar";
}

// ---------- Renombrar ----------

const cuantos = () => catalogo.filter(p => p[$("campoRenombrar").value] === $("valorAnterior").value).length;

function pintarBotonRenombrar() {
  $("confirmarRenombrar").textContent = `Cambiar en ${cuantos()} productos`;
}

function llenarRenombrar() {
  $("valorAnterior").replaceChildren(...valores($("campoRenombrar").value).map(v => new Option(v, v)));
  pintarBotonRenombrar();
}

async function confirmarRenombrar(evento) {
  evento.preventDefault();
  if (ocupado) return;
  const nuevo = $("valorNuevo").value.trim().replace(/\s+/g, " ");
  const anterior = $("valorAnterior").value;
  if (!nuevo || nuevo === anterior) return mostrarError("errorRenombrar", "Escribe un nombre distinto al actual.");
  ocupado = true;
  mostrarError("errorRenombrar", "");
  $("formRenombrar").inert = true;
  $("confirmarRenombrar").textContent = "Cambiando...";
  try {
    const total = await renombrarValor(db, catalogo, $("campoRenombrar").value, anterior, nuevo);
    $("renombrar").close();
    avisar(`${anterior} → ${nuevo}: ${total} productos`);
  } catch (error) {
    mostrarError("errorRenombrar", mensajeError(error));
  }
  await actualizarCatalogo().catch(console.error);
  pintarBotonRenombrar();
  ocupado = false;
  $("formRenombrar").inert = false;
}

// ---------- Inicio ----------

const filtrar = () => { visibles = POR_PAGINA; pintarLista(); };
let temporizadorBusqueda;
$("search").addEventListener("input", () => {
  clearTimeout(temporizadorBusqueda);
  temporizadorBusqueda = setTimeout(filtrar, 250);
});
["categoria", "marca", "ver"].forEach(id => $(id).addEventListener("change", filtrar));
$("verMas").addEventListener("click", () => { visibles += POR_PAGINA; pintarLista(); });

$("nuevo").addEventListener("click", () => abrirEditor(nuevoIdProducto(db), null));
["foto", "fotoCamara"].forEach(id => $(id).addEventListener("change", () => elegirFoto($(id))));
$("vistaFoto").addEventListener("error", () => { if (!$("vistaFoto").src.endsWith(SIN_FOTO)) $("vistaFoto").src = SIN_FOTO; });
$("formProducto").addEventListener("submit", guardarProducto);
$("cancelarEditor").addEventListener("click", () => $("editor").close());

$("abrirRenombrar").addEventListener("click", () => {
  $("formRenombrar").reset();
  mostrarError("errorRenombrar", "");
  llenarRenombrar();
  $("renombrar").showModal();
});
$("campoRenombrar").addEventListener("change", llenarRenombrar);
$("valorAnterior").addEventListener("change", pintarBotonRenombrar);
$("formRenombrar").addEventListener("submit", confirmarRenombrar);
$("cancelarRenombrar").addEventListener("click", () => $("renombrar").close());
["editor", "renombrar"].forEach(id => $(id).addEventListener("cancel", (e) => { if (ocupado) e.preventDefault(); }));

try {
  await protegerPagina(["admin"]);
  $("verificando").classList.add("hidden");
  $("contenido").classList.remove("hidden");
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
