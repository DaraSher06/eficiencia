(() => {
    function openInfoModal(id, title, bodyHtml, actionConfig = null, wide = false) {
        let dialog = document.getElementById(id);
        if (!dialog) {
            dialog = document.createElement("dialog");
            dialog.id = id;
            dialog.className = "aeeh-modal-dialog";
            dialog.innerHTML = `
                <div class="aeeh-modal-header">
                    <h3></h3>
                    <button type="button" class="aeeh-modal-close" aria-label="Cerrar ventana" title="Cerrar">&times;</button>
                </div>
                <div class="aeeh-modal-body"></div>
                <div class="aeeh-modal-footer">
                    <button type="button" class="btn btn-accion-secundaria" data-aeeh-modal-action hidden></button>
                    <button type="button" class="btn btn-guardar" data-aeeh-modal-close>Cerrar</button>
                </div>
            `;
            dialog.addEventListener("click", event => {
                if (event.target === dialog) dialog.close();
            });
            dialog.querySelector(".aeeh-modal-close")?.addEventListener("click", () => dialog.close());
            dialog.querySelector("[data-aeeh-modal-close]")?.addEventListener("click", () => dialog.close());
            document.body.appendChild(dialog);
        }

        dialog.classList.toggle("aeeh-modal-wide", Boolean(wide));
        dialog.querySelector(".aeeh-modal-header h3").textContent = title;
        const body = dialog.querySelector(".aeeh-modal-body");
        body.innerHTML = bodyHtml;

        const actionBtn = dialog.querySelector("[data-aeeh-modal-action]");
        if (actionConfig && actionBtn) {
            actionBtn.textContent = actionConfig.label;
            actionBtn.hidden = false;
            actionBtn.onclick = () => {
                dialog.close();
                actionConfig.onClick();
            };
        } else if (actionBtn) {
            actionBtn.hidden = true;
            actionBtn.onclick = null;
        }

        if (typeof dialog.showModal === "function") {
            dialog.showModal();
        } else {
            dialog.setAttribute("open", "");
        }
        return body;
    }

    function updateBuzonBadge() {
        const badges = document.querySelectorAll("[data-aeeh-buzon-badge]");
        if (!badges.length || !window.AEEHBuzon?.getStats) return;
        const unread = Number(window.AEEHBuzon.getStats().noLeidos) || 0;
        badges.forEach(badge => {
            badge.textContent = String(unread);
            badge.hidden = unread <= 0;
        });
    }

    function getSeguimientoUrl() {
        const inPages = /\/pages\//i.test(window.location.pathname);
        return inPages ? "seguimiento.html" : "pages/seguimiento.html";
    }

    function openBuzonModal(initialSelectedId = null) {
        const seguimientoUrl = getSeguimientoUrl();
        if (window.AEEHBuzon?.mountBuzonUI) {
            const body = openInfoModal(
                "aeehModalBuzon",
                "Buzón de Mensajes Institucional",
                `<div id="aeehModalBuzonContenedor"></div>`,
                {
                    label: "Abrir en Seguimiento",
                    onClick() {
                        window.location.href = seguimientoUrl;
                    }
                },
                true
            );
            const mountPoint = body.querySelector("#aeehModalBuzonContenedor");
            window.AEEHBuzon.mountBuzonUI(mountPoint, {
                onRender: updateBuzonBadge,
                initialSelectedId
            });
            return;
        }
        openInfoModal(
            "aeehModalBuzon",
            "Buzón Institucional AEEH",
            `
                <p>Para dudas técnicas u observaciones sobre su expediente, comuníquese con la <strong>Agencia Estatal de Energía de Hidalgo</strong> (Tel. 771 688 61 89).</p>
            `,
            {
                label: "Ir a Seguimiento",
                onClick() {
                    window.location.href = seguimientoUrl;
                }
            }
        );
    }

    const accessDefinitions = [
        {
            id: "manual",
            icon: "?",
            label: "Manual / Ayuda",
            action() {
                openInfoModal(
                    "aeehModalManual",
                    "Manual y Guía Rápida de Captura",
                    `
                        <p>La plataforma organiza el registro energético del inmueble en <strong>8 etapas secuenciales</strong>:</p>
                        <ul>
                            <li><strong>Etapas 1 a 3:</strong> Perfil del usuario, datos generales y técnicos del inmueble, y geolocalización con evidencia fotográfica.</li>
                            <li><strong>Etapas 4 y 5:</strong> Sistema de generación y servicios eléctricos CFE (recibos en PDF, JPG o PNG).</li>
                            <li><strong>Etapas 6 a 8:</strong> Evaluación del sitio, Censo de Carga (formato oficial <code>.xlsx</code>) y Línea Base energética.</li>
                        </ul>
                        <p class="aeeh-modal-note">El documento PDF completo del manual institucional está pendiente de publicación por la AEEH; utilice los botones de ayuda (<strong>?</strong>) dentro de cada módulo para consultar criterios específicos.</p>
                    `
                );
            }
        },
        {
            id: "buzon",
            icon: "✉",
            label: "Buzón",
            action() {
                openBuzonModal();
            }
        },
        {
            id: "menu",
            icon: "☰",
            label: "Menú",
            action() {
                window.location.href = /\/pages\//i.test(window.location.pathname)
                    ? "menu_prog.html"
                    : "pages/menu_prog.html";
            }
        }
    ];

    function createAccess(definition) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "aeeh-header-access";
        button.dataset.aeehHeaderAccess = definition.id;
        button.setAttribute("aria-label", definition.label);
        button.title = definition.label;
        const badgeHtml = definition.id === "buzon"
            ? `<span class="aeeh-buzon-badge" data-aeeh-buzon-badge hidden>0</span>`
            : "";
        button.innerHTML = `<span class="aeeh-header-access-icon" aria-hidden="true">${definition.icon}</span><span>${definition.label}</span>${badgeHtml}`;
        button.addEventListener("click", definition.action);
        return button;
    }

    function mountHeaderAccesses() {
        document.querySelectorAll(".usuario-panel").forEach(panel => {
            if (panel.querySelector("[data-aeeh-header-accesses]")) return;

            const accesses = document.createElement("nav");
            accesses.className = "aeeh-header-accesses";
            accesses.dataset.aeehHeaderAccesses = "true";
            accesses.setAttribute("aria-label", "Accesos de la plataforma");
            accessDefinitions.forEach(definition => accesses.appendChild(createAccess(definition)));

            const session = document.createElement("div");
            session.className = "aeeh-header-session";
            session.setAttribute("aria-label", "Información de sesión");
            Array.from(panel.children).forEach(child => {
                if (child !== accesses) session.appendChild(child);
            });

            panel.insertBefore(accesses, panel.firstElementChild);
            panel.appendChild(session);
        });
        updateBuzonBadge();
    }

    function mountAgencyContact() {
        document.querySelectorAll("body > .contenedor footer").forEach(footer => {
            const originalAddress = footer.querySelector(".footer-logo-der");
            if (!originalAddress || originalAddress.dataset.aeehAgencyAddress === "true") return;

            const contact = document.createElement("address");
            contact.className = "footer-logo-der aeeh-footer-address";
            contact.dataset.aeehAgencyAddress = "true";
            contact.setAttribute("aria-label", "Domicilio y teléfono institucional");
            contact.innerHTML = "<span>Camino Real de la Plata #222, 1.º Piso, Local 2 · Fracc. Zona Plateada, C. P. 42084</span><span>Pachuca de Soto, Hidalgo, México · Teléfono: 771 688 61 89</span>";
            originalAddress.replaceWith(contact);
        });
    }

    function mountInstitutionalElements() {
        mountHeaderAccesses();
        if (document.body.dataset.aeehHeaderOnly !== "true") mountAgencyContact();
    }

    window.addEventListener("aeeh:buzon-updated", updateBuzonBadge);

    if (typeof window !== "undefined") {
        window.AEEHHeader = {
            openBuzonModal,
            updateBuzonBadge
        };
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", mountInstitutionalElements, { once: true });
    } else {
        mountInstitutionalElements();
    }
})();