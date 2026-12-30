const identidadActual = window.AEEHSecurity?.getCurrentIdentity();
const nombre = identidadActual?.displayName || "Usuario";
const programa = identidadActual?.programId || "edificios";
document.getElementById("nombreUsuario").textContent = nombre;

const cards = document.querySelectorAll(".programa");

function obtenerNombrePrograma(card) {
    const titulo = card.querySelector(".programa-titulo");
    if (titulo && titulo.textContent.trim()) return titulo.textContent.trim();
    const firstNode = Array.from(card.childNodes).find(node => node.nodeType === Node.TEXT_NODE && node.textContent.trim());
    return firstNode ? firstNode.textContent.trim() : (card.dataset.programa || "").toUpperCase();
}

function buscarSolicitudPrograma(clavePrograma) {
    const mensajes = window.AEEHBuzon?.listMessages?.({ module: "Programas" }) || [];
    const marcaClave = `(clave: ${clavePrograma})`;
    return mensajes.find(msg => String(msg.body || "").includes(marcaClave)) || null;
}

function sincronizarSolicitudesProgramas() {
    cards.forEach(c => {
        if (c.dataset.programa === programa) return;
        const e = c.querySelector(".estado");
        if (!e) return;
        const solicitud = buscarSolicitudPrograma(c.dataset.programa);
        if (solicitud) {
            e.textContent = `Solicitud enviada · ${solicitud.folio}`;
            e.className = "estado solicitado";
        } else {
            e.textContent = "Solicitar inscripción";
            e.className = "estado disponible";
        }
    });
}

const duracionDescripcion = 3000;

cards.forEach(c => {
    const e = c.querySelector(".estado");
    const descripcion = c.querySelector(".descripcion-programa");
    let timerDescripcion = null;

    const mostrarDescripcion = () => {
        descripcion.classList.add("visible");
        clearTimeout(timerDescripcion);
        timerDescripcion = setTimeout(() => {
            descripcion.classList.remove("visible");
        }, duracionDescripcion);
    };

    const ocultarDescripcion = () => {
        clearTimeout(timerDescripcion);
        descripcion.classList.remove("visible");
    };

    c.addEventListener("mouseenter", mostrarDescripcion);
    c.addEventListener("mouseleave", ocultarDescripcion);
    c.addEventListener("focus", mostrarDescripcion);
    c.addEventListener("blur", ocultarDescripcion);
    c.addEventListener("click", () => {
        ocultarDescripcion();
        cards.forEach(card => {
            card.classList.remove("programa-seleccionado");
            const desc = card.querySelector(".descripcion-programa");
            if (desc) desc.classList.remove("visible");
        });
        c.classList.add("programa-seleccionado");
    });

    const esAsignado = c.dataset.programa === programa;

    if (esAsignado) {
        c.classList.add("programa-asignado");
        e.textContent = "✔ Programa asignado";
        e.className = "estado asignado";
        c.onclick = () => {
            cards.forEach(card => {
                card.classList.remove("programa-seleccionado");
                const desc = card.querySelector(".descripcion-programa");
                if (desc) desc.classList.remove("visible");
            });
            c.classList.add("programa-seleccionado");
            location.href = "perfil_usuario.html";
        };
    } else {
        c.classList.add("programa-bloqueado");
        e.textContent = "Solicitar inscripción";
        e.className = "estado disponible";
        c.onclick = async () => {
            cards.forEach(card => {
                card.classList.remove("programa-seleccionado");
                const desc = card.querySelector(".descripcion-programa");
                if (desc) desc.classList.remove("visible");
            });
            c.classList.add("programa-seleccionado");
            const clavePrograma = c.dataset.programa;
            const tituloPrograma = obtenerNombrePrograma(c);
            sessionStorage.setItem("programaSeleccionado", clavePrograma);

            const existente = buscarSolicitudPrograma(clavePrograma);
            if (existente) {
                const abrirExistente = window.AEEHUI?.confirm
                    ? await window.AEEHUI.confirm(
                        `Ya existe una solicitud registrada (${existente.folio}) para "${tituloPrograma}".\n\nPuede consultar su estatus y dar seguimiento desde el Buzón Institucional o en el módulo de Seguimiento.`,
                        {
                            title: "Solicitud ya registrada",
                            variant: "info",
                            confirmText: "Abrir en el Buzón",
                            cancelText: "Cerrar"
                        }
                    )
                    : false;
                if (abrirExistente) {
                    window.AEEHHeader?.openBuzonModal?.(existente.id);
                }
                return;
            }

            const confirmado = window.AEEHUI?.confirm
                ? await window.AEEHUI.confirm(
                    `¿Desea enviar una solicitud de inscripción al programa "${tituloPrograma}"?\n\nLa solicitud se registrará con un número de folio en el Buzón Institucional para seguimiento con la AEEH.`,
                    {
                        title: "Solicitar inscripción",
                        variant: "info",
                        confirmText: "Enviar solicitud",
                        cancelText: "Cancelar"
                    }
                )
                : true;
            if (!confirmado) return;

            let created = null;
            try {
                created = window.AEEHBuzon?.createMessage?.({
                    module: "Programas",
                    subject: `Solicitud de inscripción: ${tituloPrograma}`,
                    body: `La dependencia "${nombre}" solicita inscripción al programa "${tituloPrograma}" (clave: ${clavePrograma}).`,
                    priority: "media"
                }) || null;
            } catch (err) {
                if (window.AEEHUI?.alert) {
                    await window.AEEHUI.alert(err.message || "No fue posible registrar la solicitud.", {
                        title: "Error al enviar solicitud",
                        variant: "error"
                    });
                }
                return;
            }

            sincronizarSolicitudesProgramas();

            if (created && window.AEEHUI?.confirm) {
                const abrirBuzon = await window.AEEHUI.confirm(
                    `Solicitud enviada con folio ${created.folio}.\n\nSe registró en su Buzón Institucional (botón "Buzón" en la barra superior y en el módulo Seguimiento).`,
                    {
                        title: "Solicitud enviada",
                        variant: "success",
                        confirmText: "Ver en el Buzón",
                        cancelText: "Cerrar"
                    }
                );
                if (abrirBuzon) {
                    window.AEEHHeader?.openBuzonModal?.(created.id);
                }
            } else if (window.AEEHUI?.alert) {
                window.AEEHUI.alert("Solicitud de inscripción enviada al Buzón Institucional.", {
                    title: "Solicitud de inscripción",
                    variant: "success"
                });
            }
        };
    }
});

function inicializarCarruselProgramas() {
    const pista = document.getElementById("carruselProgramas");
    const btnPrev = document.getElementById("carruselPrev");
    const btnNext = document.getElementById("carruselNext");
    const contIndicadores = document.getElementById("carruselIndicadores");
    if (!pista) return;

    const tarjetas = Array.from(pista.querySelectorAll(".programa"));
    if (!tarjetas.length) return;

    let indiceActivo = 0;

    function centrarTarjeta(indice, instantaneo = false) {
        indiceActivo = Math.max(0, Math.min(tarjetas.length - 1, indice));
        const tarjeta = tarjetas[indiceActivo];
        const destino = tarjeta.offsetLeft - (pista.clientWidth - tarjeta.offsetWidth) / 2;
        pista.scrollTo({
            left: Math.max(0, destino),
            behavior: instantaneo ? "auto" : "smooth"
        });
        actualizarControles();
    }

    function actualizarControles() {
        if (btnPrev) btnPrev.disabled = indiceActivo <= 0;
        if (btnNext) btnNext.disabled = indiceActivo >= tarjetas.length - 1;

        if (contIndicadores) {
            contIndicadores.querySelectorAll(".carrusel-dot").forEach((dot, idx) => {
                dot.classList.toggle("activo", idx === indiceActivo);
                dot.setAttribute("aria-current", idx === indiceActivo ? "true" : "false");
            });
        }
    }

    if (contIndicadores) {
        contIndicadores.replaceChildren();
        tarjetas.forEach((_, idx) => {
            const dot = document.createElement("button");
            dot.type = "button";
            dot.className = "carrusel-dot";
            dot.setAttribute("aria-label", `Ir al programa ${idx + 1}`);
            dot.addEventListener("click", () => centrarTarjeta(idx));
            contIndicadores.appendChild(dot);
        });
    }

    btnPrev?.addEventListener("click", () => centrarTarjeta(indiceActivo - 1));
    btnNext?.addEventListener("click", () => centrarTarjeta(indiceActivo + 1));

    let scrollTimer;
    pista.addEventListener("scroll", () => {
        window.clearTimeout(scrollTimer);
        scrollTimer = window.setTimeout(() => {
            const centroPista = pista.scrollLeft + pista.clientWidth / 2;
            let masCercano = 0;
            let menorDistancia = Infinity;
            tarjetas.forEach((tarjeta, idx) => {
                const centroTarjeta = tarjeta.offsetLeft + tarjeta.offsetWidth / 2;
                const distancia = Math.abs(centroPista - centroTarjeta);
                if (distancia < menorDistancia) {
                    menorDistancia = distancia;
                    masCercano = idx;
                }
            });
            indiceActivo = masCercano;
            actualizarControles();
        }, 80);
    });

    const idxAsignado = tarjetas.findIndex(t => t.classList.contains("programa-asignado"));
    centrarTarjeta(idxAsignado >= 0 ? idxAsignado : 0, true);
}

document.addEventListener("DOMContentLoaded", () => {
    sincronizarSolicitudesProgramas();
    inicializarCarruselProgramas();
});
window.addEventListener("aeeh:buzon-updated", sincronizarSolicitudesProgramas);

document.addEventListener("click", (event) => {
    if (!event.target.closest(".programa")) {
        cards.forEach(card => {
            card.classList.remove("programa-seleccionado");
            const desc = card.querySelector(".descripcion-programa");
            if (desc) desc.classList.remove("visible");
        });
    }
});

function cerrarSesion() {
    window.AEEHSecurity.endLocalSession();
    location.href = "../index.html";
}