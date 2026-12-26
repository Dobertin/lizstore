// Reduce y sube las fotos de productos a Firebase Storage.
import { getDownloadURL, getStorage, ref, uploadBytes }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js";
import { app } from "./auth.js";

const LADO_MAXIMO = 1000;
const storage = getStorage(app);

const aBlob = (lienzo, tipo) => new Promise(listo => lienzo.toBlob(listo, tipo, 0.82));

// Devuelve la foto en WebP (o JPEG si el navegador no genera WebP), con fondo blanco.
export async function reducirFoto(archivo) {
  const imagen = await createImageBitmap(archivo);
  const escala = Math.min(1, LADO_MAXIMO / Math.max(imagen.width, imagen.height));
  const lienzo = document.createElement("canvas");
  lienzo.width = Math.max(1, Math.round(imagen.width * escala));
  lienzo.height = Math.max(1, Math.round(imagen.height * escala));
  const contexto = lienzo.getContext("2d");
  contexto.fillStyle = "#fff";
  contexto.fillRect(0, 0, lienzo.width, lienzo.height);
  contexto.drawImage(imagen, 0, 0, lienzo.width, lienzo.height);
  imagen.close();
  const webp = await aBlob(lienzo, "image/webp");
  return webp?.type === "image/webp" ? webp : aBlob(lienzo, "image/jpeg");
}

export async function subirFoto(foto) {
  const extension = foto.type === "image/webp" ? "webp" : "jpg";
  const destino = ref(storage, `productos/${crypto.randomUUID()}.${extension}`);
  await uploadBytes(destino, foto, { contentType: foto.type, cacheControl: "public, max-age=31536000" });
  return getDownloadURL(destino);
}
