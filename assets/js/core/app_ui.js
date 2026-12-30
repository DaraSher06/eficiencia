(() => {
    const nativeAlertRef = typeof window !== "undefined" && typeof window.alert === "function"
        ? window.alert.bind(window)
        : null;
    const nativeConfirmRef = typeof window !== "undefined" && typeof window.confirm === "function"
        ? window.confirm.bind(window)
        : null;

    let dialogQueue = Promise.resolve();

    const VARIANT_META = {
        info: { title: "Información", icon: "i" },
        success: { title: "Operación completada", icon: "✓" },
        warning: { title: "Atención", icon: "!" },
        error: { title: "Verifique la información", icon: "×" }
    };

    function escapeHtml(value) {
        return String(value ?? "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    function canUseDomDialog() {
        return typeof document !== "undefined" &&
            typeof document.createElement === "function" &&
            Boolean(document.body);
    }

    function formatMessageHtml(message) {
        return escapeHtml(String(message ?? "")).replace(/\n/g, "<br>");
    }

    function openThematicDialog({
        mode = "alert",
        title = "",
        message = "",
        variant = "info",
        confirmText = mode === "confirm" ? "Confirmar" : "Aceptar",
        cancelText = "Cancelar"
    }) {
        if (!canUseDomDialog()) {
            if (mode === "confirm" && nativeConfirmRef) {
                return Promise.resolve(Boolean(nativeConfirmRef(String(message ?? ""))));
            }
            if (nativeAlertRef) nativeAlertRef(String(message ?? ""));
            return Promise.resolve(mode === "confirm" ? true : undefined);
        }

        const run = () => new Promise(resolve => {
            const meta = VARIANT_META[variant] || VARIANT_META.info;
            const resolvedTitle = title || meta.title;

            const dialog = document.createElement("dialog");
            dialog.className = `aeeh-modal-dialog aeeh-dialog-notice aeeh-dialog-${variant}`;
            dialog.setAttribute("role", mode === "confirm" ? "alertdialog" : "dialog");
            dialog.innerHTML = `
                <div class="aeeh-modal-header">
                    <div class="aeeh-dialog-title-wrap">
                        <span class="aeeh-dialog-icon aeeh-dialog-icon-${escapeHtml(variant)}" aria-hidden="true">${escapeHtml(meta.icon)}</span>
                        <h3>${escapeHtml(resolvedTitle)}</h3>
                    </div>
                    <button type="button" class="aeeh-modal-close" data-ui-close aria-label="Cerrar ventana" title="Cerrar">&times;</button>
                </div>
                <div class="aeeh-modal-body aeeh-dialog-body">
                    <p>${formatMessageHtml(message)}</p>
                </div>
                <div class="aeeh-modal-footer aeeh-dialog-footer">
                    ${mode === "confirm" ? `<button type="button" class="btn aeeh-btn-neutral" data-ui-cancel>${escapeHtml(cancelText)}</button>` : ""}
                    <button type="button" class="btn btn-guardar" data-ui-confirm>${escapeHtml(confirmText)}</button>
                </div>
            `;

            let settled = false;
            const finish = (result) => {
                if (settled) return;
                settled = true;
                try {
                    if (typeof dialog.close === "function" && dialog.open) {
                        dialog.close();
                    }
                } catch (error) {
                    // ignore
                }
                dialog.remove();
                resolve(result);
            };

            dialog.addEventListener("cancel", event => {
                event.preventDefault();
                finish(mode === "confirm" ? false : undefined);
            });

            dialog.addEventListener("click", event => {
                if (event.target === dialog) {
                    finish(mode === "confirm" ? false : undefined);
                }
            });

            dialog.querySelector("[data-ui-close]")?.addEventListener("click", () => {
                finish(mode === "confirm" ? false : undefined);
            });

            dialog.querySelector("[data-ui-cancel]")?.addEventListener("click", () => {
                finish(false);
            });

            const confirmBtn = dialog.querySelector("[data-ui-confirm]");
            confirmBtn?.addEventListener("click", () => {
                finish(mode === "confirm" ? true : undefined);
            });

            document.body.appendChild(dialog);
            if (typeof dialog.showModal === "function") {
                dialog.showModal();
            } else {
                dialog.setAttribute("open", "");
                dialog.open = true;
            }
            confirmBtn?.focus?.();
        });

        const next = dialogQueue.then(run, run);
        dialogQueue = next.catch(() => undefined);
        return next;
    }

    function showAlert(message, options = {}) {
        return openThematicDialog({
            mode: "alert",
            title: options.title || "",
            message,
            variant: options.variant || "info",
            confirmText: options.confirmText || "Aceptar"
        });
    }

    function showConfirm(message, options = {}) {
        return openThematicDialog({
            mode: "confirm",
            title: options.title || "Confirmación",
            message,
            variant: options.variant || "warning",
            confirmText: options.confirmText || "Confirmar",
            cancelText: options.cancelText || "Cancelar"
        });
    }

    function showToast(message, variant = "info", durationMs = 3200) {
        if (!canUseDomDialog()) return null;
        let container = document.getElementById("aeehToastContainer");
        if (!container) {
            container = document.createElement("div");
            container.id = "aeehToastContainer";
            container.className = "aeeh-toast-container";
            container.setAttribute("aria-live", "polite");
            document.body.appendChild(container);
        }

        const toast = document.createElement("div");
        toast.className = `aeeh-toast aeeh-toast-${variant}`;
        toast.setAttribute("role", "status");
        toast.textContent = String(message ?? "");
        container.appendChild(toast);

        const removeToast = () => {
            toast.classList.add("aeeh-toast-leaving");
            setTimeout(() => toast.remove(), 220);
        };
        setTimeout(removeToast, Math.max(1200, Number(durationMs) || 3200));
        return toast;
    }

    async function confirmLogout(redirectUrl = "../index.html") {
        const confirmed = await showConfirm("¿Desea cerrar la sesión actual?", {
            title: "Cerrar sesión",
            variant: "warning",
            confirmText: "Cerrar sesión",
            cancelText: "Continuar trabajando"
        });
        if (!confirmed) return false;
        if (typeof window !== "undefined") {
            window.AEEHSecurity?.endLocalSession?.();
            window.location.href = redirectUrl;
        }
        return true;
    }

    const api = {
        alert: showAlert,
        confirm: showConfirm,
        toast: showToast,
        confirmLogout,
        nativeAlert: nativeAlertRef,
        nativeConfirm: nativeConfirmRef
    };

    if (typeof module !== "undefined" && module.exports) {
        module.exports = api;
    }

    if (typeof window !== "undefined") {
        window.AEEHUI = api;
        if (canUseDomDialog()) {
            window.alert = (message) => showAlert(message);
        }
    }
})();
