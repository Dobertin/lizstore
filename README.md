# LizaChick Store

Web de LizaChick Store (perfumes y cosméticos, Arequipa): catálogo público y herramientas internas de venta.

Sitio: https://dobertin.github.io/lizstore/

Es HTML, CSS y JavaScript sin compilación, publicado con GitHub Pages desde la rama `main`. Los datos y el login están en Firebase.

## Páginas

| Página | Qué hace | Quién entra |
|---|---|---|
| `index.html` | Presentación, ubicación y contacto | Todos |
| `productos.html` | Catálogo con búsqueda, filtros y consulta por WhatsApp | Todos |
| `acceso.html` | Ingreso con Google y menú interno. No está enlazada desde la tienda | Personal registrado |
| `ventas.html` | Carrito, registro de venta y nota en PDF y por WhatsApp | Vendedor y administrador |
| `inventario.html` | Agregar y editar productos, fotos, y renombrar categorías o marcas | Administrador |
| `reportes.html` | Totales por día, semana y mes, historial y anulaciones | Vendedor y administrador; solo el administrador anula |

## Archivos de código

| Archivo | Contenido |
|---|---|
| `firebase.js` | Configuración y conexión a Firebase |
| `portada.js` | Carrusel "Recién llegados" de la portada |
| `styles.css` | Estilos compartidos y paleta de colores, tomada del logo |
| `auth.js` | Sesión y roles. `protegerPagina()` cierra las páginas internas |
| `catalogo.js` | Lectura de productos con copia en el navegador, filtros |
| `ventas-datos.js` | Registrar, leer, resumir y anular ventas |
| `comprobante-pdf.js` | Nota de venta en PDF (con jsPDF): descargar, compartir y abrir WhatsApp |
| `productos-datos.js` | Crear y editar productos, renombrar categorías y marcas |
| `imagenes.js` | Reducir fotos (máximo 1000 px) y subirlas a Storage |
| `script.js`, `ventas.js`, `reportes.js`, `inventario.js` | Interfaz de cada página |
| `firestore.rules`, `storage.rules` | Reglas de seguridad |

La configuración de Firebase está en `firebase.js`. No es secreta: la protección la dan las reglas. No subas al repositorio claves de cuentas de servicio.

## Configuración de Firebase

- **Proyecto:** `lizaventas-267bb`
- **Authentication:** proveedor Google activo; `dobertin.github.io` en dominios autorizados.
- **Firestore:** colecciones descritas abajo.
- **Storage:** `lizaventas-267bb.firebasestorage.app`, carpeta `productos/`, para las fotos nuevas.
- **Fotos anteriores:** bucket público `lizaimagenes`, en otro proyecto de Google Cloud.

### Reglas

GitHub Pages **no** publica las reglas. Al cambiar `firestore.rules` o `storage.rules`, copia el archivo completo en Firebase Console (Firestore → Reglas, Storage → Reglas) y publícalo.

| | Público | Vendedor | Administrador |
|---|---|---|---|
| Productos | Ver | Ver y descontar stock | Ver, crear y editar |
| Ventas | – | Ver y registrar | Ver, registrar y anular |
| Personal | – | Ver su propio registro | Gestionar |
| Fotos | Ver | Ver | Ver y subir |

Nadie puede borrar productos ni ventas desde la web.

### Colecciones

- **`productos`**: `nombre`, `descripcion`, `categoriaNombre`, `marcaNombre`, `genero`, `familiaOlfativa`, `capacidad`, `precioCatalogo`, `precioVenta`, `stock`, `imagenUrl`, `estado`, `fechaCreacion`, `actualizado`. Las categorías y marcas salen de los propios productos.
- **`personal`**: el ID es el correo de Google en minúsculas. Campos `nombre`, `rol` (`admin` o `vendedor`) y `activo`.
- **`comprobante`**: documento `comprobante_NotaVenta` con `abreviatura`, `corrComprobante` y `correlativo`.
- **`ventas`**: `numeroFactura`, `fechaVenta`, `clienteNombre`, `clienteCelular`, `usuario`, `usuarioCorreo`, `total`, `medioPago`, `delivery`, `observaciones`, `estado`, `estadoVenta` (`valida`, `erronea` o `devuelta`) y `detalles`. Al anular se agregan `motivoAnulacion`, `anuladoPor` y `fechaAnulacion`.

## Tareas comunes

**Agregar un vendedor:** en Firestore → `personal`, crea un documento con su correo de Google en minúsculas como ID y `nombre`, `rol: "vendedor"`, `activo: true` (booleano). Luego envíale el enlace de `acceso.html`.

**Quitar un acceso:** cambia `activo` a `false`.

**Retirar un producto:** en Inventario, desmarca "Mostrar en la tienda y en ventas". No se borra, para conservar el historial.

**Unir categorías o marcas repetidas:** en Inventario → "Renombrar categoría o marca", escribe el nombre que debe quedar.

**Editar un producto desde la consola** (mejor hacerlo en Inventario)**:** quien ya abrió la web ese día verá el cambio al día siguiente. Para que se vea antes, cambia también `actualizado` (timestamp) a la hora actual.

## Reglas de negocio

- Los precios incluyen IGV. La nota de venta es un comprobante interno, no un comprobante electrónico de SUNAT.
- La venta, el descuento de stock y el correlativo se guardan juntos: todo o nada. No se vende sin stock.
- El vendedor puede cambiar el precio; se guarda también el precio de lista.
- Las ventas erróneas o devueltas siguen en el historial, pero no suman en los totales. Se descuentan del día en que se hizo la venta.
- Cada dispositivo descarga el catálogo completo una vez al día; después solo pide los productos con `actualizado` más reciente.

## Probar en local

```
python -m http.server 8000
```

Abre http://localhost:8000. Usa la base de datos real: las ventas de prueba descuentan stock.
