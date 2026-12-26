// Catálogo de productos con copia en el navegador para ahorrar lecturas de Firestore.
// La lista completa se descarga una vez al día por dispositivo. En las demás visitas
// solo se piden los productos cuyo campo "actualizado" cambió desde la última vez.
import { collection, query, where, getDocsFromServer }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const CLAVE = "lizstore_catalogo_v1";
const ESPERA_CAMBIOS = 4000;

const CAMPOS = ["nombre", "descripcion", "categoriaNombre", "marcaNombre", "genero",
  "familiaOlfativa", "capacidad", "precioCatalogo", "precioVenta", "stock", "imagenUrl", "estado"];

function leerCopia() {
  try {
    const copia = JSON.parse(localStorage.getItem(CLAVE));
    return Array.isArray(copia?.productos) ? copia : null;
  } catch {
    return null;
  }
}

function guardarCopia(copia) {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(copia));
  } catch (error) {
    console.warn("No se pudo guardar el catálogo en el navegador:", error);
  }
}

// Incorpora los documentos leídos y recuerda la fecha de cambio más reciente.
function incorporar(copia, docs) {
  const porId = new Map(copia.productos.map(p => [p.id, p]));
  for (const documento of docs) {
    const datos = documento.data();
    const producto = { id: documento.id };
    CAMPOS.forEach(campo => { if (datos[campo] != null) producto[campo] = datos[campo]; });
    porId.set(documento.id, producto);
    const cambio = datos.actualizado?.toMillis?.() || 0;
    if (cambio > copia.ultimoCambio) copia.ultimoCambio = cambio;
  }
  copia.productos = [...porId.values()];
}

function conLimite(promesa, ms) {
  return Promise.race([
    promesa,
    new Promise((_, rechazar) => setTimeout(() => rechazar(new Error("Tiempo de espera agotado")), ms))
  ]);
}

// Devuelve los productos visibles, o todos con incluirOcultos.
export async function cargarCatalogo(db, { incluirOcultos = false } = {}) {
  const hoy = new Date().toDateString();
  const referencia = collection(db, "productos");
  let copia = leerCopia();

  try {
    if (copia?.dia === hoy) {
      const cambios = query(referencia, where("actualizado", ">", new Date(copia.ultimoCambio)));
      incorporar(copia, (await conLimite(getDocsFromServer(cambios), ESPERA_CAMBIOS)).docs);
    } else {
      const nueva = { dia: hoy, ultimoCambio: 0, productos: [] };
      incorporar(nueva, (await getDocsFromServer(referencia)).docs);
      copia = nueva;
    }
    guardarCopia(copia);
  } catch (error) {
    if (!copia) throw error;
    console.warn("Se muestra el catálogo guardado:", error);
  }
  return copia.productos.filter(p => incluirOcultos || p.estado !== false);
}

const normalizar = (texto) =>
  String(texto || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();

// filtros: { search, categoria, marca, genero, orden, soloConStock }
export function filtrarProductos(productos, filtros) {
  const texto = normalizar(filtros.search);
  const sentido = filtros.orden === "desc" ? -1 : 1;
  return productos
    .filter(p =>
      (!filtros.categoria || p.categoriaNombre === filtros.categoria) &&
      (!filtros.marca || p.marcaNombre === filtros.marca) &&
      (!filtros.genero || p.genero === filtros.genero) &&
      (!filtros.soloConStock || p.stock > 0) &&
      (!texto || [p.nombre, p.descripcion, p.categoriaNombre, p.marcaNombre]
        .some(campo => normalizar(campo).includes(texto))))
    .sort((a, b) => sentido * ((a.precioVenta || 0) - (b.precioVenta || 0)));
}

export function llenarFiltro(select, productos, campo, textoTodos) {
  const elegido = select.value;
  const valores = [...new Set(productos.map(p => p[campo]).filter(Boolean))].sort();
  select.replaceChildren(new Option(textoTodos, ""), ...valores.map(v => new Option(v, v)));
  if (valores.includes(elegido)) select.value = elegido;
}
