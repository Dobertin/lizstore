// Conexión a Firebase, compartida por todas las páginas.
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

export const app = initializeApp({
  apiKey: "AIzaSyC_QWs7nybX_NDTW51UvAgSXV4kmIagw2Q",
  authDomain: "lizaventas-267bb.firebaseapp.com",
  projectId: "lizaventas-267bb",
  storageBucket: "lizaventas-267bb.firebasestorage.app",
  messagingSenderId: "622337953195",
  appId: "1:622337953195:web:e2ea054eb6d3d9b4c9d6ee"
});

export const db = getFirestore(app);
