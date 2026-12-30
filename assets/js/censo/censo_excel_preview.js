(() => {
    const SAFE_FORMULA_PREFIX = /^[=+\-@\t\r]/;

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

    function formatNumber(value) {
        const numeric = Number(value);
        if (!Number.isFinite(numeric)) return "0";
        return new Intl.NumberFormat("es-MX", { maximumFractionDigits: 2 }).format(numeric);
    }

    function formatFileSize(bytes) {
        const num = Number(bytes);
        if (!Number.isFinite(num) || num < 0) return "";
        if (num < 1024) return `${num} B`;
        if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
        return `${(num / (1024 * 1024)).toFixed(2)} MB`;
    }

    function computeRowValues(section, rawData) {
        const data = { ...(rawData || {}) };
        if (typeof window !== "undefined" && window.AEEHCensusCalculations?.calculateRow) {
            return { ...data, ...window.AEEHCensusCalculations.calculateRow(section.id, data) };
        }
        if (typeof require === "function") {
            try {
                const calc = require("./censo_calculos.js");
                if (calc?.calculateRow) {
                    return { ...data, ...calc.calculateRow(section.id, data) };
                }
            } catch (error) {
                // ignore when running in browser bundle
            }
        }
        return data;
    }

    function isRowComplete(section, row) {
        if (!row) return false;
        const data = row.data || {};
        const cols = Array.isArray(section?.columns) ? section.columns : [];
        const requiredNumberCols = cols.filter(([, key, , type]) =>
            type === "number" && !["btuHora", "volts", "amperes", "capacidadHp", "consumoEspera", "anioInstalacion", "areaM2"].includes(key)
        );
        const hasValues = Object.values(data).some(v => v !== null && v !== undefined && String(v).trim() !== "");
        if (!hasValues) return false;
        if (row.requiresCompletion === true) {
            const descCol = cols.find(([, key]) => key === "descripcion");
            if (descCol && String(data[descCol[1]] ?? "").trim() === "") return false;
        }
        return requiredNumberCols.every(([, key]) => {
            const val = Number(data[key]);
            return Number.isFinite(val) && val >= 0;
        });
    }

    function buildWorkbookPreview(censusRecord, sectionsMeta = [], serviceLabel = "") {
        const sections = Array.isArray(sectionsMeta) ? sectionsMeta : [];
        const fileName = censusRecord?.importProvenance?.sourceFileName || censusRecord?.fileName || "";
        const importedAt = censusRecord?.importProvenance?.importedAt || "";
        const sha256 = censusRecord?.importProvenance?.sourceFileSha256 || "";

        const sheetPreviews = [];
        const allRows = [];
        let totalPowerW = 0;
        let totalAnnualKwh = 0;
        let completeCount = 0;
        let incompleteCount = 0;

        sections.forEach(section => {
            const sectionState = censusRecord?.sections?.[section.id];
            const rawRows = Array.isArray(sectionState?.rows) ? sectionState.rows : [];
            if (!rawRows.length) return;

            const columns = (Array.isArray(section.columns) ? section.columns : []).map(([letter, key, label, type]) => ({
                letter,
                key,
                label,
                type
            }));

            const normalizedRows = rawRows.map((row, idx) => {
                const calculated = computeRowValues(section, row.data || {});
                const complete = isRowComplete(section, { ...row, data: calculated });
                if (complete) {
                    completeCount++;
                    totalPowerW += Number(calculated.potenciaTotalW) || 0;
                    totalAnnualKwh += Number(calculated.consumoAnualKwh) || 0;
                } else {
                    incompleteCount++;
                }

                const entry = {
                    rowId: String(row.id || idx + 1),
                    rowNumber: idx + 1,
                    sheetId: section.id,
                    sheetName: section.sheet,
                    complete,
                    statusLabel: complete ? "Completo" : "Incompleto",
                    values: calculated
                };
                allRows.push(entry);
                return entry;
            });

            sheetPreviews.push({
                id: section.id,
                name: section.sheet,
                columns,
                rows: normalizedRows,
                count: normalizedRows.length
            });
        });

        return {
            hasFile: Boolean(fileName),
            hasRows: allRows.length > 0,
            fileName,
            importedAt,
            sha256,
            serviceLabel: serviceLabel || censusRecord?.serviceNumber || "",
            sheetsCount: sheetPreviews.length,
            totalRows: allRows.length,
            completeCount,
            incompleteCount,
            totalPowerW: Number(totalPowerW.toFixed(2)),
            totalAnnualKwh: Number(totalAnnualKwh.toFixed(2)),
            sheets: sheetPreviews,
            rows: allRows
        };
    }

    function filterPreviewRows(preview, filters = {}) {
        const sheetId = String(filters.sheetId || "all");
        const status = String(filters.status || "all");
        const search = String(filters.search || "").trim().toLowerCase();

        return (preview?.rows || []).filter(row => {
            if (sheetId !== "all" && row.sheetId !== sheetId) return false;
            if (status === "complete" && !row.complete) return false;
            if (status === "incomplete" && row.complete) return false;
            if (search) {
                const haystack = [
                    row.sheetName,
                    row.statusLabel,
                    ...Object.values(row.values || {}).map(v => String(v ?? ""))
                ].join(" ").toLowerCase();
                if (!haystack.includes(search)) return false;
            }
            return true;
        });
    }

    function resolveColumnsForExport(preview, sheetId) {
        const activeSheet = sheetId && sheetId !== "all"
            ? (preview?.sheets || []).find(s => s.id === sheetId)
            : null;
        if (activeSheet) {
            return activeSheet.columns;
        }
        return [
            { key: "edificio", label: "Edificio" },
            { key: "nivel", label: "Nivel" },
            { key: "dependencia", label: "Secretaría/Dependencia" },
            { key: "area", label: "Área" },
            { key: "descripcion", label: "Descripción" },
            { key: "potenciaTotalW", label: "Potencia Total (W)" },
            { key: "horasSemana", label: "Horas/Semana" },
            { key: "consumoAnualKwh", label: "Consumo (kWh/año)" }
        ];
    }

    function exportPreviewToCsv(preview, filters = {}) {
        const rows = filterPreviewRows(preview, filters);
        const columns = resolveColumnsForExport(preview, filters.sheetId);
        const headers = ["Hoja", "Fila", "Estado", ...columns.map(c => c.label)];
        const lines = [headers.map(escapeCsvCell).join(",")];

        rows.forEach(row => {
            const line = [
                row.sheetName,
                row.rowNumber,
                row.statusLabel,
                ...columns.map(col => row.values?.[col.key] ?? "")
            ];
            lines.push(line.map(escapeCsvCell).join(","));
        });

        return `\uFEFF${lines.join("\r\n")}`;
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

    const uiState = {
        sheetId: "all",
        status: "all",
        search: ""
    };

    function resolveContainer(containerOrId) {
        if (typeof containerOrId === "string") {
            return document.getElementById(containerOrId);
        }
        return containerOrId || null;
    }

    function renderSelectedFileInfo(containerOrId, file) {
        const container = resolveContainer(containerOrId);
        if (!container || !file) return;
        container.hidden = false;
        container.innerHTML = `
            <div class="excel-preview-header">
                <div>
                    <h3>Vista previa del Excel seleccionado</h3>
                    <p class="excel-preview-meta">
                        Archivo: <strong>${escapeHtml(file.name)}</strong> (${escapeHtml(formatFileSize(file.size))}) — Presione <strong>Procesar Archivo</strong> para leer sus hojas y mostrar todos los registros.
                    </p>
                </div>
            </div>
        `;
    }

    function render(containerOrId, censusRecord, sectionsMeta, serviceLabel) {
        const container = resolveContainer(containerOrId);
        if (!container) return;

        const preview = buildWorkbookPreview(censusRecord, sectionsMeta, serviceLabel);
        if (!preview.hasFile && !preview.hasRows) {
            container.hidden = true;
            container.innerHTML = "";
            return;
        }

        if (uiState.sheetId !== "all" && !preview.sheets.some(s => s.id === uiState.sheetId)) {
            uiState.sheetId = "all";
        }

        container.hidden = false;

        const filteredRows = filterPreviewRows(preview, uiState);
        const columns = resolveColumnsForExport(preview, uiState.sheetId);
        const fechaImport = preview.importedAt
            ? new Date(preview.importedAt).toLocaleString("es-MX")
            : "Sesión actual";

        const tabsHtml = [
            `<button type="button" class="excel-preview-tab ${uiState.sheetId === "all" ? "activo" : ""}" data-excel-sheet="all">Todas (${preview.totalRows})</button>`,
            ...preview.sheets.map(sheet =>
                `<button type="button" class="excel-preview-tab ${uiState.sheetId === sheet.id ? "activo" : ""}" data-excel-sheet="${escapeHtml(sheet.id)}">${escapeHtml(sheet.name)} (${sheet.count})</button>`
            )
        ].join("");

        const rowsHtml = filteredRows.length
            ? filteredRows.map(row => `
                <tr>
                    <td><strong>${escapeHtml(row.sheetName)}</strong></td>
                    <td>${row.rowNumber}</td>
                    <td><span class="${row.complete ? "excel-badge-ok" : "excel-badge-pendiente"}">${escapeHtml(row.statusLabel)}</span></td>
                    ${columns.map(col => {
                        const rawVal = row.values?.[col.key];
                        const display = rawVal === null || rawVal === undefined || rawVal === ""
                            ? "—"
                            : (typeof rawVal === "number" ? formatNumber(rawVal) : String(rawVal));
                        return `<td>${escapeHtml(display)}</td>`;
                    }).join("")}
                </tr>
            `).join("")
            : `<tr><td colspan="${columns.length + 3}" class="excel-preview-empty">No hay filas que coincidan con los filtros seleccionados.</td></tr>`;

        container.innerHTML = `
            <div class="excel-preview-header">
                <div>
                    <h3>Contenido del Excel cargado${preview.fileName ? `: ${escapeHtml(preview.fileName)}` : ""}</h3>
                    <p class="excel-preview-meta">
                        ${preview.serviceLabel ? `<strong>Servicio:</strong> ${escapeHtml(preview.serviceLabel)} · ` : ""}
                        <strong>Última lectura:</strong> ${escapeHtml(fechaImport)}
                        ${preview.sha256 ? ` · <strong>Huella:</strong> <code>${escapeHtml(preview.sha256.slice(0, 12))}…</code>` : ""}
                    </p>
                </div>
                <button type="button" class="btn btn-descarga" data-excel-export-csv>
                    Exportar vista CSV
                </button>
            </div>

            <div class="excel-preview-kpis">
                <div class="excel-kpi"><span>Hojas con datos</span><strong>${preview.sheetsCount}</strong></div>
                <div class="excel-kpi"><span>Filas totales</span><strong>${preview.totalRows}</strong></div>
                <div class="excel-kpi"><span>Completas / Incompletas</span><strong>${preview.completeCount} / ${preview.incompleteCount}</strong></div>
                <div class="excel-kpi"><span>Potencia / Consumo</span><strong>${formatNumber(preview.totalPowerW)} W · ${formatNumber(preview.totalAnnualKwh)} kWh/año</strong></div>
            </div>

            <div class="excel-preview-tabs" role="tablist" aria-label="Hojas del archivo Excel">
                ${tabsHtml}
            </div>

            <div class="excel-preview-toolbar">
                <div class="campo">
                    <label for="excelPreviewSearch">Buscar en el contenido del Excel</label>
                    <input type="search" id="excelPreviewSearch" placeholder="Filtrar por edificio, área, equipo u observación..." value="${escapeHtml(uiState.search)}">
                </div>
                <div class="campo">
                    <label for="excelPreviewStatus">Estado del registro</label>
                    <select id="excelPreviewStatus" class="input-select">
                        <option value="all" ${uiState.status === "all" ? "selected" : ""}>Todos (${preview.totalRows})</option>
                        <option value="complete" ${uiState.status === "complete" ? "selected" : ""}>Completos (${preview.completeCount})</option>
                        <option value="incomplete" ${uiState.status === "incomplete" ? "selected" : ""}>Incompletos (${preview.incompleteCount})</option>
                    </select>
                </div>
            </div>

            <p class="texto-ayuda">Mostrando <strong>${filteredRows.length}</strong> de <strong>${preview.totalRows}</strong> registro(s) del libro cargado.</p>

            <div class="excel-preview-table-wrap">
                <table class="excel-preview-table">
                    <thead>
                        <tr>
                            <th>Hoja</th>
                            <th>#</th>
                            <th>Estado</th>
                            ${columns.map(col => `<th>${escapeHtml(col.label)}</th>`).join("")}
                        </tr>
                    </thead>
                    <tbody>
                        ${rowsHtml}
                    </tbody>
                </table>
            </div>
        `;

        container.querySelectorAll("[data-excel-sheet]").forEach(btn => {
            btn.addEventListener("click", () => {
                uiState.sheetId = btn.dataset.excelSheet || "all";
                render(container, censusRecord, sectionsMeta, serviceLabel);
            });
        });

        const searchInput = container.querySelector("#excelPreviewSearch");
        if (searchInput) {
            searchInput.addEventListener("input", () => {
                uiState.search = searchInput.value;
                render(container, censusRecord, sectionsMeta, serviceLabel);
                const restored = container.querySelector("#excelPreviewSearch");
                if (restored) {
                    restored.focus();
                    const len = restored.value.length;
                    restored.setSelectionRange(len, len);
                }
            });
        }

        const statusSelect = container.querySelector("#excelPreviewStatus");
        if (statusSelect) {
            statusSelect.addEventListener("change", () => {
                uiState.status = statusSelect.value;
                render(container, censusRecord, sectionsMeta, serviceLabel);
            });
        }

        const exportBtn = container.querySelector("[data-excel-export-csv]");
        if (exportBtn) {
            exportBtn.addEventListener("click", () => {
                const csv = exportPreviewToCsv(preview, uiState);
                const base = (preview.fileName || "censo_carga").replace(/\.xlsx$/i, "");
                triggerDownload(`${base}_vista_filtrada.csv`, csv, "text/csv;charset=utf-8");
            });
        }
    }

    const api = {
        buildWorkbookPreview,
        filterPreviewRows,
        exportPreviewToCsv,
        renderSelectedFileInfo,
        render
    };

    if (typeof module !== "undefined" && module.exports) {
        module.exports = api;
    }
    if (typeof window !== "undefined") {
        window.AEEHExcelPreview = api;
    }
})();
