let mapa;
let marcador;
let circuloPrecision;
let temporizadorMensajeUbicacion;

function mostrarMensajeUbicacion(mensaje, esError = false) {
    const estado = document.getElementById("estadoGuardadoUbicacion");
    if (!estado) return;
    window.clearTimeout(temporizadorMensajeUbicacion);
    estado.textContent = mensaje;
    estado.dataset.state = esError ? "error" : "success";
    if (!esError) {
        temporizadorMensajeUbicacion = window.setTimeout(() => {
            estado.textContent = "";
            estado.removeAttribute("data-state");
        }, 2500);
    }
}

function cargarUbicacionDesdeDatosGenerales() {
    const estado = sessionStorage.getItem("estadoInmueble") || "Hidalgo";
    const municipio = sessionStorage.getItem("municipioDatosGenerales") ?? sessionStorage.getItem("municipioInmueble") ?? "";
    const direccion = sessionStorage.getItem("direccionDependencia") ?? sessionStorage.getItem("direccionCompletaInmueble") ?? "";

    const estadoInput = document.getElementById("estadoInmueble");
    const municipioInput = document.getElementById("municipioInmueble");
    const direccionInput = document.getElementById("direccionCompletaInmueble");
    const latitudInput = document.getElementById("latitud");
    const longitudInput = document.getElementById("longitud");

    if (estadoInput) estadoInput.value = estado;
    if (municipioInput) municipioInput.value = municipio;
    if (direccionInput) direccionInput.value = direccion;
    if (latitudInput) latitudInput.value = sessionStorage.getItem("latitudInmueble") || "";
    if (longitudInput) longitudInput.value = sessionStorage.getItem("longitudInmueble") || "";
}

function inicializarAyudaFotografiasUbicacion() {
    window.AEEHTooltip?.configurar("ayudaFotografiasUbicacionBoton", "ayudaFotografiasUbicacion");
}

function crearIconoMarcador() {
    return L.divIcon({
        className: "marcador-aeeh",
        html: `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="42" viewBox="0 0 32 42" style="display:block; cursor:grab;">
            <path d="M16 0C7.16 0 0 7.16 0 16c0 12 16 26 16 26s16-14 16-26C32 7.16 24.84 0 16 0z" fill="#691B31" stroke="#ffffff" stroke-width="2"/>
            <circle cx="16" cy="15" r="5.5" fill="#DDC9A3"/>
        </svg>`,
        iconSize: [32, 42],
        iconAnchor: [16, 42],
        popupAnchor: [0, -38]
    });
}

function colocarMarcador(lat, lon, abrirPopup = false, textoPopup = "Ubicación del inmueble") {
    if (!mapa) return;

    if (marcador) {
        marcador.setLatLng([lat, lon]);
    } else {
        marcador = L.marker([lat, lon], {
            draggable: true,
            icon: crearIconoMarcador()
        }).addTo(mapa);

        marcador.on("dragend", function () {
            const posicion = marcador.getLatLng();
            document.getElementById("latitud").value = posicion.lat.toFixed(6);
            document.getElementById("longitud").value = posicion.lng.toFixed(6);
            guardarUbicacionEnSession();
        });
    }

    if (abrirPopup) {
        marcador.bindPopup(textoPopup).openPopup();
    }
}

document.addEventListener("DOMContentLoaded", function () {
    cargarUbicacionDesdeDatosGenerales();
    inicializarAyudaFotografiasUbicacion();

    const latGuardada = parseFloat(document.getElementById("latitud")?.value || "");
    const lonGuardada = parseFloat(document.getElementById("longitud")?.value || "");
    const tieneCoordenadas = Number.isFinite(latGuardada) && Number.isFinite(lonGuardada);

    const googleCalles = L.tileLayer("https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}", {
        maxZoom: 20,
        attribution: "© Google Maps"
    });

    const googleSatelite = L.tileLayer("https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}", {
        maxZoom: 20,
        attribution: "© Google Maps"
    });

    const openStreetMap = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: "© OpenStreetMap"
    });

    mapa = L.map("mapa", {
        center: tieneCoordenadas ? [latGuardada, lonGuardada] : [20.1011, -98.7591],
        zoom: tieneCoordenadas ? 17 : 13,
        layers: [googleCalles]
    });

    L.control.layers({
        "Mapa (Google)": googleCalles,
        "Satélite (Google)": googleSatelite,
        "OpenStreetMap": openStreetMap
    }).addTo(mapa);

    window.setTimeout(() => {
        mapa.invalidateSize();
    }, 200);

    if (tieneCoordenadas) {
        colocarMarcador(latGuardada, lonGuardada, false);
    }

    mapa.on("click", function (e) {
        const lat = e.latlng.lat;
        const lon = e.latlng.lng;

        document.getElementById("latitud").value = lat.toFixed(6);
        document.getElementById("longitud").value = lon.toFixed(6);

        colocarMarcador(lat, lon, false);
        guardarUbicacionEnSession();
    });

    const actualizarDesdeInputs = () => {
        const lat = parseFloat(document.getElementById("latitud")?.value || "");
        const lon = parseFloat(document.getElementById("longitud")?.value || "");
        if (Number.isFinite(lat) && Number.isFinite(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
            mapa.setView([lat, lon], 17);
            colocarMarcador(lat, lon, false);
        }
    };

    document.getElementById("latitud")?.addEventListener("input", actualizarDesdeInputs);
    document.getElementById("longitud")?.addEventListener("input", actualizarDesdeInputs);
    document.getElementById("latitud")?.addEventListener("change", actualizarDesdeInputs);
    document.getElementById("longitud")?.addEventListener("change", actualizarDesdeInputs);
});

function procesarExitoUbicacion(posicion, boton, esAproximada = false) {
    const lat = posicion.coords.latitude;
    const lon = posicion.coords.longitude;
    const precision = Math.round(posicion.coords.accuracy || 0);

    document.getElementById("latitud").value = lat.toFixed(6);
    document.getElementById("longitud").value = lon.toFixed(6);

    mapa.invalidateSize();
    mapa.setView([lat, lon], esAproximada ? 16 : 18);

    if (circuloPrecision) {
        mapa.removeLayer(circuloPrecision);
    }
    if (precision > 0 && precision < 10000) {
        circuloPrecision = L.circle([lat, lon], {
            radius: precision,
            color: "#691B31",
            fillColor: "#DDC9A3",
            fillOpacity: 0.2,
            weight: 1
        }).addTo(mapa);
    }

    const avisoPopup = esAproximada
        ? `Ubicación aproximada por red (±${precision} m). Arrastre el marcador sobre su inmueble.`
        : `Ubicación detectada (±${precision} m). Puede arrastrar el marcador para ajustar.`;

    colocarMarcador(lat, lon, true, avisoPopup);
    guardarUbicacionEnSession();
    mostrarMensajeUbicacion(
        esAproximada
            ? `Ubicación aproximada obtenida por red (±${precision} m). Ajuste el pin en el mapa si es necesario.`
            : `Ubicación obtenida correctamente (±${precision} m).`,
        false
    );

    if (boton) {
        boton.disabled = false;
        boton.textContent = "Obtener Ubicación";
    }
}

function obtenerUbicacion() {
    if (!window.isSecureContext) {
        mostrarMensajeUbicacion("El navegador bloquea la geolocalización fuera de localhost o HTTPS.", true);
        return;
    }

    if (!navigator.geolocation) {
        mostrarMensajeUbicacion("Este navegador no soporta geolocalización.", true);
        return;
    }

    const boton = document.querySelector("button[onclick='obtenerUbicacion()']");
    if (boton) {
        boton.disabled = true;
        boton.textContent = "Obteniendo ubicación...";
    }
    mostrarMensajeUbicacion("Consultando ubicación del dispositivo...", false);

    // primer intento: alta precisión (gps) con espera corta de 6 segundos
    navigator.geolocation.getCurrentPosition(
        function (posicion) {
            procesarExitoUbicacion(posicion, boton, false);
        },
        function (error) {
            if (error.code === error.PERMISSION_DENIED) {
                mostrarMensajeUbicacion("Permiso de ubicación denegado. Habilite el acceso en el icono de candado del navegador.", true);
                if (boton) {
                    boton.disabled = false;
                    boton.textContent = "Obtener Ubicación";
                }
                return;
            }

            // segundo intento automático: ubicación por red/wi-fi (para computadoras sin gps)
            mostrarMensajeUbicacion("Buscando ubicación aproximada por red...", false);
            navigator.geolocation.getCurrentPosition(
                function (posicionRed) {
                    procesarExitoUbicacion(posicionRed, boton, true);
                },
                function () {
                    mostrarMensajeUbicacion("El equipo no tiene servicios de ubicación activos. Haga clic directamente sobre el mapa para marcar el inmueble.", true);
                    if (boton) {
                        boton.disabled = false;
                        boton.textContent = "Obtener Ubicación";
                    }
                },
                {
                    enableHighAccuracy: false,
                    timeout: 10000,
                    maximumAge: 300000
                }
            );
        },
        {
            enableHighAccuracy: true,
            timeout: 6000,
            maximumAge: 60000
        }
    );
}

function regresar() {
    window.location.href = "datos_generales.html";
}

function guardarUbicacionEnSession() {
    try {
        sessionStorage.setItem("estadoInmueble", document.getElementById("estadoInmueble")?.value || "Hidalgo");
        sessionStorage.setItem("municipioInmueble", document.getElementById("municipioInmueble")?.value || "");
        sessionStorage.setItem("direccionCompletaInmueble", document.getElementById("direccionCompletaInmueble")?.value || "");
        sessionStorage.setItem("latitudInmueble", document.getElementById("latitud")?.value || "");
        sessionStorage.setItem("longitudInmueble", document.getElementById("longitud")?.value || "");
        return true;
    } catch (error) {
        console.error("No se pudo guardar la ubicación en esta sesión.", error);
        mostrarMensajeUbicacion("No fue posible guardar la ubicación en esta sesión.", true);
        return false;
    }
}

document.addEventListener("input", guardarUbicacionEnSession);
document.addEventListener("change", guardarUbicacionEnSession);

function guardar() {
    const ubicacionGuardada = guardarUbicacionEnSession();
    const estadoGuardado = window.AEEHState?.save() || false;
    const fotografiaGuardada = window.AEEHFacadePhoto?.savePending() || false;
    const guardado = ubicacionGuardada && estadoGuardado && fotografiaGuardada;
    mostrarMensajeUbicacion(
        guardado
            ? "Información guardada correctamente en esta sesión."
            : "No fue posible guardar la ubicación en esta sesión.",
        !guardado
    );
    return guardado;
}

function continuar() {
    if (!guardar()) return;
    window.AEEHState?.confirmStageCompletion("geolocalizacion.html");
    document.querySelectorAll(".acciones button").forEach(boton => boton.disabled = true);
    window.setTimeout(() => {
        window.location.href = "informacion_tecnica.html";
    }, 1200);
}

const numeroPagina = document.getElementById("numeroPagina");
if (numeroPagina) {
    numeroPagina.textContent = "Página 3 de 8";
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

window.AEEHFacadePhoto = (() => {
    const selector = document.getElementById("fotoFachadaPrincipal");
    const etiqueta = document.getElementById("etiquetaFotoFachada");
    const estado = document.getElementById("estadoFotoFachada");
    const galeria = document.getElementById("vistaPreviaFotoFachada");
    const claveModulo = "geolocalizacion.html";
    const claveFoto = "fachadaPrincipal";
    let registroFotografias = null;
    let registroPendiente = null;
    let pendienteDeGuardar = false;
    let mensajePendiente = "";
    let procesando = false;

    function esFotografiaValida(id, fotografia) {
        return Boolean(fotografia && fotografia.id === id &&
            typeof fotografia.name === "string" &&
            typeof fotografia.dataUrl === "string" &&
            fotografia.dataUrl.startsWith("data:image/jpeg;base64,"));
    }

    function resolverFotografias(registro) {
        const fotos = registro?.photos;
        if (!fotos || typeof fotos !== "object" || Array.isArray(fotos)) return [];
        return Object.entries(fotos)
            .filter(([id, fotografia]) => esFotografiaValida(id, fotografia))
            .map(([, fotografia]) => fotografia);
    }

    function obtenerRegistroVisible() {
        return pendienteDeGuardar ? registroPendiente : registroFotografias;
    }

    function obtenerFotografiasVisibles() {
        return resolverFotografias(obtenerRegistroVisible());
    }

    function actualizarEstado(mensaje) {
        estado.textContent = mensaje;
    }

    function renderizarFotografias() {
        galeria.replaceChildren();
        const fotografias = obtenerFotografiasVisibles();
        etiqueta.textContent = fotografias.length ? "Agregar más fotografías" : "Agregar fotografías de evidencia";
        galeria.setAttribute("aria-label", `Vista previa de ${fotografias.length} fotografías de ubicación`);

        fotografias.forEach(fotografia => {
            const elemento = document.createElement("figure");
            elemento.className = "app-photo-item";

            const imagen = document.createElement("img");
            imagen.src = fotografia.dataUrl;
            imagen.alt = `Vista previa de fotografía de evidencia: ${fotografia.name}`;

            const pie = document.createElement("figcaption");
            pie.textContent = fotografia.name;

            const acciones = document.createElement("div");
            acciones.className = "geo-foto-acciones";

            const sustituir = document.createElement("button");
            sustituir.type = "button";
            sustituir.className = "geo-foto-sustituir";
            sustituir.textContent = "Sustituir";
            sustituir.disabled = procesando;
            sustituir.setAttribute("data-app-state-ignore-click", "");
            sustituir.setAttribute("aria-label", `Sustituir fotografía ${fotografia.name}`);

            const selectorSustitucion = document.createElement("input");
            selectorSustitucion.type = "file";
            selectorSustitucion.accept = "image/*";
            selectorSustitucion.className = "geo-foto-input-sustituto";
            selectorSustitucion.setAttribute("data-app-state-ignore", "");
            selectorSustitucion.setAttribute("aria-label", `Seleccionar fotografía sustituta de ${fotografia.name}`);
            selectorSustitucion.addEventListener("change", () => {
                const archivo = selectorSustitucion.files?.[0];
                if (archivo) sustituirFotografia(fotografia.id, archivo);
                selectorSustitucion.value = "";
            });
            sustituir.addEventListener("click", () => selectorSustitucion.click());

            const quitar = document.createElement("button");
            quitar.type = "button";
            quitar.className = "app-photo-remove";
            quitar.textContent = "Eliminar";
            quitar.disabled = procesando;
            quitar.setAttribute("aria-label", `Eliminar fotografía ${fotografia.name}`);
            quitar.addEventListener("click", () => eliminarFotografia(fotografia.id));

            acciones.append(sustituir, selectorSustitucion, quitar);
            elemento.append(imagen, pie, acciones);
            galeria.append(elemento);
        });
    }

    function generarIdFotografia() {
        if (window.crypto?.randomUUID) return window.crypto.randomUUID();
        if (!window.crypto?.getRandomValues) {
            throw new Error("Este navegador no permite generar un identificador de fotografía.");
        }
        const bytes = window.crypto.getRandomValues(new Uint8Array(16));
        return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
    }

    async function comprimirFotografia(archivo) {
        if (typeof createImageBitmap !== "function") {
            throw new Error("Este navegador no permite procesar la imagen seleccionada.");
        }

        const bitmap = await createImageBitmap(archivo);
        try {
            const escala = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
            const canvas = document.createElement("canvas");
            canvas.width = Math.max(1, Math.round(bitmap.width * escala));
            canvas.height = Math.max(1, Math.round(bitmap.height * escala));
            const contexto = canvas.getContext("2d");
            if (!contexto) throw new Error("No fue posible preparar la imagen para comprimirla.");
            contexto.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

            const blob = await new Promise((resolve, reject) => {
                canvas.toBlob(resultado => {
                    if (!resultado) {
                        reject(new Error("No fue posible comprimir la fotografía."));
                        return;
                    }
                    resolve(resultado);
                }, "image/jpeg", 0.72);
            });

            return await new Promise((resolve, reject) => {
                const lector = new FileReader();
                lector.onload = () => {
                    if (typeof lector.result === "string") resolve(lector.result);
                    else reject(new Error("No fue posible leer la fotografía comprimida."));
                };
                lector.onerror = () => reject(lector.error || new Error("No fue posible leer la fotografía comprimida."));
                lector.readAsDataURL(blob);
            });
        } finally {
            bitmap.close();
        }
    }

    function obtenerMapaFotos(registro) {
        const fotos = registro?.photos;
        return fotos && typeof fotos === "object" && !Array.isArray(fotos) ? { ...fotos } : {};
    }

    function crearRegistroFotografias(base, fotos, idRepresentativo) {
        const ids = Object.keys(fotos);
        if (!ids.length) return null;
        return {
            ...(base && typeof base === "object" && !Array.isArray(base) ? base : {}),
            representativePhotoId: fotos[idRepresentativo] ? idRepresentativo : ids[0],
            photos: fotos
        };
    }

    function guardarRegistroFotografias(registro, mensajeExito) {
        const guardado = window.AEEHState?.setModuleData(claveModulo, claveFoto, registro) || false;
        if (!guardado) {
            registroPendiente = registro;
            pendienteDeGuardar = true;
            mensajePendiente = mensajeExito;
            renderizarFotografias();
            actualizarEstado("No fue posible guardar los cambios. Las fotografías anteriores se conservaron; puede reintentar con Guardar.");
            return false;
        }

        registroFotografias = registro;
        registroPendiente = null;
        pendienteDeGuardar = false;
        mensajePendiente = "";
        renderizarFotografias();
        actualizarEstado(mensajeExito);
        return true;
    }

    function bloquearNavegacion(bloqueada) {
        selector.disabled = bloqueada;
        galeria.querySelectorAll("button, input").forEach(control => {
            control.disabled = bloqueada;
        });
        document.querySelectorAll(".etapas .etapa, .acciones button").forEach(boton => {
            boton.disabled = bloqueada;
        });
    }

    async function seleccionarFotografias() {
        const archivos = Array.from(selector.files || []);
        if (!archivos.length || procesando) return;

        procesando = true;
        bloquearNavegacion(true);
        actualizarEstado(`Validando y comprimiendo ${archivos.length} fotografía(s)...`);

        try {
            const nuevas = [];
            let fallidas = 0;
            for (const archivo of archivos) {
                try {
                    nuevas.push({
                        id: generarIdFotografia(),
                        name: archivo.name,
                        dataUrl: await comprimirFotografia(archivo)
                    });
                } catch (error) {
                    fallidas++;
                    console.warn(`No se pudo procesar la fotografía de ubicación "${archivo.name}".`, error);
                }
            }

            if (!nuevas.length) {
                actualizarEstado("No se pudo leer o comprimir ninguna de las fotografías seleccionadas. Seleccione otras imágenes.");
                return;
            }

            const base = obtenerRegistroVisible();
            const fotos = obtenerMapaFotos(base);
            nuevas.forEach(fotografia => { fotos[fotografia.id] = fotografia; });
            const idPreferido = fotos[base?.representativePhotoId]
                ? base.representativePhotoId
                : nuevas[0].id;
            const registro = crearRegistroFotografias(base, fotos, idPreferido);
            const total = resolverFotografias(registro).length;
            const guardado = guardarRegistroFotografias(
                registro,
                `Se agregaron ${nuevas.length} fotografía(s). Total: ${total}.`
            );
            if (guardado && fallidas) {
                actualizarEstado(`Se agregaron ${nuevas.length} fotografía(s); ${fallidas} archivo(s) no se pudieron procesar. Total: ${total}.`);
            }
        } finally {
            selector.value = "";
            procesando = false;
            bloquearNavegacion(false);
        }
    }

    async function sustituirFotografia(id, archivo) {
        if (!archivo || procesando) return false;
        procesando = true;
        bloquearNavegacion(true);
        actualizarEstado("Validando y comprimiendo la fotografía sustituta...");

        try {
            const base = obtenerRegistroVisible();
            const fotos = obtenerMapaFotos(base);
            if (!Object.prototype.hasOwnProperty.call(fotos, id)) {
                actualizarEstado("No se encontró la fotografía que se intenta sustituir.");
                return false;
            }
            const fotografia = {
                id,
                name: archivo.name,
                dataUrl: await comprimirFotografia(archivo)
            };
            fotos[id] = fotografia;
            const registro = crearRegistroFotografias(base, fotos, base?.representativePhotoId || id);
            return guardarRegistroFotografias(registro, "La fotografía se sustituyó correctamente.");
        } catch (error) {
            console.warn("No se pudo procesar la fotografía sustituta de ubicación.", error);
            actualizarEstado("No se pudo leer o comprimir la fotografía sustituta. Seleccione otra imagen.");
            return false;
        } finally {
            procesando = false;
            bloquearNavegacion(false);
        }
    }

    function eliminarFotografia(id) {
        if (procesando) return false;
        const base = obtenerRegistroVisible();
        const fotos = obtenerMapaFotos(base);
        if (!Object.prototype.hasOwnProperty.call(fotos, id)) return false;
        delete fotos[id];

        const registro = Object.keys(fotos).length
            ? crearRegistroFotografias(base, fotos, base?.representativePhotoId === id
                ? Object.keys(fotos)[0]
                : base?.representativePhotoId)
            : null;
        const restantes = resolverFotografias(registro).length;
        return guardarRegistroFotografias(
            registro,
            restantes
                ? `Fotografía eliminada. Permanecen ${restantes} fotografía(s) de evidencia.`
                : "Fotografía eliminada. Este dato es opcional."
        );
    }

    function restaurarFotografia() {
        registroFotografias = window.AEEHState?.getModuleData(claveModulo, claveFoto);
        const fotografias = resolverFotografias(registroFotografias);
        renderizarFotografias();
        if (fotografias.length) {
            actualizarEstado(`${fotografias.length} fotografía(s) de ubicación restauradas desde esta sesión.`);
        } else if (registroFotografias) {
            console.warn("El registro de las fotografías de ubicación no contiene imágenes válidas.");
            actualizarEstado("No fue posible restaurar las fotografías de ubicación guardadas.");
        }
    }

    function guardarPendiente() {
        if (procesando) return false;
        if (pendienteDeGuardar) return guardarRegistroFotografias(registroPendiente, mensajePendiente);
        return true;
    }

    selector.addEventListener("change", seleccionarFotografias);
    document.addEventListener("DOMContentLoaded", restaurarFotografia, { once: true });

    return { savePending: guardarPendiente };
})();

function detenerRastreoUbicacion(watchId, timerId, boton) {
    if (watchId !== null) navigator.geolocation.clearWatch(watchId);
    if (timerId !== null) window.clearTimeout(timerId);
    if (boton) {
        boton.disabled = false;
        boton.textContent = "Obtener Ubicación";
    }
}

function obtenerUbicacion() {
    if (!window.isSecureContext) {
        mostrarMensajeUbicacion("El navegador bloquea la geolocalización fuera de localhost o HTTPS.", true);
        return;
    }

    if (!navigator.geolocation) {
        mostrarMensajeUbicacion("Este navegador no soporta geolocalización.", true);
        return;
    }

    const boton = document.querySelector("button[onclick='obtenerUbicacion()']");
    if (boton) {
        boton.disabled = true;
        boton.textContent = "Obteniendo ubicación...";
    }
    mostrarMensajeUbicacion("Localizando dispositivo...", false);

    let watchId = null;
    let timerId = null;
    let resuelto = false;

    const finalizarConExito = (posicion, esAproximada) => {
        if (resuelto) return;
        resuelto = true;
        detenerRastreoUbicacion(watchId, timerId, boton);
        procesarExitoUbicacion(posicion, boton, esAproximada);
    };

    const intentarRespaldoRed = () => {
        if (resuelto) return;
        detenerRastreoUbicacion(watchId, timerId, null);
        mostrarMensajeUbicacion("Consultando ubicación aproximada por red...", false);

        navigator.geolocation.getCurrentPosition(
            posicionRed => finalizarConExito(posicionRed, true),
            () => {
                if (resuelto) return;
                resuelto = true;
                if (boton) {
                    boton.disabled = false;
                    boton.textContent = "Obtener Ubicación";
                }
                mostrarMensajeUbicacion(
                    "Esta red bloquea la geolocalización automática. Haga clic directamente sobre el mapa para marcar el inmueble.",
                    true
                );
            },
            {
                enableHighAccuracy: false,
                timeout: 8000,
                maximumAge: Infinity
            }
        );
    };

    watchId = navigator.geolocation.watchPosition(
        posicion => {
            const esAproximada = (posicion.coords.accuracy || 0) > 150;
            finalizarConExito(posicion, esAproximada);
        },
        error => {
            if (error.code === error.PERMISSION_DENIED) {
                resuelto = true;
                detenerRastreoUbicacion(watchId, timerId, boton);
                mostrarMensajeUbicacion("Permiso de ubicación denegado en el navegador.", true);
                return;
            }
            intentarRespaldoRed();
        },
        {
            enableHighAccuracy: true,
            maximumAge: 60000
        }
    );

    timerId = window.setTimeout(() => {
        intentarRespaldoRed();
    }, 5000);
}