const campos_tecnicos_antiguos = [
            "usoPrincipal", "numeroNiveles", "numeroAreas", "numeroTrabajadores",
            "horarioOperacion", "diasLaborales", "cuentaAireAcondicionado",
            "cuentaBombeo", "cuentaElevadores", "cuentaAlumbradoExterior", "cuentaPlantaEmergencia"
        ];
        const campos_generacion_antiguos = [
            "tieneGeneracion", "tipoSistema", "capacidadInstalada", "fechaInstalacion",
            "numeroPaneles", "potenciaPanelW", "numeroInversores", "capacidadInversores",
            "numeroAerogeneradores", "potenciaAerogenerador", "alturaTorre",
            "combustibleCogeneracion", "potenciaElectrica", "potenciaTermica", "tipoMotorTurbina",
            "combustibleEmergencia", "marcaGenerador", "modeloGenerador", "capacidadGenerador",
            "otroTipoSistema", "descripcionOtroSistema", "sistemaEnOperacion", "esquemaOperacion"
        ];

        function valor_numerico(valor) {
            if (valor === undefined || valor === null || String(valor).trim() === "") return null;
            const numero = Number(valor);
            return Number.isFinite(numero) ? numero : null;
        }

        function obtener_trabajadores_totales(datos_generales, edificios_data, datos_tecnicos_legado) {
            let total = 0;
            let hay_dato = false;

            if (Array.isArray(edificios_data)) {
                edificios_data.forEach(ed => {
                    const n = valor_numerico(ed?.numeroTrabajadores);
                    if (n !== null && n >= 0) {
                        total += n;
                        hay_dato = true;
                    }
                });
            }

            if (!hay_dato) {
                const cantidad_edificios = Math.max(0, parseInt(datos_generales.numeroEdificios, 10) || 0);
                for (let i = 1; i <= cantidad_edificios; i++) {
                    const n = valor_numerico(datos_generales[`numeroTrabajadores_${i}`]);
                    if (n !== null && n >= 0) {
                        total += n;
                        hay_dato = true;
                    }
                }
            }

            if (hay_dato) return total;
            return datos_tecnicos_legado?.numeroTrabajadores ?? null;
        }

        function proyectar_resumen() {
            if (!window.AEEHState) return null;
            const datos_generales = window.AEEHState.getModuleFields("datos_generales.html");
            const edificios_data = window.AEEHState.getModuleData("datos_generales.html", "edificiosTecnica");
            const servicios = window.AEEHState.getModuleFields("servicios_electricos.html");
            const datos_tecnicos = window.AEEHState.getModuleFields("informacion_tecnica.html", campos_tecnicos_antiguos);
            const generacion = window.AEEHState.getModuleFields("sistema_generacion.html", campos_generacion_antiguos);
            const total_trabajadores = obtener_trabajadores_totales(datos_generales, edificios_data, datos_tecnicos);
            const consumo_anual = window.AEEHAnnualEnergy.calcularDesdeCampos({
                servicios,
                superficieConstruida: datos_generales.superficieConstruida,
                numeroTrabajadores: total_trabajadores
            });
            const identidades_servicio = window.AEEHState.getModuleData("servicios_electricos.html", "identidadesServicios") || {};
            const censos_por_servicio = window.AEEHState.getModuleData("censo_carga.html", "censosPorServicio") || {};
            const registros = [];
            const cantidad_servicios = Math.max(0, parseInt(servicios.cantidadMedidores, 10) || 0);
            const resultados_anuales = new Map((consumo_anual.servicios || []).map(servicio => [servicio.indice, servicio]));
            const resumen_servicios = Array.from({ length: cantidad_servicios }, (_, indice) => {
                const numero = indice + 1;
                const service_id = String(servicios[`servicioIdentidad_${numero}`] || identidades_servicio.activeByIndex?.[numero] || "");
                return {
                    indice: numero,
                    serviceId: service_id,
                    numeroCfe: String(servicios[`servicio_${numero}`] || "").trim(),
                    consumoAnual: resultados_anuales.get(numero) || null,
                    censo: service_id ? censos_por_servicio.services?.[service_id] || null : null
                };
            });

            for (let servicio = 1; servicio <= cantidad_servicios; servicio++) {
                const cantidad_periodos = Math.max(0, parseInt(servicios[`numeroFacturaciones_${servicio}`], 10) || 0);
                for (let periodo = 1; periodo <= cantidad_periodos; periodo++) {
                    const consumo = valor_numerico(servicios[`consumo_${servicio}_${periodo}`]);
                    const importe = valor_numerico(servicios[`factura_${servicio}_${periodo}`]);
                    if (consumo === null && importe === null) continue;
                    registros.push({ servicio, periodo, consumo, importe });
                }
            }

            const importes = registros.filter(registro => registro.importe !== null);
            const demandas = Array.from({ length: cantidad_servicios }, (_, indice) =>
                valor_numerico(servicios[`demandaMaxima_${indice + 1}`]))
                .filter(valor => valor !== null);
            let capacidad = "";
            if (generacion.tieneGeneracion === "no") {
                capacidad = "No aplica (sin generación declarada)";
            } else if (generacion.tieneGeneracion === "si") {
                if (generacion.tipoSistema === "emergencia") {
                    capacidad = generacion.capacidadGenerador || generacion.capacidadInstalada || "";
                } else if (generacion.tipoSistema === "cogeneracion") {
                    capacidad = generacion.potenciaElectrica || generacion.capacidadInstalada || "";
                } else if (generacion.tipoSistema === "eolico" && generacion.numeroAerogeneradores && generacion.potenciaAerogenerador) {
                    capacidad = `${generacion.numeroAerogeneradores} aerogeneradores · ${generacion.potenciaAerogenerador} kW por unidad`;
                } else {
                    capacidad = generacion.capacidadInstalada || "";
                }
            }

            return {
                datosGenerales: datos_generales,
                consumoAnual: consumo_anual,
                cantidadServicios: cantidad_servicios,
                resumenServicios: resumen_servicios,
                censoConsolidable: resumen_servicios.length <= 1,
                registros,
                importes,
                sumaImportes: importes.reduce((total, registro) => total + registro.importe, 0),
                demandaMaxima: demandas.length ? Math.max(...demandas) : null,
                capacidad
            };
        }

        function formatear_numero(valor) {
            return new Intl.NumberFormat("es-MX", { maximumFractionDigits: 2 }).format(valor);
        }

        function renderizar_indicadores_por_servicio(servicios) {
            const contenedor = document.getElementById("resumenIndicadoresServicio");
            if (!contenedor) return;
            contenedor.replaceChildren();
            servicios.forEach(servicio => {
                const annual = servicio.consumoAnual;
                const titulo = servicio.numeroCfe
                    ? `Servicio ${servicio.indice} · ${servicio.numeroCfe}`
                    : `Servicio ${servicio.indice} · Número CFE pendiente`;
                const tarjeta = document.createElement("article");
                tarjeta.className = "card";
                const heading = document.createElement("h4");
                heading.textContent = titulo;
                tarjeta.appendChild(heading);
                const anual = document.createElement("p");
                anual.textContent = annual?.disponible
                    ? `Consumo anual validado: ${formatear_numero(annual.consumoAnual)} kWh/año (${window.AEEHAnnualEnergy.formatearFecha(annual.inicio)} a ${window.AEEHAnnualEnergy.formatearFecha(annual.fin)}).`
                    : `Consumo anual no disponible: ${annual?.razon || "no se pudo validar una ventana anual para este servicio."}`;
                tarjeta.appendChild(anual);
                const intensidad = document.createElement("p");
                intensidad.textContent = annual?.disponible
                    ? annual.porMetroCuadrado === null
                        ? `Consumo por superficie no disponible: ${annual.razonMetroCuadrado}`
                        : `Consumo por superficie: ${formatear_numero(annual.porMetroCuadrado)} kWh/m²·año.`
                    : "Consumo por superficie no disponible porque el consumo anual del servicio no está validado.";
                tarjeta.appendChild(intensidad);
                contenedor.appendChild(tarjeta);
            });
            if (!servicios.length) {
                const empty = document.createElement("p");
                empty.textContent = "No hay servicios eléctricos registrados.";
                contenedor.appendChild(empty);
            }
        }

        function renderizar_censos_por_servicio(servicios) {
            const contenedor = document.getElementById("resumenCensoServicios");
            const consolidacion = document.getElementById("resumenCensoConsolidacion");
            const lines = [];
            if (!contenedor) return lines;
            contenedor.replaceChildren();
            servicios.forEach(servicio => {
                const titulo = servicio.numeroCfe
                    ? `Servicio ${servicio.indice} · ${servicio.numeroCfe}`
                    : `Servicio ${servicio.indice} · Número CFE pendiente`;
                const census = servicio.censo;
                const summary = census?.summary || { records: 0, incomplete: 0, power: 0, annual: 0 };
                let text = census
                    ? `${Number(summary.records) || 0} registros completos; ${Number(summary.incomplete) || 0} incompletos; ${formatear_numero(Number(summary.power) || 0)} W; ${formatear_numero(Number(summary.annual) || 0)} kWh/año estimados.`
                    : "Sin Censo asociado a este servicio.";
                if (census?.importProvenance?.duplicateDecision?.outcome === "confirmed-copy") {
                    text += " Copia de una importación similar confirmada por el usuario; la coincidencia no demuestra que los equipos sean independientes.";
                }
                const card = document.createElement("article");
                card.className = "card";
                const heading = document.createElement("h4");
                heading.textContent = titulo;
                const detail = document.createElement("p");
                detail.textContent = text;
                card.append(heading, detail);
                contenedor.appendChild(card);
                lines.push(`${titulo}: ${text}`);
            });
            if (!servicios.length) {
                const empty = document.createElement("p");
                empty.textContent = "No hay servicios eléctricos registrados.";
                contenedor.appendChild(empty);
                lines.push("Sin servicios eléctricos registrados.");
            }
            const note = servicios.length > 1
                ? "No se presenta un total general del Censo: no se ha declarado si los inventarios de los servicios son independientes o compartidos."
                : "El inventario corresponde a un único servicio eléctrico.";
            if (consolidacion) consolidacion.textContent = note;
            return lines;
        }

        function actualizar_foto_fachada() {
            const registro = window.AEEHState?.getModuleData("geolocalizacion.html", "fachadaPrincipal");
            const id = registro?.representativePhotoId;
            const fotografia = id ? registro?.photos?.[id] : null;
            const imagen = document.getElementById("imagenResumenFachada");
            const figura = document.getElementById("resumenFachada");
            const sin_foto = document.getElementById("resumenFachadaSinFoto");

            if (!fotografia || fotografia.id !== id ||
                typeof fotografia.dataUrl !== "string" ||
                !fotografia.dataUrl.startsWith("data:image/jpeg;base64,")) {
                imagen.removeAttribute("src");
                figura.hidden = true;
                sin_foto.hidden = false;
                return;
            }

            imagen.src = fotografia.dataUrl;
            figura.hidden = false;
            sin_foto.hidden = true;
        }

        function actualizar_resumen_inmueble() {
            const resumen = proyectar_resumen();
            if (!resumen) return;
            renderizar_indicadores_por_servicio(resumen.resumenServicios);
            const detalle_censo_servicios = renderizar_censos_por_servicio(resumen.resumenServicios);
            actualizar_foto_fachada();
            const sin_dato = "Sin información capturada";
            const poner_valor = (id, valor) => {
                const campo = document.getElementById(id);
                if (campo) campo.value = valor || sin_dato;
            };
            const poner_texto = (id, valor) => {
                const elemento = document.getElementById(id);
                if (elemento) elemento.textContent = valor || sin_dato;
            };

            poner_valor("resumenDependencia", resumen.datosGenerales.dependencia);
            poner_valor("resumenMunicipio", resumen.datosGenerales.municipioDatosGenerales);
            poner_valor("resumenEdificios", resumen.datosGenerales.numeroEdificios);
            poner_valor("resumenDireccion", resumen.datosGenerales.direccionDependencia);
            poner_valor("resumenCodigoPostal", resumen.datosGenerales.codigoPostal);
            poner_texto("resumenConsumo", resumen.consumoAnual.disponible
                ? `${formatear_numero(resumen.consumoAnual.consumoAnual)} kWh/año`
                : "No disponible");
            poner_texto("resumenConsumoM2", resumen.consumoAnual.porMetroCuadrado === null
                ? "No disponible"
                : `${formatear_numero(resumen.consumoAnual.porMetroCuadrado)} kWh/m²·año`);
            poner_texto("resumenConsumoTrabajador", resumen.consumoAnual.porTrabajador === null
                ? "No disponible"
                : `${formatear_numero(resumen.consumoAnual.porTrabajador)} kWh/persona·año`);
            poner_texto("resumenEstadoConsumoAnual", [
                resumen.consumoAnual.razon,
                resumen.consumoAnual.disponible && resumen.consumoAnual.porMetroCuadrado === null
                    ? resumen.consumoAnual.razonMetroCuadrado
                    : "",
                resumen.consumoAnual.disponible && resumen.consumoAnual.porTrabajador === null
                    ? resumen.consumoAnual.razonTrabajador
                    : ""
            ].filter(Boolean).join(" "));
            poner_texto("resumenImporte", resumen.importes.length
                ? `$${formatear_numero(resumen.sumaImportes)} (suma capturada; periodo sin identificar)`
                : sin_dato);
            poner_texto("resumenDemanda", resumen.demandaMaxima === null ? sin_dato : `${formatear_numero(resumen.demandaMaxima)} kW`);
            poner_texto("resumenGeneracion", resumen.capacidad
                ? resumen.capacidad.startsWith("No aplica") || resumen.capacidad.includes("kW") ? resumen.capacidad : `${resumen.capacidad} kW`
                : sin_dato);
            poner_valor("resumenEstado", "Captura local de sesión; no validada en servidor");
            const modulos = ["datos_generales.html", "sistema_generacion.html", "servicios_electricos.html", "evaluacion_sitio.html", "censo_carga.html"];
            poner_valor("resumenModulos", `${modulos.filter(modulo => window.AEEHState.hasModuleState(modulo)).length} de ${modulos.length} con estado local guardado`);
            poner_valor("resumenPeriodo", resumen.consumoAnual.disponible
                ? `${window.AEEHAnnualEnergy.formatearFecha(resumen.consumoAnual.inicio)} – ${window.AEEHAnnualEnergy.formatearFecha(resumen.consumoAnual.fin)}`
                : `No disponible: ${resumen.consumoAnual.razon}`);
            const nota_censo = resumen.censoConsolidable
                ? "El detalle corresponde a un solo servicio; no se mezclaron registros de otros servicios."
                : "Desglose individual por servicio. No se calcula un total general porque no está confirmada la independencia física de los inventarios.";
            poner_valor("resumenCenso", [...detalle_censo_servicios, nota_censo].join("\n"));
        }

        async function descargar_expediente() {
            if (!window.jspdf?.jsPDF) return;
            const resumen = proyectar_resumen();
            const { jsPDF } = window.jspdf;
            const doc = new jsPDF("landscape", "mm", "a4");
            const value = id => document.getElementById(id)?.value || "Sin información capturada";
            const text = id => document.getElementById(id)?.textContent.trim() || "Sin información capturada";
            const obs = document.getElementById("observacionesExpediente")?.value.trim() || "Sin observaciones capturadas.";
            doc.setDrawColor(105, 27, 49);
            doc.rect(8, 8, 281, 194);
            doc.setTextColor(105, 27, 49);
            doc.setFont("helvetica", "bold");
            doc.setFontSize(16);
            doc.text("PLATAFORMA ESTATAL DE EFICIENCIA ENERGÉTICA", 148, 18, { align: "center" });
            doc.setFontSize(12);
            doc.text("RESUMEN DEL INMUEBLE", 148, 26, { align: "center" });

            function seccion(y, titulo) {
                doc.setFillColor(105, 27, 49);
                doc.rect(12, y, 265, 8, "F");
                doc.setTextColor(255);
                doc.setFont("helvetica", "bold");
                doc.setFontSize(9);
                doc.text(titulo, 15, y + 5);
                doc.setTextColor(0);
            }

            function filas(rows, start_y) {
                rows.forEach((row, index) => {
                    const y = start_y + index * 6;
                    doc.setFont("helvetica", "bold");
                    doc.text(`${row[0]}:`, 16, y);
                    doc.setFont("helvetica", "normal");
                    doc.text(doc.splitTextToSize(String(row[1]), 210), 70, y);
                });
            }

            seccion(32, "I. INFORMACIÓN GENERAL");
            filas([
                ["Dependencia / Inmueble", value("resumenDependencia")],
                ["Municipio", value("resumenMunicipio")],
                ["Número de edificios", value("resumenEdificios")],
                ["Dirección", value("resumenDireccion")],
                ["Código postal", value("resumenCodigoPostal")]
            ], 42);
            seccion(73, "II. INDICADORES Y DATOS ENERGÉTICOS");
            filas([
                ["Consumo anual validado", text("resumenConsumo")],
                ["Consumo por superficie", text("resumenConsumoM2")],
                ["Consumo por trabajador", text("resumenConsumoTrabajador")],
                ["Ventana anual", value("resumenPeriodo")],
                ["Validación anual", text("resumenEstadoConsumoAnual")],
                ["Importes", text("resumenImporte")],
                ["Demanda máxima", text("resumenDemanda")],
                ["Generación", text("resumenGeneracion")]
            ], 82);
            seccion(134, "III. ESTADO Y PENDIENTES");
            filas([
                ["Estado", value("resumenEstado")],
                ["Módulos", value("resumenModulos")],
                ["Censo de Carga", resumen?.cantidadServicios > 1
                    ? "Desglose individual por servicio en página 2. No se consolidan inventarios sin una confirmación de independencia."
                    : value("resumenCenso")]
            ], 144);
            seccion(165, "IV. OBSERVACIONES");
            doc.setFont("helvetica", "normal");
            doc.setFontSize(9);
            doc.text(doc.splitTextToSize(obs, 245), 18, 179);
            doc.setFontSize(8);
            doc.setTextColor(90);
            doc.text(`Generado ${new Date().toLocaleDateString("es-MX")} desde el estado local de esta sesión.`, 148, 198, { align: "center" });

            doc.addPage("a4", "landscape");
            doc.setDrawColor(105, 27, 49);
            doc.rect(8, 8, 281, 194);
            doc.setTextColor(105, 27, 49);
            doc.setFont("helvetica", "bold");
            doc.setFontSize(13);
            doc.text("DETALLE INDIVIDUAL POR SERVICIO ELÉCTRICO", 148, 19, { align: "center" });
            doc.setTextColor(0);
            let y = 30;
            const agregar_detalle = (titulo, contenido) => {
                const title_lines = doc.splitTextToSize(String(titulo), 260);
                const content_lines = doc.splitTextToSize(String(contenido), 260);
                const needed = (title_lines.length + content_lines.length) * 4.5 + 7;
                if (y + needed > 194) {
                    doc.addPage("a4", "landscape");
                    doc.setDrawColor(105, 27, 49);
                    doc.rect(8, 8, 281, 194);
                    doc.setTextColor(105, 27, 49);
                    doc.setFont("helvetica", "bold");
                    doc.setFontSize(12);
                    doc.text("DETALLE INDIVIDUAL POR SERVICIO ELÉCTRICO (continuación)", 148, 19, { align: "center" });
                    doc.setTextColor(0);
                    y = 30;
                }
                doc.setFont("helvetica", "bold");
                doc.setFontSize(10);
                doc.text(title_lines, 15, y);
                y += title_lines.length * 4.5 + 1;
                doc.setFont("helvetica", "normal");
                doc.setFontSize(9);
                doc.text(content_lines, 15, y);
                y += content_lines.length * 4.5 + 6;
            };
            (resumen?.resumenServicios || []).forEach(servicio => {
                const nombre_servicio = servicio.numeroCfe
                    ? `Servicio ${servicio.indice} · ${servicio.numeroCfe}`
                    : `Servicio ${servicio.indice} · Número CFE pendiente`;
                const anual = servicio.consumoAnual;
                const detalle_anual = anual?.disponible
                    ? `Consumo anual validado: ${formatear_numero(anual.consumoAnual)} kWh/año, del ${window.AEEHAnnualEnergy.formatearFecha(anual.inicio)} al ${window.AEEHAnnualEnergy.formatearFecha(anual.fin)}. Consumo por superficie: ${anual.porMetroCuadrado === null ? anual.razonMetroCuadrado : `${formatear_numero(anual.porMetroCuadrado)} kWh/m²·año`}.`
                    : `Consumo anual y consumo por superficie no disponibles: ${anual?.razon || "no se pudo validar una ventana anual para este servicio."}`;
                agregar_detalle(nombre_servicio, detalle_anual);
                const census = servicio.censo;
                const summary = census?.summary || { records: 0, incomplete: 0, power: 0, annual: 0 };
                const detalle_censo = census
                    ? `${Number(summary.records) || 0} registros completos; ${Number(summary.incomplete) || 0} incompletos; ${formatear_numero(Number(summary.power) || 0)} W; ${formatear_numero(Number(summary.annual) || 0)} kWh/año estimados.`
                    : "Sin Censo asociado a este servicio.";
                agregar_detalle(`Censo de Carga — ${nombre_servicio}`, detalle_censo);
            });
            if ((resumen?.cantidadServicios || 0) > 1) {
                agregar_detalle("Consolidación del Censo", "No se presentan sumas generales de registros, potencia o consumo estimado: no se ha confirmado que los inventarios de los distintos servicios sean físicamente independientes.");
            }
            doc.save("Expediente_Ejecutivo.pdf");
        }

        function cerrar_sesion() {
            if (window.AEEHUI?.confirmLogout) {
                window.AEEHUI.confirmLogout("../index.html");
                return;
            }
            if (confirm("¿Desea cerrar la sesión?")) {
                window.AEEHSecurity.endLocalSession();
                window.location.href = "../index.html";
            }
        }

        document.addEventListener("DOMContentLoaded", () => {
            const nombre_usuario = window.AEEHSecurity?.getCurrentIdentity()?.displayName || "";
            const elemento_usuario = document.getElementById("nombreUsuario");
            if (nombre_usuario && elemento_usuario) {
                elemento_usuario.textContent = nombre_usuario;
            }
            actualizar_resumen_inmueble();
        });

        window.addEventListener("pageshow", event => {
            if (event.persisted) actualizar_resumen_inmueble();
        });