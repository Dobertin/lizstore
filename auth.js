// Sesión y permisos del personal. Lo usan acceso.html y las páginas internas.
// La seguridad real está en las reglas de Firestore; esto solo controla qué se muestra.
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, doc, getDoc }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

export const app = initializeApp({
  apiKey: "AIzaSyC_QWs7nybX_NDTW51UvAgSXV4kmIagw2Q",
  authDomain: "lizaventas-267bb.firebaseapp.com",
  projectId: "lizaventas-267bb",
  storageBucket: "lizaventas-267bb.firebasestorage.app",
  messagingSenderId: "622337953195",
  appId: "1:622337953195:web:e2ea054eb6d3d9b4c9d6ee"
});

export const auth = getAuth(app);
export const db = getFirestore(app);

const ROLES = ["admin", "vendedor"];

export function iniciarSesion() {
  const proveedor = new GoogleAuthProvider();
  proveedor.setCustomParameters({ prompt: "select_account" });
  return signInWithPopup(auth, proveedor);
}

export function cerrarSesion() {
  return signOut(auth);
}

// Devuelve { correo, nombre, rol } si la cuenta es personal activo; si no, null.
export async function obtenerPersonal(usuario) {
  const correo = (usuario.email || "").toLowerCase();
  if (!correo) return null;
  const registro = await getDoc(doc(db, "personal", correo));
  if (!registro.exists()) return null;
  const { nombre, rol, activo } = registro.data();
  if (activo !== true || !ROLES.includes(rol)) return null;
  return { correo, nombre: nombre || usuario.displayName || correo, rol };
}

// Avisa en cada cambio de sesión.
export function alCambiarSesion(callback) {
  return onAuthStateChanged(auth, callback);
}

// Para páginas internas: devuelve el personal o redirige a acceso.html.
//   const personal = await protegerPagina(["admin"]);
export function protegerPagina(roles = ROLES) {
  return new Promise((resolve, reject) => {
    alCambiarSesion(async (usuario) => {
      try {
        const personal = usuario && await obtenerPersonal(usuario);
        if (personal && roles.includes(personal.rol)) resolve(personal);
        else location.replace("acceso.html");
      } catch (error) {
        reject(error);
      }
    });
  });
}
