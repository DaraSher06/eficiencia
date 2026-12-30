const GENERACION_MODULE = "sistema_generacion.html";
const SERVICIOS_MODULE = "servicios_electricos.html";
const GENERACION_ALLOWED_KEYS = [
    "tieneGeneracion",
    "tipoSistema",
    "capacidadInstalada",
    "fechaInstalacion",
    "numeroPaneles",
    "potenciaPanelW",
    "numeroInversores",
    "capacidadInversores",
    "numeroAerogeneradores",
    "potenciaAerogenerador",
    "alturaTorre",
    "combustibleCogeneracion",
    "potenciaElectrica",
    "potenciaTermica",
    "tipoMotorTurbina",
    "combustibleEmergencia",
    "marcaGenerador",
    "modeloGenerador",
    "capacidadGenerador",
    "otroTipoSistema",
    "descripcionOtroSistema",
    "sistemaEnOperacion",
    "esquemaOperacion"
];
const CAMPOS_SOLO_GENERACION = GENERACION_ALLOWED_KEYS.filter(key => key !== "tieneGeneracion");
const MODALIDADES_CONEXION_ACTUALES = new Set([
    "Interconectado a la Red (On-Grid)",
    "Sistema Aislado (Off-Grid)",
    "Sistema Híbrido",
    "Se desconoce"
]);
const ETIQUETAS_TIPO_HISTORICO = {
    emergencia: "Planta de emergencia (valor histórico conservado)",
    fotovoltaico: "Fotovoltaico",
    eolico: "Eólico",
    cogeneracion: "Cogeneración",
    otro: "Otro"
};

let tipoSistemaHistorico = "";
let esquemaOperacionHistorico = "";
let snapshotGeneracionConfirmada = null;

function obtenerSnapshotGeneracion() {
    const campos = {};
    GENERACION_ALLOWED_KEYS.forEach(id => {
        const elemento = document.getElementById(id);
        if (elemento) campos[id] = String(elemento.value ?? "");
    });
    return {
        campos,
        tipoSistemaHistorico,
        esquemaOperacionHistorico
    };
}

function esSistemaRenovableDeclarado() {
    return document.getElementById("tieneGeneracion")?.value === "si";
}

function esSistemaInterconectadoDeclarado() {
    if (!esSistemaRenovableDeclarado()) return false;
    const modalidadActual = document.getElementById("esquemaOperacion")?.value || "";
    const modalidadEfectiva = modalidadActual || esquemaOperacionHistorico;
    return modalidadEfectiva === "Interconectado a la Red (On-Grid)" ||
        modalidadEfectiva === "Sistema Híbrido";
}

function tipoSistemaEfectivo() {
    return document.getElementById("tipoSistema")?.value || tipoSistemaHistorico || "";
}

function limpiarCamposGeneracion() {
    CAMPOS_SOLO_GENERACION.forEach(id => {
        const elemento = document.getElementById(id);
        if (elemento) elemento.value = "";
    });
    tipoSistemaHistorico = "";
    esquemaOperacionHistorico = "";
    actualizarNotaValorHistorico("tipoSistemaValorHistorico", "");
    actualizarNotaValorHistorico("esquemaOperacionValorHistorico", "");
}

function actualizarEstadoExistenciaGeneracion(valor) {
    const nota = document.getElementById("estadoExistenciaGeneracion");
    if (!nota) return;
    if (valor === "no") {
        nota.textContent = "Sin sistema de generación eléctrica renovable; los campos técnicos quedan ocultos y no aplican.";
        return;
    }
    if (valor === "si") {
        nota.textContent = "Capture las características del sistema de generación eléctrica renovable instalado.";
        return;
    }
    nota.textContent = "Seleccione si el inmueble cuenta con un sistema de generación eléctrica renovable.";
}

function actualizarNotaValorHistorico(id, texto) {
    const nota = document.getElementById(id);
    if (!nota) return;
    nota.textContent = texto;
    nota.hidden = !texto;
}

function mostrarGeneracion(options = {}) {
    const select = document.getElementById("tieneGeneracion");
    if (!select) return;
    const valor = select.value;
    if (valor !== "si" && !options.preserveHiddenValues) {
        limpiarCamposGeneracion();
    }
    document.querySelectorAll(".generacion-detalle").forEach(seccion => {
        seccion.style.display = valor === "si" ? "block" : "none";
    });
    actualizarEstadoExistenciaGeneracion(valor);
    mostrarCaracteristicasSistema();
}

function mostrarCaracteristicasSistema() {
    const tiene = document.getElementById("tieneGeneracion")?.value;
    const tipo = tipoSistemaEfectivo();
    const card = document.getElementById("cardCaracteristicasEspecificas");
    if (!card) return;

    const titulos = {
        fotovoltaico: "Características del Sistema Fotovoltaico",
        eolico: "Características del Sistema Eólico",
        cogeneracion: "Características del Sistema de Cogeneración",
        emergencia: "Características de la Planta de Emergencia",
        otro: "Características de Otro Sistema"
    };

    document.querySelectorAll(".sistema-opcion").forEach(bloque => {
        bloque.classList.remove("activo");
    });

    if (tiene !== "si" || !tipo) {
        card.style.display = "none";
        return;
    }

    const activo = document.querySelector(`.sistema-opcion[data-sistema="${tipo}"]`);
    if (activo) {
        document.getElementById("tituloCaracteristicas").textContent = titulos[tipo] || "Características específicas";
        activo.classList.add("activo");
        card.style.display = "block";
    } else {
        card.style.display = "none";
    }
}

function aplicarValoresHistoricosConservados() {
    const guardados = window.AEEHState?.getModuleFields(GENERACION_MODULE, GENERACION_ALLOWED_KEYS) || {};
    const selectTipo = document.getElementById("tipoSistema");
    if (selectTipo && !selectTipo.value && guardados.tipoSistema) {
        tipoSistemaHistorico = String(guardados.tipoSistema);
        const etiqueta = ETIQUETAS_TIPO_HISTORICO[tipoSistemaHistorico] || tipoSistemaHistorico;
        actualizarNotaValorHistorico(
            "tipoSistemaValorHistorico",
            `Valor histórico conservado: ${etiqueta}. Seleccione un tipo de la lista si desea reemplazarlo.`
        );
    }

    const selectModalidad = document.getElementById("esquemaOperacion");
    if (selectModalidad && !selectModalidad.value && guardados.esquemaOperacion && !MODALIDADES_CONEXION_ACTUALES.has(guardados.esquemaOperacion)) {
        esquemaOperacionHistorico = String(guardados.esquemaOperacion);
        actualizarNotaValorHistorico(
            "esquemaOperacionValorHistorico",
            `Valor histórico conservado: ${esquemaOperacionHistorico}. Seleccione una modalidad vigente si desea actualizarla.`
        );
    }
}

function inicializarAyudasSistemaGeneracion() {
    window.AEEHTooltip?.inicializarLista([
        ["ayudaCapacidadInstaladaBoton", "ayudaCapacidadInstalada"],
        ["ayudaEsquemaOperacionBoton", "ayudaEsquemaOperacion"]
    ]);
}

function regresar() {
    guardar();
    window.location.href = "geolocalizacion.html";
}

function sincronizarEstadoAsociacionServicios() {
    if (!window.AEEHState) return;
    const asociacion = window.AEEHState.getModuleData(SERVICIOS_MODULE, "asociacionGeneracion") || {};
    const snapshotActual = obtenerSnapshotGeneracion();
    const huboCambioRelevante = snapshotGeneracionConfirmada !== null &&
        JSON.stringify(snapshotActual) !== JSON.stringify(snapshotGeneracionConfirmada);
    const interconectado = esSistemaInterconectadoDeclarado();
    const teniaAsociacion = Boolean(asociacion.serviceId || asociacion.estado || asociacion.interconectado);
    if (!interconectado && !teniaAsociacion && !huboCambioRelevante) {
        snapshotGeneracionConfirmada = snapshotActual;
        return;
    }

    let nextState = asociacion.estado || "";
    if (!interconectado && (asociacion.serviceId || asociacion.estado === "confirmada" || asociacion.estado === "pendiente")) {
        nextState = "no-aplica";
    } else if (interconectado) {
        if (huboCambioRelevante && asociacion.estado === "confirmada") {
            nextState = "reconfirmar";
        } else if (!asociacion.serviceId && (!nextState || nextState === "no-aplica")) {
            nextState = "pendiente";
        }
    }

    window.AEEHState.setModuleData(SERVICIOS_MODULE, "asociacionGeneracion", {
        ...asociacion,
        interconectado,
        estado: nextState,
        requiereRevision: huboCambioRelevante || nextState === "pendiente" || nextState === "reconfirmar",
        updatedAt: new Date().toISOString()
    });
    snapshotGeneracionConfirmada = snapshotActual;
}

function guardar() {
    if (!window.AEEHState) return false;
    window.AEEHState.save(GENERACION_MODULE);
    window.AEEHState.setModuleData(GENERACION_MODULE, "sistemaGeneracion", {
        tieneGeneracion: document.getElementById("tieneGeneracion")?.value || "",
        tipoSistema: tipoSistemaEfectivo(),
        esquemaOperacion: document.getElementById("esquemaOperacion")?.value || esquemaOperacionHistorico || "",
        interconectado: esSistemaInterconectadoDeclarado(),
        updatedAt: new Date().toISOString()
    });
    if (tipoSistemaHistorico && !document.getElementById("tipoSistema")?.value) {
        const current = window.AEEHState.getAllModules()[GENERACION_MODULE];
        if (current?.fields) {
            current.fields.tipoSistema = tipoSistemaHistorico;
        }
    }
    if (esquemaOperacionHistorico && !document.getElementById("esquemaOperacion")?.value) {
        const current = window.AEEHState.getAllModules()[GENERACION_MODULE];
        if (current?.fields) {
            current.fields.esquemaOperacion = esquemaOperacionHistorico;
        }
    }
    const guardado = window.AEEHState.save(GENERACION_MODULE);
    sincronizarEstadoAsociacionServicios();
    const estado = document.getElementById("estadoGuardadoGeneracion");
    if (estado) {
        estado.textContent = guardado
            ? "Información de generación conservada en esta sesión."
            : "No fue posible conservar la información en esta sesión.";
    }
    return guardado;
}

function continuar() {
    if (!guardar()) return;
    window.location.href = "servicios_electricos.html";
}

document.addEventListener("DOMContentLoaded", () => {
    window.AEEHState?.restore(GENERACION_MODULE);
    aplicarValoresHistoricosConservados();
    inicializarAyudasSistemaGeneracion();
    mostrarGeneracion({ preserveHiddenValues: true });
    snapshotGeneracionConfirmada = obtenerSnapshotGeneracion();
    document.getElementById("tipoSistema")?.addEventListener("change", event => {
        if (event.target.value) {
            tipoSistemaHistorico = "";
            actualizarNotaValorHistorico("tipoSistemaValorHistorico", "");
        }
    });
    document.getElementById("esquemaOperacion")?.addEventListener("change", event => {
        if (event.target.value) {
            esquemaOperacionHistorico = "";
            actualizarNotaValorHistorico("esquemaOperacionValorHistorico", "");
        }
    });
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