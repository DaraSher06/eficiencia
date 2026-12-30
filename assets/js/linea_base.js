const LINEA_BASE_MODULE = "linea_base.html";
const SERVICIOS_MODULE = "servicios_electricos.html";
const CENSO_MODULE = "censo_carga.html";
const GENERACION_MODULE = "sistema_generacion.html";
const MODULOS_EXPEDIENTE = [
    "perfil_usuario.html",
    "datos_generales.html",
    "geolocalizacion.html",
    "sistema_generacion.html",
    "servicios_electricos.html",
    "evaluacion_sitio.html",
    "censo_carga.html",
    "linea_base.html"
];

let grafica_consumo = null;
let grafica_facturacion = null;
let grafica_censo_categorias = null;
let servicio_seleccionado_id = "";

function valor_numerico(valor) {
    if (valor === undefined || valor === null || String(valor).trim() === "") return null;
    const numero = Number(valor);
    return Number.isFinite(numero) ? numero : null;
}

function formatear_numero(valor, decimales = 2) {
    return new Intl.NumberFormat("es-MX", { maximumFractionDigits: decimales }).format(valor);
}

function obtener_servicios_con_identidad() {
    const servicios = window.AEEHState?.getModuleFields(SERVICIOS_MODULE) || {};
    const identidades = window.AEEHState?.getModuleData(SERVICIOS_MODULE, "identidadesServicios") || {};
    const cantidad_servicios = Math.max(0, parseInt(servicios.cantidadMedidores, 10) || 0);
    return Array.from({ length: cantidad_servicios }, (_, indice) => {
        const numero = indice + 1;
        const service_id = String(servicios[`servicioIdentidad_${numero}`] || identidades.activeByIndex?.[numero] || "");
        const numero_cfe = String(servicios[`servicio_${numero}`] || "").trim();
        return {
            indice: numero,
            serviceId: service_id,
            numeroCfe: numero_cfe,
            etiqueta: numero_cfe ? `Servicio ${numero} · ${numero_cfe}` : `Servicio ${numero} · Número CFE pendiente`
        };
    });
}

function proyectar_linea_base() {
    if (!window.AEEHState) return null;
    const datos_generales = window.AEEHState.getModuleFields("datos_generales.html");
    const servicios = window.AEEHState.getModuleFields(SERVICIOS_MODULE);
    const generacion = window.AEEHState.getModuleFields(GENERACION_MODULE);
    const censos_por_servicio = window.AEEHState.getModuleData(CENSO_MODULE, "censosPorServicio") || {};
    const asociacion = window.AEEHState.getModuleData(SERVICIOS_MODULE, "asociacionGeneracion") || {};
    const servicios_identificados = obtener_servicios_con_identidad();
    const registros = [];
    const cantidad_servicios = servicios_identificados.length;

    for (let servicio = 1; servicio <= cantidad_servicios; servicio++) {
        const info_servicio = servicios_identificados[servicio - 1];
        const cantidad_periodos = Math.max(0, parseInt(servicios[`numeroFacturaciones_${servicio}`], 10) || 0);
        for (let periodo = 1; periodo <= cantidad_periodos; periodo++) {
            const consumo = valor_numerico(servicios[`consumo_${servicio}_${periodo}`]);
            const importe = valor_numerico(servicios[`factura_${servicio}_${periodo}`]);
            const fecha_inicio = String(servicios[`fechaInicio_${servicio}_${periodo}`] || "").trim();
            const fecha_fin = String(servicios[`fechaFin_${servicio}_${periodo}`] || "").trim();
            const periodo_historico = String(servicios[`periodoHistorico_${servicio}_${periodo}`] ?? servicios[`nombrePeriodo_${servicio}_${periodo}`] ?? "").trim();
            registros.push({
                servicio,
                serviceId: info_servicio?.serviceId || "",
                periodo,
                consumo,
                importe,
                fechaInicio: fecha_inicio,
                fechaFin: fecha_fin,
                periodoHistorico: periodo_historico
            });
        }
    }

    const consumo_anual = window.AEEHAnnualEnergy.calcularDesdeCampos({
        servicios,
        superficieConstruida: datos_generales.superficieConstruida
    });
    const importes = registros.filter(registro => registro.importe !== null);
    const demandas = Array.from({ length: cantidad_servicios }, (_, indice) =>
        valor_numerico(servicios[`demandaMaxima_${indice + 1}`]))
        .filter(valor => valor !== null);

    const modulos_guardados = MODULOS_EXPEDIENTE.filter(modulo => window.AEEHState.hasModuleState(modulo));
    const registros_completos = registros.filter(registro => registro.consumo !== null && registro.importe !== null);
    const resultados_anuales = new Map((consumo_anual.servicios || []).map(item => [item.indice, item]));
    const servicios_detalle = servicios_identificados.map(servicio => {
        const registros_servicio = registros.filter(registro => registro.servicio === servicio.indice);
        const series = window.AEEHLineBaseData.buildReceiptSeries(registros_servicio, servicio.serviceId);
        const censo = servicio.serviceId ? censos_por_servicio.services?.[servicio.serviceId] || null : null;
        return {
            ...servicio,
            consumoAnual: resultados_anuales.get(servicio.indice) || null,
            series,
            censo,
            demandaMaxima: valor_numerico(servicios[`demandaMaxima_${servicio.indice}`]),
            generacionAsociada: Boolean(asociacion.interconectado && asociacion.estado === "confirmada" && asociacion.serviceId === servicio.serviceId)
        };
    });

    return {
        servicios,
        consumoAnual: consumo_anual,
        cantidadServicios: cantidad_servicios,
        serviciosDetalle: servicios_detalle,
        registros,
        registrosCompletos: registros_completos,
        importes,
        demandas,
        modulosGuardados: modulos_guardados,
        capacidadGeneracion: generacion.tieneGeneracion === "no"
            ? "No aplica (sin generación declarada)"
            : generacion.capacidadInstalada || generacion.capacidadGenerador || generacion.potenciaElectrica || ""
    };
}

function crear_tarjeta_servicio(servicio) {
    const card = document.createElement("article");
    card.className = "card servicio-energetico-card";
    const titulo = document.createElement("h4");
    titulo.textContent = servicio.etiqueta;
    card.appendChild(titulo);

    const grid = document.createElement("div");
    grid.className = "grid";

    const anual = servicio.consumoAnual;
    const agregar_campo = (etiqueta, valor) => {
        const campo = document.createElement("div");
        campo.className = "campo";
        const label = document.createElement("label");
        label.textContent = etiqueta;
        const input = document.createElement("input");
        input.type = "text";
        input.readOnly = true;
        input.className = "readonly";
        input.value = valor;
        campo.append(label, input);
        grid.appendChild(campo);
    };

    agregar_campo(
        "Consumo anual validado (kWh/año)",
        anual?.disponible ? `${formatear_numero(anual.consumoAnual)} kWh/año` : "No disponible"
    );
    agregar_campo(
        "Ventana anual validada",
        anual?.disponible
            ? `${window.AEEHAnnualEnergy.formatearFecha(anual.inicio)} – ${window.AEEHAnnualEnergy.formatearFecha(anual.fin)}`
            : "No disponible"
    );
    agregar_campo(
        "Consumo por superficie (kWh/m²·año)",
        anual?.disponible && anual.porMetroCuadrado !== null
            ? `${formatear_numero(anual.porMetroCuadrado)} kWh/m²·año`
            : "No disponible"
    );
    agregar_campo(
        "Demanda máxima registrada (kW)",
        servicio.demandaMaxima === null ? "Sin información capturada" : `${formatear_numero(servicio.demandaMaxima)} kW`
    );

    card.appendChild(grid);

    const nota = document.createElement("p");
    nota.className = "app-photo-help";
    const mensajes = [];
    if (anual?.disponible) {
        if (anual.porMetroCuadrado === null) mensajes.push(anual.razonMetroCuadrado);
    } else if (anual?.razon) {
        mensajes.push(anual.razon);
    }
    if (servicio.generacionAsociada) {
        mensajes.push("Asociado al sistema de generación interconectado.");
    }
    nota.textContent = mensajes.join(" ") || "Indicadores calculados exclusivamente con la información capturada de este servicio.";
    card.appendChild(nota);
    return card;
}

function renderizar_resumen_por_servicio(proyeccion) {
    const estado = document.getElementById("resumenEstadoServicios");
    const contenedor = document.getElementById("resumenEnergeticoServicios");
    if (!estado || !contenedor) return;
    contenedor.replaceChildren();
    if (!proyeccion.serviciosDetalle.length) {
        estado.textContent = "No hay servicios eléctricos registrados.";
        return;
    }
    estado.textContent = proyeccion.serviciosDetalle.length > 1
        ? "Se muestran los indicadores de cada servicio eléctrico por separado. No se calcula una suma global del inmueble porque cada servicio puede tener periodos distintos."
        : "Indicadores calculados exclusivamente con la información del servicio eléctrico capturado.";
    proyeccion.serviciosDetalle.forEach(servicio => {
        contenedor.appendChild(crear_tarjeta_servicio(servicio));
    });
}

function actualizar_selector_servicios(proyeccion) {
    const select = document.getElementById("servicioGraficas");
    const estado = document.getElementById("estadoGraficasServicio");
    if (!select) return;

    const servicios = proyeccion.serviciosDetalle;
    select.replaceChildren();
    if (!servicios.length) {
        const option = document.createElement("option");
        option.value = "";
        option.textContent = "Sin servicios eléctricos registrados";
        select.appendChild(option);
        select.disabled = true;
        servicio_seleccionado_id = "";
        if (estado) estado.textContent = "Registre al menos un servicio eléctrico en Servicios Eléctricos para consultar sus gráficas.";
        return;
    }

    select.disabled = false;
    servicios.forEach(servicio => {
        const option = document.createElement("option");
        option.value = servicio.serviceId;
        option.textContent = servicio.etiqueta;
        select.appendChild(option);
    });
    if (!servicios.some(servicio => servicio.serviceId === servicio_seleccionado_id)) {
        servicio_seleccionado_id = servicios[0].serviceId;
    }
    select.value = servicio_seleccionado_id;
    if (estado) {
        estado.textContent = servicios.length > 1
            ? "Seleccione el servicio eléctrico que desea visualizar. Las series y categorías se muestran por separado y nunca se combinan entre servicios."
            : "Mostrando las series y la distribución estimada del servicio eléctrico registrado.";
    }
}

function describir_exclusiones(excluded, unidad) {
    const partes = [];
    if (excluded.invalidPeriod > 0) partes.push(`${excluded.invalidPeriod} sin periodo válido`);
    if (excluded.duplicatePeriod > 0) partes.push(`${excluded.duplicatePeriod} duplicados en el mismo periodo`);
    if (excluded.missingValue > 0) partes.push(`${excluded.missingValue} sin ${unidad}`);
    return partes.length ? ` Excluidos: ${partes.join(", ")}.` : "";
}

function renderizar_grafica_serie({
    canvasId,
    contenedorId,
    estadoId,
    points,
    excluded,
    overlappingPeriods,
    chartRef,
    setChartRef,
    label,
    unidad,
    yTitle,
    color
}) {
    const canvas = document.getElementById(canvasId);
    const contenedor = document.getElementById(contenedorId);
    const estado = document.getElementById(estadoId);
    if (!canvas || !contenedor || !estado) return;

    if (chartRef) {
        chartRef.destroy();
        setChartRef(null);
    }

    if (!points.length) {
        contenedor.hidden = true;
        estado.textContent = `Sin datos válidos de ${unidad} con periodo identificado para este servicio.${describir_exclusiones(excluded, unidad)}`;
        return;
    }

    contenedor.hidden = false;
    const advertencias = [];
    if (points.some(point => point.historical)) {
        advertencias.push("Ordenados por número de periodo histórico porque los recibos no tienen fechas.");
    }
    if (overlappingPeriods > 0) {
        advertencias.push("Hay periodos con fechas traslapadas; se grafican por separado sin interpolar.");
    }
    estado.textContent = `${points.length} periodo(s) graficado(s).${describir_exclusiones(excluded, unidad)} ${advertencias.join(" ")}`.trim();

    const chart = new Chart(canvas, {
        type: "line",
        data: {
            labels: points.map(point => point.label),
            datasets: [{
                label,
                data: points.map(point => point.value),
                borderColor: color,
                backgroundColor: `${color}22`,
                borderWidth: 3,
                tension: 0.25,
                pointRadius: 4
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { position: "top" },
                tooltip: {
                    callbacks: {
                        label(context) {
                            const formatted = formatear_numero(context.parsed.y);
                            return unidad === "importe" ? `${label}: $${formatted}` : `${label}: ${formatted} kWh`;
                        }
                    }
                }
            },
            scales: {
                x: { grid: { display: false } },
                y: { beginAtZero: true, title: { display: true, text: yTitle } }
            }
        }
    });
    setChartRef(chart);
}

function renderizar_grafica_censo(servicio) {
    const canvas = document.getElementById("graficaCensoCategorias");
    const contenedor = document.getElementById("graficaCensoContenedor");
    const estado = document.getElementById("estadoGraficaCenso");
    const leyenda = document.getElementById("leyendaCensoCategorias");
    if (!canvas || !contenedor || !estado || !leyenda) return;

    if (grafica_censo_categorias) {
        grafica_censo_categorias.destroy();
        grafica_censo_categorias = null;
    }
    leyenda.replaceChildren();

    const censo = servicio?.censo;
    if (!censo) {
        contenedor.hidden = true;
        estado.textContent = "Este servicio eléctrico no tiene un Censo de Carga asociado.";
        return;
    }

    const distribution = window.AEEHCensusCalculations.calculateCategoryDistribution(censo);
    if (!distribution.available) {
        contenedor.hidden = true;
        estado.textContent = distribution.reason;
        return;
    }

    contenedor.hidden = false;
    estado.textContent = `Distribución calculada sobre ${formatear_numero(distribution.totalAnnualKwh)} kWh/año estimados en este servicio (suma de porcentajes: 100.0%).`;
    const palette = ["#691b31", "#bc955b", "#2e7d32", "#1565c0", "#8e24aa", "#ef6c00", "#00838f", "#546e7a"];

    distribution.categories.forEach((category, index) => {
        const item = document.createElement("li");
        const swatch = document.createElement("span");
        swatch.className = "leyenda-color";
        swatch.style.backgroundColor = palette[index % palette.length];
        const text = document.createElement("span");
        text.textContent = `${category.name}: ${formatear_numero(category.annualKwh)} kWh/año (${category.percent.toFixed(1)}%)`;
        item.append(swatch, text);
        leyenda.appendChild(item);
    });

    const plugins = typeof ChartDataLabels !== "undefined" ? [ChartDataLabels] : [];
    grafica_censo_categorias = new Chart(canvas, {
        type: "doughnut",
        plugins,
        data: {
            labels: distribution.categories.map(category => category.name),
            datasets: [{
                data: distribution.categories.map(category => category.annualKwh),
                backgroundColor: distribution.categories.map((_, index) => palette[index % palette.length]),
                borderWidth: 2,
                borderColor: "#ffffff"
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        label(context) {
                            const category = distribution.categories[context.dataIndex];
                            return `${category.name}: ${formatear_numero(category.annualKwh)} kWh/año (${category.percent.toFixed(1)}%)`;
                        }
                    }
                },
                datalabels: {
                    color: "#ffffff",
                    font: { weight: "bold", size: 11 },
                    formatter(_, context) {
                        const category = distribution.categories[context.dataIndex];
                        return category && category.percent >= 5 ? `${category.percent.toFixed(1)}%` : "";
                    }
                }
            }
        }
    });
}

function renderizar_resumen_censos(proyeccion) {
    const estado = document.getElementById("estadoResumenCenso");
    const contenedor = document.getElementById("resumenCensoServicios");
    if (!estado || !contenedor) return;
    contenedor.replaceChildren();

    if (!proyeccion.serviciosDetalle.length) {
        estado.textContent = "No hay servicios eléctricos registrados para asociar Censos de Carga.";
        return;
    }

    estado.textContent = proyeccion.serviciosDetalle.length > 1
        ? "No se presenta una suma general del Censo entre servicios porque no se ha declarado si los inventarios eléctricos son independientes."
        : "Resumen del Censo de Carga vinculado al servicio eléctrico.";

    proyeccion.serviciosDetalle.forEach(servicio => {
        const card = document.createElement("article");
        card.className = "card";
        const heading = document.createElement("h4");
        heading.textContent = servicio.etiqueta;
        const body = document.createElement("p");
        const censo = servicio.censo;
        if (!censo) {
            body.textContent = "Sin Censo de Carga asociado a este servicio.";
        } else {
            const summary = censo.summary || { records: 0, incomplete: 0, power: 0, annual: 0 };
            body.textContent = `${Number(summary.records) || 0} registros completos; ${Number(summary.incomplete) || 0} incompletos; ${formatear_numero(Number(summary.power) || 0)} W; ${formatear_numero(Number(summary.annual) || 0)} kWh/año estimados.`;
        }
        card.append(heading, body);
        contenedor.appendChild(card);
    });
}

function actualizar_graficas_servicio_activo(proyeccion) {
    const servicio = proyeccion.serviciosDetalle.find(item => item.serviceId === servicio_seleccionado_id) || proyeccion.serviciosDetalle[0] || null;
    if (!servicio) {
        renderizar_grafica_serie({
            canvasId: "graficaConsumo",
            contenedorId: "graficaConsumoContenedor",
            estadoId: "estadoGraficaConsumo",
            points: [],
            excluded: { invalidPeriod: 0, duplicatePeriod: 0, missingValue: 0 },
            overlappingPeriods: 0,
            chartRef: grafica_consumo,
            setChartRef: next => { grafica_consumo = next; },
            label: "Consumo facturado (kWh)",
            unidad: "consumo",
            yTitle: "kWh",
            color: "#691b31"
        });
        renderizar_grafica_serie({
            canvasId: "graficaFacturacion",
            contenedorId: "graficaFacturacionContenedor",
            estadoId: "estadoGraficaFacturacion",
            points: [],
            excluded: { invalidPeriod: 0, duplicatePeriod: 0, missingValue: 0 },
            overlappingPeriods: 0,
            chartRef: grafica_facturacion,
            setChartRef: next => { grafica_facturacion = next; },
            label: "Importe facturado ($ MXN)",
            unidad: "importe",
            yTitle: "$ MXN",
            color: "#bc955b"
        });
        renderizar_grafica_censo(null);
        return;
    }

    renderizar_grafica_serie({
        canvasId: "graficaConsumo",
        contenedorId: "graficaConsumoContenedor",
        estadoId: "estadoGraficaConsumo",
        points: servicio.series.consumption,
        excluded: servicio.series.excluded.consumption,
        overlappingPeriods: servicio.series.overlappingPeriods,
        chartRef: grafica_consumo,
        setChartRef: next => { grafica_consumo = next; },
        label: `Consumo facturado · ${servicio.etiqueta}`,
        unidad: "consumo",
        yTitle: "kWh",
        color: "#691b31"
    });
    renderizar_grafica_serie({
        canvasId: "graficaFacturacion",
        contenedorId: "graficaFacturacionContenedor",
        estadoId: "estadoGraficaFacturacion",
        points: servicio.series.invoices,
        excluded: servicio.series.excluded.invoice,
        overlappingPeriods: servicio.series.overlappingPeriods,
        chartRef: grafica_facturacion,
        setChartRef: next => { grafica_facturacion = next; },
        label: `Facturación · ${servicio.etiqueta}`,
        unidad: "importe",
        yTitle: "$ MXN",
        color: "#bc955b"
    });
    renderizar_grafica_censo(servicio);
}

function actualizar_vista_linea_base() {
    const proyeccion = proyectar_linea_base();
    if (!proyeccion) return;

    renderizar_resumen_por_servicio(proyeccion);
    actualizar_selector_servicios(proyeccion);
    actualizar_graficas_servicio_activo(proyeccion);
    renderizar_resumen_censos(proyeccion);

    const estado = document.getElementById("estadoLineaBase");
    const diagnostico = document.getElementById("diagnosticoInicial");
    const detalle = document.getElementById("detallePendienteDiagnostico");
    const servicios_validados = proyeccion.serviciosDetalle.filter(servicio => servicio.consumoAnual?.disponible).length;

    if (proyeccion.registrosCompletos.length === 0) {
        estado.textContent = "Sin información de consumo capturada.";
        diagnostico.textContent = "Diagnóstico pendiente de contar con información suficiente.";
        detalle.value = [
            "No es posible emitir un diagnóstico energético sustentado porque todavía no existen registros de facturación con consumo e importe capturados.",
            `Módulos con información capturada: ${proyeccion.modulosGuardados.length} de ${MODULOS_EXPEDIENTE.length}.`,
            "Acciones requeridas: capturar los periodos de consumo e importe en Servicios Eléctricos, procesar el Censo de Carga por servicio y confirmar el expediente."
        ].join("\n");
    } else if (servicios_validados === 0) {
        estado.textContent = "Captura parcial de sesión (sin periodo anual continuo de 12 meses validado).";
        diagnostico.textContent = "Diagnóstico pendiente: no hay una ventana continua de 12 meses validada con fechas.";
        detalle.value = [
            `Servicios eléctricos registrados: ${proyeccion.cantidadServicios}.`,
            `Registros con consumo e importe capturados: ${proyeccion.registrosCompletos.length}.`,
            `Motivo por el que el consumo anual no está disponible: ${proyeccion.consumoAnual.razon}`,
            "El cálculo de línea base anual requiere periodos con fecha inicial y fecha final continuas por exactamente 12 meses en el mismo servicio."
        ].join("\n");
    } else {
        estado.textContent = `Captura local en sesión (${servicios_validados} de ${proyeccion.cantidadServicios} servicio(s) con ventana anual validada).`;
        diagnostico.textContent = "Diagnóstico pendiente de revisión técnica; se muestran únicamente datos capturados por servicio.";
        detalle.value = [
            `Servicios eléctricos registrados: ${proyeccion.cantidadServicios}.`,
            `Servicios con ventana anual continua validada: ${servicios_validados}.`,
            `Demanda máxima observada entre servicios con dato: ${proyeccion.demandas.length ? `${formatear_numero(Math.max(...proyeccion.demandas))} kW` : "Sin información capturada"}.`,
            `Capacidad de generación capturada: ${proyeccion.capacidadGeneracion || "Sin información capturada"}.`,
            `Módulos con estado guardado en esta sesión: ${proyeccion.modulosGuardados.length} de ${MODULOS_EXPEDIENTE.length}.`
        ].join("\n");
    }
}

function regresar() {
    guardar();
    window.location.href = "censo_carga.html";
}

function guardar() {
    const guardado = window.AEEHState?.save(LINEA_BASE_MODULE) || false;
    const estado = document.getElementById("estadoGuardadoLineaBase");
    if (estado) {
        estado.textContent = guardado
            ? "Estado local conservado en esta sesión."
            : "No fue posible conservar el estado en esta sesión.";
    }
    return guardado;
}

function irAPlanTrabajo() {
    if (!guardar()) return;
    window.location.href = "plan_trabajo.html";
}

function finalizar() {
    if (!guardar()) return;
    window.location.href = "resumen_inmueble.html";
}

document.addEventListener("DOMContentLoaded", () => {
    const nombre_usuario = window.AEEHSecurity?.getCurrentIdentity()?.displayName || "";
    const elemento_usuario = document.getElementById("nombreUsuario");
    if (nombre_usuario && elemento_usuario) {
        elemento_usuario.textContent = nombre_usuario;
    }

    document.getElementById("servicioGraficas")?.addEventListener("change", event => {
        servicio_seleccionado_id = event.target.value;
        const proyeccion = proyectar_linea_base();
        if (proyeccion) actualizar_graficas_servicio_activo(proyeccion);
    });
    actualizar_vista_linea_base();
});

function cerrarSesion() {
    if (window.AEEHUI?.confirmLogout) {
        window.AEEHUI.confirmLogout("../index.html");
        return;
    }
    if (confirm("¿Desea cerrar la sesión?")) {
        window.AEEHSecurity.endLocalSession();
        window.location.href = "../index.html";
    }
}