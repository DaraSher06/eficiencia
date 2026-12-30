const servicios_module = "servicios_electricos.html";
const generacion_module = "sistema_generacion.html";
const censo_module = "censo_carga.html";
const service_identities_key = "identidadesServicios";
const period_identities_key = "identidadesPeriodos";
const asociacion_generacion_key = "asociacionGeneracion";
const guardados_por_servicio_key = "estadoGuardadoPorServicio";
const modulos_expediente = [
    "perfil_usuario.html",
    "datos_generales.html",
    "geolocalizacion.html",
    "sistema_generacion.html",
    "servicios_electricos.html",
    "evaluacion_sitio.html",
    "censo_carga.html",
    "linea_base.html"
];

const tarifas_cfe = ["", "1", "1A", "1B", "PDBT", "GDBT", "GDMTO", "GDMTH", "DIST", "DIT", "DAC"];
const tipos_servicio_cfe = ["", "Monofásico", "Bifásico", "Trifásico"];
const tarifas_mensuales = new Set(["1", "1A", "1B", "PDBT"]);
const tarifas_bimestrales = new Set(["GDBT", "GDMTO", "GDMTH", "DIST", "DIT", "DAC"]);
const tarifas_con_demanda = new Set(["GDBT", "GDMTO", "GDMTH", "DIST", "DIT"]);
const modalidades_con_asociacion = new Set([
    "Interconectado a la Red (On-Grid)",
    "Sistema Híbrido"
]);

let service_identity_map = create_empty_service_identities();
let period_identity_map = create_empty_period_identities();
let asociacion_generacion = create_empty_asociacion_generacion();
let ultimo_resumen_servicios = null;
const tarifa_vigente_por_servicio = {};

function create_empty_service_identities() {
    return {
        nextId: 1,
        activeByIndex: {},
        retired: []
    };
}

function create_empty_period_identities() {
    return {
        nextId: 1,
        activeByService: {},
        retired: []
    };
}

function create_empty_asociacion_generacion() {
    return {
        serviceId: "",
        estado: "",
        interconectado: false,
        requiereRevision: false,
        updatedAt: ""
    };
}

function normalize_service_identities(raw) {
    const empty = create_empty_service_identities();
    if (!raw || typeof raw !== "object") return empty;
    empty.nextId = Math.max(1, parseInt(raw.nextId, 10) || 1);
    if (raw.activeByIndex && typeof raw.activeByIndex === "object") {
        Object.entries(raw.activeByIndex).forEach(([index, id]) => {
            const numeric = parseInt(index, 10);
            if (numeric > 0 && typeof id === "string" && id) {
                empty.activeByIndex[numeric] = id;
            }
        });
    }
    if (Array.isArray(raw.retired)) {
        empty.retired = raw.retired
            .filter(entry => entry && typeof entry === "object" && typeof entry.id === "string")
            .map(entry => ({
                id: entry.id,
                previousIndex: parseInt(entry.previousIndex, 10) || 0,
                numeroServicio: String(entry.numeroServicio || ""),
                retiredAt: String(entry.retiredAt || new Date().toISOString())
            }));
    }
    return empty;
}

function normalize_period_identities(raw) {
    const empty = create_empty_period_identities();
    if (!raw || typeof raw !== "object") return empty;
    empty.nextId = Math.max(1, parseInt(raw.nextId, 10) || 1);
    if (raw.activeByService && typeof raw.activeByService === "object") {
        Object.entries(raw.activeByService).forEach(([service_id, periods]) => {
            if (!service_id || !periods || typeof periods !== "object") return;
            empty.activeByService[service_id] = {};
            Object.entries(periods).forEach(([period_index, period_id]) => {
                const numeric = parseInt(period_index, 10);
                if (numeric > 0 && typeof period_id === "string" && period_id) {
                    empty.activeByService[service_id][numeric] = period_id;
                }
            });
        });
    }
    if (Array.isArray(raw.retired)) {
        empty.retired = raw.retired
            .filter(entry => entry && typeof entry === "object" && typeof entry.periodId === "string")
            .map(entry => ({
                periodId: entry.periodId,
                serviceId: String(entry.serviceId || ""),
                previousIndex: parseInt(entry.previousIndex, 10) || 0,
                retiredAt: String(entry.retiredAt || new Date().toISOString())
            }));
    }
    return empty;
}

function normalize_asociacion_generacion(raw) {
    const empty = create_empty_asociacion_generacion();
    if (!raw || typeof raw !== "object") return empty;
    return {
        serviceId: typeof raw.serviceId === "string" ? raw.serviceId : "",
        estado: typeof raw.estado === "string" ? raw.estado : "",
        interconectado: Boolean(raw.interconectado),
        requiereRevision: Boolean(raw.requiereRevision),
        updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : ""
    };
}

function persist_service_identities() {
    window.AEEHState?.setModuleData(servicios_module, service_identities_key, service_identity_map);
}

function persist_period_identities() {
    window.AEEHState?.setModuleData(servicios_module, period_identities_key, period_identity_map);
}

function persist_asociacion_generacion() {
    window.AEEHState?.setModuleData(servicios_module, asociacion_generacion_key, asociacion_generacion);
}

function fecha_maxima_calendario() {
    const hoy = new Date();
    const limite = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
    limite.setFullYear(limite.getFullYear() + 1);
    return `${limite.getFullYear()}-${String(limite.getMonth() + 1).padStart(2, "0")}-${String(limite.getDate()).padStart(2, "0")}`;
}

function detectar_periodicidad(tarifa) {
    const valor = String(tarifa || "").trim().toUpperCase();
    if (!valor) {
        return { clave: "pendiente", etiqueta: "Pendiente", inicial: 1, maximo: 24 };
    }
    if (tarifas_mensuales.has(valor)) {
        return { clave: "mensual", etiqueta: "Mensual", inicial: 12, maximo: 24 };
    }
    if (tarifas_bimestrales.has(valor)) {
        return { clave: "bimestral", etiqueta: "Bimestral", inicial: 6, maximo: 12 };
    }
    return { clave: "desconocida", etiqueta: "No determinada", inicial: 1, maximo: 24 };
}

function tarifa_tiene_demanda(tarifa) {
    return tarifas_con_demanda.has(String(tarifa || "").trim().toUpperCase());
}

function leer_historial_demanda(servicio) {
    const input = document.getElementById(`historialDemanda_${servicio}`);
    if (!input || !input.value) return {};
    try {
        const datos = JSON.parse(input.value);
        return datos && typeof datos === "object" && !Array.isArray(datos) ? datos : {};
    } catch (error) {
        return {};
    }
}

function actualizar_detalles_servicio(servicio) {
    const tipo_servicio = document.getElementById(`tipoServicio_${servicio}`);
    const seleccionado = Boolean(tipo_servicio && tipo_servicio.value.trim());

    [`tarifa_${servicio}`, `voltaje_${servicio}`].forEach(id => {
        const control = document.getElementById(id);
        const campo = control?.closest(".campo");
        if (campo) campo.style.display = seleccionado ? "flex" : "none";
    });

    const linea_base = document.getElementById(`cardLineaBase_${servicio}`);
    if (linea_base) linea_base.style.display = seleccionado ? "" : "none";

    actualizar_visibilidad_demanda(servicio);
    actualizar_texto_periodicidad(servicio);
}

function actualizar_visibilidad_demanda(servicio) {
    const tipo_servicio = document.getElementById(`tipoServicio_${servicio}`)?.value || "";
    const tarifa = document.getElementById(`tarifa_${servicio}`)?.value || "";
    const mostrar = Boolean(tipo_servicio.trim()) && tarifa_tiene_demanda(tarifa);
    const card_demanda = document.getElementById(`cardDemanda_${servicio}`);
    if (card_demanda) card_demanda.style.display = mostrar ? "" : "none";
}

function actualizar_texto_periodicidad(servicio) {
    const tarifa = document.getElementById(`tarifa_${servicio}`)?.value || "";
    const info = detectar_periodicidad(tarifa);
    const cantidad = Math.max(1, parseInt(document.getElementById(`numeroFacturaciones_${servicio}`)?.value, 10) || 1);
    const info_el = document.getElementById(`infoPeriodicidad_${servicio}`);
    const contador_el = document.getElementById(`contadorRegistros_${servicio}`);
    if (info_el) {
        info_el.textContent = info.clave === "pendiente"
            ? "Seleccione una tarifa para determinar la periodicidad."
            : `Registro de facturaciones ${info.etiqueta.toLowerCase()}. Máximo permitido: ${info.maximo} registros.`;
    }
    if (contador_el) {
        contador_el.textContent = `Registro de facturaciones ${info.etiqueta.toLowerCase()}. Registros capturados: ${cantidad}. Máximo permitido: ${info.maximo}.`;
    }
}

function cambiar_tarifa_servicio(servicio, tarifa_anterior) {
    const tarifa_nueva = document.getElementById(`tarifa_${servicio}`)?.value || "";
    const contratada = document.getElementById(`demandaContratada_${servicio}`);
    const maxima = document.getElementById(`demandaMaxima_${servicio}`);
    const historial_input = document.getElementById(`historialDemanda_${servicio}`);
    const historial = leer_historial_demanda(servicio);

    if (tarifa_anterior && tarifa_tiene_demanda(tarifa_anterior) && contratada && maxima) {
        historial[tarifa_anterior] = {
            demandaContratada: contratada.value,
            demandaMaxima: maxima.value
        };
    }

    if (tarifa_tiene_demanda(tarifa_nueva)) {
        const valores = historial[tarifa_nueva];
        if (contratada) contratada.value = valores?.demandaContratada || "";
        if (maxima) maxima.value = valores?.demandaMaxima || "";
    } else {
        if (contratada) contratada.value = "";
        if (maxima) maxima.value = "";
    }

    if (historial_input) historial_input.value = JSON.stringify(historial);
    actualizar_visibilidad_demanda(servicio);
    return tarifa_nueva;
}

function read_generation_config() {
    const saved = window.AEEHState?.getModuleFields(generacion_module, [
        "tieneGeneracion",
        "tipoSistema",
        "esquemaOperacion",
        "capacidadInstalada",
        "capacidadGenerador",
        "potenciaElectrica",
        "numeroAerogeneradores",
        "potenciaAerogenerador"
    ]) || {};
    const module_data = window.AEEHState?.getModuleData(generacion_module, "sistemaGeneracion") || {};
    const tiene_generacion = saved.tieneGeneracion || module_data.tieneGeneracion || "";
    const tipo_sistema = saved.tipoSistema || module_data.tipoSistema || "";
    const esquema_operacion = saved.esquemaOperacion || module_data.esquemaOperacion || "";
    const interconectado = tiene_generacion === "si" && modalidades_con_asociacion.has(esquema_operacion);
    return {
        tieneGeneracion: tiene_generacion,
        tipoSistema: tipo_sistema,
        esquemaOperacion: esquema_operacion,
        interconectado,
        capacidadInstalada: saved.capacidadInstalada || saved.capacidadGenerador || saved.potenciaElectrica || ""
    };
}

function describe_generation_system(config) {
    const tipos = {
        fotovoltaico: "Fotovoltaico",
        eolico: "Eólico",
        cogeneracion: "Cogeneración",
        emergencia: "Planta de emergencia",
        otro: "Otro sistema"
    };
    const tipo = tipos[config.tipoSistema] || "Sistema de generación";
    const modalidad = config.esquemaOperacion || "Interconectado";
    const capacidad = config.capacidadInstalada ? ` · ${config.capacidadInstalada} kW` : "";
    return `${tipo} (${modalidad}${capacidad})`;
}

function describe_service_by_id(service_id) {
    if (!service_id) return "";
    const active_entry = Object.entries(service_identity_map.activeByIndex)
        .find(([, id]) => id === service_id);
    if (active_entry) {
        const index = parseInt(active_entry[0], 10);
        const numero = String(document.getElementById(`servicio_${index}`)?.value || "").trim();
        return numero ? `Servicio ${index} · ${numero}` : `Servicio ${index}`;
    }
    const retired = service_identity_map.retired.find(entry => entry.id === service_id);
    if (retired) {
        return retired.numeroServicio
            ? `Servicio retirado (antes Servicio ${retired.previousIndex} · ${retired.numeroServicio})`
            : `Servicio retirado (antes Servicio ${retired.previousIndex})`;
    }
    return `Identidad ${service_id}`;
}

function ensure_service_id(index, stored_value = "") {
    if (stored_value && typeof stored_value === "string") {
        service_identity_map.activeByIndex[index] = stored_value;
        const parsed = parseInt(stored_value.replace(/\D+/g, ""), 10);
        if (Number.isFinite(parsed) && parsed >= service_identity_map.nextId) {
            service_identity_map.nextId = parsed + 1;
        }
        return stored_value;
    }
    if (service_identity_map.activeByIndex[index]) {
        return service_identity_map.activeByIndex[index];
    }
    const next_id = `servicio-${service_identity_map.nextId++}`;
    service_identity_map.activeByIndex[index] = next_id;
    return next_id;
}

function ensure_period_id(service_id, period_index, stored_value = "") {
    if (!period_identity_map.activeByService[service_id]) {
        period_identity_map.activeByService[service_id] = {};
    }
    if (stored_value && typeof stored_value === "string") {
        period_identity_map.activeByService[service_id][period_index] = stored_value;
        const parsed = parseInt(stored_value.replace(/\D+/g, ""), 10);
        if (Number.isFinite(parsed) && parsed >= period_identity_map.nextId) {
            period_identity_map.nextId = parsed + 1;
        }
        return stored_value;
    }
    if (period_identity_map.activeByService[service_id][period_index]) {
        return period_identity_map.activeByService[service_id][period_index];
    }
    const next_id = `periodo-${period_identity_map.nextId++}`;
    period_identity_map.activeByService[service_id][period_index] = next_id;
    return next_id;
}

function retire_services_above(cantidad) {
    Object.keys(service_identity_map.activeByIndex).forEach(raw_index => {
        const index = parseInt(raw_index, 10);
        if (index <= cantidad) return;
        const retired_id = service_identity_map.activeByIndex[index];
        delete service_identity_map.activeByIndex[index];
        const numero_servicio = String(document.getElementById(`servicio_${index}`)?.value || "").trim();
        if (!service_identity_map.retired.some(entry => entry.id === retired_id)) {
            service_identity_map.retired.push({
                id: retired_id,
                previousIndex: index,
                numeroServicio: numero_servicio,
                retiredAt: new Date().toISOString()
            });
        }
        retire_periods_above(retired_id, 0);
    });
}

function retire_periods_above(service_id, max_period) {
    const active = period_identity_map.activeByService[service_id];
    if (!active) return;
    Object.keys(active).forEach(raw_period => {
        const period_index = parseInt(raw_period, 10);
        if (period_index <= max_period) return;
        const period_id = active[period_index];
        delete active[period_index];
        if (!period_identity_map.retired.some(entry => entry.periodId === period_id)) {
            period_identity_map.retired.push({
                periodId: period_id,
                serviceId: service_id,
                previousIndex: period_index,
                retiredAt: new Date().toISOString()
            });
        }
    });
}

function capture_services_snapshot() {
    const snapshot = {};
    document.querySelectorAll("#contenedorServicios input, #contenedorServicios select").forEach(element => {
        if (!element.id || element.type === "file") return;
        snapshot[element.id] = element.type === "checkbox" || element.type === "radio"
            ? element.checked
            : element.value;
    });
    return snapshot;
}

function restore_services_snapshot(snapshot) {
    Object.entries(snapshot).forEach(([id, value]) => {
        const element = document.getElementById(id);
        if (!element || element.type === "file") return;
        if (element.type === "checkbox" || element.type === "radio") {
            element.checked = Boolean(value);
        } else {
            element.value = String(value ?? "");
        }
    });
}

function crear_fila_periodo(servicio, service_id, periodo, stored_fields = {}) {
    const period_id = ensure_period_id(service_id, periodo, stored_fields[`periodoIdentidad_${servicio}_${periodo}`]);
    const max_fecha = fecha_maxima_calendario();

    const tr = document.createElement("tr");
    tr.dataset.servicio = String(servicio);
    tr.dataset.periodo = String(periodo);
    tr.dataset.periodId = period_id;

    // columna 1: periodo (fechas)
    const td_periodo = document.createElement("td");
    const identidad_input = document.createElement("input");
    identidad_input.type = "hidden";
    identidad_input.id = `periodoIdentidad_${servicio}_${periodo}`;
    identidad_input.value = period_id;
    identidad_input.dataset.servicio = String(servicio);
    identidad_input.dataset.periodo = String(periodo);

    const wrap_fechas = document.createElement("div");
    wrap_fechas.style.display = "flex";
    wrap_fechas.style.gap = "6px";
    wrap_fechas.style.alignItems = "flex-end";

    const box_inicio = document.createElement("div");
    box_inicio.style.flex = "1";
    const lbl_inicio = document.createElement("label");
    lbl_inicio.htmlFor = `fechaInicio_${servicio}_${periodo}`;
    lbl_inicio.textContent = "Fecha inicial";
    lbl_inicio.style.display = "block";
    lbl_inicio.style.fontSize = "11px";
    lbl_inicio.style.color = "#666";
    const inp_inicio = document.createElement("input");
    inp_inicio.type = "date";
    inp_inicio.id = `fechaInicio_${servicio}_${periodo}`;
    inp_inicio.max = max_fecha;
    inp_inicio.dataset.servicio = String(servicio);
    inp_inicio.dataset.periodo = String(periodo);
    box_inicio.append(lbl_inicio, inp_inicio);

    const box_fin = document.createElement("div");
    box_fin.style.flex = "1";
    const lbl_fin = document.createElement("label");
    lbl_fin.htmlFor = `fechaFin_${servicio}_${periodo}`;
    lbl_fin.textContent = "Fecha final";
    lbl_fin.style.display = "block";
    lbl_fin.style.fontSize = "11px";
    lbl_fin.style.color = "#666";
    const inp_fin = document.createElement("input");
    inp_fin.type = "date";
    inp_fin.id = `fechaFin_${servicio}_${periodo}`;
    inp_fin.max = max_fecha;
    inp_fin.dataset.servicio = String(servicio);
    inp_fin.dataset.periodo = String(periodo);
    box_fin.append(lbl_fin, inp_fin);

    wrap_fechas.append(box_inicio, box_fin);

    const validacion = document.createElement("p");
    validacion.id = `validacionPeriodo_${servicio}_${periodo}`;
    validacion.className = "periodo-validacion";
    validacion.style.margin = "4px 0 0";
    validacion.style.fontSize = "11px";
    validacion.setAttribute("role", "status");
    validacion.setAttribute("aria-live", "polite");

    td_periodo.append(identidad_input, wrap_fechas, validacion);

    // columna 2: consumo (kWh)
    const td_consumo = document.createElement("td");
    const inp_consumo = document.createElement("input");
    inp_consumo.type = "number";
    inp_consumo.id = `consumo_${servicio}_${periodo}`;
    inp_consumo.min = "0";
    inp_consumo.step = "any";
    inp_consumo.dataset.servicio = String(servicio);
    inp_consumo.dataset.periodo = String(periodo);
    td_consumo.appendChild(inp_consumo);

    // columna 3: facturación ($)
    const td_factura = document.createElement("td");
    const inp_factura = document.createElement("input");
    inp_factura.type = "number";
    inp_factura.id = `factura_${servicio}_${periodo}`;
    inp_factura.min = "0";
    inp_factura.step = "any";
    inp_factura.dataset.servicio = String(servicio);
    inp_factura.dataset.periodo = String(periodo);
    td_factura.appendChild(inp_factura);

    // columna 4: recibo de energía eléctrica
    const td_recibo = document.createElement("td");
    const lbl_recibo = document.createElement("label");
    lbl_recibo.htmlFor = `recibo_${servicio}_${periodo}`;
    lbl_recibo.textContent = "Adjuntar recibo";
    lbl_recibo.style.display = "block";
    lbl_recibo.style.fontSize = "11px";
    lbl_recibo.style.color = "#666";
    lbl_recibo.style.textAlign = "center";

    const recibo_input = document.createElement("input");
    recibo_input.id = `recibo_${servicio}_${periodo}`;
    recibo_input.type = "file";
    recibo_input.accept = ".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png";
    recibo_input.dataset.servicio = String(servicio);
    recibo_input.dataset.periodo = String(periodo);
    recibo_input.dataset.serviceId = service_id;
    recibo_input.dataset.periodId = period_id;
    recibo_input.addEventListener("change", () => guardar_recibo_seleccionado(recibo_input));

    const estado_recibo = document.createElement("div");
    estado_recibo.id = `estadoRecibo_${servicio}_${periodo}`;
    estado_recibo.className = "recibo-estado";
    estado_recibo.setAttribute("role", "status");
    estado_recibo.setAttribute("aria-live", "polite");

    td_recibo.append(lbl_recibo, recibo_input, estado_recibo);

    tr.append(td_periodo, td_consumo, td_factura, td_recibo);
    return tr;
}

function crear_tarjeta_servicio(servicio, stored_fields = {}) {
    const service_id = ensure_service_id(servicio, stored_fields[`servicioIdentidad_${servicio}`]);

    const acordeon = document.createElement("section");
    acordeon.className = servicio === 1
        ? "acordeon servicio-card activo"
        : "acordeon servicio-card";
    acordeon.id = `servicioCard_${servicio}`;
    acordeon.dataset.servicio = String(servicio);
    acordeon.dataset.serviceId = service_id;
    acordeon.style.marginBottom = "18px";
    acordeon.style.borderRadius = "8px";
    acordeon.style.overflow = "hidden";
    acordeon.style.boxShadow = "0 2px 8px rgba(0,0,0,0.08)";
    acordeon.style.background = "#ffffff";

    // encabezado guinda del acordeón
    const header = document.createElement("div");
    header.className = "acordeon-header servicio-header";
    header.style.background = "#691B31";
    header.style.color = "#ffffff";
    header.style.padding = "12px 18px";
    header.style.display = "flex";
    header.style.justifyContent = "space-between";
    header.style.alignItems = "center";
    header.style.cursor = "pointer";

    const titulo = document.createElement("span");
    titulo.textContent = `Servicio Eléctrico ${servicio}`;
    titulo.style.fontWeight = "600";
    titulo.style.fontSize = "15px";

    const badges = document.createElement("div");
    badges.className = "servicio-badges";
    badges.style.display = "flex";
    badges.style.gap = "8px";
    badges.style.alignItems = "center";

    const badge_generacion = document.createElement("span");
    badge_generacion.className = "servicio-generacion-badge";
    badge_generacion.id = `badgeGeneracionServicio_${servicio}`;
    badge_generacion.hidden = true;
    badge_generacion.style.background = "#DDC9A3";
    badge_generacion.style.color = "#691B31";
    badge_generacion.style.padding = "3px 10px";
    badge_generacion.style.borderRadius = "12px";
    badge_generacion.style.fontSize = "12px";
    badge_generacion.style.fontWeight = "600";

    const badge_estado = document.createElement("span");
    badge_estado.className = "badge-servicio badge-pendiente";
    badge_estado.id = `estadoServicioBadge_${servicio}`;
    badge_estado.textContent = "Pendiente";
    badge_estado.style.padding = "3px 12px";
    badge_estado.style.borderRadius = "12px";
    badge_estado.style.fontSize = "12px";
    badge_estado.style.fontWeight = "600";

    badges.append(badge_generacion, badge_estado);
    header.append(titulo, badges);

    const body = document.createElement("div");
    body.className = "acordeon-body";
    body.id = `bodyServicio_${servicio}`;
    body.style.padding = "18px";

    header.addEventListener("click", () => {
        acordeon.classList.toggle("activo");
    });

    // subtarjeta 1: datos generales del servicio
    const card_datos = document.createElement("div");
    card_datos.className = "card";
    card_datos.style.marginBottom = "16px";

    const grid_datos = document.createElement("div");
    grid_datos.className = "grid";

    const identidad_input = document.createElement("input");
    identidad_input.type = "hidden";
    identidad_input.id = `servicioIdentidad_${servicio}`;
    identidad_input.value = service_id;

    const historial_demanda_input = document.createElement("input");
    historial_demanda_input.type = "hidden";
    historial_demanda_input.id = `historialDemanda_${servicio}`;

    const campo_numero = document.createElement("div");
    campo_numero.className = "campo";
    const label_numero = document.createElement("label");
    label_numero.htmlFor = `servicio_${servicio}`;
    label_numero.textContent = "Número de Servicio CFE";
    const input_numero = document.createElement("input");
    input_numero.id = `servicio_${servicio}`;
    input_numero.type = "text";
    input_numero.inputMode = "numeric";
    input_numero.maxLength = 12;
    input_numero.placeholder = "12 dígitos";
    input_numero.dataset.servicio = String(servicio);
    campo_numero.append(label_numero, input_numero);

    const campo_tipo_servicio = document.createElement("div");
    campo_tipo_servicio.className = "campo";
    const label_tipo_servicio = document.createElement("label");
    label_tipo_servicio.htmlFor = `tipoServicio_${servicio}`;
    label_tipo_servicio.textContent = "Tipo de Servicio";
    const select_tipo_servicio = document.createElement("select");
    select_tipo_servicio.id = `tipoServicio_${servicio}`;
    select_tipo_servicio.className = "input-select";
    select_tipo_servicio.dataset.servicio = String(servicio);
    tipos_servicio_cfe.forEach(valor => {
        const option = document.createElement("option");
        option.value = valor;
        option.textContent = valor || "Seleccione...";
        select_tipo_servicio.appendChild(option);
    });
    select_tipo_servicio.addEventListener("change", () => actualizar_detalles_servicio(servicio));
    campo_tipo_servicio.append(label_tipo_servicio, select_tipo_servicio);

    const campo_tarifa = document.createElement("div");
    campo_tarifa.className = "campo";
    const label_tarifa = document.createElement("label");
    label_tarifa.htmlFor = `tarifa_${servicio}`;
    label_tarifa.textContent = "Tarifa";
    const select_tarifa = document.createElement("select");
    select_tarifa.id = `tarifa_${servicio}`;
    select_tarifa.className = "input-select";
    select_tarifa.dataset.servicio = String(servicio);
    tarifas_cfe.forEach(valor => {
        const option = document.createElement("option");
        option.value = valor;
        option.textContent = valor || "Seleccione...";
        select_tarifa.appendChild(option);
    });
    select_tarifa.addEventListener("change", () => {
        const anterior = tarifa_vigente_por_servicio[servicio] || "";
        tarifa_vigente_por_servicio[servicio] = cambiar_tarifa_servicio(servicio, anterior);
        const info = detectar_periodicidad(select_tarifa.value);
        const input_cantidad = document.getElementById(`numeroFacturaciones_${servicio}`);
        const actual = Math.max(1, parseInt(input_cantidad?.value, 10) || 1);
        if (input_cantidad && info.clave !== "pendiente" && actual !== info.inicial) {
            input_cantidad.value = String(info.inicial);
            generarPeriodos(servicio, { cantidad: info.inicial });
        }
        actualizar_texto_periodicidad(servicio);
    });
    campo_tarifa.append(label_tarifa, select_tarifa);

    const campo_voltaje = document.createElement("div");
    campo_voltaje.className = "campo";
    const label_voltaje = document.createElement("label");
    label_voltaje.htmlFor = `voltaje_${servicio}`;
    label_voltaje.textContent = "Voltaje de suministro (V)";
    const input_voltaje = document.createElement("input");
    input_voltaje.id = `voltaje_${servicio}`;
    input_voltaje.type = "text";
    input_voltaje.placeholder = "Ej. 220 V";
    input_voltaje.dataset.servicio = String(servicio);
    campo_voltaje.append(label_voltaje, input_voltaje);

    grid_datos.append(
        identidad_input,
        historial_demanda_input,
        campo_numero,
        campo_tipo_servicio,
        campo_tarifa,
        campo_voltaje
    );

    const alerta_servicio = document.createElement("p");
    alerta_servicio.id = `alertaServicio_${servicio}`;
    alerta_servicio.className = "servicio-alerta";
    alerta_servicio.style.marginTop = "10px";
    alerta_servicio.setAttribute("role", "status");
    alerta_servicio.setAttribute("aria-live", "polite");

    card_datos.append(grid_datos, alerta_servicio);

    // subtarjeta 2: información de demanda (condicional)
    const card_demanda = document.createElement("div");
    card_demanda.className = "card";
    card_demanda.id = `cardDemanda_${servicio}`;
    card_demanda.style.display = "none";
    card_demanda.style.marginBottom = "16px";

    const titulo_demanda = document.createElement("h3");
    titulo_demanda.textContent = "Información de Demanda";

    const grid_demanda = document.createElement("div");
    grid_demanda.className = "grid";

    const campo_demanda_contratada = document.createElement("div");
    campo_demanda_contratada.className = "campo";
    campo_demanda_contratada.id = `campoDemandaContratada_${servicio}`;
    const label_demanda_contratada = document.createElement("label");
    label_demanda_contratada.htmlFor = `demandaContratada_${servicio}`;
    label_demanda_contratada.textContent = "Demanda contratada (kW)";
    const input_demanda_contratada = document.createElement("input");
    input_demanda_contratada.id = `demandaContratada_${servicio}`;
    input_demanda_contratada.type = "number";
    input_demanda_contratada.min = "0";
    input_demanda_contratada.step = "any";
    input_demanda_contratada.dataset.servicio = String(servicio);
    campo_demanda_contratada.append(label_demanda_contratada, input_demanda_contratada);

    const campo_demanda_maxima = document.createElement("div");
    campo_demanda_maxima.className = "campo";
    campo_demanda_maxima.id = `campoDemandaMaxima_${servicio}`;
    const label_demanda_maxima = document.createElement("label");
    label_demanda_maxima.htmlFor = `demandaMaxima_${servicio}`;
    label_demanda_maxima.textContent = "Carga contratada / Demanda máxima (kW)";
    const input_demanda_maxima = document.createElement("input");
    input_demanda_maxima.id = `demandaMaxima_${servicio}`;
    input_demanda_maxima.type = "number";
    input_demanda_maxima.min = "0";
    input_demanda_maxima.step = "any";
    input_demanda_maxima.dataset.servicio = String(servicio);
    campo_demanda_maxima.append(label_demanda_maxima, input_demanda_maxima);

    grid_demanda.append(campo_demanda_contratada, campo_demanda_maxima);
    card_demanda.append(titulo_demanda, grid_demanda);

    // subtarjeta 3: línea base de consumo
    const card_linea_base = document.createElement("div");
    card_linea_base.className = "card";
    card_linea_base.id = `cardLineaBase_${servicio}`;

    const titulo_linea = document.createElement("h3");
    titulo_linea.textContent = "Línea Base de Consumo";

    const controles_linea = document.createElement("div");
    controles_linea.className = "grid";

    const campo_registros = document.createElement("div");
    campo_registros.className = "campo";
    const lbl_registros = document.createElement("label");
    lbl_registros.htmlFor = `numeroFacturaciones_${servicio}`;
    lbl_registros.textContent = "Número de registros de facturación";
    const inp_registros = document.createElement("input");
    inp_registros.id = `numeroFacturaciones_${servicio}`;
    inp_registros.type = "number";
    inp_registros.min = "1";
    inp_registros.max = "24";
    inp_registros.value = "1";
    inp_registros.readOnly = true;
    inp_registros.dataset.servicio = String(servicio);
    campo_registros.append(lbl_registros, inp_registros);

    const campo_admin = document.createElement("div");
    campo_admin.className = "campo";
    const lbl_admin = document.createElement("label");
    lbl_admin.textContent = "Administrar registros";
    const wrap_btns = document.createElement("div");
    wrap_btns.style.display = "flex";
    wrap_btns.style.gap = "10px";

    const btn_agregar = document.createElement("button");
    btn_agregar.type = "button";
    btn_agregar.className = "btn";
    btn_agregar.style.background = "#BC955B";
    btn_agregar.style.color = "#222";
    btn_agregar.textContent = "Agregar registro";
    btn_agregar.addEventListener("click", () => agregar_facturacion(servicio));

    const btn_eliminar = document.createElement("button");
    btn_eliminar.type = "button";
    btn_eliminar.className = "btn";
    btn_eliminar.style.background = "#616161";
    btn_eliminar.style.color = "#ffffff";
    btn_eliminar.textContent = "Eliminar último";
    btn_eliminar.addEventListener("click", () => eliminar_ultima_facturacion(servicio));

    wrap_btns.append(btn_agregar, btn_eliminar);
    campo_admin.append(lbl_admin, wrap_btns);

    controles_linea.append(campo_registros, campo_admin);

    const info_periodicidad = document.createElement("p");
    info_periodicidad.id = `infoPeriodicidad_${servicio}`;
    info_periodicidad.className = "texto-ayuda";
    info_periodicidad.style.margin = "8px 0 4px";

    const contador_registros = document.createElement("p");
    contador_registros.id = `contadorRegistros_${servicio}`;
    contador_registros.className = "texto-ayuda";
    contador_registros.style.margin = "0 0 12px";

    const tabla_wrap = document.createElement("div");
    tabla_wrap.style.overflowX = "auto";

    const tabla = document.createElement("table");
    tabla.id = `tabla-linea-base-${servicio}`;
    tabla.style.width = "100%";
    tabla.style.borderCollapse = "collapse";

    const thead = document.createElement("thead");
    const tr_head = document.createElement("tr");
    tr_head.style.background = "#691B31";
    tr_head.style.color = "#ffffff";
    ["Periodo", "Consumo (kWh)", "Facturación ($)", "Recibo de energía eléctrica"].forEach(texto => {
        const th = document.createElement("th");
        th.textContent = texto;
        th.style.padding = "10px";
        th.style.textAlign = "center";
        th.style.fontSize = "13px";
        th.style.border = "1px solid #8a2c47";
        tr_head.appendChild(th);
    });
    thead.appendChild(tr_head);

    const tbody = document.createElement("tbody");
    tbody.id = `periodos_${servicio}`;

    tabla.append(thead, tbody);
    tabla_wrap.appendChild(tabla);

    card_linea_base.append(titulo_linea, controles_linea, info_periodicidad, contador_registros, tabla_wrap);

    body.append(card_datos, card_demanda, card_linea_base);
    acordeon.append(header, body);
    return acordeon;
}

function agregar_facturacion(servicio) {
    const tarifa = document.getElementById(`tarifa_${servicio}`)?.value || "";
    const info = detectar_periodicidad(tarifa);
    const input = document.getElementById(`numeroFacturaciones_${servicio}`);
    const actual = Math.max(1, parseInt(input?.value, 10) || 1);
    if (actual >= info.maximo) return;
    const siguiente = actual + 1;
    if (input) input.value = String(siguiente);
    generarPeriodos(servicio, { cantidad: siguiente });
}

async function eliminar_ultima_facturacion(servicio) {
    const input = document.getElementById(`numeroFacturaciones_${servicio}`);
    const actual = Math.max(1, parseInt(input?.value, 10) || 1);
    if (actual <= 1) return;

    const service_id = ensure_service_id(servicio);
    const period_id = ensure_period_id(service_id, actual);
    if (window.AEEHRecibosDB) {
        try {
            const recibos = await window.AEEHRecibosDB.listReceipts();
            const tiene_recibo = recibos.some(r => r.serviceId === service_id && r.periodId === period_id);
            if (tiene_recibo && !confirm(`El periodo ${actual} tiene un recibo adjunto. ¿Desea eliminarlo de la tabla? (El recibo se conservará en recibos archivados).`)) {
                return;
            }
        } catch (error) {
            // continuar si no se pudo consultar IndexedDB
        }
    }

    const siguiente = actual - 1;
    if (input) input.value = String(siguiente);
    generarPeriodos(servicio, { cantidad: siguiente });
}

function generarServicios(options = {}) {
    const cantidad_input = document.getElementById("cantidadMedidores");
    const cantidad = Math.min(50, Math.max(1, parseInt(cantidad_input?.value, 10) || 1));
    if (cantidad_input) cantidad_input.value = String(cantidad);

    const snapshot = options.snapshot || capture_services_snapshot();
    const stored_fields = options.storedFields || window.AEEHState?.getModuleFields(servicios_module) || {};
    const combined_fields = { ...stored_fields, ...snapshot };
    retire_services_above(cantidad);

    const contenedor = document.getElementById("contenedorServicios");
    if (!contenedor) return;
    contenedor.replaceChildren();

    for (let servicio = 1; servicio <= cantidad; servicio++) {
        const card = crear_tarjeta_servicio(servicio, combined_fields);
        contenedor.appendChild(card);
        const info = detectar_periodicidad(combined_fields[`tarifa_${servicio}`]);
        const guardados = parseInt(combined_fields[`numeroFacturaciones_${servicio}`], 10) || 0;
        const periodos_iniciales = Math.min(info.maximo, Math.max(info.inicial, guardados || 1));
        generarPeriodos(servicio, {
            cantidad: periodos_iniciales,
            snapshot: combined_fields,
            skipRefresh: true
        });
    }

    restore_services_snapshot(combined_fields);
    for (let servicio = 1; servicio <= cantidad; servicio++) {
        tarifa_vigente_por_servicio[servicio] = document.getElementById(`tarifa_${servicio}`)?.value || "";
        actualizar_detalles_servicio(servicio);
    }
    persist_service_identities();
    persist_period_identities();
    actualizar_asociacion_generacion_ui();
    evaluar_servicios_y_resultados();
    actualizar_lista_recibos();
}

function generarPeriodos(servicio, options = {}) {
    const tarifa = document.getElementById(`tarifa_${servicio}`)?.value || "";
    const info = detectar_periodicidad(tarifa);
    const input_cantidad = document.getElementById(`numeroFacturaciones_${servicio}`);
    const cantidad = Math.min(
        info.maximo,
        Math.max(1, parseInt(options.cantidad ?? input_cantidad?.value, 10) || 1)
    );
    if (input_cantidad) {
        input_cantidad.max = String(info.maximo);
        input_cantidad.value = String(cantidad);
    }

    const snapshot = options.snapshot || capture_services_snapshot();
    const stored_fields = window.AEEHState?.getModuleFields(servicios_module) || {};
    const combined_fields = { ...stored_fields, ...snapshot };
    const service_id = ensure_service_id(servicio, combined_fields[`servicioIdentidad_${servicio}`]);
    retire_periods_above(service_id, cantidad);

    const tbody = document.getElementById(`periodos_${servicio}`);
    if (!tbody) return;
    tbody.replaceChildren();

    for (let periodo = 1; periodo <= cantidad; periodo++) {
        tbody.appendChild(crear_fila_periodo(servicio, service_id, periodo, combined_fields));
    }

    restore_services_snapshot(combined_fields);
    persist_period_identities();
    actualizar_texto_periodicidad(servicio);
    if (!options.skipRefresh) {
        evaluar_servicios_y_resultados();
        actualizar_lista_recibos();
    }
}

function actualizar_asociacion_generacion_ui() {
    const panel = document.getElementById("asociacionGeneracionGlobal");
    const opciones = document.getElementById("opcionesAsociacionGeneracion");
    const descripcion = document.getElementById("descripcionAsociacionGeneracion");
    const pregunta = document.getElementById("textoPreguntaAsociacionGeneracion");
    const estado = document.getElementById("estadoAsociacionGeneracionGlobal");
    if (!panel || !opciones || !descripcion || !estado) return;

    const config = read_generation_config();
    const cantidad = Math.max(1, parseInt(document.getElementById("cantidadMedidores")?.value, 10) || 1);
    const active_entries = Array.from({ length: cantidad }, (_, indice) => {
        const servicio = indice + 1;
        const service_id = ensure_service_id(servicio);
        const numero = String(document.getElementById(`servicio_${servicio}`)?.value || "").trim();
        return {
            servicio,
            serviceId: service_id,
            numero,
            etiqueta: numero ? `Servicio ${servicio} · ${numero}` : `Servicio ${servicio} · Número CFE pendiente`
        };
    });

    if (!config.interconectado) {
        panel.hidden = true;
        panel.dataset.estado = "no-aplica";
        if (asociacion_generacion.serviceId || asociacion_generacion.estado === "confirmada" || asociacion_generacion.estado === "pendiente") {
            asociacion_generacion = {
                ...asociacion_generacion,
                interconectado: false,
                estado: "no-aplica",
                requiereRevision: false,
                updatedAt: new Date().toISOString()
            };
            persist_asociacion_generacion();
        }
        actualizar_badges_generacion();
        return;
    }

    if (cantidad === 1 && !asociacion_generacion.serviceId) {
        asociacion_generacion = {
            serviceId: active_entries[0].serviceId,
            estado: "confirmada",
            interconectado: true,
            requiereRevision: false,
            updatedAt: new Date().toISOString()
        };
    }

    panel.hidden = false;
    asociacion_generacion.interconectado = true;
    const seleccionado_activo = active_entries.some(entry => entry.serviceId === asociacion_generacion.serviceId);
    const seleccionado_retirado = Boolean(asociacion_generacion.serviceId && !seleccionado_activo);

    if (seleccionado_retirado) {
        asociacion_generacion.estado = "retirada";
        asociacion_generacion.requiereRevision = true;
    } else if (!asociacion_generacion.serviceId) {
        asociacion_generacion.estado = "pendiente";
        asociacion_generacion.requiereRevision = true;
    } else if (asociacion_generacion.requiereRevision) {
        asociacion_generacion.estado = "reconfirmar";
    } else {
        asociacion_generacion.estado = "confirmada";
    }

    panel.dataset.estado = asociacion_generacion.estado;
    if (pregunta) {
        pregunta.textContent = cantidad === 1
            ? "¿Confirma que este servicio eléctrico está conectado al sistema de generación?"
            : "¿A cuál servicio eléctrico está conectado?";
    }
    descripcion.textContent = `${describe_generation_system(config)}. Indique cuál servicio eléctrico está conectado al sistema de generación.`;

    opciones.replaceChildren();
    active_entries.forEach(entry => {
        const label = document.createElement("label");
        label.className = "asociacion-generacion-opcion";
        const radio = document.createElement("input");
        radio.type = "radio";
        radio.name = "servicioGeneracionAsociado";
        radio.value = entry.serviceId;
        radio.checked = asociacion_generacion.serviceId === entry.serviceId;
        radio.dataset.appStateIgnore = "";
        radio.addEventListener("change", () => {
            asociacion_generacion = {
                serviceId: entry.serviceId,
                estado: "confirmada",
                interconectado: true,
                requiereRevision: false,
                updatedAt: new Date().toISOString()
            };
            persist_asociacion_generacion();
            actualizar_asociacion_generacion_ui();
            evaluar_servicios_y_resultados();
        });
        const texto = document.createElement("span");
        texto.textContent = entry.etiqueta;
        label.append(radio, texto);
        opciones.appendChild(label);
    });

    if (asociacion_generacion.estado === "confirmada") {
        estado.textContent = `Asociación confirmada con ${describe_service_by_id(asociacion_generacion.serviceId)}.`;
    } else if (asociacion_generacion.estado === "retirada") {
        estado.textContent = `El servicio asociado previamente (${describe_service_by_id(asociacion_generacion.serviceId)}) ya no está activo. Seleccione un servicio activo para actualizar la asociación.`;
    } else if (asociacion_generacion.estado === "reconfirmar") {
        estado.textContent = `La configuración de generación cambió. Confirme nuevamente si continúa asociada a ${describe_service_by_id(asociacion_generacion.serviceId)} o elija otro servicio.`;
    } else {
        estado.textContent = "Pendiente de asociar el sistema de generación interconectado a un servicio eléctrico.";
    }

    persist_asociacion_generacion();
    actualizar_badges_generacion();
}

function actualizar_badges_generacion() {
    const config = read_generation_config();
    document.querySelectorAll(".servicio-card").forEach(card => {
        const servicio = card.dataset.servicio;
        const service_id = card.dataset.serviceId;
        const badge = document.getElementById(`badgeGeneracionServicio_${servicio}`);
        if (!badge) return;
        const activo = config.interconectado &&
            asociacion_generacion.estado === "confirmada" &&
            asociacion_generacion.serviceId === service_id;
        badge.hidden = !activo;
        badge.textContent = activo ? "Asociado a generación" : "";
    });
}

function valor_numerico(valor) {
    if (valor === undefined || valor === null || String(valor).trim() === "") return null;
    const numero = Number(valor);
    return Number.isFinite(numero) ? numero : null;
}

function formatear_numero(valor) {
    return new Intl.NumberFormat("es-MX", { maximumFractionDigits: 2 }).format(valor);
}

function actualizar_badge_estado_servicio(servicio, estado) {
    const badge = document.getElementById(`estadoServicioBadge_${servicio}`);
    if (!badge) return;
    const mapa = {
        pendiente: ["badge-servicio badge-pendiente", "Pendiente", "#98989A", "#ffffff"],
        captura: ["badge-servicio badge-captura", "En captura", "#ffcc00", "#222222"],
        guardado: ["badge-servicio badge-completo", "Guardado", "#34c759", "#ffffff"]
    };
    const [clase, texto, bg, color] = mapa[estado] || mapa.pendiente;
    badge.className = clase;
    badge.textContent = texto;
    badge.style.background = bg;
    badge.style.color = color;
}

function evaluar_servicios_y_resultados() {
    const cantidad_servicios = Math.max(1, parseInt(document.getElementById("cantidadMedidores")?.value, 10) || 1);
    const max_fecha = fecha_maxima_calendario();
    const numeros_servicio = new Map();
    const servicios_evaluados = [];
    const periodos_con_datos = [];
    let servicios_con_datos = 0;

    for (let servicio = 1; servicio <= cantidad_servicios; servicio++) {
        const numero = String(document.getElementById(`servicio_${servicio}`)?.value || "").trim();
        const tipo_servicio = String(document.getElementById(`tipoServicio_${servicio}`)?.value || "").trim();
        const tarifa = String(document.getElementById(`tarifa_${servicio}`)?.value || "").trim();
        const info = detectar_periodicidad(tarifa);
        const demanda = valor_numerico(document.getElementById(`demandaMaxima_${servicio}`)?.value);
        const cantidad_periodos = Math.max(1, parseInt(document.getElementById(`numeroFacturaciones_${servicio}`)?.value, 10) || 1);
        const alerta = document.getElementById(`alertaServicio_${servicio}`);
        const mensajes_servicio = [];

        if (numero) {
            if (!/^\d{12}$/.test(numero)) {
                mensajes_servicio.push("El número de servicio CFE debe contener 12 dígitos.");
            }
            if (numeros_servicio.has(numero)) {
                mensajes_servicio.push(`Número de servicio repetido con el Servicio Eléctrico ${numeros_servicio.get(numero)}.`);
            } else {
                numeros_servicio.set(numero, servicio);
            }
        }

        const claves_periodo = new Map();
        const periodos_servicio = [];
        let validos_unicos = 0;
        let hay_errores_periodo = false;

        for (let periodo = 1; periodo <= cantidad_periodos; periodo++) {
            const fecha_inicio = String(document.getElementById(`fechaInicio_${servicio}_${periodo}`)?.value || "").trim();
            const fecha_fin = String(document.getElementById(`fechaFin_${servicio}_${periodo}`)?.value || "").trim();
            const consumo = valor_numerico(document.getElementById(`consumo_${servicio}_${periodo}`)?.value);
            const importe = valor_numerico(document.getElementById(`factura_${servicio}_${periodo}`)?.value);
            const validacion = document.getElementById(`validacionPeriodo_${servicio}_${periodo}`);
            const mensajes_periodo = [];
            const tiene_algun_dato = Boolean(fecha_inicio || fecha_fin || consumo !== null || importe !== null);

            if (fecha_inicio && fecha_inicio > max_fecha) {
                mensajes_periodo.push(`La fecha de inicio no puede ser posterior al ${max_fecha}.`);
            }
            if (fecha_fin && fecha_fin > max_fecha) {
                mensajes_periodo.push(`La fecha de fin no puede ser posterior al ${max_fecha}.`);
            }
            if (fecha_inicio && fecha_fin && fecha_fin < fecha_inicio) {
                mensajes_periodo.push("La fecha de fin no puede ser anterior a la fecha de inicio.");
            }
            if ((fecha_inicio && !fecha_fin) || (!fecha_inicio && fecha_fin)) {
                mensajes_periodo.push("Capture ambas fechas del periodo.");
            }
            if (consumo !== null && consumo < 0) {
                mensajes_periodo.push("El consumo no puede ser negativo.");
            }
            if (importe !== null && importe < 0) {
                mensajes_periodo.push("El importe no puede ser negativo.");
            }
            if (tiene_algun_dato && (consumo === null || importe === null)) {
                mensajes_periodo.push("Capture consumo e importe para completar el periodo.");
            }

            if (fecha_inicio && fecha_fin && fecha_fin >= fecha_inicio) {
                const clave = `${fecha_inicio}|${fecha_fin}`;
                if (claves_periodo.has(clave)) {
                    mensajes_periodo.push(`Periodo duplicado con el Periodo ${claves_periodo.get(clave)}.`);
                } else {
                    claves_periodo.set(clave, periodo);
                }
            }

            const completo = Boolean(
                fecha_inicio &&
                fecha_fin &&
                fecha_fin >= fecha_inicio &&
                fecha_inicio <= max_fecha &&
                fecha_fin <= max_fecha &&
                consumo !== null &&
                consumo >= 0 &&
                importe !== null &&
                importe >= 0 &&
                mensajes_periodo.length === 0
            );
            if (completo) validos_unicos++;
            if (mensajes_periodo.length > 0) hay_errores_periodo = true;

            if (validacion) {
                validacion.textContent = mensajes_periodo.join(" ");
                validacion.classList.toggle("tiene-alerta", mensajes_periodo.length > 0);
            }

            const registro = {
                servicio,
                periodo,
                fechaInicio: fecha_inicio,
                fechaFin: fecha_fin,
                consumo,
                importe,
                completo
            };
            periodos_servicio.push(registro);
            if (tiene_algun_dato) periodos_con_datos.push(registro);
        }

        const tiene_datos_servicio = Boolean(
            numero ||
            tipo_servicio ||
            tarifa ||
            demanda !== null ||
            periodos_servicio.some(item => item.consumo !== null || item.importe !== null || item.fechaInicio || item.fechaFin)
        );
        if (tiene_datos_servicio) servicios_con_datos++;

        const cumple_minimo = ["mensual", "bimestral"].includes(info.clave) && validos_unicos >= info.inicial;
        const servicio_completo = Boolean(
            /^\d{12}$/.test(numero) &&
            tipo_servicio &&
            tarifa &&
            cumple_minimo &&
            !hay_errores_periodo &&
            mensajes_servicio.length === 0
        );

        if (!tiene_datos_servicio) {
            actualizar_badge_estado_servicio(servicio, "pendiente");
        } else if (servicio_completo) {
            actualizar_badge_estado_servicio(servicio, "guardado");
        } else {
            actualizar_badge_estado_servicio(servicio, "captura");
        }

        if (alerta) {
            if (tipo_servicio && ["mensual", "bimestral"].includes(info.clave) && validos_unicos < info.inicial) {
                mensajes_servicio.push(`Faltan ${info.inicial - validos_unicos} periodo(s) válido(s) para tarifa ${info.etiqueta.toLowerCase()}.`);
            }
            alerta.textContent = mensajes_servicio.join(" ");
            alerta.classList.toggle("tiene-alerta", mensajes_servicio.length > 0);
        }

        servicios_evaluados.push({
            servicio,
            numero,
            tipoServicio: tipo_servicio,
            tarifa,
            demanda,
            validosUnicos: validos_unicos,
            minimoRequerido: info.inicial,
            completo: servicio_completo,
            periodos: periodos_servicio,
            mensajesServicio: mensajes_servicio
        });
    }

    const panel_resultados = document.getElementById("resultadosServicios");
    const hay_actividad = servicios_con_datos > 0 || periodos_con_datos.length > 0;
    if (panel_resultados) panel_resultados.hidden = !hay_actividad;

    const campos_servicios = capture_services_snapshot();
    campos_servicios.cantidadMedidores = String(cantidad_servicios);
    const datos_generales = window.AEEHState?.getModuleFields("datos_generales.html", ["superficieConstruida"]) || {};
    const anual = window.AEEHAnnualEnergy?.calcularDesdeCampos({
        servicios: campos_servicios,
        superficieConstruida: datos_generales.superficieConstruida
    }) || { disponible: false, razon: "Sin información de consumo capturada." };

    const demandas = servicios_evaluados.map(item => item.demanda).filter(valor => valor !== null && valor >= 0);
    const config_generacion = read_generation_config();
    const resumen = {
        cantidadServicios: cantidad_servicios,
        serviciosEvaluados: servicios_evaluados,
        periodosConDatos: periodos_con_datos,
        anual,
        demandaMaxima: demandas.length ? Math.max(...demandas) : null
    };
    ultimo_resumen_servicios = resumen;

    const poner = (id, valor) => {
        const input = document.getElementById(id);
        if (input) input.value = valor;
    };

    if (anual.disponible) {
        poner("resultadoConsumoAnual", `${formatear_numero(anual.consumoAnual)} kWh`);
        poner("resultadoConsumoPromedio", `${formatear_numero(anual.consumoAnual / Math.max(1, anual.serviciosValidados || 1))} kWh/año`);
        const importes_anuales = anual.servicios
            .filter(item => item.disponible && item.importeAnual !== null)
            .map(item => item.importeAnual);
        if (importes_anuales.length === anual.serviciosValidados && importes_anuales.length > 0) {
            const total_importe = importes_anuales.reduce((total, valor) => total + valor, 0);
            poner("resultadoFacturacionAnual", `$${formatear_numero(total_importe)}`);
            poner("resultadoFacturacionPromedio", `$${formatear_numero(total_importe / importes_anuales.length)}/año`);
        } else {
            poner("resultadoFacturacionAnual", "Pendiente");
            poner("resultadoFacturacionPromedio", "Pendiente");
        }
    } else {
        poner("resultadoConsumoAnual", "Pendiente");
        poner("resultadoConsumoPromedio", "Pendiente");
        poner("resultadoFacturacionAnual", "Pendiente");
        poner("resultadoFacturacionPromedio", "Pendiente");
    }

    poner(
        "resultadoDemandaMaxima",
        resumen.demandaMaxima === null ? "Pendiente" : `${formatear_numero(resumen.demandaMaxima)} kW`
    );

    if (config_generacion.tieneGeneracion === "no") {
        poner("resultadoCapacidadGeneracion", "No aplica");
    } else if (config_generacion.capacidadInstalada) {
        poner(
            "resultadoCapacidadGeneracion",
            config_generacion.capacidadInstalada.includes("kW")
                ? config_generacion.capacidadInstalada
                : `${config_generacion.capacidadInstalada} kW`
        );
    } else {
        poner("resultadoCapacidadGeneracion", "Pendiente");
    }

    return resumen;
}

async function guardar_recibo_seleccionado(input) {
    const file = input.files && input.files[0];
    const servicio = parseInt(input.dataset.servicio, 10) || 1;
    const periodo = parseInt(input.dataset.periodo, 10) || 1;
    const service_id = input.dataset.serviceId || ensure_service_id(servicio);
    const period_id = input.dataset.periodId || ensure_period_id(service_id, periodo);
    const estado = document.getElementById(`estadoRecibo_${servicio}_${periodo}`);

    if (!file || !window.AEEHRecibosDB) return;
    if (estado) estado.textContent = "Guardando recibo localmente...";

    try {
        await window.AEEHRecibosDB.saveReceipt({
            serviceId: service_id,
            periodId: period_id,
            servicio,
            periodo,
            file
        });
        input.value = "";
        await actualizar_lista_recibos();
    } catch (error) {
        if (estado) {
            estado.textContent = error.message || "No fue posible conservar el recibo en este navegador.";
        }
    }
}

async function actualizar_lista_recibos() {
    if (!window.AEEHRecibosDB) return;
    let recibos = [];
    try {
        recibos = await window.AEEHRecibosDB.listReceipts();
    } catch (error) {
        recibos = [];
    }

    const active_lookup = new Map();
    Object.entries(service_identity_map.activeByIndex).forEach(([raw_servicio, service_id]) => {
        const servicio = parseInt(raw_servicio, 10);
        const periods = period_identity_map.activeByService[service_id] || {};
        Object.entries(periods).forEach(([raw_periodo, period_id]) => {
            active_lookup.set(`${service_id}:${period_id}`, {
                servicio,
                periodo: parseInt(raw_periodo, 10)
            });
        });
    });

    document.querySelectorAll(".recibo-estado").forEach(contenedor => {
        contenedor.replaceChildren();
    });

    const archivados = [];
    recibos.forEach(recibo => {
        const key = `${recibo.serviceId}:${recibo.periodId}`;
        const activo = active_lookup.get(key);
        if (!activo) {
            archivados.push(recibo);
            return;
        }
        const destino = document.getElementById(`estadoRecibo_${activo.servicio}_${activo.periodo}`);
        if (!destino) return;
        destino.appendChild(crear_elemento_recibo(recibo));
    });

    const panel_archivados = document.getElementById("panelRecibosArchivados");
    const lista_archivados = document.getElementById("listaRecibosArchivados");
    if (!panel_archivados || !lista_archivados) return;
    lista_archivados.replaceChildren();
    panel_archivados.hidden = archivados.length === 0;
    archivados.forEach(recibo => {
        const fila = document.createElement("div");
        fila.className = "recibo-archivado-item";
        const contexto = document.createElement("strong");
        contexto.textContent = `${describe_service_by_id(recibo.serviceId)} · ${recibo.periodId}`;
        fila.append(contexto, crear_elemento_recibo(recibo));
        lista_archivados.appendChild(fila);
    });
}

function crear_elemento_recibo(recibo) {
    const envoltorio = document.createElement("div");
    envoltorio.className = "recibo-item";

    const nombre = document.createElement("span");
    nombre.className = "recibo-nombre";
    nombre.textContent = recibo.fileName || "Recibo adjunto";

    const acciones = document.createElement("div");
    acciones.className = "recibo-acciones";

    const abrir = document.createElement("button");
    abrir.type = "button";
    abrir.className = "btn-recibo-secundario";
    abrir.dataset.appStateIgnoreClick = "";
    abrir.textContent = "Ver";
    abrir.addEventListener("click", () => abrir_recibo_local(recibo.id));

    const eliminar = document.createElement("button");
    eliminar.type = "button";
    eliminar.className = "btn-recibo-eliminar";
    eliminar.dataset.appStateIgnoreClick = "";
    eliminar.textContent = "Eliminar";
    eliminar.addEventListener("click", async () => {
        await window.AEEHRecibosDB.deleteReceipt(recibo.id);
        await actualizar_lista_recibos();
    });

    acciones.append(abrir, eliminar);
    envoltorio.append(nombre, acciones);
    return envoltorio;
}

async function abrir_recibo_local(id) {
    if (!window.AEEHRecibosDB) return;
    const registro = await window.AEEHRecibosDB.getReceipt(id);
    if (!registro?.blob) return;
    const url = URL.createObjectURL(registro.blob);
    window.open(url, "_blank", "noopener,noreferrer");
    setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function sincronizar_censos_con_servicios() {
    if (!window.AEEHState) return;
    const store = window.AEEHState.getModuleData(censo_module, "censosPorServicio");
    if (!store || typeof store !== "object") return;
    const active_ids = new Set(Object.values(service_identity_map.activeByIndex));
    const unassigned = Array.isArray(store.unassigned) ? [...store.unassigned] : [];
    Object.entries(store.services || {}).forEach(([service_id, census]) => {
        if (active_ids.has(service_id)) return;
        if (!unassigned.some(item => item.previousServiceId === service_id)) {
            unassigned.push({
                previousServiceId: service_id,
                previousLabel: describe_service_by_id(service_id),
                census,
                detachedAt: new Date().toISOString()
            });
        }
        delete store.services[service_id];
    });
    store.unassigned = unassigned;
    window.AEEHState.setModuleData(censo_module, "censosPorServicio", store);
}

function actualizar_indicador_etapas() {
    const indice_actual = modulos_expediente.indexOf(servicios_module);
    const indicador = document.getElementById("numeroPagina");
    if (indicador && indice_actual !== -1) {
        indicador.textContent = `Página ${indice_actual + 1} de ${modulos_expediente.length}`;
    }

    document.querySelectorAll(".etapas .etapa").forEach((boton, indice) => {
        const modulo = modulos_expediente[indice];
        boton.classList.remove("activa", "completada", "pendiente");
        if (indice === indice_actual) {
            boton.classList.add("activa");
            boton.setAttribute("aria-current", "page");
            return;
        }
        boton.removeAttribute("aria-current");
        if (indice < indice_actual || (modulo && window.AEEHState?.hasModuleState(modulo))) {
            boton.classList.add("completada");
        } else {
            boton.classList.add("pendiente");
        }
    });
}

function inicializar_ayudas_servicios() {
    window.AEEHTooltip?.inicializarLista([
        ["ayudaCantidadMedidoresBoton", "ayudaCantidadMedidores"],
        ["ayudaAsociacionGeneracionBoton", "ayudaAsociacionGeneracion"]
    ]);
}

function guardar() {
    if (!window.AEEHState) return false;
    persist_service_identities();
    persist_period_identities();
    persist_asociacion_generacion();
    sincronizar_censos_con_servicios();
    const resumen = evaluar_servicios_y_resultados();
    const firmas = {};
    resumen.serviciosEvaluados.forEach(item => {
        const sid = service_identity_map.activeByIndex[item.servicio];
        if (sid && item.completo) {
            firmas[sid] = {
                numero: item.numero,
                tarifa: item.tarifa,
                validosUnicos: item.validosUnicos
            };
        }
    });
    window.AEEHState.setModuleData(servicios_module, guardados_por_servicio_key, { version: 1, byService: firmas });
    const guardado = window.AEEHState.save(servicios_module);
    actualizar_indicador_etapas();
    const estado = document.getElementById("estadoGuardadoServicios");
    if (estado) {
        estado.textContent = guardado
            ? "Información de servicios eléctricos conservada en esta sesión."
            : "No fue posible conservar los servicios eléctricos en esta sesión.";
    }
    return guardado;
}

function regresar() {
    guardar();
    window.location.href = "sistema_generacion.html";
}

function continuar() {
    if (!guardar()) return;
    const resumen = ultimo_resumen_servicios || evaluar_servicios_y_resultados();
    const incompletos = resumen.serviciosEvaluados.filter(item => !item.completo);
    if (incompletos.length > 0) {
        const estado = document.getElementById("estadoGuardadoServicios");
        if (estado) {
            estado.textContent = `Revise los pendientes en Servicio(s): ${incompletos.map(item => item.servicio).join(", ")} antes de continuar.`;
        }
        return;
    }
    const config = read_generation_config();
    if (config.interconectado && asociacion_generacion.estado !== "confirmada") {
        const estado = document.getElementById("estadoAsociacionGeneracionGlobal");
        if (estado) {
            estado.textContent = "Seleccione y confirme el servicio eléctrico conectado al sistema de generación antes de continuar.";
        }
        document.getElementById("asociacionGeneracionGlobal")?.scrollIntoView({ behavior: "smooth", block: "center" });
        return;
    }
    window.location.href = "evaluacion_sitio.html";
}

document.addEventListener("DOMContentLoaded", () => {
    const stored_fields = window.AEEHState?.getModuleFields(servicios_module) || {};
    service_identity_map = normalize_service_identities(
        window.AEEHState?.getModuleData(servicios_module, service_identities_key)
    );
    period_identity_map = normalize_period_identities(
        window.AEEHState?.getModuleData(servicios_module, period_identities_key)
    );
    asociacion_generacion = normalize_asociacion_generacion(
        window.AEEHState?.getModuleData(servicios_module, asociacion_generacion_key)
    );

    const cantidad = Math.min(50, Math.max(1, parseInt(stored_fields.cantidadMedidores, 10) || 1));
    const cantidad_input = document.getElementById("cantidadMedidores");
    if (cantidad_input) cantidad_input.value = String(cantidad);

    generarServicios({ storedFields: stored_fields });
    inicializar_ayudas_servicios();
    actualizar_indicador_etapas();

    document.getElementById("contenedorServicios")?.addEventListener("input", event => {
        if (event.target?.id?.startsWith("servicio_")) {
            actualizar_asociacion_generacion_ui();
        }
        evaluar_servicios_y_resultados();
    });
    document.getElementById("contenedorServicios")?.addEventListener("change", () => {
        actualizar_asociacion_generacion_ui();
        evaluar_servicios_y_resultados();
    });
});

window.addEventListener("pageshow", event => {
    if (event.persisted) {
        actualizar_asociacion_generacion_ui();
        evaluar_servicios_y_resultados();
        actualizar_lista_recibos();
    }
});

const nombre =
    window.AEEHSecurity?.getCurrentIdentity()?.displayName || "";
if (nombre) {
    document.getElementById("nombreUsuario").textContent =
        nombre;
}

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