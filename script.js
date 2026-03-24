// 🔥 Configuración Firebase
    import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
    import { getFirestore, collection, query, where, orderBy, limit, startAfter, getDocs } 
      from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

    // 📱 Configuración de WhatsApp
    const WHATSAPP_CONFIG = {
      numero: "+51912558460",
      baseUrl: "https://wa.me/"
    };

    const firebaseConfig = {
      apiKey: "AIzaSyC_QWs7nybX_NDTW51UvAgSXV4kmIagw2Q",
      authDomain: "lizaventas-267bb.firebaseapp.com",
      projectId: "lizaventas-267bb",
      storageBucket: "lizaventas-267bb.firebasestorage.app",
      messagingSenderId: "622337953195",
      appId: "1:622337953195:web:e2ea054eb6d3d9b4c9d6ee",
      measurementId: "G-LKESG2YXZC"
    };

    const app = initializeApp(firebaseConfig);
    const db = getFirestore(app);

    // 📊 Configuración
    const CONFIG = {
      PRODUCTOS_POR_PAGINA: 50,
      DEBOUNCE_DELAY: 500
    };

    // Estado de la aplicación
    let estado = {
      ultimoDoc: null,
      primerDoc: null,
      paginaActual: 1,
      filtrosActivos: {},
      modoBuffer: false,
      productosBuffer: [],
      indiceBuffer: 0
    };

    // Elementos del DOM
    const elementos = {
      productos: document.getElementById("productos"),
      loading: document.getElementById("loading"),
      noProductos: document.getElementById("noProductos"),
      search: document.getElementById("search"),
      categoria: document.getElementById("categoria"),
      marca: document.getElementById("marca"),
      genero: document.getElementById("genero"),
      orden: document.getElementById("orden"),
      prev: document.getElementById("prev"),
      next: document.getElementById("next"),
      clearFilters: document.getElementById("clearFilters"),
      paginaActual: document.getElementById("paginaActual"),
      totalPaginas: document.getElementById("totalPaginas"),
      scrollToTop: document.getElementById("scrollToTop"),
      menuToggle: document.getElementById("menuToggle"),
      closeSidebar: document.getElementById("closeSidebar"),
      sidebar: document.getElementById("sidebar"),
      overlay: document.getElementById("overlay")
    };

    // =================================
    //    FUNCIONES DE WHATSAPP
    // =================================

    function generarUrlWhatsApp(nombreProducto) {
      const mensaje = `Hola LizaChick estoy interesado en el Producto ${nombreProducto}`;
      const mensajeCodificado = encodeURIComponent(mensaje);
      return `${WHATSAPP_CONFIG.baseUrl}${WHATSAPP_CONFIG.numero}?text=${mensajeCodificado}`;
    }

    function abrirWhatsApp(nombreProducto) {
      const url = generarUrlWhatsApp(nombreProducto);
      window.open(url, '_blank');
      mostrarNotificacion(`📱 Abriendo WhatsApp para consultar sobre "${nombreProducto}"`, 'success');
    }

    // =================================
    //    FUNCIONES PRINCIPALES
    // =================================

    function construirQuery(direccion = "first") {
      const productosRef = collection(db, 'productos');
      const condiciones = [];

      // NUEVO: Filtrar solo productos con stock > 0 en la carga inicial
      if (direccion === "first" && !estado.filtrosActivos.search) {
        condiciones.push(where("stock", ">", 0));
      }

      // Aplicar filtros
      Object.entries(estado.filtrosActivos).forEach(([key, value]) => {
        if (value && key !== 'search' && key !== 'orden') {
          const campo = key === 'categoria' ? 'categoriaNombre' : 
                       key === 'marca' ? 'marcaNombre' : key;
          condiciones.push(where(campo, "==", value));
        }
      });

      // Ordenamiento
      condiciones.push(orderBy("precioVenta", estado.filtrosActivos.orden || "asc"));

      // Paginación
      if (direccion === "next" && estado.ultimoDoc) {
        condiciones.push(startAfter(estado.ultimoDoc));
      }

      condiciones.push(limit(CONFIG.PRODUCTOS_POR_PAGINA));
      return query(productosRef, ...condiciones);
    }

    function obtenerFiltros() {
      return {
        search: elementos.search.value.toLowerCase().trim(),
        categoria: elementos.categoria.value,
        marca: elementos.marca.value,
        genero: elementos.genero.value,
        orden: elementos.orden.value || "asc"
      };
    }

    async function realizarBusquedaInteligente(textoBusqueda) {
      mostrarLoading(true);
      
      try {
        const productosRef = collection(db, 'productos');
        const condiciones = [];
        
        // Aplicar filtros (excepto búsqueda)
        Object.entries(estado.filtrosActivos).forEach(([key, value]) => {
          if (value && key !== 'search' && key !== 'orden') {
            const campo = key === 'categoria' ? 'categoriaNombre' : 
                         key === 'marca' ? 'marcaNombre' : key;
            condiciones.push(where(campo, "==", value));
          }
        });
        
        condiciones.push(orderBy("precioVenta", estado.filtrosActivos.orden || "asc"));
        
        const q = query(productosRef, ...condiciones);
        const snapshot = await getDocs(q);
        
        // Filtrar en memoria
        const productosFiltrados = snapshot.docs.filter(doc => {
          const producto = doc.data();
          const textosBusqueda = [
            producto.nombre || '',
            producto.descripcion || '',
            producto.categoriaNombre || '',
            producto.marcaNombre || ''
          ].map(texto => texto.toLowerCase());
          
          return textosBusqueda.some(texto => texto.includes(textoBusqueda));
        });
        
        procesarResultadosBusqueda(productosFiltrados, textoBusqueda);
        
      } catch (error) {
        console.error("Error en búsqueda:", error);
        mostrarError();
      } finally {
        mostrarLoading(false);
      }
    }

    function procesarResultadosBusqueda(productosFiltrados, textoBusqueda) {
      if (productosFiltrados.length === 0) {
        mostrarProductosVacios();
        return;
      }
      
      estado.modoBuffer = true;
      estado.productosBuffer = productosFiltrados;
      estado.indiceBuffer = 0;
      estado.paginaActual = 1;
      
      mostrarPaginaBuffer();
      mostrarNotificacion(`🎉 ${productosFiltrados.length} productos encontrados`, 'success');
    }

    function mostrarPaginaBuffer() {
      const inicio = estado.indiceBuffer;
      const fin = Math.min(inicio + CONFIG.PRODUCTOS_POR_PAGINA, estado.productosBuffer.length);
      const productosPagina = estado.productosBuffer.slice(inicio, fin);
      
      renderizarProductosBuffer(productosPagina);
      actualizarEstadoPaginacionBuffer();
    }

    function crearTarjetaProducto(producto) {
      const card = document.createElement("div");
      card.className = "product-card bg-white rounded-2xl shadow-lg overflow-hidden fade-in";

      const precioCatalogo = producto.precioCatalogo || 0;
      const precioVenta = producto.precioVenta || 0;
      const enPromocion = precioCatalogo > precioVenta && precioCatalogo > 0;
      const porcentajeDescuento = enPromocion ? 
        Math.round(((precioCatalogo - precioVenta) / precioCatalogo) * 100) : 0;

      const stock = producto.stock || 0;
      const stockClass = stock < 10 ? 'low-stock' : '';
      const stockText = stock < 10 ? `Quedan ${stock}` : `${stock} disponibles`;

      card.innerHTML = `
        <div class="relative image-hover-effect">
          <img src="${producto.imagenUrl || '/api/placeholder/300/200'}" 
               alt="${producto.nombre}" 
               class="w-full h-48 object-cover"
               onerror="this.src='/api/placeholder/300/200'" 
               loading="lazy" />
          
          ${enPromocion ? `
            <div class="absolute top-3 left-3 bg-gradient-to-r from-orange-500 to-red-500 text-white px-3 py-1 rounded-full text-sm font-bold shadow-lg">
              🎉 -${porcentajeDescuento}%
            </div>
          ` : ''}
          
          <div class="absolute top-3 right-3 bg-white/80 backdrop-blur-sm rounded-full px-2 py-1 text-xs font-semibold text-gray-700">
            ${producto.categoriaNombre || 'Sin categoría'}
          </div>
        </div>

        <div class="p-4">
          <h3 class="text-lg font-bold text-gray-800 line-clamp-2 mb-2">${producto.nombre}</h3>

          <div class="flex items-center gap-2 mb-2 text-sm text-gray-500">
            <span>🎯 ${producto.marcaNombre || 'Sin marca'}</span>
            ${producto.genero ? `<span>• ${producto.genero}</span>` : ''}
          </div>

          <p class="text-gray-600 text-sm mb-3 line-clamp-2">${producto.descripcion || 'Sin descripción disponible'}</p>

          <div class="flex items-center justify-between mb-3">
            <div class="flex flex-col">
              ${enPromocion && precioCatalogo > 0 ? `
                <span class="text-sm text-gray-500 line-through">S/ ${precioCatalogo.toFixed(2)}</span>
              ` : ''}
              <span class="text-2xl font-bold ${enPromocion ? 'text-red-600' : 'text-pink-600'}">
                S/ ${precioVenta.toFixed(2)}
              </span>
              ${enPromocion ? `
                <span class="text-xs text-green-600 font-semibold">¡Ahorra S/ ${(precioCatalogo - precioVenta).toFixed(2)}!</span>
              ` : ''}
            </div>
            
            <button class="whatsapp-btn flex items-center gap-2 bg-gradient-to-r from-green-500 to-green-600 text-white px-4 py-2 rounded-xl hover:shadow-lg transition-all transform hover:scale-105" 
                    onclick="window.abrirWhatsApp('${producto.nombre.replace(/'/g, "\\'")}')">
              <svg class="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
                <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893A11.821 11.821 0 0020.885 3.488"/>
              </svg>
              <span class="hidden sm:inline">Consultar</span>
            </button>
          </div>

        </div>
      `;
      
      return card;
      
          // ${stock !== undefined ? `
          //   <div class="stock-indicator ${stockClass} text-xs text-gray-500 border-l-2 border-gray-300 pl-3">
          //     📦 Stock: ${stockText}
          //   </div>
          // ` : ''}
    }

    async function renderizarProductos(docs) {
      elementos.productos.innerHTML = "";

      let docsFiltrados = docs;
      if (estado.filtrosActivos.search) {
        docsFiltrados = docs.filter(doc => {
          const producto = doc.data();
          const textosBusqueda = [
            producto.nombre || '',
            producto.descripcion || '',
            producto.categoriaNombre || '',
            producto.marcaNombre || ''
          ].map(texto => texto.toLowerCase());
          
          return textosBusqueda.some(texto => texto.includes(estado.filtrosActivos.search));
        });
      }

      if (docsFiltrados.length === 0) {
        if (estado.filtrosActivos.search) {
          await realizarBusquedaInteligente(estado.filtrosActivos.search);
          return;
        }
        mostrarProductosVacios();
        return;
      }

      const fragment = document.createDocumentFragment();
      
      docsFiltrados.forEach(doc => {
        const producto = doc.data();
        producto.id = doc.id;
        const card = crearTarjetaProducto(producto);
        fragment.appendChild(card);
      });

      elementos.productos.appendChild(fragment);
      elementos.noProductos.classList.add("hidden");
      elementos.productos.classList.remove("hidden");
    }

    async function renderizarProductosBuffer(docs) {
      elementos.productos.innerHTML = "";

      if (docs.length === 0) {
        mostrarProductosVacios();
        return;
      }

      const fragment = document.createDocumentFragment();
      
      docs.forEach(doc => {
        const producto = doc.data();
        producto.id = doc.id;
        const card = crearTarjetaProducto(producto);
        fragment.appendChild(card);
      });

      elementos.productos.appendChild(fragment);
      elementos.noProductos.classList.add("hidden");
      elementos.productos.classList.remove("hidden");
    }

    // =================================
    //    FUNCIONES DE UTILIDAD
    // =================================

    function mostrarLoading(mostrar) {
      elementos.loading.classList.toggle("hidden", !mostrar);
      elementos.productos.classList.toggle("hidden", mostrar);
      elementos.noProductos.classList.add("hidden");
    }

    function mostrarProductosVacios() {
      elementos.productos.classList.add("hidden");
      elementos.noProductos.classList.remove("hidden");
    }

    function mostrarError() {
      elementos.productos.innerHTML = `
        <div class="col-span-full text-center py-12">
          <div class="text-6xl mb-4">⚠️</div>
          <h3 class="text-xl font-semibold text-red-600 mb-2">Error al cargar productos</h3>
          <p class="text-gray-500">Por favor, intenta de nuevo más tarde</p>
          <button onclick="window.cargarProductos('reset')" class="mt-4 px-4 py-2 bg-pink-500 text-white rounded-lg hover:bg-pink-600 transition-colors">
            🔄 Reintentar
          </button>
        </div>
      `;
    }

    function mostrarNotificacion(mensaje, tipo = 'info') {
      if (document.querySelector('.notification-toast')) return;
      
      const notificacion = document.createElement('div');
      notificacion.className = `notification-toast fixed top-20 right-4 z-50 p-4 rounded-lg shadow-lg transition-all duration-300 max-w-sm`;
      
      const colores = {
        success: 'bg-green-500 text-white',
        error: 'bg-red-500 text-white',
        info: 'bg-blue-500 text-white'
      };
      
      notificacion.className += ` ${colores[tipo]}`;
      notificacion.innerHTML = `
        <div class="flex items-center gap-2">
          <span class="flex-1">${mensaje}</span>
          <button onclick="this.parentElement.parentElement.remove()" class="ml-2 hover:opacity-75">✕</button>
        </div>
      `;
      
      document.body.appendChild(notificacion);
      
      setTimeout(() => {
        if (notificacion.parentNode) {
          notificacion.remove();
        }
      }, 3000);
    }

    function debounce(func, wait) {
      let timeout;
      return function executedFunction(...args) {
        const later = () => {
          clearTimeout(timeout);
          func.apply(this, args);
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
      };
    }

    function resetearPaginacion() {
      estado.ultimoDoc = null;
      estado.primerDoc = null;
      estado.paginaActual = 1;
      estado.modoBuffer = false;
      estado.productosBuffer = [];
      estado.indiceBuffer = 0;
      
      elementos.paginaActual.textContent = estado.paginaActual;
      cargarProductos("reset");
    }

    function actualizarEstadoPaginacion(cantidadDocs) {
      elementos.prev.disabled = estado.paginaActual <= 1;
      elementos.next.disabled = cantidadDocs < CONFIG.PRODUCTOS_POR_PAGINA;
      elementos.paginaActual.textContent = estado.paginaActual;
      // Para paginación normal (sin buffer), no podemos saber el total exacto
      // así que mostramos "?" o un estimado
      elementos.totalPaginas.textContent = cantidadDocs < CONFIG.PRODUCTOS_POR_PAGINA ? estado.paginaActual : "?";
    }

    function actualizarEstadoPaginacionBuffer() {
      const totalPaginas = Math.ceil(estado.productosBuffer.length / CONFIG.PRODUCTOS_POR_PAGINA);
      
      elementos.prev.disabled = estado.paginaActual <= 1;
      elementos.next.disabled = estado.paginaActual >= totalPaginas;
      elementos.paginaActual.textContent = estado.paginaActual;
      elementos.totalPaginas.textContent = totalPaginas;
    }

    async function cargarProductos(direccion = "first") {
      // Manejar modo buffer
      if (estado.modoBuffer && direccion !== "reset" && direccion !== "first") {
        navegarBuffer(direccion);
        return;
      }
      
      // Resetear buffer si es necesario
      if (estado.modoBuffer && (direccion === "reset" || direccion === "first")) {
        estado.modoBuffer = false;
        estado.productosBuffer = [];
        estado.indiceBuffer = 0;
      }
      
      mostrarLoading(true);
      
      try {
        if (direccion === "first" || direccion === "reset") {
          estado.filtrosActivos = obtenerFiltros();
          estado.paginaActual = 1;
          estado.ultimoDoc = null;
          estado.primerDoc = null;
        }

        const q = construirQuery(direccion);
        const snapshot = await getDocs(q);

        if (snapshot.empty) {
          if (direccion === "first" || direccion === "reset") {
            mostrarProductosVacios();
          }
          return;
        }

        estado.primerDoc = snapshot.docs[0];
        estado.ultimoDoc = snapshot.docs[snapshot.docs.length - 1];

        if (direccion === "next") {
          estado.paginaActual++;
        } else if (direccion === "prev") {
          estado.paginaActual--;
        }

        await renderizarProductos(snapshot.docs);
        actualizarEstadoPaginacion(snapshot.docs.length);
        
      } catch (error) {
        console.error("Error cargando productos:", error);
        mostrarError();
        mostrarNotificacion('❌ Error al cargar productos', 'error');
      } finally {
        mostrarLoading(false);
      }
    }

    function navegarBuffer(direccion) {
      if (direccion === "next") {
        const siguienteIndice = estado.indiceBuffer + CONFIG.PRODUCTOS_POR_PAGINA;
        if (siguienteIndice < estado.productosBuffer.length) {
          estado.indiceBuffer = siguienteIndice;
          estado.paginaActual++;
          mostrarPaginaBuffer();
        }
      } else if (direccion === "prev") {
        const anteriorIndice = estado.indiceBuffer - CONFIG.PRODUCTOS_POR_PAGINA;
        if (anteriorIndice >= 0) {
          estado.indiceBuffer = anteriorIndice;
          estado.paginaActual--;
          mostrarPaginaBuffer();
        }
      }
    }

    function limpiarFiltros() {
      elementos.search.value = "";
      elementos.categoria.value = "";
      elementos.marca.value = "";
      elementos.genero.value = "";
      elementos.orden.value = "asc";
      
      resetearPaginacion();
    }

    async function cargarOpcionesFiltros() {
      try {
        const productosRef = collection(db, "productos");
        const snapshot = await getDocs(productosRef);
        
        const opciones = {
          categorias: new Set(),
          marcas: new Set(),
          generos: new Set()
        };
        
        snapshot.docs.forEach(doc => {
          const data = doc.data();
          if (data.categoriaNombre) opciones.categorias.add(data.categoriaNombre);
          if (data.marcaNombre) opciones.marcas.add(data.marcaNombre);
          if (data.genero) opciones.generos.add(data.genero);
        });
        
        const llenarSelect = (select, opciones, placeholder) => {
          const fragment = document.createDocumentFragment();
          
          const defaultOption = document.createElement('option');
          defaultOption.value = '';
          defaultOption.textContent = placeholder;
          fragment.appendChild(defaultOption);
          
          [...opciones].sort().forEach(opcion => {
            const option = document.createElement('option');
            option.value = opcion;
            option.textContent = opcion;
            fragment.appendChild(option);
          });
          
          select.innerHTML = '';
          select.appendChild(fragment);
        };
        
        llenarSelect(elementos.categoria, opciones.categorias, '📦 Todas las categorías');
        llenarSelect(elementos.marca, opciones.marcas, '🏷️ Todas las marcas');
        llenarSelect(elementos.genero, opciones.generos, '👥 Todos los géneros');
        
      } catch (error) {
        console.error("Error cargando opciones de filtros:", error);
      }
    }

    // =================================
    //    SCROLL TO TOP
    // =================================

    function actualizarBotonScrollTop() {
      if (window.scrollY > 300) {
        elementos.scrollToTop.classList.add('visible');
      } else {
        elementos.scrollToTop.classList.remove('visible');
      }
    }

    elementos.scrollToTop.addEventListener('click', () => {
      window.scrollTo({
        top: 0,
        behavior: 'smooth'
      });
    });

    window.addEventListener('scroll', actualizarBotonScrollTop, { passive: true });

    // =================================
    //    MENÚ HAMBURGUESA
    // =================================

    function abrirSidebar() {
      elementos.sidebar.classList.add('active');
      elementos.overlay.classList.add('active');
      document.body.style.overflow = 'hidden';
    }

    function cerrarSidebar() {
      elementos.sidebar.classList.remove('active');
      elementos.overlay.classList.remove('active');
      document.body.style.overflow = '';
    }

    elementos.menuToggle.addEventListener('click', abrirSidebar);
    elementos.closeSidebar.addEventListener('click', cerrarSidebar);
    elementos.overlay.addEventListener('click', cerrarSidebar);

    // Cerrar sidebar al cambiar el tamaño de pantalla a desktop
    window.addEventListener('resize', () => {
      if (window.innerWidth >= 1024) {
        cerrarSidebar();
      }
    });

    // =================================
    //    AÑO DINÁMICO EN FOOTER
    // =================================

    document.getElementById('currentYear').textContent = new Date().getFullYear();

    // =================================
    //    EVENT LISTENERS
    // =================================

    function configurarEventListeners() {
      const manejarBusqueda = debounce(async (e) => {
        const textoBusqueda = e.target.value.toLowerCase().trim();
        
        if (textoBusqueda === '') {
          resetearPaginacion();
          return;
        }
        
        estado.filtrosActivos = obtenerFiltros();
        await realizarBusquedaInteligente(textoBusqueda);
      }, CONFIG.DEBOUNCE_DELAY);
      
      elementos.search.addEventListener("input", manejarBusqueda);
      
      const manejarCambioFiltro = () => {
        resetearPaginacion();
      };
      
      elementos.categoria.addEventListener("change", manejarCambioFiltro);
      elementos.marca.addEventListener("change", manejarCambioFiltro);
      elementos.genero.addEventListener("change", manejarCambioFiltro);
      
      elementos.orden.addEventListener("change", () => {
        if (estado.modoBuffer) {
          const orden = elementos.orden.value;
          estado.productosBuffer.sort((a, b) => {
            const precioA = a.data().precioVenta;
            const precioB = b.data().precioVenta;
            return orden === "asc" ? precioA - precioB : precioB - precioA;
          });
          estado.indiceBuffer = 0;
          estado.paginaActual = 1;
          mostrarPaginaBuffer();
        } else {
          resetearPaginacion();
        }
      });
      
      elementos.clearFilters.addEventListener("click", limpiarFiltros);

      elementos.next.addEventListener("click", () => {
        if (!elementos.next.disabled) {
          cargarProductos("next");
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      });

      elementos.prev.addEventListener("click", () => {
        if (!elementos.prev.disabled && estado.paginaActual > 1) {
          cargarProductos("prev");
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      });
    }

    // =================================
    //    INICIALIZACIÓN
    // =================================

    async function inicializarApp() {
      try {
        mostrarLoading(true);
        
        configurarEventListeners();
        await cargarOpcionesFiltros();
        
        estado.filtrosActivos = obtenerFiltros();
        await cargarProductos("first");
        
      } catch (error) {
        console.error("❌ Error inicializando app:", error);
        mostrarError();
      } finally {
        mostrarLoading(false);
      }
    }

    // Inicializar
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', inicializarApp);
    } else {
      inicializarApp();
    }

    // Manejo de errores globales
    window.addEventListener('error', (e) => {
      console.error('Error global:', e.error);
      mostrarNotificacion('❌ Ocurrió un error inesperado', 'error');
    });

    window.addEventListener('unhandledrejection', (e) => {
      console.error('Promesa rechazada:', e.reason);
      mostrarNotificacion('❌ Error de conexión', 'error');
      e.preventDefault();
    });

    // Exponer funciones necesarias globalmente
    window.abrirWhatsApp = abrirWhatsApp;
    window.cargarProductos = cargarProductos;