let grafica_consumo = null;
        let grafica_pastel = null;
        let grafica_comparativo = null;

        const colores_institucionales = { guinda: "#691b31", dorado: "#bc955b", vino: "#a02142", gris: "#6f7271" };
        const meses_etiquetas = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
        const serie_referencia_linea_base = [9800, 10120, 9950, 10230, 10010, 10400, 10600, 10850, 10500, 10300, 10180, 9980];
        const serie_referencia_actual = [8900, 9100, 8850, 9200, 8950, 9350, 9500, 9650, 9400, 9250, 9050, 8800];

        function valor_numerico(valor) {
            if (valor === undefined || valor === null || String(valor).trim() === "") return null;
            const numero = Number(valor);
            return Number.isFinite(numero) ? numero : null;
        }

        function formatear_numero(valor, decimales = 0) {
            return new Intl.NumberFormat("es-MX", { maximumFractionDigits: decimales }).format(valor);
        }

        function obtener_datos_reales() {
            const datos_generales = window.AEEHState?.getModuleFields("datos_generales.html") || {};
            const servicios = window.AEEHState?.getModuleFields("servicios_electricos.html") || {};
            const cantidad_servicios = Math.max(0, parseInt(servicios.cantidadMedidores, 10) || 0);
            const consumos = [], importes = [], demandas = [];
            let tarifa = "";

            for (let servicio = 1; servicio <= cantidad_servicios; servicio++) {
                const demanda = valor_numerico(servicios[`demandaMaxima_${servicio}`]);
                if (demanda !== null) demandas.push(demanda);
                if (!tarifa && servicios[`tarifa_${servicio}`]) tarifa = String(servicios[`tarifa_${servicio}`]).trim();
                const periodos = Math.max(0, parseInt(servicios[`numeroFacturaciones_${servicio}`], 10) || 0);
                for (let periodo = 1; periodo <= periodos; periodo++) {
                    const consumo = valor_numerico(servicios[`consumo_${servicio}_${periodo}`]);
                    const importe = valor_numerico(servicios[`factura_${servicio}_${periodo}`]);
                    if (consumo !== null) consumos.push(consumo);
                    if (importe !== null) importes.push(importe);
                }
            }

            const consumo_anual = window.AEEHAnnualEnergy?.calcularDesdeCampos
                ? window.AEEHAnnualEnergy.calcularDesdeCampos({ servicios, superficieConstruida: datos_generales.superficieConstruida })
                : null;

            return {
                dependencia: datos_generales.dependencia || "Sin información capturada",
                municipio: datos_generales.municipioDatosGenerales || "Sin información capturada",
                edificios: datos_generales.numeroEdificios ? `${datos_generales.numeroEdificios} edificio(s)` : "Sin información capturada",
                estado: window.AEEHState?.hasModuleState("datos_generales.html") ? "Captura local guardada" : "Sin captura",
                cantidad_servicios,
                demanda_maxima: demandas.length ? Math.max(...demandas) : null,
                consumo_promedio: consumos.length ? consumos.reduce((a, b) => a + b, 0) / consumos.length : null,
                costo_promedio: importes.length ? importes.reduce((a, b) => a + b, 0) / importes.length : null,
                consumo_anual: consumo_anual?.disponible ? consumo_anual.consumoAnual : null,
                tarifa: tarifa || "Sin tarifa",
                serie_consumos: consumos.length >= 12 ? consumos.slice(0, 12) : serie_referencia_linea_base
            };
        }

        function poblar_estadisticos() {
            const datos = obtener_datos_reales();
            const poner_texto = (id, texto) => { const el = document.getElementById(id); if (el) el.textContent = texto; };
            poner_texto("estDependencia", datos.dependencia);
            poner_texto("estMunicipio", datos.municipio);
            poner_texto("estInmueble", datos.edificios);
            poner_texto("estEstado", datos.estado);
            poner_texto("estDemanda", datos.demanda_maxima !== null ? `${formatear_numero(datos.demanda_maxima, 2)} kW` : "87 kW");
            poner_texto("estConsumoProm", datos.consumo_promedio !== null ? formatear_numero(datos.consumo_promedio, 0) : "10,420");
            poner_texto("estCostoProm", datos.costo_promedio !== null ? `$${formatear_numero(datos.costo_promedio, 0)}` : "$37,600");
            poner_texto("estConsumoAnual", datos.consumo_anual !== null ? formatear_numero(datos.consumo_anual, 0) : "125,000");
            poner_texto("estTarifa", datos.tarifa);
            poner_texto("estServicios", String(datos.cantidad_servicios));
            return datos;
        }

        function mostrar_vista(nombre, elemento) {
            document.querySelectorAll(".menu-item").forEach(x => x.classList.remove("activo"));
            if (elemento) elemento.classList.add("activo");
            const plantilla = document.getElementById("vista-" + nombre);
            if (!plantilla) return;
            document.getElementById("contenedor-vistas").innerHTML = plantilla.innerHTML;
            if (nombre === "estadisticos") { const datos = poblar_estadisticos(); cargar_graficas(datos.serie_consumos); }
            if (nombre === "comparativo") cargar_grafica_comparativo();
            if (nombre === "buzon") {
                const target = document.getElementById("seguimientoBuzonContenedor");
                if (target && window.AEEHBuzon?.mountBuzonUI) window.AEEHBuzon.mountBuzonUI(target, { onRender: actualizar_badge_buzon_seguimiento });
            }
            if (nombre === "reportes") {
                const target = document.getElementById("seguimientoReportesContenedor");
                if (target && window.AEEHReports?.mountReportsPanel) window.AEEHReports.mountReportsPanel(target);
            }
            if (nombre === "recursos") conectar_botones_recursos();
        }

        function actualizar_badge_buzon_seguimiento() {
            const badge = document.getElementById("seguimientoBuzonBadge");
            if (!badge || !window.AEEHBuzon?.getStats) return;
            const no_leidos = Number(window.AEEHBuzon.getStats().noLeidos) || 0;
            badge.textContent = String(no_leidos);
            badge.style.display = no_leidos > 0 ? "inline-flex" : "none";
        }

        function conectar_botones_recursos() {
            document.querySelectorAll("[data-recurso-btn]").forEach(btn => {
                const tipo = btn.dataset.recursoBtn;
                btn.onclick = () => {
                    if (tipo === "manual") document.querySelector("[data-aeeh-header-access='manual']")?.click();
                    else if (tipo === "plan") {
                        const link = document.createElement("a");
                        link.href = "../assets/formatos/Censo de Carga.xlsx";
                        link.download = "Censo de Carga.xlsx";
                        document.body.appendChild(link);
                        link.click();
                        link.remove();
                    } else if (tipo === "capacitacion") {
                        const item = document.querySelector("[onclick*=\"mostrar_vista('avances'\"]");
                        if (item) mostrar_vista("avances", item);
                    } else if (tipo === "normatividad") {
                        const item = document.querySelector("[onclick*=\"mostrar_vista('reportes'\"]");
                        if (item) mostrar_vista("reportes", item);
                    }
                };
            });
        }

        function cargar_graficas(serie_consumos) {
            if (grafica_consumo) grafica_consumo.destroy();
            if (grafica_pastel) grafica_pastel.destroy();
            const c1 = document.getElementById("graficaConsumo"), c2 = document.getElementById("graficaPastel");
            if (!c1 || !c2) return;
            grafica_consumo = new Chart(c1, {
                type: "line",
                data: {
                    labels: meses_etiquetas,
                    datasets: [{ label: "Consumo (kWh)", data: serie_consumos || serie_referencia_linea_base, borderColor: colores_institucionales.guinda, backgroundColor: "rgba(105, 27, 49, 0.08)", pointBackgroundColor: colores_institucionales.dorado, pointBorderColor: colores_institucionales.guinda, borderWidth: 2, fill: true, tension: 0.25 }]
                },
                options: { responsive: true, maintainAspectRatio: true, plugins: { legend: { position: "top" } }, scales: { x: { grid: { display: false } }, y: { beginAtZero: false, title: { display: true, text: "kWh" } } } }
            });
            grafica_pastel = new Chart(c2, {
                type: "doughnut",
                data: { labels: ["Iluminación", "Climatización", "Equipos", "Otros"], datasets: [{ data: [32, 28, 24, 16], backgroundColor: [colores_institucionales.guinda, colores_institucionales.dorado, colores_institucionales.vino, colores_institucionales.gris], borderColor: "#ffffff", borderWidth: 2 }] },
                options: { responsive: true, maintainAspectRatio: true, aspectRatio: 1, plugins: { legend: { position: "bottom" } } }
            });
        }

        function cargar_grafica_comparativo() {
            if (grafica_comparativo) grafica_comparativo.destroy();
            const canvas = document.getElementById("graficaComparativo");
            if (!canvas) return;
            const datos = obtener_datos_reales();
            grafica_comparativo = new Chart(canvas, {
                type: "bar",
                data: {
                    labels: meses_etiquetas,
                    datasets: [
                        { label: "Línea Base", data: datos.serie_consumos, backgroundColor: colores_institucionales.guinda, borderRadius: 4, borderSkipped: false },
                        { label: "Actual (referencia)", data: serie_referencia_actual, backgroundColor: colores_institucionales.dorado, borderRadius: 4, borderSkipped: false }
                    ]
                },
                options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: "top" }, tooltip: { callbacks: { label: c => `${c.dataset.label}: ${formatear_numero(c.raw, 0)} kWh` } } }, scales: { x: { grid: { display: false } }, y: { beginAtZero: true, title: { display: true, text: "Consumo (kWh)" } } } }
            });
            canvas.style.minHeight = "320px";
        }

        function cerrar_sesion() {
            if (window.AEEHUI?.confirmLogout) { window.AEEHUI.confirmLogout("../index.html"); return; }
            if (confirm("¿Desea cerrar la sesión?")) { window.AEEHSecurity.endLocalSession(); window.location.href = "../index.html"; }
        }

        document.addEventListener("DOMContentLoaded", () => {
            const nombre_usuario = window.AEEHSecurity?.getCurrentIdentity()?.displayName || "";
            const elemento_usuario = document.getElementById("nombreUsuario");
            if (nombre_usuario && elemento_usuario) elemento_usuario.textContent = nombre_usuario;
            const vista_inicial = document.querySelector(".menu-item");
            if (vista_inicial) mostrar_vista("estadisticos", vista_inicial);
            actualizar_badge_buzon_seguimiento();
            window.addEventListener("aeeh:buzon-updated", actualizar_badge_buzon_seguimiento);
        });