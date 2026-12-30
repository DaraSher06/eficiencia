(() => {
    const SAFE_FORMULA_PREFIX = /^[=+\-@\t\r]/;
    const VALID_STATUSES = new Set(["abierto", "revision", "resuelto"]);
    const VALID_PRIORITIES = new Set(["alta", "media", "baja"]);

    const MODULES_CATALOG = [
        "Programas",
        "Datos Generales",
        "Geolocalización",
        "Información Técnica",
        "Sistema de Generación",
        "Servicios Eléctricos",
        "Evaluación del Sitio",
        "Censo de Carga",
        "Línea Base",
        "Plan Anual",
        "Seguimiento"
    ];

    function createMemoryStorage() {
        const map = new Map();
        return {
            getItem(key) { return map.has(key) ? map.get(key) : null; },
            setItem(key, value) { map.set(key, String(value)); },
            removeItem(key) { map.delete(key); }
        };
    }

    function escapeHtml(value) {
        return String(value ?? "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    function escapeCsvCell(value) {
        let text = String(value ?? "");
        if (SAFE_FORMULA_PREFIX.test(text)) {
            text = `'${text}`;
        }
        if (/[",\r\n]/.test(text)) {
            return `"${text.replace(/"/g, '""')}"`;
        }
        return text;
    }

    function buildSeedMessages() {
        return [
            {
                id: "msg-2026-0015",
                folio: "Ticket #2026-0015",
                module: "Línea Base",
                subject: "Corrección de Línea Base",
                priority: "alta",
                status: "abierto",
                leido: false,
                author: "Agencia Estatal de Energía",
                createdAt: "2026-07-15T10:30:00.000Z",
                updatedAt: "2026-07-15T10:30:00.000Z",
                body: "Se solicita revisar la información correspondiente al consumo anual debido a una inconsistencia detectada entre los recibos de CFE y la captura realizada en la plataforma.",
                replies: [
                    {
                        id: "rep-1",
                        author: "Soporte Técnico AEEH",
                        createdAt: "2026-07-15T11:15:00.000Z",
                        body: "Por favor verifique que los 12 meses consecutivos cuenten con su recibo adjunto en Servicios Eléctricos."
                    }
                ]
            },
            {
                id: "msg-2026-0012",
                folio: "Ticket #2026-0012",
                module: "Seguimiento",
                subject: "Validación de Evidencias",
                priority: "media",
                status: "revision",
                leido: true,
                author: "Dirección Técnica AEEH",
                createdAt: "2026-07-09T09:00:00.000Z",
                updatedAt: "2026-07-09T14:20:00.000Z",
                body: "Las fotografías de fachada y azotea fueron recibidas y se encuentran en revisión técnica para confirmar la evaluación del sitio.",
                replies: []
            }
        ];
    }

    function resolveDefaultStorage() {
        try {
            if (typeof window !== "undefined" && window.localStorage) return window.localStorage;
        } catch (error) {
            // fallback
        }
        return createMemoryStorage();
    }

    function resolveCurrentUser() {
        try {
            const identity = typeof window !== "undefined"
                ? window.AEEHSecurity?.getCurrentIdentity?.()
                : null;
            return {
                userId: identity?.userId || "anonimo",
                displayName: identity?.displayName || "Usuario Institucional"
            };
        } catch (error) {
            return { userId: "anonimo", displayName: "Usuario Institucional" };
        }
    }

    function notifyUpdate(userId) {
        if (typeof window !== "undefined" && typeof window.dispatchEvent === "function" && typeof CustomEvent === "function") {
            window.dispatchEvent(new CustomEvent("aeeh:buzon-updated", { detail: { userId } }));
        }
    }

    function createBuzonStore(storageInput = null, userIdInput = null) {
        const storage = storageInput || resolveDefaultStorage();
        const userId = String(userIdInput || resolveCurrentUser().userId || "anonimo");
        const storageKey = `aeeh.buzon.v1.${encodeURIComponent(userId)}`;

        function readAll() {
            try {
                const raw = storage.getItem(storageKey);
                if (raw === null) {
                    const seeded = buildSeedMessages();
                    storage.setItem(storageKey, JSON.stringify(seeded));
                    return seeded;
                }
                const parsed = JSON.parse(raw);
                return Array.isArray(parsed) ? parsed : buildSeedMessages();
            } catch (error) {
                return buildSeedMessages();
            }
        }

        function writeAll(messages) {
            storage.setItem(storageKey, JSON.stringify(messages));
            notifyUpdate(userId);
        }

        function listMessages(filters = {}) {
            const status = String(filters.status || "todos");
            const moduleFilter = String(filters.module || "todos");
            const search = String(filters.search || "").trim().toLowerCase();

            return readAll().filter(msg => {
                if (status !== "todos" && msg.status !== status) return false;
                if (moduleFilter !== "todos" && msg.module !== moduleFilter) return false;
                if (search) {
                    const haystack = [
                        msg.folio,
                        msg.module,
                        msg.subject,
                        msg.author,
                        msg.body,
                        ...(msg.replies || []).map(r => `${r.author} ${r.body}`)
                    ].join(" ").toLowerCase();
                    if (!haystack.includes(search)) return false;
                }
                return true;
            });
        }

        function getStats() {
            const all = readAll();
            return {
                total: all.length,
                noLeidos: all.filter(m => !m.leido).length,
                abiertos: all.filter(m => m.status === "abierto").length,
                enRevision: all.filter(m => m.status === "revision").length,
                resueltos: all.filter(m => m.status === "resuelto").length
            };
        }

        function createMessage({ module, subject, body, priority = "media", author = "" } = {}) {
            const cleanModule = String(module || "").trim();
            const cleanSubject = String(subject || "").trim();
            const cleanBody = String(body || "").trim();

            if (!cleanModule) throw new Error("Seleccione el módulo relacionado.");
            if (!cleanSubject) throw new Error("Capture el asunto del mensaje.");
            if (!cleanBody) throw new Error("Capture el detalle o solicitud del mensaje.");

            const all = readAll();
            const now = new Date();
            const year = now.getFullYear();
            const nextSeq = String(all.length + 16).padStart(4, "0");
            const cleanPriority = VALID_PRIORITIES.has(priority) ? priority : "media";
            const cleanAuthor = String(author || resolveCurrentUser().displayName || "Usuario").trim();

            const entry = {
                id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                folio: `Ticket #${year}-${nextSeq}`,
                module: cleanModule,
                subject: cleanSubject,
                priority: cleanPriority,
                status: "abierto",
                leido: true,
                author: cleanAuthor,
                createdAt: now.toISOString(),
                updatedAt: now.toISOString(),
                body: cleanBody,
                replies: []
            };

            const next = [entry, ...all];
            writeAll(next);
            return entry;
        }

        function replyMessage(messageId, { body, author = "" } = {}) {
            const cleanBody = String(body || "").trim();
            if (!cleanBody) throw new Error("Escriba una respuesta antes de enviar.");

            const all = readAll();
            const index = all.findIndex(m => m.id === messageId);
            if (index === -1) throw new Error("No se encontró el mensaje seleccionado.");

            const cleanAuthor = String(author || resolveCurrentUser().displayName || "Usuario").trim();
            const nowIso = new Date().toISOString();
            const reply = {
                id: `rep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                author: cleanAuthor,
                createdAt: nowIso,
                body: cleanBody
            };

            const updated = {
                ...all[index],
                leido: true,
                updatedAt: nowIso,
                replies: [...(all[index].replies || []), reply]
            };
            const next = [...all];
            next[index] = updated;
            writeAll(next);
            return updated;
        }

        function markAsRead(messageId) {
            const all = readAll();
            const index = all.findIndex(m => m.id === messageId);
            if (index === -1 || all[index].leido) return false;
            const next = [...all];
            next[index] = { ...all[index], leido: true };
            writeAll(next);
            return true;
        }

        function updateStatus(messageId, nextStatus) {
            if (!VALID_STATUSES.has(nextStatus)) {
                throw new Error("Estado de mensaje no válido.");
            }
            const all = readAll();
            const index = all.findIndex(m => m.id === messageId);
            if (index === -1) throw new Error("No se encontró el mensaje.");
            const next = [...all];
            next[index] = {
                ...all[index],
                status: nextStatus,
                updatedAt: new Date().toISOString()
            };
            writeAll(next);
            return next[index];
        }

        function deleteMessage(messageId) {
            const all = readAll();
            const next = all.filter(m => m.id !== messageId);
            if (next.length === all.length) return false;
            writeAll(next);
            return true;
        }

        function exportMessagesCsv(filters = {}) {
            const items = listMessages(filters);
            const headers = ["Folio", "Estado", "Prioridad", "Módulo", "Asunto", "Remitente", "Fecha", "Mensaje", "Respuestas"];
            const lines = [headers.map(escapeCsvCell).join(",")];
            items.forEach(item => {
                lines.push([
                    item.folio,
                    item.status,
                    item.priority,
                    item.module,
                    item.subject,
                    item.author,
                    item.createdAt,
                    item.body,
                    (item.replies || []).length
                ].map(escapeCsvCell).join(","));
            });
            return `\uFEFF${lines.join("\r\n")}`;
        }

        return {
            storageKey,
            listMessages,
            getStats,
            createMessage,
            replyMessage,
            markAsRead,
            updateStatus,
            deleteMessage,
            exportMessagesCsv
        };
    }

    function activeStore() {
        const user = resolveCurrentUser();
        return createBuzonStore(null, user.userId);
    }

    function statusLabel(status) {
        return {
            abierto: "Abierto",
            revision: "En revisión",
            resuelto: "Resuelto"
        }[status] || status;
    }

    function statusClass(status) {
        return {
            abierto: "abierto",
            revision: "revision",
            resuelto: "cerrado"
        }[status] || "abierto";
    }

    function formatDate(iso) {
        try {
            return new Date(iso).toLocaleString("es-MX", {
                year: "numeric",
                month: "2-digit",
                day: "2-digit",
                hour: "2-digit",
                minute: "2-digit"
            });
        } catch (error) {
            return String(iso || "");
        }
    }

    function triggerDownload(filename, content, mimeType) {
        const blob = new Blob([content], { type: mimeType });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    function mountBuzonUI(containerOrId, options = {}) {
        const container = typeof containerOrId === "string"
            ? document.getElementById(containerOrId)
            : containerOrId;
        if (!container) return;

        const uiState = {
            status: "todos",
            module: "todos",
            search: "",
            selectedId: options.initialSelectedId || null,
            showCompose: false,
            feedback: ""
        };

        function render() {
            const store = activeStore();
            const stats = store.getStats();
            const messages = store.listMessages({
                status: uiState.status,
                module: uiState.module,
                search: uiState.search
            });

            if (!uiState.selectedId || !messages.some(m => m.id === uiState.selectedId)) {
                uiState.selectedId = messages[0]?.id || null;
            }
            const selected = messages.find(m => m.id === uiState.selectedId) || null;
            if (selected && !selected.leido) {
                store.markAsRead(selected.id);
                selected.leido = true;
            }

            const updatedStats = store.getStats();

            const listHtml = messages.length
                ? messages.map(msg => `
                    <button type="button" class="buzon-item ${msg.id === uiState.selectedId ? "activo" : ""} ${!msg.leido ? "no-leido" : ""}" data-buzon-select="${escapeHtml(msg.id)}">
                        <div class="buzon-item-top">
                            <strong>${escapeHtml(msg.folio)}</strong>
                            <span class="estado-ticket ${statusClass(msg.status)}">${escapeHtml(statusLabel(msg.status))}</span>
                        </div>
                        <div class="buzon-item-subject">${escapeHtml(msg.subject)}</div>
                        <div class="buzon-item-meta">${escapeHtml(msg.module)} · ${escapeHtml(formatDate(msg.updatedAt || msg.createdAt))}</div>
                    </button>
                `).join("")
                : `<p class="buzon-vacio">No hay mensajes que coincidan con el filtro aplicado.</p>`;

            const detailHtml = selected
                ? `
                    <div class="buzon-detalle-header">
                        <div>
                            <span class="buzon-folio">${escapeHtml(selected.folio)} · ${escapeHtml(selected.module)}</span>
                            <h4>${escapeHtml(selected.subject)}</h4>
                            <small>De: ${escapeHtml(selected.author)} · ${escapeHtml(formatDate(selected.createdAt))}</small>
                        </div>
                        <div class="buzon-detalle-controles">
                            <select data-buzon-status-change="${escapeHtml(selected.id)}" aria-label="Cambiar estado del mensaje" class="input-select">
                                <option value="abierto" ${selected.status === "abierto" ? "selected" : ""}>Abierto</option>
                                <option value="revision" ${selected.status === "revision" ? "selected" : ""}>En revisión</option>
                                <option value="resuelto" ${selected.status === "resuelto" ? "selected" : ""}>Resuelto</option>
                            </select>
                            <button type="button" class="btn btn-peligro-suave" data-buzon-delete="${escapeHtml(selected.id)}">Eliminar</button>
                        </div>
                    </div>
                    <div class="buzon-mensaje-principal">
                        <p>${escapeHtml(selected.body)}</p>
                    </div>
                    <div class="buzon-hilo">
                        <h5>Historial de respuestas (${(selected.replies || []).length})</h5>
                        ${(selected.replies || []).length
                            ? selected.replies.map(r => `
                                <div class="buzon-respuesta">
                                    <div class="buzon-respuesta-meta"><strong>${escapeHtml(r.author)}</strong> · <span>${escapeHtml(formatDate(r.createdAt))}</span></div>
                                    <p>${escapeHtml(r.body)}</p>
                                </div>
                            `).join("")
                            : `<p class="buzon-sin-respuestas">Aún no hay respuestas en este hilo.</p>`}
                    </div>
                    <form class="buzon-reply-form" data-buzon-reply-form="${escapeHtml(selected.id)}">
                        <label for="buzonReplyText">Responder en el hilo</label>
                        <textarea id="buzonReplyText" rows="2" placeholder="Escriba su respuesta o seguimiento..."></textarea>
                        <button type="submit" class="btn btn-guardar">Enviar respuesta</button>
                    </form>
                `
                : `<p class="buzon-vacio">Seleccione un mensaje de la lista o cree uno nuevo.</p>`;

            const composeHtml = uiState.showCompose ? `
                <form class="buzon-compose-card" data-buzon-compose-form>
                    <h4>Nuevo mensaje o solicitud</h4>
                    <div class="grid">
                        <div class="campo">
                            <label for="buzonNewModule">Módulo relacionado</label>
                            <select id="buzonNewModule" class="input-select">
                                <option value="">Seleccione el módulo...</option>
                                ${MODULES_CATALOG.map(m => `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`).join("")}
                            </select>
                        </div>
                        <div class="campo">
                            <label for="buzonNewPriority">Prioridad</label>
                            <select id="buzonNewPriority" class="input-select">
                                <option value="media">Media</option>
                                <option value="alta">Alta</option>
                                <option value="baja">Baja</option>
                            </select>
                        </div>
                        <div class="campo campo-completo">
                            <label for="buzonNewSubject">Asunto</label>
                            <input type="text" id="buzonNewSubject" placeholder="Ej. Aclaración sobre recibo CFE o carga de censo">
                        </div>
                        <div class="campo campo-completo">
                            <label for="buzonNewBody">Mensaje</label>
                            <textarea id="buzonNewBody" rows="3" placeholder="Describa su solicitud, duda o evidencia adjunta..."></textarea>
                        </div>
                    </div>
                    <div class="buzon-compose-actions">
                        <button type="button" class="btn btn-accion-secundaria" data-buzon-cancel-compose>Cancelar</button>
                        <button type="submit" class="btn btn-continuar">Enviar mensaje</button>
                    </div>
                </form>
            ` : "";

            container.innerHTML = `
                <div class="buzon-dashboard">
                    <div class="buzon-superior">
                        <div class="ticket-kpi"><h5>Abiertos</h5><span>${updatedStats.abiertos}</span></div>
                        <div class="ticket-kpi"><h5>En Revisión</h5><span>${updatedStats.enRevision}</span></div>
                        <div class="ticket-kpi"><h5>Resueltos</h5><span>${updatedStats.resueltos}</span></div>
                        <div class="ticket-kpi"><h5>No leídos</h5><span>${updatedStats.noLeidos}</span></div>
                    </div>

                    <div class="buzon-toolbar">
                        <input type="search" id="buzonSearch" placeholder="Buscar por folio, asunto o texto..." value="${escapeHtml(uiState.search)}">
                        <select id="buzonFilterStatus" class="input-select" aria-label="Filtrar por estado">
                            <option value="todos" ${uiState.status === "todos" ? "selected" : ""}>Todos los estados</option>
                            <option value="abierto" ${uiState.status === "abierto" ? "selected" : ""}>Abiertos</option>
                            <option value="revision" ${uiState.status === "revision" ? "selected" : ""}>En revisión</option>
                            <option value="resuelto" ${uiState.status === "resuelto" ? "selected" : ""}>Resueltos</option>
                        </select>
                        <select id="buzonFilterModule" class="input-select" aria-label="Filtrar por módulo">
                            <option value="todos" ${uiState.module === "todos" ? "selected" : ""}>Todos los módulos</option>
                            ${MODULES_CATALOG.map(m => `<option value="${escapeHtml(m)}" ${uiState.module === m ? "selected" : ""}>${escapeHtml(m)}</option>`).join("")}
                        </select>
                        <button type="button" class="btn btn-descarga" data-buzon-export>Exportar CSV</button>
                        <button type="button" class="btn btn-continuar" data-buzon-toggle-compose>+ Nuevo mensaje</button>
                    </div>

                    ${uiState.feedback ? `<p class="app-save-status" role="status">${escapeHtml(uiState.feedback)}</p>` : ""}

                    ${composeHtml}

                    <div class="buzon-layout">
                        <div class="buzon-lista" aria-label="Lista de mensajes">${listHtml}</div>
                        <div class="buzon-detalle" aria-live="polite">${detailHtml}</div>
                    </div>
                </div>
            `;

            container.querySelector("[data-buzon-toggle-compose]")?.addEventListener("click", () => {
                uiState.showCompose = !uiState.showCompose;
                uiState.feedback = "";
                render();
            });

            container.querySelector("[data-buzon-cancel-compose]")?.addEventListener("click", () => {
                uiState.showCompose = false;
                render();
            });

            container.querySelector("[data-buzon-export]")?.addEventListener("click", () => {
                const csv = store.exportMessagesCsv({
                    status: uiState.status,
                    module: uiState.module,
                    search: uiState.search
                });
                triggerDownload("buzon_mensajes_aeeh.csv", csv, "text/csv;charset=utf-8");
                uiState.feedback = "Mensajes exportados correctamente a CSV.";
                window.AEEHUI?.toast?.("Mensajes exportados a CSV.", "success");
                render();
            });

            const searchEl = container.querySelector("#buzonSearch");
            searchEl?.addEventListener("input", () => {
                uiState.search = searchEl.value;
                render();
                const focusEl = container.querySelector("#buzonSearch");
                if (focusEl) {
                    focusEl.focus();
                    const len = focusEl.value.length;
                    focusEl.setSelectionRange(len, len);
                }
            });

            container.querySelector("#buzonFilterStatus")?.addEventListener("change", e => {
                uiState.status = e.target.value;
                render();
            });

            container.querySelector("#buzonFilterModule")?.addEventListener("change", e => {
                uiState.module = e.target.value;
                render();
            });

            container.querySelectorAll("[data-buzon-select]").forEach(btn => {
                btn.addEventListener("click", () => {
                    uiState.selectedId = btn.dataset.buzonSelect;
                    uiState.feedback = "";
                    render();
                });
            });

            container.querySelector("[data-buzon-status-change]")?.addEventListener("change", e => {
                try {
                    store.updateStatus(e.target.dataset.buzonStatusChange, e.target.value);
                    uiState.feedback = "Estado del mensaje actualizado.";
                    window.AEEHUI?.toast?.("Estado actualizado.", "success");
                    render();
                } catch (err) {
                    uiState.feedback = err.message;
                    render();
                }
            });

            container.querySelector("[data-buzon-delete]")?.addEventListener("click", async e => {
                const id = e.target.dataset.buzonDelete;
                const confirmed = window.AEEHUI?.confirm
                    ? await window.AEEHUI.confirm("¿Desea eliminar este mensaje del buzón?", { title: "Eliminar mensaje", variant: "warning", confirmText: "Eliminar" })
                    : true;
                if (!confirmed) return;
                if (store.deleteMessage(id)) {
                    uiState.selectedId = null;
                    uiState.feedback = "Mensaje eliminado del buzón.";
                    window.AEEHUI?.toast?.("Mensaje eliminado.", "info");
                    render();
                }
            });

            container.querySelector("[data-buzon-reply-form]")?.addEventListener("submit", e => {
                e.preventDefault();
                const id = e.target.dataset.buzonReplyForm;
                const text = container.querySelector("#buzonReplyText")?.value || "";
                try {
                    store.replyMessage(id, { body: text });
                    uiState.feedback = "Respuesta enviada correctamente.";
                    render();
                } catch (err) {
                    uiState.feedback = err.message;
                    render();
                }
            });

            container.querySelector("[data-buzon-compose-form]")?.addEventListener("submit", e => {
                e.preventDefault();
                try {
                    const created = store.createMessage({
                        module: container.querySelector("#buzonNewModule")?.value,
                        priority: container.querySelector("#buzonNewPriority")?.value,
                        subject: container.querySelector("#buzonNewSubject")?.value,
                        body: container.querySelector("#buzonNewBody")?.value
                    });
                    uiState.showCompose = false;
                    uiState.selectedId = created.id;
                    uiState.feedback = `${created.folio} registrado en el buzón.`;
                    render();
                } catch (err) {
                    uiState.feedback = err.message;
                    render();
                }
            });
        }

        render();
        if (options.onRender) options.onRender();
    }

    const api = {
        MODULES_CATALOG,
        createBuzonStore,
        getStats() { return activeStore().getStats(); },
        listMessages(filters) { return activeStore().listMessages(filters); },
        createMessage(data) { return activeStore().createMessage(data); },
        replyMessage(id, data) { return activeStore().replyMessage(id, data); },
        markAsRead(id) { return activeStore().markAsRead(id); },
        updateStatus(id, status) { return activeStore().updateStatus(id, status); },
        deleteMessage(id) { return activeStore().deleteMessage(id); },
        exportMessagesCsv(filters) { return activeStore().exportMessagesCsv(filters); },
        mountBuzonUI
    };

    if (typeof module !== "undefined" && module.exports) {
        module.exports = api;
    }
    if (typeof window !== "undefined") {
        window.AEEHBuzon = api;
    }
})();
