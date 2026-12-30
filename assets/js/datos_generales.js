const RUTA_MANUAL_USUARIO = "";

const OPCIONES_USO_PRINCIPAL = [
    "Oficinas Administrativas",
    "Administrativo – Economía",
    "Administrativo – Salud pública",
    "Centro Educativo",
    "Hospital",
    "Centro Cultural",
    "Instalación Deportiva",
    "Seguridad pública",
    "Protección civil",
    "Otro"
];

function configurarTooltipAyuda(botonId, tooltipId) {
    window.AEEHTooltip?.configurar(botonId, tooltipId);
}

document.addEventListener("DOMContentLoaded", function () {
    const enlaceManual = document.getElementById("manualTipoInmueble");

    if (RUTA_MANUAL_USUARIO && enlaceManual) {
        enlaceManual.href = RUTA_MANUAL_USUARIO;
        enlaceManual.target = "_blank";
        enlaceManual.rel = "noopener noreferrer";
        enlaceManual.hidden = false;
    }

    configurarTooltipAyuda("ayudaTipoInmuebleBoton", "ayudaTipoInmueble");
    configurarTooltipAyuda("ayudaNumeroEdificiosBoton", "ayudaNumeroEdificios");
});

let temporizadorMensajeDatosGenerales;

function mostrarMensajeDatosGenerales(mensaje, esError = false) {
    const estado = document.getElementById("estadoGuardadoDatosGenerales");
    if (!estado) return;

    window.clearTimeout(temporizadorMensajeDatosGenerales);
    estado.textContent = mensaje;
    estado.dataset.state = esError ? "error" : "success";
    if (!esError) {
        temporizadorMensajeDatosGenerales = window.setTimeout(() => {
            estado.textContent = "";
            estado.removeAttribute("data-state");
        }, 1500);
    }
}

function obtenerDatosEdificiosActuales() {
    const contenedor = document.getElementById("contenedorEdificiosTecnica");
    if (!contenedor) return [];

    const bloques = Array.from(contenedor.querySelectorAll(".bloque-edificio-tecnica"));
    return bloques.map((bloque, indice) => {
        const numero = indice + 1;
        return {
            edificio: numero,
            usoPrincipal: bloque.querySelector(`#usoPrincipal_${numero}`)?.value || "",
            numeroNiveles: bloque.querySelector(`#numeroNiveles_${numero}`)?.value || "",
            numeroAreas: bloque.querySelector(`#numeroAreas_${numero}`)?.value || "",
            numeroTrabajadores: bloque.querySelector(`#numeroTrabajadores_${numero}`)?.value || "",
            horarioOperacion: bloque.querySelector(`#horarioOperacion_${numero}`)?.value || "",
            diasLaborales: bloque.querySelector(`#diasLaborales_${numero}`)?.value || ""
        };
    });
}

function obtenerDatosEdificiosGuardados() {
    const actuales = obtenerDatosEdificiosActuales();
    if (actuales.length > 0) return actuales;

    try {
        const desdeSession = JSON.parse(sessionStorage.getItem("edificiosInformacionTecnica") || "[]");
        if (Array.isArray(desdeSession) && desdeSession.length > 0) {
            return desdeSession;
        }
    } catch (error) {
        console.warn("No se pudo leer edificiosInformacionTecnica de sessionStorage.", error);
    }

    const camposGuardados = window.AEEHState?.getModuleFields("datos_generales.html") || {};
    const camposTecnicaAnteriores = window.AEEHState?.getModuleFields("informacion_tecnica.html") || {};

    if (
        camposGuardados.usoPrincipal_1 ||
        camposTecnicaAnteriores.usoPrincipal ||
        camposTecnicaAnteriores.numeroNiveles ||
        camposTecnicaAnteriores.numeroAreas ||
        camposTecnicaAnteriores.numeroTrabajadores ||
        camposTecnicaAnteriores.horarioOperacion ||
        camposTecnicaAnteriores.diasLaborales
    ) {
        return [{
            edificio: 1,
            usoPrincipal: camposGuardados.usoPrincipal_1 || camposTecnicaAnteriores.usoPrincipal || "",
            numeroNiveles: camposGuardados.numeroNiveles_1 || camposTecnicaAnteriores.numeroNiveles || "",
            numeroAreas: camposGuardados.numeroAreas_1 || camposTecnicaAnteriores.numeroAreas || "",
            numeroTrabajadores: camposGuardados.numeroTrabajadores_1 || camposTecnicaAnteriores.numeroTrabajadores || "",
            horarioOperacion: camposGuardados.horarioOperacion_1 || camposTecnicaAnteriores.horarioOperacion || "",
            diasLaborales: camposGuardados.diasLaborales_1 || camposTecnicaAnteriores.diasLaborales || ""
        }];
    }

    return [];
}

function crearTarjetaEdificio(numero, datos = {}) {
    const wrapper = document.createElement("div");
    wrapper.className = "bloque-edificio-tecnica";
    wrapper.dataset.edificio = String(numero);

    const etiquetaEdificio = `Edificio ${numero}`;

    const opcionesHtml = OPCIONES_USO_PRINCIPAL.map(opcion => {
        const seleccionado = datos.usoPrincipal === opcion ? " selected" : "";
        return `<option value="${opcion}"${seleccionado}>${opcion}</option>`;
    }).join("");

    wrapper.innerHTML = `
        <div class="card">
            <h3>Características Generales del Inmueble — ${etiquetaEdificio}</h3>
            <div class="grid">
                <div class="campo">
                    <label for="usoPrincipal_${numero}">Uso Principal del Inmueble</label>
                    <select class="input-select" id="usoPrincipal_${numero}">
                        <option value="">Seleccione...</option>
                        ${opcionesHtml}
                    </select>
                </div>

                <div class="campo">
                    <label for="numeroNiveles_${numero}">Número de Niveles</label>
                    <input id="numeroNiveles_${numero}" type="number" min="1" value="${datos.numeroNiveles || ""}">
                </div>

                <div class="campo">
                    <label for="numeroAreas_${numero}">Número de Áreas</label>
                    <input id="numeroAreas_${numero}" type="number" min="1" value="${datos.numeroAreas || ""}">
                </div>
            </div>
        </div>

        <div class="card">
            <h3>Ocupación del Inmueble — ${etiquetaEdificio}</h3>
            <div class="grid">
                <div class="campo">
                    <label for="numeroTrabajadores_${numero}">Número de Trabajadores</label>
                    <input id="numeroTrabajadores_${numero}" type="number" min="0" value="${datos.numeroTrabajadores || ""}">
                </div>

                <div class="campo">
                    <label for="horarioOperacion_${numero}">Horario de la Jornada Laboral</label>
                    <input id="horarioOperacion_${numero}" type="text" placeholder="Ejemplo: 08:00 - 18:00" value="${datos.horarioOperacion || ""}">
                </div>

                <div class="campo">
                    <label for="diasLaborales_${numero}">Días Laborales a la Semana</label>
                    <input id="diasLaborales_${numero}" type="number" min="1" max="7" value="${datos.diasLaborales || ""}">
                </div>
            </div>
        </div>
    `;

    return wrapper;
}

function renderizarBloquesPorNumeroEdificios() {
    const inputEdificios = document.getElementById("numeroEdificios");
    const contenedor = document.getElementById("contenedorEdificiosTecnica");
    if (!inputEdificios || !contenedor) return;

    const valorCrudo = Number(inputEdificios.value);
    const cantidad = Number.isInteger(valorCrudo) && valorCrudo > 0 ? Math.min(valorCrudo, 50) : 0;

    const respaldo = obtenerDatosEdificiosGuardados();
    const camposModulo = window.AEEHState?.getModuleFields("datos_generales.html") || {};

    contenedor.replaceChildren();

    if (cantidad === 0) return;

    for (let i = 1; i <= cantidad; i++) {
        const previo = respaldo[i - 1] || {};
        const datosEdificio = {
            usoPrincipal: previo.usoPrincipal || camposModulo[`usoPrincipal_${i}`] || "",
            numeroNiveles: previo.numeroNiveles || camposModulo[`numeroNiveles_${i}`] || "",
            numeroAreas: previo.numeroAreas || camposModulo[`numeroAreas_${i}`] || "",
            numeroTrabajadores: previo.numeroTrabajadores || camposModulo[`numeroTrabajadores_${i}`] || "",
            horarioOperacion: previo.horarioOperacion || camposModulo[`horarioOperacion_${i}`] || "",
            diasLaborales: previo.diasLaborales || camposModulo[`diasLaborales_${i}`] || ""
        };
        contenedor.appendChild(crearTarjetaEdificio(i, datosEdificio));
    }
}

function obtenerDireccionCompuesta() {
    return [
        document.getElementById("calleNumero")?.value.trim(),
        document.getElementById("colonia")?.value.trim()
    ].filter(Boolean).join(", ");
}

function migrarDireccionAnterior() {
    const calleNumero = document.getElementById("calleNumero");
    const colonia = document.getElementById("colonia");
    if (calleNumero.value.trim() || colonia.value.trim()) return false;

    const camposGuardados = window.AEEHState?.getModuleFields("datos_generales.html") || {};
    const direccionAnterior = String(
        camposGuardados.direccionDependencia ||
        sessionStorage.getItem("direccionDependencia") ||
        ""
    ).trim();
    if (!direccionAnterior) return false;

    calleNumero.value = direccionAnterior;
    return true;
}

function guardarDatosGeneralesEnSession() {
    const direccion = obtenerDireccionCompuesta();
    const direccionAnterior = document.getElementById("direccionDependencia");
    if (direccionAnterior) direccionAnterior.value = direccion;

    const edificiosTecnica = obtenerDatosEdificiosActuales();
    const primerEdificio = edificiosTecnica[0] || {};

    const datosGenerales = {
        dependencia: document.getElementById("dependencia")?.value || "",
        numeroEdificios: document.getElementById("numeroEdificios")?.value || "",
        municipioDatosGenerales: document.getElementById("municipioDatosGenerales")?.value || "",
        codigoPostal: document.getElementById("codigoPostal")?.value || "",
        calleNumero: document.getElementById("calleNumero")?.value || "",
        colonia: document.getElementById("colonia")?.value || "",
        direccionDependencia: direccion,
        tipoInmueble: document.getElementById("tipoInmueble")?.value || "",
        anioConstruccion: document.getElementById("anioConstruccion")?.value || "",
        superficieConstruida: document.getElementById("superficieConstruida")?.value || "",
        estadoInmueble: "Hidalgo",
        usoPrincipal: primerEdificio.usoPrincipal || "",
        numeroNiveles: primerEdificio.numeroNiveles || "",
        numeroAreas: primerEdificio.numeroAreas || "",
        numeroTrabajadores: primerEdificio.numeroTrabajadores || "",
        horarioOperacion: primerEdificio.horarioOperacion || "",
        diasLaborales: primerEdificio.diasLaborales || "",
        cuentaAireAcondicionado: document.getElementById("cuentaAireAcondicionado")?.value || "",
        cuentaBombeo: document.getElementById("cuentaBombeo")?.value || "",
        cuentaElevadores: document.getElementById("cuentaElevadores")?.value || "",
        cuentaAlumbradoExterior: document.getElementById("cuentaAlumbradoExterior")?.value || "",
        cuentaPlantaEmergencia: document.getElementById("cuentaPlantaEmergencia")?.value || "",
        edificiosInformacionTecnica: JSON.stringify(edificiosTecnica)
    };

    try {
        Object.entries(datosGenerales).forEach(([clave, valor]) => {
            sessionStorage.setItem(clave, valor);
        });
        return true;
    } catch (error) {
        console.error("No se pudieron sincronizar los datos generales de la sesión.", error);
        return false;
    }
}

function regresar() {
    window.location.href = "perfil_usuario.html";
}

function guardar() {
    const sincronizados = guardarDatosGeneralesEnSession();
    const guardados = window.AEEHState?.save() || false;
    if (!sincronizados || !guardados) {
        mostrarMensajeDatosGenerales("No fue posible guardar toda la información en esta sesión.", true);
        return false;
    }
    mostrarMensajeDatosGenerales("Información guardada correctamente en esta sesión.");
    return true;
}

function continuar() {
    if (!guardar()) return;
    window.AEEHState?.confirmStageCompletion("datos_generales.html");
    document.querySelectorAll(".acciones button").forEach(boton => boton.disabled = true);
    window.setTimeout(() => {
        window.location.href = "geolocalizacion.html";
    }, 1200);
}

document.getElementById("numeroEdificios")?.addEventListener("input", function () {
    renderizarBloquesPorNumeroEdificios();
    guardarDatosGeneralesEnSession();
});

document.getElementById("numeroEdificios")?.addEventListener("change", function () {
    renderizarBloquesPorNumeroEdificios();
    guardarDatosGeneralesEnSession();
});

document.addEventListener("input", guardarDatosGeneralesEnSession);
document.addEventListener("change", guardarDatosGeneralesEnSession);

document.getElementById("anioConstruccion").addEventListener("input", function () {
    const anio = Number(this.value);
    const antiguedad = new Date().getFullYear() - anio;
    const nota = document.getElementById("notaAntiguedad");
    nota.hidden = Boolean(!this.value || !Number.isInteger(anio) || anio > new Date().getFullYear() || antiguedad <= 25);
});

document.addEventListener("DOMContentLoaded", function () {
    const direccionMigrada = migrarDireccionAnterior();
    renderizarBloquesPorNumeroEdificios();
    const guardado = guardarDatosGeneralesEnSession();
    if (direccionMigrada && guardado && window.AEEHState) {
        if (!window.AEEHState.save()) {
            mostrarMensajeDatosGenerales("Se recuperó la dirección anterior, pero no fue posible guardarla en esta sesión.", true);
        }
    }
    document.getElementById("anioConstruccion").dispatchEvent(new Event("input"));
});

const numeroPagina = document.getElementById("numeroPagina");
if (numeroPagina) {
    numeroPagina.textContent = "Página 2 de 8";
}

const nombre = window.AEEHSecurity?.getCurrentIdentity()?.displayName || "";
if (nombre) {
    document.getElementById("nombreUsuario").textContent = nombre;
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

document.addEventListener("DOMContentLoaded", function () {
    const selector = document.getElementById("fotografiasInmueble");
    const estado = document.getElementById("estadoFotografias");
    const galeria = document.getElementById("vistaPreviaFotografias");
    if (!selector || !estado || !galeria || !window.AEEHState) return;

    let fotografias = window.AEEHState.getFilePreviews(selector.id);
    const habiaMasDeOchoFotografias = fotografias.length > 8;
    if (fotografias.length > 8) {
        fotografias = fotografias.slice(0, 8);
    }
    let procesando = false;
    let guardadoEnSesion = true;

    function guardarFotografias() {
        if (fotografias.length > 8) {
            guardadoEnSesion = false;
            actualizarEstado(false, "El máximo es de ocho fotografías generales del inmueble.");
            return false;
        }
        const estadoFormularioGuardado = window.AEEHState.save();
        const vistasPreviasGuardadas = window.AEEHState.setFilePreviews(selector.id, fotografias);
        guardadoEnSesion = estadoFormularioGuardado && vistasPreviasGuardadas;
        return estadoFormularioGuardado && guardadoEnSesion;
    }

    function actualizarEstado(restauradas = false, mensaje = "") {
        const cantidad = fotografias.length;
        if (procesando) {
            estado.textContent = `Preparando ${cantidad} fotografía(s) para vista previa...`;
        } else if (mensaje) {
            estado.textContent = mensaje;
        } else if (!cantidad) {
            estado.textContent = "No hay fotografías seleccionadas.";
        } else if (!guardadoEnSesion) {
            estado.textContent = `${cantidad} fotografía(s) con vista previa disponible solo mientras esta página permanezca abierta. El navegador no pudo conservarlas para volver al módulo.`;
        } else {
            const origen = restauradas ? "restaurada(s) desde el estado temporal de esta sesión" : "preparada(s) para vista previa";
            estado.textContent = `${cantidad} fotografía(s) ${origen}. Se conservan en sessionStorage durante esta sesión y no se han enviado a un servidor.`;
        }
    }

    function renderizarFotografias(restauradas = false) {
        galeria.replaceChildren();
        fotografias.forEach((fotografia, indice) => {
            const elemento = document.createElement("figure");
            elemento.className = "app-photo-item";

            const imagen = document.createElement("img");
            imagen.src = fotografia.dataUrl;
            imagen.alt = `Vista previa de ${fotografia.name}`;

            const pie = document.createElement("figcaption");
            pie.textContent = fotografia.name;

            const quitar = document.createElement("button");
            quitar.type = "button";
            quitar.className = "app-photo-remove";
            quitar.textContent = "Eliminar";
            quitar.setAttribute("aria-label", `Eliminar ${fotografia.name}`);
            quitar.addEventListener("click", function () {
                fotografias = fotografias.filter((_, posicion) => posicion !== indice);
                if (!guardarFotografias()) {
                    mostrarMensajeDatosGenerales("No fue posible conservar la lista de fotografías en esta sesión.", true);
                }
                renderizarFotografias();
            });

            elemento.append(imagen, pie, quitar);
            galeria.append(elemento);
        });
        actualizarEstado(restauradas);
    }

    function comprimirFotografia(archivo) {
        return createImageBitmap(archivo).then(bitmap => new Promise((resolve, reject) => {
            const escala = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
            const canvas = document.createElement("canvas");
            canvas.width = Math.max(1, Math.round(bitmap.width * escala));
            canvas.height = Math.max(1, Math.round(bitmap.height * escala));
            canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
            bitmap.close();

            canvas.toBlob(blob => {
                if (!blob) {
                    reject(new Error("No fue posible crear la vista previa."));
                    return;
                }
                const lector = new FileReader();
                lector.onload = () => resolve(lector.result);
                lector.onerror = () => reject(lector.error);
                lector.readAsDataURL(blob);
            }, "image/jpeg", 0.72);
        }));
    }

    async function seleccionarFotografias() {
        const archivos = Array.from(selector.files || []);
        if (!archivos.length) return;
        const espaciosDisponibles = Math.max(0, 8 - fotografias.length);
        const archivosPermitidos = archivos.slice(0, espaciosDisponibles);
        const excedioLimite = archivos.length > espaciosDisponibles;
        if (espaciosDisponibles === 0) {
            selector.value = "";
            actualizarEstado(false, "Se alcanzó el máximo de ocho fotografías generales del inmueble.");
            return;
        }

        procesando = true;
        selector.disabled = true;
        document.querySelectorAll(".etapas .etapa, .acciones button").forEach(boton => {
            boton.disabled = true;
        });
        actualizarEstado();

        let errores = 0;
        for (const archivo of archivosPermitidos) {
            try {
                fotografias.push({ name: archivo.name, dataUrl: await comprimirFotografia(archivo) });
            } catch (error) {
                errores++;
            }
        }

        selector.value = "";
        procesando = false;
        const guardadoCorrectamente = guardarFotografias();
        if (!guardadoCorrectamente) {
            mostrarMensajeDatosGenerales("No fue posible guardar las fotografías en esta sesión.", true);
        }
        selector.disabled = false;
        document.querySelectorAll(".etapas .etapa, .acciones button").forEach(boton => {
            boton.disabled = false;
        });
        renderizarFotografias();

        if (errores) {
            actualizarEstado(false, `${fotografias.length} fotografía(s) preparadas; ${errores} archivo(s) no se pudieron leer como imagen.${excedioLimite ? " Se alcanzó el máximo de ocho fotografías." : ""}`);
        } else if (excedioLimite) {
            actualizarEstado(false, "Se alcanzó el máximo de ocho fotografías generales del inmueble.");
        } else if (!guardadoEnSesion && fotografias.length) {
            actualizarEstado(false);
        }
    }

    selector.addEventListener("change", seleccionarFotografias);
    if (habiaMasDeOchoFotografias) {
        const guardadoCorrectamente = guardarFotografias();
        renderizarFotografias();
        estado.textContent = guardadoCorrectamente
            ? "La lista anterior superaba el máximo y se ajustó a ocho fotografías."
            : "La lista se ajustó a ocho fotografías, pero no fue posible conservar el cambio en esta sesión.";
    } else {
        renderizarFotografias(fotografias.length > 0);
    }
}, { once: true });