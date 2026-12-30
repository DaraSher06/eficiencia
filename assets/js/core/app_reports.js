(() => {
    const SAFE_FORMULA_PREFIX = /^[=+\-@\t\r]/;

    const DEFAULT_CENSUS_CATEGORIES = [
        { id: "iluminacion", name: "ILUMINACIÓN" },
        { id: "computo", name: "CÓMPUTO" },
        { id: "fuerza", name: "FUERZA" },
        { id: "aire_ac", name: "AIRE AC." },
        { id: "electrodomesticos", name: "ELECTRODOMESTICOS" },
        { id: "voz_datos", name: "VOZ-DATOS Y VIDEOVIGILANCIA" },
        { id: "equipos_personales", name: "EQUIPOS PERSONALES" },
        { id: "otros", name: "OTROS" }
    ];

    function escapeHtml(value) {
        return String(value ?? "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    function escapeXml(value) {
        return String(value ?? "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&apos;");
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

    function parseNumber(value) {
        if (value === null || value === undefined || value === "") return null;
        const clean = String(value).replace(/,/g, "").trim();
        if (!clean) return null;
        const parsed = Number(clean);
        return Number.isFinite(parsed) ? parsed : null;
    }

    function normalizeDateIso(value) {
        const raw = String(value || "").trim();
        if (!raw) return "";
        const isoMatch = raw.match(/^(\d{4}-\d{2}-\d{2})/);
        if (isoMatch) return isoMatch[1];
        const parsed = new Date(raw);
        return Number.isNaN(parsed.getTime()) ? "" : parsed.toISOString().slice(0, 10);
    }

    function obtenerTrabajadoresDesdeEdificios(generalesFields = {}, edificiosData = null) {
        let total = 0;
        let hayDato = false;

        if (Array.isArray(edificiosData)) {
            edificiosData.forEach(ed => {
                const n = parseNumber(ed?.numeroTrabajadores);
                if (n !== null && n >= 0) {
                    total += n;
                    hayDato = true;
                }
            });
        }

        if (!hayDato) {
            const cant = Math.max(0, Number.parseInt(generalesFields.numeroEdificios, 10) || 0);
            for (let i = 1; i <= cant; i++) {
                const n = parseNumber(generalesFields[`numeroTrabajadores_${i}`]);
                if (n !== null && n >= 0) {
                    total += n;
                    hayDato = true;
                }
            }
        }

        return hayDato ? total : null;
    }

    function collectExpedienteSnapshot(deps = {}) {
        const stateApi = deps.stateApi || (typeof window !== "undefined" ? window.AEEHState : null);
        const securityApi = deps.securityApi || (typeof window !== "undefined" ? window.AEEHSecurity : null);
        const annualApi = deps.annualApi || (typeof window !== "undefined" ? window.AEEHAnnualEnergy : null);
        const censusCalcApi = deps.censusCalcApi || (typeof window !== "undefined" ? window.AEEHCensusCalculations : null);
        const buzonApi = deps.buzonApi || (typeof window !== "undefined" ? window.AEEHBuzon : null);

        const identity = securityApi?.getCurrentIdentity?.() || { userId: "anonimo", displayName: "Usuario" };
        const perfil = stateApi?.getModuleFields?.("perfil_usuario.html") || {};
        const generales = stateApi?.getModuleFields?.("datos_generales.html") || {};
        const edificiosData = stateApi?.getModuleData?.("datos_generales.html", "edificiosTecnica") || null;
        const geo = stateApi?.getModuleFields?.("geolocalizacion.html") || {};
        const tecnicaLegado = stateApi?.getModuleFields?.("informacion_tecnica.html") || {};
        const generacion = stateApi?.getModuleFields?.("sistema_generacion.html") || {};
        const serviciosFields = stateApi?.getModuleFields?.("servicios_electricos.html") || {};
        const identidadesServicios = stateApi?.getModuleData?.("servicios_electricos.html", "identidadesServicios") || {};
        const censoStore = stateApi?.getModuleData?.("censo_carga.html", "censosPorServicio") || { services: {} };
        const resumenFields = stateApi?.getModuleFields?.("resumen_inmueble.html") || {};

        const trabajadoresEdificios = obtenerTrabajadoresDesdeEdificios(generales, edificiosData);
        const totalTrabajadores = trabajadoresEdificios !== null
            ? trabajadoresEdificios
            : parseNumber(tecnicaLegado.numeroTrabajadores);

        const serviceCount = Math.max(0, Number.parseInt(serviciosFields.cantidadMedidores, 10) || 0);
        const activeByIndex = identidadesServicios?.activeByIndex || {};
        const services = [];
        const periods = [];

        for (let idx = 1; idx <= serviceCount; idx++) {
            const serviceId = String(serviciosFields[`servicioIdentidad_${idx}`] || activeByIndex[idx] || `servicio-${idx}`);
            const serviceNumber = String(serviciosFields[`servicio_${idx}`] || "").trim();
            const serviceType = String(serviciosFields[`tipoServicio_${idx}`] || "").trim();
            const tariff = String(serviciosFields[`tarifa_${idx}`] || "").trim();
            const label = serviceNumber ? `Servicio ${idx} · ${serviceNumber}` : `Servicio ${idx}`;
            const periodCount = Math.max(0, Number.parseInt(serviciosFields[`numeroFacturaciones_${idx}`] ?? serviciosFields[`cantidadRegistros_${idx}`], 10) || 12);

            let serviceKwh = 0;
            let serviceImporte = 0;
            let serviceCompletePeriods = 0;

            for (let p = 1; p <= periodCount; p++) {
                const fechaInicio = normalizeDateIso(serviciosFields[`fechaInicio_${idx}_${p}`]);
                const fechaFin = normalizeDateIso(serviciosFields[`fechaFin_${idx}_${p}`]);
                const periodoTexto = String(serviciosFields[`periodo_${idx}_${p}`] || "").trim();
                const consumo = parseNumber(serviciosFields[`consumo_${idx}_${p}`]);
                const importe = parseNumber(serviciosFields[`factura_${idx}_${p}`]);
                const demanda = parseNumber(serviciosFields[`demanda_${idx}_${p}`]);

                const hasAnyData = Boolean(fechaInicio || fechaFin || periodoTexto || consumo !== null || importe !== null || demanda !== null);
                if (!hasAnyData) continue;

                const isComplete = Boolean(fechaInicio && fechaFin && consumo !== null && importe !== null);
                if (isComplete) serviceCompletePeriods++;
                if (consumo !== null) serviceKwh += consumo;
                if (importe !== null) serviceImporte += importe;

                periods.push({
                    serviceIndex: idx,
                    serviceId,
                    serviceNumber: serviceNumber || "Pendiente",
                    serviceLabel: label,
                    tariff: tariff || "Sin tarifa",
                    periodNumber: p,
                    fechaInicio,
                    fechaFin,
                    periodoLabel: fechaInicio && fechaFin ? `${fechaInicio} al ${fechaFin}` : (periodoTexto || `Periodo ${p}`),
                    consumoKwh: consumo,
                    importeMxn: importe,
                    demandaKw: demanda,
                    complete: isComplete,
                    statusLabel: isComplete ? "Completo" : "Incompleto"
                });
            }

            services.push({
                serviceIndex: idx,
                serviceId,
                serviceNumber: serviceNumber || "Pendiente",
                serviceType: serviceType || "Sin definir",
                tariff: tariff || "Sin tarifa",
                label,
                periodCount,
                completePeriods: serviceCompletePeriods,
                totalKwh: Number(serviceKwh.toFixed(2)),
                totalImporte: Number(serviceImporte.toFixed(2))
            });
        }

        const categories = censusCalcApi?.CATEGORIES || DEFAULT_CENSUS_CATEGORIES;
        const censusRows = [];
        Object.entries(censoStore?.services || {}).forEach(([serviceId, census]) => {
            if (!census || typeof census !== "object") return;
            const matchedService = services.find(s => s.serviceId === serviceId);
            const serviceIndex = matchedService?.serviceIndex || census.serviceIndex || 1;
            const serviceNumber = matchedService?.serviceNumber || census.serviceNumber || "Pendiente";
            const serviceLabel = matchedService?.label || `Servicio ${serviceIndex} · ${serviceNumber}`;

            categories.forEach(cat => {
                const sectionData = census.sections?.[cat.id];
                (sectionData?.rows || []).forEach((row, rIdx) => {
                    const data = row.data || {};
                    const computed = censusCalcApi?.calculateRow
                        ? { ...data, ...censusCalcApi.calculateRow(cat.id, data) }
                        : data;
                    const powerW = parseNumber(computed.potenciaTotalW) ?? 0;
                    const annualKwh = parseNumber(computed.consumoAnualKwh) ?? 0;
                    const complete = row.requiresCompletion !== true && Boolean(
                        String(data.descripcion || data.edificio || "").trim() || annualKwh > 0 || powerW > 0
                    );
                    censusRows.push({
                        serviceIndex,
                        serviceId,
                        serviceNumber,
                        serviceLabel,
                        categoryId: cat.id,
                        categoryName: cat.name,
                        rowNumber: rIdx + 1,
                        edificio: String(data.edificio || ""),
                        nivel: String(data.nivel || ""),
                        area: String(data.area || ""),
                        descripcion: String(data.descripcion || ""),
                        potenciaTotalW: Number(powerW.toFixed(2)),
                        consumoAnualKwh: Number(annualKwh.toFixed(2)),
                        complete,
                        statusLabel: complete ? "Completo" : "Incompleto",
                        fileName: census.importProvenance?.sourceFileName || census.fileName || "Captura manual"
                    });
                });
            });
        });

        let annualSummary = { disponible: false, consumoAnual: null, porMetroCuadrado: null, porTrabajador: null, razon: "Sin información suficiente" };
        if (annualApi?.calcularDesdeCampos) {
            try {
                annualSummary = annualApi.calcularDesdeCampos({
                    servicios: serviciosFields,
                    superficieConstruida: generales.superficieConstruida,
                    numeroTrabajadores: totalTrabajadores
                });
            } catch (error) {
                annualSummary = { disponible: false, razon: error.message };
            }
        }

        const buzonMessages = buzonApi?.listMessages ? buzonApi.listMessages() : [];

        return {
            generatedAt: new Date().toISOString(),
            user: identity,
            generales: {
                dependencia: String(generales.dependencia || perfil.dependencia || "Sin capturar"),
                inmueble: String(generales.nombreInmueble || generales.tipoInmueble || "Sin capturar"),
                municipio: String(generales.municipioDatosGenerales || generales.municipio || "Sin capturar"),
                direccion: String(geo.direccion || generales.direccionDependencia || generales.direccion || "Sin capturar"),
                codigoPostal: String(geo.codigoPostal || generales.codigoPostal || "Sin capturar"),
                superficieConstruida: String(generales.superficieConstruida || "Sin capturar"),
                numeroEdificios: String(generales.numeroEdificios || "Sin capturar"),
                numeroTrabajadores: totalTrabajadores !== null ? String(totalTrabajadores) : "Sin capturar",
                sistemaGeneracion: String(generacion.tieneGeneracion || "No especificado"),
                capacidadGeneracion: String(generacion.capacidadInstalada || "0")
            },
            annualSummary,
            observaciones: String(resumenFields.observacionesExpediente || ""),
            services,
            periods,
            censusRows,
            buzonMessages
        };
    }

    function applyReportFilters(snapshot, rawFilters = {}) {
        const filters = {
            reportType: String(rawFilters.reportType || "expediente"),
            serviceFilter: String(rawFilters.serviceFilter || "all"),
            dateFrom: normalizeDateIso(rawFilters.dateFrom),
            dateTo: normalizeDateIso(rawFilters.dateTo),
            censusCategory: String(rawFilters.censusCategory || "all"),
            statusFilter: String(rawFilters.statusFilter || "all"),
            search: String(rawFilters.search || "").trim(),
            sections: {
                generales: rawFilters.sections?.generales !== false,
                indicadores: rawFilters.sections?.indicadores !== false,
                servicios: rawFilters.sections?.servicios !== false,
                censo: rawFilters.sections?.censo !== false,
                observaciones: rawFilters.sections?.observaciones !== false
            }
        };

        const searchLower = filters.search.toLowerCase();

        const matchesService = (item) => {
            if (filters.serviceFilter === "all") return true;
            return String(item.serviceId) === filters.serviceFilter ||
                String(item.serviceIndex) === filters.serviceFilter ||
                String(item.serviceNumber) === filters.serviceFilter;
        };

        const matchesDateRange = (startIso, endIso) => {
            const start = normalizeDateIso(startIso);
            const end = normalizeDateIso(endIso) || start;
            if (!filters.dateFrom && !filters.dateTo) return true;
            if (!start && !end) return false;
            if (filters.dateFrom && end && end < filters.dateFrom) return false;
            if (filters.dateTo && start && start > filters.dateTo) return false;
            return true;
        };

        const matchesStatus = (completeFlag) => {
            if (filters.statusFilter === "all") return true;
            if (filters.statusFilter === "complete") return Boolean(completeFlag);
            if (filters.statusFilter === "incomplete") return !completeFlag;
            return true;
        };

        const matchesSearch = (fields) => {
            if (!searchLower) return true;
            return fields.map(v => String(v ?? "")).join(" ").toLowerCase().includes(searchLower);
        };

        const filteredServices = (snapshot.services || []).filter(s => {
            if (!matchesService(s)) return false;
            if (!matchesStatus(s.completePeriods >= s.periodCount && s.periodCount > 0)) return false;
            return matchesSearch([s.label, s.serviceNumber, s.serviceType, s.tariff]);
        });

        const filteredPeriods = (snapshot.periods || []).filter(p => {
            if (!matchesService(p)) return false;
            if (!matchesDateRange(p.fechaInicio, p.fechaFin)) return false;
            if (!matchesStatus(p.complete)) return false;
            return matchesSearch([p.serviceLabel, p.serviceNumber, p.tariff, p.periodoLabel, p.statusLabel]);
        });

        const filteredCensusRows = (snapshot.censusRows || []).filter(r => {
            if (!matchesService(r)) return false;
            if (filters.censusCategory !== "all" && r.categoryId !== filters.censusCategory) return false;
            if (!matchesStatus(r.complete)) return false;
            return matchesSearch([r.serviceLabel, r.categoryName, r.edificio, r.nivel, r.area, r.descripcion, r.fileName]);
        });

        const filteredBuzon = (snapshot.buzonMessages || []).filter(m => {
            const createdDate = normalizeDateIso(m.createdAt);
            if (!matchesDateRange(createdDate, createdDate)) return false;
            if (filters.statusFilter === "complete" && m.status !== "resuelto") return false;
            if (filters.statusFilter === "incomplete" && m.status === "resuelto") return false;
            return matchesSearch([m.folio, m.module, m.subject, m.author, m.body, m.status]);
        });

        return {
            snapshot,
            filters,
            services: filteredServices,
            periods: filteredPeriods,
            censusRows: filteredCensusRows,
            buzonMessages: filteredBuzon
        };
    }

    function buildReportTables(filtered) {
        const { snapshot, filters, services, periods, censusRows, buzonMessages } = filtered;
        const tables = [];
        const type = filters.reportType;

        if ((type === "expediente" || type === "linea_base") && filters.sections.generales) {
            const g = snapshot.generales || {};
            tables.push({
                name: "Informacion_General",
                title: "Información General del Inmueble",
                headers: ["Campo", "Valor"],
                rows: [
                    ["Dependencia", g.dependencia],
                    ["Inmueble", g.inmueble],
                    ["Municipio", g.municipio],
                    ["Dirección", g.direccion],
                    ["Código Postal", g.codigoPostal],
                    ["Superficie Construida (m²)", g.superficieConstruida],
                    ["Número de Edificios", g.numeroEdificios],
                    ["Trabajadores", g.numeroTrabajadores],
                    ["Sistema de Generación", `${g.sistemaGeneracion} (${g.capacidadGeneracion} kW)`]
                ]
            });
        }

        if ((type === "expediente" || type === "linea_base") && filters.sections.indicadores) {
            const a = snapshot.annualSummary || {};
            const totalFilteredKwh = periods.reduce((acc, p) => acc + (p.consumoKwh || 0), 0);
            const totalFilteredImporte = periods.reduce((acc, p) => acc + (p.importeMxn || 0), 0);
            const totalCensoW = censusRows.reduce((acc, r) => acc + (r.potenciaTotalW || 0), 0);
            const totalCensoKwh = censusRows.reduce((acc, r) => acc + (r.consumoAnualKwh || 0), 0);
            tables.push({
                name: "Indicadores_Linea_Base",
                title: "Indicadores Energéticos y Línea Base",
                headers: ["Indicador", "Valor"],
                rows: [
                    ["Consumo anual validado (kWh/año)", a.disponible ? formatNumber(a.consumoAnual) : `No disponible (${a.razon || "pendiente"})`],
                    ["Consumo por superficie (kWh/m²·año)", a.porMetroCuadrado !== null && a.porMetroCuadrado !== undefined ? formatNumber(a.porMetroCuadrado) : "No disponible"],
                    ["Consumo por trabajador (kWh/trabajador·año)", a.porTrabajador !== null && a.porTrabajador !== undefined ? formatNumber(a.porTrabajador) : "No disponible"],
                    ["Suma consumo en periodos filtrados (kWh)", formatNumber(totalFilteredKwh)],
                    ["Suma importe en periodos filtrados ($ MXN)", formatNumber(totalFilteredImporte)],
                    ["Potencia total en censo filtrado (W)", formatNumber(totalCensoW)],
                    ["Consumo estimado en censo filtrado (kWh/año)", formatNumber(totalCensoKwh)]
                ]
            });
        }

        if ((type === "expediente" || type === "servicios" || type === "linea_base") && filters.sections.servicios) {
            tables.push({
                name: "Servicios_Electricos",
                title: "Resumen de Servicios Eléctricos",
                headers: ["Servicio", "No. Servicio CFE", "Tipo", "Tarifa", "Periodos", "Completos", "Consumo (kWh)", "Importe ($ MXN)"],
                rows: services.map(s => [
                    s.label,
                    s.serviceNumber,
                    s.serviceType,
                    s.tariff,
                    s.periodCount,
                    s.completePeriods,
                    formatNumber(s.totalKwh),
                    formatNumber(s.totalImporte)
                ])
            });

            tables.push({
                name: "Periodos_CFE",
                title: "Detalle de Periodos y Recibos CFE",
                headers: ["Servicio", "Tarifa", "Periodo #", "Fecha Inicio", "Fecha Fin", "Consumo (kWh)", "Importe ($ MXN)", "Demanda (kW)", "Estado"],
                rows: periods.map(p => [
                    p.serviceLabel,
                    p.tariff,
                    p.periodNumber,
                    p.fechaInicio || "—",
                    p.fechaFin || "—",
                    p.consumoKwh !== null ? p.consumoKwh : "—",
                    p.importeMxn !== null ? p.importeMxn : "—",
                    p.demandaKw !== null ? p.demandaKw : "—",
                    p.statusLabel
                ])
            });
        }

        if ((type === "expediente" || type === "censo") && filters.sections.censo) {
            tables.push({
                name: "Censo_de_Carga",
                title: "Registros del Censo de Carga",
                headers: ["Servicio", "Categoría", "Fila", "Edificio", "Nivel", "Área", "Equipo / Descripción", "Potencia (W)", "Consumo (kWh/año)", "Estado", "Origen"],
                rows: censusRows.map(r => [
                    r.serviceLabel,
                    r.categoryName,
                    r.rowNumber,
                    r.edificio || "—",
                    r.nivel || "—",
                    r.area || "—",
                    r.descripcion || "—",
                    r.potenciaTotalW,
                    r.consumoAnualKwh,
                    r.statusLabel,
                    r.fileName
                ])
            });
        }

        if (type === "buzon") {
            tables.push({
                name: "Buzon_Mensajes",
                title: "Mensajes y Solicitudes del Buzón",
                headers: ["Folio", "Módulo", "Asunto", "Prioridad", "Estado", "Remitente", "Fecha", "Mensaje"],
                rows: buzonMessages.map(m => [
                    m.folio,
                    m.module,
                    m.subject,
                    m.priority,
                    m.status,
                    m.author,
                    normalizeDateIso(m.createdAt),
                    m.body
                ])
            });
        }

        if (type === "expediente" && filters.sections.observaciones && snapshot.observaciones) {
            tables.push({
                name: "Observaciones",
                title: "Observaciones del Expediente",
                headers: ["Observación"],
                rows: [[snapshot.observaciones]]
            });
        }

        return tables;
    }

    function generateCsv(filtered) {
        const tables = buildReportTables(filtered);
        const lines = [];
        tables.forEach((table, idx) => {
            if (idx > 0) lines.push("");
            lines.push(escapeCsvCell(table.title));
            lines.push(table.headers.map(escapeCsvCell).join(","));
            if (!table.rows.length) {
                lines.push(escapeCsvCell("Sin registros que coincidan con los filtros aplicados."));
            } else {
                table.rows.forEach(row => {
                    lines.push(row.map(escapeCsvCell).join(","));
                });
            }
        });
        return `\uFEFF${lines.join("\r\n")}`;
    }

    function generateExcelXml(filtered) {
        const tables = buildReportTables(filtered);
        const worksheetsXml = tables.map(table => {
            const safeSheetName = escapeXml(table.name.replace(/[\\/?*\[\]:]/g, "_").slice(0, 31));
            const headerRowXml = `<Row ss:StyleID="Header">${table.headers.map(h =>
                `<Cell><Data ss:Type="String">${escapeXml(h)}</Data></Cell>`
            ).join("")}</Row>`;

            const dataRows = table.rows.length
                ? table.rows.map(row => `<Row>${row.map(cell => {
                    const isNum = typeof cell === "number" && Number.isFinite(cell);
                    return `<Cell><Data ss:Type="${isNum ? "Number" : "String"}">${escapeXml(cell)}</Data></Cell>`;
                }).join("")}</Row>`).join("")
                : `<Row><Cell><Data ss:Type="String">Sin registros que coincidan con los filtros aplicados.</Data></Cell></Row>`;

            return `<Worksheet ss:Name="${safeSheetName}"><Table>${headerRowXml}${dataRows}</Table></Worksheet>`;
        }).join("");

        return [
            `<?xml version="1.0" encoding="UTF-8"?>`,
            `<?mso-application progid="Excel.Sheet"?>`,
            `<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"`,
            ` xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">`,
            `<Styles>`,
            `<Style ss:ID="Header">`,
            `<Font ss:Bold="1" ss:Color="#FFFFFF"/>`,
            `<Interior ss:Color="#701F2F" ss:Pattern="Solid"/>`,
            `</Style>`,
            `</Styles>`,
            worksheetsXml,
            `</Workbook>`
        ].join("\n");
    }

    function generateJson(filtered) {
        const tables = buildReportTables(filtered);
        return JSON.stringify({
            plataforma: "AEEH - Plataforma Estatal de Eficiencia Energética",
            generadoEn: filtered.snapshot.generatedAt,
            filtrosAplicados: filtered.filters,
            tablas: tables.map(t => ({
                nombre: t.name,
                titulo: t.title,
                columnas: t.headers,
                registros: t.rows
            }))
        }, null, 2);
    }

    function downloadPdf(filtered, JsPDFCtor = null) {
        const Ctor = JsPDFCtor || (typeof window !== "undefined" ? window.jspdf?.jsPDF : null);
        if (!Ctor) {
            throw new Error("El generador PDF (jsPDF) no está disponible.");
        }
        const doc = new Ctor("landscape", "mm", "a4");
        const tables = buildReportTables(filtered);
        const f = filtered.filters;

        doc.setDrawColor(112, 31, 47);
        doc.rect(8, 8, 281, 194);
        doc.setTextColor(112, 31, 47);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(14);
        doc.text("PLATAFORMA ESTATAL DE EFICIENCIA ENERGÉTICA — REPORTE FILTRADO", 148, 18, { align: "center" });

        doc.setFont("helvetica", "normal");
        doc.setFontSize(8.5);
        doc.setTextColor(70);
        doc.text(
            `Tipo: ${f.reportType} | Servicio: ${f.serviceFilter} | Fechas: ${f.dateFrom || "Inicio"} a ${f.dateTo || "Actual"} | Categoría: ${f.censusCategory} | Estado: ${f.statusFilter}`,
            148,
            24,
            { align: "center" }
        );

        let y = 32;
        const addPageWithFrame = () => {
            doc.addPage("a4", "landscape");
            doc.setDrawColor(112, 31, 47);
            doc.rect(8, 8, 281, 194);
            y = 18;
        };

        tables.forEach(table => {
            if (y > 175) addPageWithFrame();
            doc.setFillColor(112, 31, 47);
            doc.rect(12, y, 273, 7, "F");
            doc.setTextColor(255);
            doc.setFont("helvetica", "bold");
            doc.setFontSize(9);
            doc.text(String(table.title), 15, y + 4.8);
            y += 10;

            doc.setTextColor(31);
            doc.setFontSize(8);
            const rowsToPrint = table.rows.length ? table.rows : [["Sin registros que coincidan con los filtros aplicados."]];
            rowsToPrint.forEach(row => {
                const lineText = row.map((cell, i) => `${table.headers[i] || "Dato"}: ${cell}`).join(" · ");
                const wrapped = doc.splitTextToSize(lineText, 266);
                if (y + wrapped.length * 4 + 3 > 195) addPageWithFrame();
                doc.setFont("helvetica", "normal");
                doc.text(wrapped, 14, y);
                y += wrapped.length * 4 + 2;
            });
            y += 4;
        });

        doc.save(`Reporte_AEEH_${f.reportType}.pdf`);
        return doc;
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

    function mountReportsPanel(containerOrId, options = {}) {
        const container = typeof containerOrId === "string"
            ? document.getElementById(containerOrId)
            : containerOrId;
        if (!container) return;

        const state = {
            reportType: options.defaultType || "expediente",
            serviceFilter: "all",
            dateFrom: "",
            dateTo: "",
            censusCategory: "all",
            statusFilter: "all",
            search: "",
            sections: {
                generales: true,
                indicadores: true,
                servicios: true,
                censo: true,
                observaciones: true
            },
            feedback: ""
        };

        function render() {
            const snapshot = collectExpedienteSnapshot();
            const filtered = applyReportFilters(snapshot, state);
            const tables = buildReportTables(filtered);
            const totalRows = tables.reduce((sum, t) => sum + t.rows.length, 0);
            const previewTable = tables.find(t => t.rows.length > 0) || tables[0] || null;

            const categories = (typeof window !== "undefined" && window.AEEHCensusCalculations?.CATEGORIES) || DEFAULT_CENSUS_CATEGORIES;

            container.innerHTML = `
                <div class="reports-panel">
                    <div class="reports-filters-grid">
                        <div class="campo">
                            <label for="repType">Tipo de reporte</label>
                            <select id="repType" class="input-select">
                                <option value="expediente" ${state.reportType === "expediente" ? "selected" : ""}>Expediente completo</option>
                                <option value="servicios" ${state.reportType === "servicios" ? "selected" : ""}>Servicios Eléctricos y Recibos CFE</option>
                                <option value="censo" ${state.reportType === "censo" ? "selected" : ""}>Censo de Carga</option>
                                <option value="linea_base" ${state.reportType === "linea_base" ? "selected" : ""}>Línea Base Energética</option>
                                <option value="buzon" ${state.reportType === "buzon" ? "selected" : ""}>Buzón de Mensajes</option>
                            </select>
                        </div>

                        <div class="campo">
                            <label for="repService">Servicio eléctrico</label>
                            <select id="repService" class="input-select">
                                <option value="all" ${state.serviceFilter === "all" ? "selected" : ""}>Todos los servicios (${snapshot.services.length})</option>
                                ${snapshot.services.map(s => `<option value="${escapeHtml(s.serviceId)}" ${state.serviceFilter === s.serviceId ? "selected" : ""}>${escapeHtml(s.label)}</option>`).join("")}
                            </select>
                        </div>

                        <div class="campo">
                            <label for="repDateFrom">Fecha desde</label>
                            <input type="date" id="repDateFrom" value="${escapeHtml(state.dateFrom)}">
                        </div>

                        <div class="campo">
                            <label for="repDateTo">Fecha hasta</label>
                            <input type="date" id="repDateTo" value="${escapeHtml(state.dateTo)}">
                        </div>

                        <div class="campo">
                            <label for="repCategory">Categoría de Censo</label>
                            <select id="repCategory" class="input-select">
                                <option value="all" ${state.censusCategory === "all" ? "selected" : ""}>Todas las categorías</option>
                                ${categories.map(c => `<option value="${escapeHtml(c.id)}" ${state.censusCategory === c.id ? "selected" : ""}>${escapeHtml(c.name)}</option>`).join("")}
                            </select>
                        </div>

                        <div class="campo">
                            <label for="repStatus">Estado de registro</label>
                            <select id="repStatus" class="input-select">
                                <option value="all" ${state.statusFilter === "all" ? "selected" : ""}>Todos</option>
                                <option value="complete" ${state.statusFilter === "complete" ? "selected" : ""}>Completos / Resueltos</option>
                                <option value="incomplete" ${state.statusFilter === "incomplete" ? "selected" : ""}>Incompletos / Pendientes</option>
                            </select>
                        </div>

                        <div class="campo campo-completo">
                            <label for="repSearch">Filtro por texto libre</label>
                            <input type="search" id="repSearch" placeholder="Buscar por servicio, equipo, edificio, periodo, folio o palabra clave..." value="${escapeHtml(state.search)}">
                        </div>
                    </div>

                    <div class="reports-sections-checks" aria-label="Secciones a incluir en la descarga">
                        <span>Incluir secciones:</span>
                        <label><input type="checkbox" data-rep-sec="generales" ${state.sections.generales ? "checked" : ""}> Generales</label>
                        <label><input type="checkbox" data-rep-sec="indicadores" ${state.sections.indicadores ? "checked" : ""}> Indicadores</label>
                        <label><input type="checkbox" data-rep-sec="servicios" ${state.sections.servicios ? "checked" : ""}> Servicios y Periodos</label>
                        <label><input type="checkbox" data-rep-sec="censo" ${state.sections.censo ? "checked" : ""}> Censo de Carga</label>
                        <label><input type="checkbox" data-rep-sec="observaciones" ${state.sections.observaciones ? "checked" : ""}> Observaciones</label>
                    </div>

                    <div class="reports-preview-bar">
                        <div>
                            <strong>Vista previa filtrada:</strong>
                            <span>${tables.length} tabla(s) · ${totalRows} fila(s) · ${filtered.periods.length} periodo(s) CFE · ${filtered.censusRows.length} fila(s) de Censo · ${filtered.buzonMessages.length} mensaje(s)</span>
                        </div>
                        <button type="button" class="btn btn-accion-secundaria" data-rep-reset>Limpiar filtros</button>
                    </div>

                    ${previewTable ? `
                        <div class="reports-preview-table-wrap">
                            <table class="tabla-censo">
                                <thead>
                                    <tr>${previewTable.headers.map(h => `<th>${escapeHtml(h)}</th>`).join("")}</tr>
                                </thead>
                                <tbody>
                                    ${previewTable.rows.length
                                        ? previewTable.rows.slice(0, 8).map(row => `<tr>${row.map(c => `<td>${escapeHtml(c)}</td>`).join("")}</tr>`).join("")
                                        : `<tr><td colspan="${previewTable.headers.length}">Sin registros que coincidan con los filtros actuales.</td></tr>`}
                                </tbody>
                            </table>
                        </div>
                    ` : ""}

                    ${state.feedback ? `<p class="app-save-status" role="status">${escapeHtml(state.feedback)}</p>` : ""}

                    <div class="reports-download-actions">
                        <button type="button" class="btn btn-continuar" data-rep-dl="excel">Descargar Excel (.xls)</button>
                        <button type="button" class="btn btn-descarga" data-rep-dl="csv">Descargar CSV</button>
                        <button type="button" class="btn btn-guardar" data-rep-dl="pdf">Descargar PDF</button>
                        <button type="button" class="btn btn-azul" data-rep-dl="json">Descargar JSON</button>
                    </div>
                </div>
            `;

            const bind = (selector, eventName, handler) => {
                const el = container.querySelector(selector);
                if (el) el.addEventListener(eventName, handler);
            };

            bind("#repType", "change", e => { state.reportType = e.target.value; render(); });
            bind("#repService", "change", e => { state.serviceFilter = e.target.value; render(); });
            bind("#repDateFrom", "change", e => { state.dateFrom = e.target.value; render(); });
            bind("#repDateTo", "change", e => { state.dateTo = e.target.value; render(); });
            bind("#repCategory", "change", e => { state.censusCategory = e.target.value; render(); });
            bind("#repStatus", "change", e => { state.statusFilter = e.target.value; render(); });
            bind("#repSearch", "input", e => {
                state.search = e.target.value;
                render();
                const restored = container.querySelector("#repSearch");
                if (restored) {
                    restored.focus();
                    const len = restored.value.length;
                    restored.setSelectionRange(len, len);
                }
            });

            container.querySelectorAll("[data-rep-sec]").forEach(cb => {
                cb.addEventListener("change", () => {
                    state.sections[cb.dataset.repSec] = cb.checked;
                    render();
                });
            });

            bind("[data-rep-reset]", "click", () => {
                state.reportType = options.defaultType || "expediente";
                state.serviceFilter = "all";
                state.dateFrom = "";
                state.dateTo = "";
                state.censusCategory = "all";
                state.statusFilter = "all";
                state.search = "";
                state.sections = { generales: true, indicadores: true, servicios: true, censo: true, observaciones: true };
                state.feedback = "Filtros restablecidos.";
                render();
            });

            container.querySelectorAll("[data-rep-dl]").forEach(btn => {
                btn.addEventListener("click", () => {
                    const fmt = btn.dataset.repDl;
                    const stamp = new Date().toISOString().slice(0, 10);
                    try {
                        if (fmt === "csv") {
                            triggerDownload(`Reporte_AEEH_${state.reportType}_${stamp}.csv`, generateCsv(filtered), "text/csv;charset=utf-8");
                            state.feedback = "Reporte CSV descargado correctamente.";
                        } else if (fmt === "excel") {
                            triggerDownload(`Reporte_AEEH_${state.reportType}_${stamp}.xls`, generateExcelXml(filtered), "application/vnd.ms-excel;charset=utf-8");
                            state.feedback = "Reporte Excel (.xls) descargado correctamente.";
                        } else if (fmt === "json") {
                            triggerDownload(`Reporte_AEEH_${state.reportType}_${stamp}.json`, generateJson(filtered), "application/json;charset=utf-8");
                            state.feedback = "Reporte JSON descargado correctamente.";
                        } else if (fmt === "pdf") {
                            downloadPdf(filtered);
                            state.feedback = "Reporte PDF descargado correctamente.";
                        }
                    } catch (error) {
                        state.feedback = error.message;
                    }
                    render();
                });
            });
        }

        render();
        return { refresh: render };
    }

    const api = {
        collectExpedienteSnapshot,
        applyReportFilters,
        buildReportTables,
        generateCsv,
        generateExcelXml,
        generateJson,
        downloadPdf,
        mountReportsPanel
    };

    if (typeof module !== "undefined" && module.exports) {
        module.exports = api;
    }
    if (typeof window !== "undefined") {
        window.AEEHReports = api;
    }
})();