// Nota de venta en PDF (formato ticket de 80 mm). Usa jsPDF, cargado con <script> en cada página.
import { ENLACE_RESENA, enlaceWhatsApp, soles, textoVenta } from "./ventas-datos.js";

const ANCHO = 80;
const MARGEN = 6;
const VERDE = "#21452a";
const TEXTO = "#24331f";
const GRIS = "#6b7280";

// La fuente del PDF solo tiene caracteres latinos: se quitan emojis y espacios especiales.
const limpiar = (texto) => String(texto ?? "").normalize("NFC")
  .replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-")
  .replace(/\s+/g, " ").replace(/[^\x20-\x7e\xa1-\xff]/g, "").trim();

// Dibuja la nota y devuelve el alto usado, en mm.
function dibujar(pdf, venta) {
  const derecha = ANCHO - MARGEN;
  const util = ANCHO - MARGEN * 2;
  let y = 10;

  const escribir = (texto, { tamano = 9, negrita = false, color = TEXTO, centro = false, ancho = util } = {}) => {
    pdf.setFont("helvetica", negrita ? "bold" : "normal").setFontSize(tamano).setTextColor(color);
    for (const linea of pdf.splitTextToSize(limpiar(texto), ancho)) {
      pdf.text(linea, centro ? ANCHO / 2 : MARGEN, y, { align: centro ? "center" : "left" });
      y += tamano * 0.45;
    }
  };
  const separar = () => {
    pdf.setDrawColor("#d1d5db").line(MARGEN, y - 1, derecha, y - 1);
    y += 4;
  };

  escribir("LizaChick Store", { tamano: 16, negrita: true, color: VERDE, centro: true });
  escribir("Galerías Virgen de Guadalupe, Int. J-1", { tamano: 8, color: GRIS, centro: true });
  escribir("Av. Jorge Chávez 103, Cercado, Arequipa", { tamano: 8, color: GRIS, centro: true });
  escribir("WhatsApp: 912 558 460", { tamano: 8, color: GRIS, centro: true });
  y += 3;
  escribir("NOTA DE VENTA", { tamano: 10, negrita: true, centro: true });
  escribir(venta.numeroFactura, { tamano: 11, negrita: true, centro: true });
  y += 1;
  separar();

  const fecha = venta.fechaVenta?.toDate?.() || venta.fechaVenta || new Date();
  escribir(`Fecha: ${fecha.toLocaleString("es-PE", { dateStyle: "short", timeStyle: "short" })}`);
  escribir(`Cliente: ${venta.clienteNombre}`);
  if (venta.clienteCelular) escribir(`Celular: ${venta.clienteCelular}`);
  escribir(`Atendido por: ${venta.usuario}`);
  y += 1;
  separar();

  for (const d of venta.detalles) {
    escribir(d.productoNombre, { negrita: true });
    pdf.setFont("helvetica", "normal").setTextColor(TEXTO);
    pdf.text(soles(d.subtotal), derecha, y, { align: "right" });
    escribir(`${d.cantidad} x ${soles(d.precioUnitario)}`, { color: GRIS });
    y += 1.5;
  }
  separar();

  y += 1;
  pdf.setFont("helvetica", "bold").setFontSize(13).setTextColor(VERDE);
  pdf.text(soles(venta.total), derecha, y, { align: "right" });
  escribir("TOTAL", { tamano: 13, negrita: true, color: VERDE });
  escribir(`Pago: ${venta.medioPago}${venta.delivery ? " · Delivery" : ""}`);
  y += 4;

  escribir("¡Gracias por tu compra!", { negrita: true, centro: true });
  pdf.setFont("helvetica", "normal").setFontSize(8).setTextColor("#2f5f3a");
  const enlace = "Déjanos tu reseña en Google";
  pdf.textWithLink(enlace, (ANCHO - pdf.getTextWidth(enlace)) / 2, y, { url: ENLACE_RESENA });
  y += 5;
  escribir("Precios incluyen IGV. Documento interno, no es comprobante electrónico de SUNAT.",
    { tamano: 7, color: GRIS, centro: true });
  return y + 3;
}

export function archivoPdf(venta) {
  const jsPDF = globalThis.jspdf?.jsPDF;
  if (!jsPDF) throw new Error("jsPDF no está cargado");
  const nuevo = (alto) => new jsPDF({ unit: "mm", format: [ANCHO, alto], compress: true });
  // El primer dibujo solo mide, para que la hoja tenga el alto justo.
  const pdf = nuevo(Math.max(ANCHO + 1, dibujar(nuevo(1000), venta)));
  pdf.setProperties({ title: `Nota de venta ${venta.numeroFactura}`, author: "LizaChick Store" });
  dibujar(pdf, venta);
  return new File([pdf.output("blob")], `${venta.numeroFactura}.pdf`, { type: "application/pdf" });
}

function descargar(archivo) {
  const url = URL.createObjectURL(archivo);
  const enlace = Object.assign(document.createElement("a"), { href: url, download: archivo.name });
  document.body.append(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

const puedeCompartir = () => {
  try {
    return navigator.canShare({ files: [new File(["x"], "x.pdf", { type: "application/pdf" })] });
  } catch {
    return false;
  }
};

// Conecta los controles de una venta. Un enlace de WhatsApp no puede llevar archivos:
// "whatsapp" descarga el PDF y abre el chat; "compartir" envía el PDF desde el menú del celular.
export function conectarEnvio(venta, { whatsapp, compartir, descarga }, alFallar) {
  const conPdf = (accion) => async () => {
    try {
      await accion(archivoPdf(venta));
    } catch (error) {
      if (error.name === "AbortError") return; // cerró el menú sin compartir
      console.error(error);
      alFallar("No se pudo generar o compartir el PDF. Revisa tu conexión y recarga la página; encontrarás la venta en Reportes.");
    }
  };
  whatsapp.href = enlaceWhatsApp(venta.clienteCelular, textoVenta(venta));
  whatsapp.onclick = conPdf(descargar);
  descarga.onclick = conPdf(descargar);
  compartir.hidden = !puedeCompartir();
  compartir.onclick = conPdf((archivo) => navigator.share({ files: [archivo], title: archivo.name }));
}
