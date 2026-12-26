// Alta y edición de productos (solo administrador).
import { collection, doc, getDocFromServer, runTransaction, serverTimestamp, setDoc, writeBatch }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// Error con un mensaje que se puede mostrar tal cual.
export class ErrorProducto extends Error {}

export const nuevoIdProducto = (db) => doc(collection(db, "productos")).id;

const limpiar = (texto) => String(texto || "").trim().replace(/\s+/g, " ");
const comparable = (texto) => limpiar(texto).toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "");

// Si ya existe un valor igual salvo mayúsculas, tildes o signos ("l'bel" y "LBEL"), usa el existente.
export function valorExistente(texto, existentes) {
  const limpio = limpiar(texto);
  if (existentes.includes(limpio)) return limpio;
  return existentes.find(e => comparable(e) && comparable(e) === comparable(limpio)) || limpio;
}

export function validarProducto(p) {
  if (!p.nombre) throw new ErrorProducto("Escribe el nombre.");
  if (!p.categoriaNombre) throw new ErrorProducto("Escribe la categoría.");
  if (!p.marcaNombre) throw new ErrorProducto("Escribe la marca.");
  if (!(p.precioVenta > 0)) throw new ErrorProducto("El precio de venta debe ser mayor a 0.");
  if (!(p.precioCatalogo >= 0)) throw new ErrorProducto("El precio de catálogo no es válido.");
  if (!Number.isInteger(p.stock) || p.stock < 0) throw new ErrorProducto("El stock debe ser un número entero, desde 0.");
}

export async function leerProducto(db, id) {
  const documento = await getDocFromServer(doc(db, "productos", id));
  if (!documento.exists()) throw new ErrorProducto("El producto ya no existe.");
  return { ...documento.data(), id };
}

// Reintentar con el mismo id no crea otro producto.
export async function crearProducto(db, id, producto) {
  validarProducto(producto);
  await setDoc(doc(db, "productos", id), {
    ...producto, id, fechaCreacion: serverTimestamp(), actualizado: serverTimestamp()
  });
}

// Guarda solo lo que cambió respecto a "original", para no pisar ventas hechas mientras se editaba.
export function editarProducto(db, id, original, producto) {
  validarProducto(producto);
  const cambios = Object.fromEntries(Object.entries(producto)
    .filter(([campo, valor]) => valor !== (original[campo] ?? (typeof valor === "string" ? "" : undefined))));
  if (!Object.keys(cambios).length) return Promise.resolve();

  const ref = doc(db, "productos", id);
  return runTransaction(db, async (tx) => {
    const actual = await tx.get(ref);
    if (!actual.exists()) throw new ErrorProducto("El producto ya no existe.");
    const stock = actual.data().stock;
    if ("stock" in cambios && stock !== original.stock) {
      throw new ErrorProducto(`El stock cambió mientras editabas: ahora es ${stock}. Cierra y vuelve a abrir el producto.`);
    }
    tx.update(ref, { ...cambios, actualizado: serverTimestamp() });
  });
}

// Cambia una categoría o marca en todos sus productos. Si se corta, se puede repetir.
export async function renombrarValor(db, productos, campo, anterior, nuevo) {
  const afectados = productos.filter(p => p[campo] === anterior);
  for (let i = 0; i < afectados.length; i += 100) {
    const lote = writeBatch(db);
    afectados.slice(i, i + 100).forEach(p =>
      lote.update(doc(db, "productos", p.id), { [campo]: nuevo, actualizado: serverTimestamp() }));
    await lote.commit();
  }
  return afectados.length;
}
