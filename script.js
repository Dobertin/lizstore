// 🔥 Configuración Firebase
    import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
    import { getFirestore } 
      from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
    import { cargarCatalogo, filtrarProductos, llenarFiltro } from "./catalogo.js";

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
      catalogo: [],
      resultados: [],
      paginaActual: 1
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

    function obtenerFiltros() {
      return {
        search: elementos.search.value.toLowerCase().trim(),
        categoria: elementos.categoria.value,
        marca: elementos.marca.value,
        genero: elementos.genero.value,
        orden: elementos.orden.value || "asc"
      };
    }

    async function cargarProductos() {
      mostrarLoading(true);
      try {
        estado.catalogo = await cargarCatalogo(db);
        mostrarLoading(false);
        llenarFiltro(elementos.categoria, estado.catalogo, "categoriaNombre", '📦 Todas las categorías');
        llenarFiltro(elementos.marca, estado.catalogo, "marcaNombre", '🏷️ Todas las marcas');
        llenarFiltro(elementos.genero, estado.catalogo, "genero", '👥 Todos los géneros');
        aplicarFiltros();
      } catch (error) {
        console.error("Error cargando productos:", error);
        mostrarLoading(false);
        mostrarError();
      }
    }

    function aplicarFiltros() {
      const filtros = obtenerFiltros();
      // Al buscar por texto también aparecen los productos agotados
      estado.resultados = filtrarProductos(estado.catalogo, { ...filtros, soloConStock: !filtros.search });
      estado.paginaActual = 1;
      mostrarPagina();
    }

    function mostrarPagina() {
      const inicio = (estado.paginaActual - 1) * CONFIG.PRODUCTOS_POR_PAGINA;
      const pagina = estado.resultados.slice(inicio, inicio + CONFIG.PRODUCTOS_POR_PAGINA);
      const totalPaginas = Math.max(1, Math.ceil(estado.resultados.length / CONFIG.PRODUCTOS_POR_PAGINA));

      elementos.productos.replaceChildren(...pagina.map(crearTarjetaProducto));
      elementos.productos.classList.toggle("hidden", pagina.length === 0);
      elementos.noProductos.classList.toggle("hidden", pagina.length > 0);

      elementos.prev.disabled = estado.paginaActual <= 1;
      elementos.next.disabled = estado.paginaActual >= totalPaginas;
      elementos.paginaActual.textContent = estado.paginaActual;
      elementos.totalPaginas.textContent = totalPaginas;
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

    // =================================
    //    FUNCIONES DE UTILIDAD
    // =================================

    function mostrarLoading(mostrar) {
      elementos.loading.classList.toggle("hidden", !mostrar);
      elementos.productos.classList.toggle("hidden", mostrar);
      elementos.noProductos.classList.add("hidden");
    }

    function mostrarError() {
      elementos.productos.innerHTML = `
        <div class="col-span-full text-center py-12">
          <div class="text-6xl mb-4">⚠️</div>
          <h3 class="text-xl font-semibold text-red-600 mb-2">Error al cargar productos</h3>
          <p class="text-gray-500">Por favor, intenta de nuevo más tarde</p>
          <button onclick="window.cargarProductos()" class="mt-4 px-4 py-2 bg-pink-500 text-white rounded-lg hover:bg-pink-600 transition-colors">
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

    function limpiarFiltros() {
      elementos.search.value = "";
      elementos.categoria.value = "";
      elementos.marca.value = "";
      elementos.genero.value = "";
      elementos.orden.value = "asc";
      
      aplicarFiltros();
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
      elementos.search.addEventListener("input", debounce(() => {
        aplicarFiltros();
        if (elementos.search.value.trim() && estado.resultados.length > 0) {
          mostrarNotificacion(`🎉 ${estado.resultados.length} productos encontrados`, 'success');
        }
      }, CONFIG.DEBOUNCE_DELAY));

      [elementos.categoria, elementos.marca, elementos.genero, elementos.orden]
        .forEach(select => select.addEventListener("change", aplicarFiltros));

      elementos.clearFilters.addEventListener("click", limpiarFiltros);

      elementos.next.addEventListener("click", () => {
        if (!elementos.next.disabled) {
          estado.paginaActual++;
          mostrarPagina();
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      });

      elementos.prev.addEventListener("click", () => {
        if (!elementos.prev.disabled && estado.paginaActual > 1) {
          estado.paginaActual--;
          mostrarPagina();
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      });
    }

    // =================================
    //    INICIALIZACIÓN
    // =================================

    function inicializarApp() {
      configurarEventListeners();
      cargarProductos();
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