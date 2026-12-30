const evaluacion_module = "evaluacion_sitio.html";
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
const max_fotos_cubierta = 5;
const max_bytes_foto_cubierta = 5 * 1024 * 1024;
const data_url_imagen_segura = /^data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/=]+$/i;
const tipos_cubierta_validos = new Set(["plana", "dosAguas", "tresAguas", "masDeTresCaidas"]);
const orientaciones_validas = new Set(["Norte", "Sur", "Este", "Oeste"]);

let fotos_cubierta = [];
let boton_disparador_modal = null;
let orientacion_historica_conservada = "";
let tipo_cubierta_historico = "";

function normalizar_tipo_cubierta(valor) {
    const limpio = String(valor ?? "").trim();
    if (tipos_cubierta_validos.has(limpio)) return limpio;
    const equivalencias = {
        Plana: "plana",
        "A dos aguas": "dosAguas",
        "A tres aguas": "tresAguas",
        "Más de tres caídas": "masDeTresCaidas"
    };
    return equivalencias[limpio] || "";
}

function cubierta_requiere_orientacion(tipo_cubierta) {
    return tipo_cubierta === "dosAguas" || tipo_cubierta === "tresAguas" || tipo_cubierta === "masDeTresCaidas";
}

function actualizar_condicional_tipo_cubierta(options = {}) {
    const select_tipo = document.getElementById("tipoCubierta");
    const campo_orientacion = document.getElementById("campoOrientacionCubierta");
    const select_orientacion = document.getElementById("orientacionPredominante");
    const estado = document.getElementById("estadoTipoCubierta");
    const nota_historica = document.getElementById("orientacionHistoricaConservada");
    if (!select_tipo || !campo_orientacion || !select_orientacion) return;

    const tipo_normalizado = normalizar_tipo_cubierta(select_tipo.value);
    if (tipo_normalizado !== select_tipo.value) {
        if (select_tipo.value && !tipo_normalizado) {
            tipo_cubierta_historico = select_tipo.value;
        }
        select_tipo.value = tipo_normalizado;
    }

    const requiere_orientacion = cubierta_requiere_orientacion(tipo_normalizado);
    campo_orientacion.hidden = !requiere_orientacion;
    campo_orientacion.style.display = requiere_orientacion ? "flex" : "none";

    if (!requiere_orientacion) {
        if (options.clearWhenNotApplicable !== false && select_orientacion.value) {
            select_orientacion.value = "";
        }
        orientacion_historica_conservada = "";
        if (nota_historica) nota_historica.hidden = true;
        if (estado) {
            if (tipo_normalizado === "plana") {
                estado.textContent = "Cubierta plana: la orientación de losa inclinada no aplica.";
            } else if (tipo_cubierta_historico) {
                estado.textContent = `Valor histórico conservado (${tipo_cubierta_historico}); seleccione el tipo de cubierta actual.`;
            } else {
                estado.textContent = "Seleccione el tipo de cubierta para indicar si aplica orientación de losa inclinada.";
            }
        }
        return;
    }

    if (estado) {
        estado.textContent = "Cubierta inclinada: indique la orientación cardinal de la losa inclinada de mayor superficie.";
    }
    if (nota_historica) {
        nota_historica.hidden = !orientacion_historica_conservada;
    }
}

function restaurar_estado_condicional_cubierta() {
    const select_tipo = document.getElementById("tipoCubierta");
    const select_orientacion = document.getElementById("orientacionPredominante");
    if (!select_tipo || !select_orientacion) return;

    const guardados = window.AEEHState?.getModuleFields(evaluacion_module, [
        "tipoCubierta",
        "orientacionPredominante"
    ]) || {};

    if (guardados.tipoCubierta && !normalizar_tipo_cubierta(guardados.tipoCubierta)) {
        tipo_cubierta_historico = String(guardados.tipoCubierta);
    }

    if (guardados.orientacionPredominante === "Ninguno") {
        select_orientacion.value = "";
        orientacion_historica_conservada = "Ninguno";
    } else if (guardados.orientacionPredominante && !orientaciones_validas.has(guardados.orientacionPredominante)) {
        select_orientacion.value = "";
        orientacion_historica_conservada = String(guardados.orientacionPredominante);
    }

    actualizar_condicional_tipo_cubierta({ clearWhenNotApplicable: false });
}

function verificarSombra() {
    const sombra = document.getElementById("sombraSitio");
    const detalle = document.getElementById("detalleSombraSitio");
    const especificacion = document.getElementById("especificacionSombra");
    if (!sombra || !detalle) return;
    const tiene_sombra = sombra.value === "Sí";
    detalle.style.display = tiene_sombra ? "flex" : "none";
    if (!tiene_sombra && especificacion && especificacion.value) {
        especificacion.value = "";
    }
}

function es_imagen_segura(data_url) {
    return typeof data_url === "string" && data_url_imagen_segura.test(data_url.trim());
}

function leer_archivo_como_data_url(archivo) {
    return new Promise((resolve, reject) => {
        const lector = new FileReader();
        lector.onload = () => resolve(String(lector.result || ""));
        lector.onerror = () => reject(new Error("No se pudo leer la fotografía seleccionada."));
        lector.readAsDataURL(archivo);
    });
}

function actualizar_indicador_etapas() {
    const indice_actual = modulos_expediente.indexOf(evaluacion_module);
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

function cerrar_modal_foto() {
    const modal = document.getElementById("modalFotoCubierta");
    const imagen = document.getElementById("imagenAmpliadaCubierta");
    if (!modal) return;
    if (modal.open && typeof modal.close === "function") {
        modal.close();
    } else {
        modal.removeAttribute("open");
    }
    if (imagen) {
        imagen.removeAttribute("src");
        imagen.alt = "";
    }
    if (boton_disparador_modal && typeof boton_disparador_modal.focus === "function") {
        boton_disparador_modal.focus();
    }
    boton_disparador_modal = null;
}

function abrir_modal_foto(foto, boton) {
    const modal = document.getElementById("modalFotoCubierta");
    const imagen = document.getElementById("imagenAmpliadaCubierta");
    if (!modal || !imagen || !es_imagen_segura(foto?.dataUrl)) return;
    boton_disparador_modal = boton || document.activeElement;
    imagen.src = foto.dataUrl;
    imagen.alt = foto.name
        ? `Vista ampliada de ${foto.name}`
        : "Vista ampliada de la fotografía de referencia de la azotea";
    if (typeof modal.showModal === "function") {
        modal.showModal();
    } else {
        modal.setAttribute("open", "");
    }
    document.getElementById("cerrarModalFotoCubierta")?.focus();
}

function renderizar_galeria_fotos_cubierta(mensaje_extra = "") {
    const galeria = document.getElementById("galeriaFotosCubierta");
    const estado = document.getElementById("estadoFotosCubierta");
    if (!galeria) return;

    galeria.replaceChildren();
    fotos_cubierta.forEach((foto, indice) => {
        if (!es_imagen_segura(foto.dataUrl)) return;
        const tarjeta = document.createElement("figure");
        tarjeta.className = "app-photo-item foto-cubierta-item";

        const boton = document.createElement("button");
        boton.type = "button";
        boton.className = "foto-cubierta-boton";
        boton.dataset.appStateIgnoreClick = "";
        boton.setAttribute(
            "aria-label",
            `Ampliar fotografía ${indice + 1} de ${fotos_cubierta.length}${foto.name ? `: ${foto.name}` : ""}`
        );
        boton.addEventListener("click", () => abrir_modal_foto(foto, boton));

        const imagen = document.createElement("img");
        imagen.src = foto.dataUrl;
        imagen.alt = foto.name
            ? `Fotografía de azotea ${indice + 1}: ${foto.name}`
            : `Fotografía de azotea ${indice + 1}`;
        boton.appendChild(imagen);

        const pie = document.createElement("figcaption");
        pie.textContent = foto.name || `Fotografía ${indice + 1}`;

        const eliminar = document.createElement("button");
        eliminar.type = "button";
        eliminar.className = "btn-eliminar-foto";
        eliminar.dataset.appStateIgnoreClick = "";
        eliminar.textContent = "Quitar";
        eliminar.setAttribute(
            "aria-label",
            `Quitar fotografía ${indice + 1}${foto.name ? `: ${foto.name}` : ""}`
        );
        eliminar.addEventListener("click", () => {
            fotos_cubierta = fotos_cubierta.filter((_, pos) => pos !== indice);
            guardar_fotos_cubierta();
            renderizar_galeria_fotos_cubierta();
            actualizar_indicador_etapas();
        });

        tarjeta.append(boton, pie, eliminar);
        galeria.appendChild(tarjeta);
    });

    if (estado) {
        const base = fotos_cubierta.length
            ? `${fotos_cubierta.length} de ${max_fotos_cubierta} fotografía(s) de azotea en sesión. Seleccione una miniatura para ampliarla.`
            : "No hay fotografías de azotea seleccionadas.";
        estado.textContent = mensaje_extra ? `${base} ${mensaje_extra}` : base;
    }
}

function guardar_fotos_cubierta() {
    window.AEEHState?.setModuleData(
        evaluacion_module,
        "fotosCubierta",
        fotos_cubierta.length ? fotos_cubierta : null,
        { sessionOnly: true }
    );
}

function restaurar_fotos_cubierta() {
    const guardadas = window.AEEHState?.getModuleData?.(evaluacion_module, "fotosCubierta", { sessionOnly: true });
    if (Array.isArray(guardadas) && guardadas.length) {
        fotos_cubierta = guardadas
            .filter(foto => foto && es_imagen_segura(foto.dataUrl))
            .slice(0, max_fotos_cubierta);
        return;
    }
    const legadas = typeof window.AEEHState?.getModulePreviews === "function"
        ? window.AEEHState.getModulePreviews(evaluacion_module) || []
        : [];
    fotos_cubierta = legadas
        .filter(foto => foto && es_imagen_segura(foto.dataUrl))
        .slice(0, max_fotos_cubierta);
    if (fotos_cubierta.length) {
        guardar_fotos_cubierta();
    }
}

async function manejar_seleccion_fotos_cubierta(event) {
    const input = event.target;
    const seleccionados = Array.from(input.files || []);
    if (!seleccionados.length) return;

    const rechazados = [];
    for (const archivo of seleccionados) {
        if (fotos_cubierta.length >= max_fotos_cubierta) {
            rechazados.push(`máximo ${max_fotos_cubierta} fotografías permitidas`);
            break;
        }
        if (archivo.type && !archivo.type.startsWith("image/")) {
            rechazados.push(`${archivo.name}: tipo no admitido`);
            continue;
        }
        if (archivo.size > max_bytes_foto_cubierta) {
            rechazados.push(`${archivo.name}: supera 5 MB`);
            continue;
        }
        try {
            const data_url = await leer_archivo_como_data_url(archivo);
            if (!es_imagen_segura(data_url)) {
                rechazados.push(`${archivo.name}: imagen no válida`);
                continue;
            }
            fotos_cubierta.push({
                id: `cubierta-${Date.now()}-${fotos_cubierta.length + 1}`,
                name: archivo.name,
                type: archivo.type || "image/*",
                size: archivo.size,
                dataUrl: data_url
            });
        } catch (error) {
            rechazados.push(`${archivo.name}: no se pudo leer`);
        }
    }

    input.value = "";
    guardar_fotos_cubierta();
    renderizar_galeria_fotos_cubierta(rechazados.length ? `Omitidas: ${rechazados.join("; ")}.` : "");
    actualizar_indicador_etapas();
}

function inicializar_ayudas_evaluacion() {
    window.AEEHTooltip?.inicializarLista([
        ["ayudaEvaluacionAzoteaBoton", "ayudaEvaluacionAzotea"],
        ["ayudaEvaluacionCaracteristicasBoton", "ayudaEvaluacionCaracteristicas"],
        ["ayudaOrientacionCubiertaBoton", "ayudaOrientacionCubierta"],
        ["ayudaEvaluacionInstalacionBoton", "ayudaEvaluacionInstalacion"],
        ["ayudaEvaluacionFotografiasBoton", "ayudaEvaluacionFotografias"]
    ]);
}

function regresar() {
    guardar();
    window.location.href = "servicios_electricos.html";
}

function guardar() {
    if (!window.AEEHState) return false;
    const select_tipo = document.getElementById("tipoCubierta");
    const select_orientacion = document.getElementById("orientacionPredominante");
    const tipo_normalizado = normalizar_tipo_cubierta(select_tipo?.value || "");
    const requiere_orientacion = cubierta_requiere_orientacion(tipo_normalizado);
    if (!requiere_orientacion && select_orientacion) {
        select_orientacion.value = "";
    }
    const guardado = window.AEEHState.save(evaluacion_module);
    if (!requiere_orientacion) {
        const current = window.AEEHState.getAllModules()[evaluacion_module];
        if (current?.fields) {
            current.fields.orientacionPredominante = "";
            window.AEEHState.save(evaluacion_module);
        }
    }
    window.AEEHState.setModuleData(evaluacion_module, "condicionesCubierta", {
        tipoCubierta: tipo_normalizado || tipo_cubierta_historico || "",
        orientacionAplica: requiere_orientacion,
        orientacionPredominante: requiere_orientacion ? (select_orientacion?.value || orientacion_historica_conservada || "") : "",
        updatedAt: new Date().toISOString()
    });
    guardar_fotos_cubierta();
    actualizar_indicador_etapas();
    const estado = document.getElementById("estadoGuardadoEvaluacion");
    if (estado) {
        estado.textContent = guardado
            ? "Evaluación del sitio conservada en esta sesión."
            : "No fue posible conservar la evaluación en esta sesión.";
    }
    return guardado;
}

function continuar() {
    if (!guardar()) return;
    window.location.href = "censo_carga.html";
}

document.addEventListener("DOMContentLoaded", () => {
    window.AEEHState?.restore(evaluacion_module);
    restaurar_estado_condicional_cubierta();
    verificarSombra();
    restaurar_fotos_cubierta();
    renderizar_galeria_fotos_cubierta();
    actualizar_indicador_etapas();
    inicializar_ayudas_evaluacion();

    document.getElementById("tipoCubierta")?.addEventListener("change", () => {
        tipo_cubierta_historico = "";
        actualizar_condicional_tipo_cubierta({ clearWhenNotApplicable: true });
    });
    document.getElementById("orientacionPredominante")?.addEventListener("change", event => {
        if (event.target.value) {
            orientacion_historica_conservada = "";
            const nota_historica = document.getElementById("orientacionHistoricaConservada");
            if (nota_historica) nota_historica.hidden = true;
        }
    });
    document.getElementById("sombraSitio")?.addEventListener("change", verificarSombra);
    document.getElementById("fotoAzotea")?.addEventListener("change", manejar_seleccion_fotos_cubierta);
    document.getElementById("cerrarModalFotoCubierta")?.addEventListener("click", cerrar_modal_foto);
    document.getElementById("modalFotoCubierta")?.addEventListener("click", event => {
        if (event.target === event.currentTarget) cerrar_modal_foto();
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