// Carrusel "Recién llegados" de la portada: los últimos productos agregados.
import { collection, getDocsFromServer, limit, orderBy, query }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { db } from "./firebase.js";

const CLAVE = "lizstore_recientes_v1";
const seccion = document.getElementById("recientes");
const carrusel = document.getElementById("carrusel");

// Se consulta una sola vez por visita (20 lecturas como máximo).
async function leerRecientes() {
  try {
    const guardados = JSON.parse(sessionStorage.getItem(CLAVE));
    if (guardados) return guardados;
  } catch { /* sin copia: se consulta */ }

  const { docs } = await getDocsFromServer(
    query(collection(db, "productos"), orderBy("fechaCreacion", "desc"), limit(20)));
  const productos = docs.map(d => d.data())
    .filter(p => p.estado !== false && p.stock > 0 && p.imagenUrl)
    .slice(0, 10)
    .map(({ nombre, marcaNombre, precioVenta, imagenUrl }) => ({ nombre, marcaNombre, precioVenta, imagenUrl }));
  try { sessionStorage.setItem(CLAVE, JSON.stringify(productos)); } catch { /* sin espacio */ }
  return productos;
}

function crear(etiqueta, propiedades, ...hijos) {
  const elemento = Object.assign(document.createElement(etiqueta), propiedades);
  elemento.append(...hijos);
  return elemento;
}

function tarjeta(p) {
  const foto = crear("img", { src: p.imagenUrl, alt: "", loading: "lazy" });
  foto.onerror = () => { foto.onerror = null; foto.src = "sin-imagen.svg"; };
  return crear("a", { className: "reciente", href: `productos.html?buscar=${encodeURIComponent(p.nombre)}` },
    crear("span", { className: "reciente-foto" }, foto),
    crear("span", { className: "reciente-marca", textContent: p.marcaNombre || "" }),
    crear("span", { className: "reciente-nombre", textContent: p.nombre }),
    crear("span", { className: "reciente-precio", textContent: `S/ ${(p.precioVenta || 0).toFixed(2)}` }));
}

async function mostrar() {
  try {
    const productos = await leerRecientes();
    if (productos.length < 3) return; // con tan pocos, la sección no aporta
    carrusel.replaceChildren(...productos.map(tarjeta));
    seccion.hidden = false;

    const [anterior, siguiente] = seccion.querySelectorAll("[data-mover]");
    const actualizar = () => {
      anterior.disabled = carrusel.scrollLeft < 5;
      siguiente.disabled = carrusel.scrollLeft + carrusel.clientWidth > carrusel.scrollWidth - 5;
    };
    [anterior, siguiente].forEach(boton => boton.addEventListener("click", () =>
      carrusel.scrollBy({ left: Number(boton.dataset.mover) * carrusel.clientWidth * 0.8 })));
    carrusel.addEventListener("scroll", actualizar, { passive: true });
    window.addEventListener("resize", actualizar);
    actualizar();
  } catch (error) {
    console.warn("No se pudieron cargar los productos recientes:", error);
  }
}

mostrar();
