/* ==========================================================================
   Componente reutilizable de botones de ayuda (?) y tooltips (AEEH)
   Basado visualmente en "Datos generales" y posicionado dinámicamente
   para evitar recortes en bordes de pantalla, modales y tablas con scroll.
   ========================================================================== */

(() => {
    const registros = new Map();
    const BOTON_SELECTOR = ".sistema-ayuda-boton, .tipo-inmueble-ayuda-boton, [data-aeeh-tooltip-button]";
    let globalesInstalados = false;
    let ultimoScrollFrame = null;

    function esPunteroHover(event) {
        return event.pointerType === "mouse" || event.pointerType === "pen";
    }

    function coincideFocusVisible(elemento) {
        try {
            return elemento.matches(":focus-visible");
        } catch (error) {
            return true;
        }
    }

    function coincideHover(elemento) {
        try {
            return elemento.matches(":hover");
        } catch (error) {
            return false;
        }
    }

    function obtenerViewport() {
        const vv = window.visualViewport;
        if (vv) {
            return {
                left: vv.offsetLeft || 0,
                top: vv.offsetTop || 0,
                width: vv.width || window.innerWidth,
                height: vv.height || window.innerHeight
            };
        }
        return {
            left: 0,
            top: 0,
            width: window.innerWidth,
            height: window.innerHeight
        };
    }

    function obtenerContenedorPortal(boton) {
        const dialogAbierto = boton.closest("dialog[open]");
        return dialogAbierto || document.body;
    }

    function montarTooltip(estado) {
        const portal = obtenerContenedorPortal(estado.boton);
        if (portal && estado.tooltip.parentNode !== portal) {
            portal.appendChild(estado.tooltip);
        }
    }

    function restaurarTooltip(estado) {
        const { tooltip, originalParent, originalNextSibling } = estado;
        if (!originalParent || !originalParent.isConnected) return;
        if (tooltip.parentNode === originalParent) return;
        if (originalNextSibling && originalNextSibling.parentNode === originalParent) {
            originalParent.insertBefore(tooltip, originalNextSibling);
        } else {
            originalParent.appendChild(tooltip);
        }
    }

    function colocarTooltip(estado) {
        const { boton, tooltip } = estado;
        if (!boton.isConnected) return;

        montarTooltip(estado);

        const vp = obtenerViewport();
        const margen = vp.width < 480 ? 12 : 16;
        const separacion = 6;
        const maxWidth = Math.max(180, vp.width - margen * 2);

        tooltip.hidden = false;
        tooltip.style.left = "-9999px";
        tooltip.style.top = "-9999px";
        tooltip.style.maxWidth = `${maxWidth}px`;
        tooltip.style.maxHeight = `${Math.max(120, vp.height - margen * 2)}px`;

        const botonRect = boton.getBoundingClientRect();
        const tooltipRect = tooltip.getBoundingClientRect();

        const maxLeft = vp.left + Math.max(margen, vp.width - tooltipRect.width - margen);
        const left = Math.max(vp.left + margen, Math.min(botonRect.left, maxLeft));

        const espacioAbajo = (vp.top + vp.height - margen) - (botonRect.bottom + separacion);
        const espacioArriba = (botonRect.top - separacion) - (vp.top + margen);

        let top;
        let maxHeightDisponible;
        if (tooltipRect.height <= espacioAbajo || espacioAbajo >= espacioArriba) {
            top = botonRect.bottom + separacion;
            maxHeightDisponible = espacioAbajo;
        } else {
            maxHeightDisponible = espacioArriba;
            const altoEfectivo = Math.min(tooltipRect.height, Math.max(80, maxHeightDisponible));
            top = botonRect.top - altoEfectivo - separacion;
        }

        const alturaMax = Math.max(80, Math.min(vp.height - margen * 2, maxHeightDisponible));
        tooltip.style.maxHeight = `${alturaMax}px`;

        const rectFinal = tooltip.getBoundingClientRect();
        const maxTop = vp.top + Math.max(margen, vp.height - rectFinal.height - margen);
        top = Math.max(vp.top + margen, Math.min(top, maxTop));

        tooltip.style.left = `${Math.round(left)}px`;
        tooltip.style.top = `${Math.round(top)}px`;
    }

    function cancelarCierre(estado) {
        if (estado.closeTimer !== null) {
            window.clearTimeout(estado.closeTimer);
            estado.closeTimer = null;
        }
    }

    function aplicarVisibilidad(estado) {
        const visible = Boolean(
            estado.hovering || estado.keyboardFocused || estado.pinned || estado.touchPinned
        );
        estado.abierto = visible;
        estado.boton.setAttribute("aria-expanded", String(visible));

        if (visible) {
            colocarTooltip(estado);
        } else {
            estado.tooltip.hidden = true;
            estado.tooltip.style.left = "";
            estado.tooltip.style.top = "";
            estado.tooltip.style.maxWidth = "";
            estado.tooltip.style.maxHeight = "";
            restaurarTooltip(estado);
        }
    }

    function cerrarEstado(estado, devolverFoco = false) {
        cancelarCierre(estado);
        estado.hovering = false;
        estado.keyboardFocused = false;
        estado.pinned = false;
        estado.touchPinned = false;
        const estabaAbierto = estado.abierto;
        aplicarVisibilidad(estado);
        if (devolverFoco && estabaAbierto && estado.boton.isConnected) {
            estado.boton.focus();
        }
    }

    function cerrarTodas(excepcion = null) {
        registros.forEach(estado => {
            if (estado !== excepcion && estado.abierto) {
                cerrarEstado(estado, false);
            }
        });
    }

    function programarCierreHover(estado) {
        cancelarCierre(estado);
        estado.closeTimer = window.setTimeout(() => {
            estado.closeTimer = null;
            estado.hovering = coincideHover(estado.boton) || (!estado.tooltip.hidden && coincideHover(estado.tooltip));
            aplicarVisibilidad(estado);
        }, 180);
    }

    function reajustarAbiertos() {
        if (ultimoScrollFrame !== null) return;
        ultimoScrollFrame = window.requestAnimationFrame(() => {
            ultimoScrollFrame = null;
            registros.forEach(estado => {
                if (!estado.abierto) return;
                if (!estado.boton.isConnected) {
                    cerrarEstado(estado, false);
                    return;
                }
                colocarTooltip(estado);
            });
        });
    }

    function instalarEventosGlobales() {
        if (globalesInstalados) return;
        globalesInstalados = true;

        document.addEventListener("click", event => {
            const objetivo = event.target instanceof Element ? event.target : null;
            if (objetivo) {
                for (const estado of registros.values()) {
                    if (estado.boton.contains(objetivo) || estado.tooltip.contains(objetivo)) {
                        return;
                    }
                }
            }
            cerrarTodas();
        });

        document.addEventListener("keydown", event => {
            if (event.key !== "Escape") return;
            const activo = document.activeElement;
            let cerrarAlguno = false;
            registros.forEach(estado => {
                if (!estado.abierto) return;
                cerrarAlguno = true;
                const focoDentro = estado.boton === activo || estado.tooltip.contains(activo);
                cerrarEstado(estado, focoDentro);
            });
            if (cerrarAlguno) {
                event.stopPropagation();
            }
        });

        document.addEventListener("close", event => {
            if (!(event.target instanceof Element) || event.target.tagName !== "DIALOG") return;
            registros.forEach(estado => {
                if (estado.abierto && event.target.contains(estado.boton)) {
                    cerrarEstado(estado, false);
                }
            });
        }, true);

        window.addEventListener("resize", reajustarAbiertos);
        document.addEventListener("scroll", reajustarAbiertos, true);
        if (window.visualViewport) {
            window.visualViewport.addEventListener("resize", reajustarAbiertos);
            window.visualViewport.addEventListener("scroll", reajustarAbiertos);
        }
    }

    function resolverElemento(ref) {
        if (!ref) return null;
        if (typeof ref === "string") return document.getElementById(ref);
        return ref instanceof Element ? ref : null;
    }

    function configurar(botonRef, tooltipRef) {
        const boton = resolverElemento(botonRef);
        const tooltip = resolverElemento(tooltipRef);
        if (!boton || !tooltip) return null;

        if (registros.has(boton)) {
            return registros.get(boton);
        }

        instalarEventosGlobales();

        if (boton.tagName === "BUTTON" && !boton.hasAttribute("type")) {
            boton.setAttribute("type", "button");
        }
        if (!tooltip.hasAttribute("role")) {
            tooltip.setAttribute("role", "tooltip");
        }
        if (tooltip.id) {
            if (!boton.hasAttribute("aria-controls")) {
                boton.setAttribute("aria-controls", tooltip.id);
            }
            if (!boton.hasAttribute("aria-describedby")) {
                boton.setAttribute("aria-describedby", tooltip.id);
            }
        }
        boton.setAttribute("aria-expanded", "false");
        tooltip.hidden = true;

        const estado = {
            boton,
            tooltip,
            originalParent: tooltip.parentNode,
            originalNextSibling: tooltip.nextSibling,
            hovering: false,
            keyboardFocused: false,
            pinned: false,
            touchPinned: false,
            pointerType: null,
            closeTimer: null,
            abierto: false
        };

        registros.set(boton, estado);

        boton.addEventListener("pointerdown", event => {
            estado.pointerType = event.pointerType || null;
            if (event.pointerType === "touch") {
                estado.hovering = false;
                estado.keyboardFocused = false;
            }
        });

        boton.addEventListener("pointercancel", () => {
            estado.pointerType = null;
        });

        boton.addEventListener("pointerenter", event => {
            if (!esPunteroHover(event)) return;
            cancelarCierre(estado);
            cerrarTodas(estado);
            estado.hovering = true;
            aplicarVisibilidad(estado);
        });

        boton.addEventListener("pointerleave", event => {
            if (!esPunteroHover(event)) return;
            if (event.relatedTarget && estado.tooltip.contains(event.relatedTarget)) return;
            programarCierreHover(estado);
        });

        tooltip.addEventListener("pointerenter", event => {
            if (!esPunteroHover(event)) return;
            cancelarCierre(estado);
            estado.hovering = true;
            aplicarVisibilidad(estado);
        });

        tooltip.addEventListener("pointerleave", event => {
            if (!esPunteroHover(event)) return;
            if (event.relatedTarget && estado.boton.contains(event.relatedTarget)) return;
            programarCierreHover(estado);
        });

        boton.addEventListener("focus", () => {
            if (estado.pointerType === "touch") return;
            if (coincideFocusVisible(boton)) {
                cerrarTodas(estado);
                estado.keyboardFocused = true;
                aplicarVisibilidad(estado);
            }
        });

        boton.addEventListener("blur", event => {
            if (event.relatedTarget && estado.tooltip.contains(event.relatedTarget)) return;
            estado.keyboardFocused = false;
            if (!estado.pinned && !estado.touchPinned && !estado.hovering) {
                aplicarVisibilidad(estado);
            }
        });

        tooltip.addEventListener("focusout", event => {
            const destino = event.relatedTarget;
            if (destino && (estado.tooltip.contains(destino) || estado.boton.contains(destino))) {
                return;
            }
            estado.keyboardFocused = false;
            if (!estado.pinned && !estado.touchPinned && !estado.hovering) {
                aplicarVisibilidad(estado);
            }
        });

        boton.addEventListener("click", event => {
            event.stopPropagation();
            const pointerType = estado.pointerType;
            estado.pointerType = null;

            if (pointerType === "touch") {
                const mostrar = !estado.touchPinned;
                cerrarTodas(estado);
                estado.hovering = false;
                estado.keyboardFocused = false;
                estado.pinned = false;
                estado.touchPinned = mostrar;
                aplicarVisibilidad(estado);
                return;
            }

            if (event.detail === 0) {
                const mostrar = !estado.abierto;
                cerrarTodas(estado);
                estado.pinned = mostrar;
                estado.keyboardFocused = mostrar;
                aplicarVisibilidad(estado);
                return;
            }

            if (estado.pinned) {
                cerrarEstado(estado, false);
            } else {
                cerrarTodas(estado);
                estado.pinned = true;
                estado.hovering = false;
                aplicarVisibilidad(estado);
            }
        });

        return estado;
    }

    function inicializarLista(pares) {
        if (!Array.isArray(pares)) return;
        pares.forEach(([botonId, tooltipId]) => configurar(botonId, tooltipId));
    }

    function autoInicializar(raiz = document) {
        if (!raiz || typeof raiz.querySelectorAll !== "function") return;
        raiz.querySelectorAll(BOTON_SELECTOR).forEach(boton => {
            const tooltipId = boton.getAttribute("aria-controls") || boton.getAttribute("data-aeeh-tooltip-target");
            if (!tooltipId) return;
            const tooltip = document.getElementById(tooltipId);
            if (!tooltip) return;
            configurar(boton, tooltip);
        });
    }

    function crearAyuda({
        id,
        label = "Ayuda",
        texto = "",
        html = "",
        variante = ""
    }) {
        const boton = document.createElement("button");
        boton.type = "button";
        boton.id = `${id}Boton`;
        boton.className = "sistema-ayuda-boton";
        boton.setAttribute("data-app-state-ignore-click", "");
        boton.setAttribute("aria-label", label);
        boton.setAttribute("aria-expanded", "false");
        boton.setAttribute("aria-controls", id);
        boton.setAttribute("aria-describedby", id);
        boton.textContent = "?";

        const tooltip = document.createElement("div");
        tooltip.id = id;
        tooltip.className = "sistema-ayuda-tooltip";
        if (variante === "media") tooltip.classList.add("sistema-ayuda-tooltip--media");
        if (variante === "media-wide") tooltip.classList.add("sistema-ayuda-tooltip--media-wide");
        tooltip.setAttribute("role", "tooltip");
        tooltip.hidden = true;

        if (html) {
            tooltip.innerHTML = html;
        } else {
            const span = document.createElement("span");
            span.textContent = texto;
            tooltip.appendChild(span);
        }

        return {
            boton,
            tooltip,
            inicializar: () => configurar(boton, tooltip)
        };
    }

    window.AEEHTooltip = {
        configurar,
        inicializarLista,
        autoInicializar,
        cerrarTodas,
        crearAyuda
    };

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", () => autoInicializar(document));
    } else {
        autoInicializar(document);
    }
})();
