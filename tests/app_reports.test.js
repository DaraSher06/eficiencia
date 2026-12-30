const test = require("node:test");
const assert = require("node:assert/strict");
const reports = require("../assets/js/core/app_reports.js");

const SAMPLE_SNAPSHOT = {
    generatedAt: "2026-12-10T10:00:00.000Z",
    user: { userId: "admin", displayName: "Ejemplo SEDECO" },
    generales: {
        dependencia: "SEDECO",
        inmueble: "Edificio Central",
        municipio: "Pachuca de Soto",
        direccion: "Camino Real #222",
        codigoPostal: "42084",
        superficieConstruida: "1200",
        numeroEdificios: "2",
        numeroTrabajadores: "50",
        sistemaGeneracion: "Sí",
        capacidadGeneracion: "25"
    },
    annualSummary: {
        disponible: true,
        consumoAnual: 12000,
        porMetroCuadrado: 10,
        porTrabajador: 240
    },
    observaciones: "Expediente completo de prueba",
    services: [
        {
            serviceIndex: 1,
            serviceId: "svc-1",
            serviceNumber: "CFE-111",
            serviceType: "Trifásico",
            tariff: "GDMTH",
            label: "Servicio 1 · CFE-111",
            periodCount: 2,
            completePeriods: 2,
            totalKwh: 3000,
            totalImporte: 9500
        },
        {
            serviceIndex: 2,
            serviceId: "svc-2",
            serviceNumber: "CFE-222",
            serviceType: "Monofásico",
            tariff: "PDBT",
            label: "Servicio 2 · CFE-222",
            periodCount: 1,
            completePeriods: 0,
            totalKwh: 500,
            totalImporte: 1500
        }
    ],
    periods: [
        {
            serviceIndex: 1,
            serviceId: "svc-1",
            serviceNumber: "CFE-111",
            serviceLabel: "Servicio 1 · CFE-111",
            tariff: "GDMTH",
            periodNumber: 1,
            fechaInicio: "2026-01-01",
            fechaFin: "2026-01-31",
            periodoLabel: "2026-01-01 al 2026-01-31",
            consumoKwh: 1500,
            importeMxn: 4750,
            demandaKw: 18,
            complete: true,
            statusLabel: "Completo"
        },
        {
            serviceIndex: 1,
            serviceId: "svc-1",
            serviceNumber: "CFE-111",
            serviceLabel: "Servicio 1 · CFE-111",
            tariff: "GDMTH",
            periodNumber: 2,
            fechaInicio: "2026-06-01",
            fechaFin: "2026-06-30",
            periodoLabel: "2026-06-01 al 2026-06-30",
            consumoKwh: 1500,
            importeMxn: 4750,
            demandaKw: 20,
            complete: true,
            statusLabel: "Completo"
        },
        {
            serviceIndex: 2,
            serviceId: "svc-2",
            serviceNumber: "CFE-222",
            serviceLabel: "Servicio 2 · CFE-222",
            tariff: "PDBT",
            periodNumber: 1,
            fechaInicio: "2026-06-01",
            fechaFin: "",
            periodoLabel: "Junio",
            consumoKwh: 500,
            importeMxn: 1500,
            demandaKw: null,
            complete: false,
            statusLabel: "Incompleto"
        }
    ],
    censusRows: [
        {
            serviceIndex: 1,
            serviceId: "svc-1",
            serviceNumber: "CFE-111",
            serviceLabel: "Servicio 1 · CFE-111",
            categoryId: "iluminacion",
            categoryName: "ILUMINACIÓN",
            rowNumber: 1,
            edificio: "Torre A",
            nivel: "1",
            area: "Pasillo",
            descripcion: "Luminaria LED",
            potenciaTotalW: 200,
            consumoAnualKwh: 416,
            complete: true,
            statusLabel: "Completo",
            fileName: "censo.xlsx"
        },
        {
            serviceIndex: 2,
            serviceId: "svc-2",
            serviceNumber: "CFE-222",
            serviceLabel: "Servicio 2 · CFE-222",
            categoryId: "computo",
            categoryName: "CÓMPUTO",
            rowNumber: 1,
            edificio: "Torre B",
            nivel: "2",
            area: "Archivo",
            descripcion: "+MALICIOUS()",
            potenciaTotalW: 120,
            consumoAnualKwh: 250,
            complete: false,
            statusLabel: "Incompleto",
            fileName: "censo.xlsx"
        }
    ],
    buzonMessages: [
        {
            folio: "Ticket #2026-0015",
            module: "Línea Base",
            subject: "Revisión mensual",
            priority: "alta",
            status: "abierto",
            author: "AEEH",
            createdAt: "2026-06-10T10:00:00.000Z",
            body: "Pendiente validar junio"
        }
    ]
};

test("aplica filtros combinados por servicio, rango de fechas, categoría, estado y texto", () => {
    const byService = reports.applyReportFilters(SAMPLE_SNAPSHOT, { serviceFilter: "svc-1" });
    assert.equal(byService.services.length, 1);
    assert.equal(byService.periods.length, 2);
    assert.equal(byService.censusRows.length, 1);

    const byDate = reports.applyReportFilters(SAMPLE_SNAPSHOT, {
        dateFrom: "2026-05-01",
        dateTo: "2026-07-01"
    });
    assert.equal(byDate.periods.length, 2);

    const byCategoryAndStatus = reports.applyReportFilters(SAMPLE_SNAPSHOT, {
        censusCategory: "computo",
        statusFilter: "incomplete"
    });
    assert.equal(byCategoryAndStatus.censusRows.length, 1);
    assert.equal(byCategoryAndStatus.censusRows[0].serviceId, "svc-2");

    const bySearch = reports.applyReportFilters(SAMPLE_SNAPSHOT, { search: "torre a" });
    assert.equal(bySearch.censusRows.length, 1);
});

test("respeta selección de secciones y genera CSV, Excel XML multi-hoja, JSON y PDF", () => {
    const filtered = reports.applyReportFilters(SAMPLE_SNAPSHOT, {
        reportType: "expediente",
        sections: { generales: false, indicadores: true, servicios: false, censo: true, observaciones: false }
    });
    const tables = reports.buildReportTables(filtered);
    assert.deepEqual(tables.map(t => t.name), ["Indicadores_Linea_Base", "Censo_de_Carga"]);

    const csv = reports.generateCsv(filtered);
    assert.ok(csv.startsWith("\uFEFF"));
    assert.ok(csv.includes("'+MALICIOUS()"), "Debe neutralizar fórmula potencial en CSV");

    const xls = reports.generateExcelXml(filtered);
    assert.ok(xls.includes("<?mso-application progid=\"Excel.Sheet\"?>"));
    assert.ok(xls.includes("<Worksheet ss:Name=\"Indicadores_Linea_Base\">"));
    assert.ok(xls.includes("<Worksheet ss:Name=\"Censo_de_Carga\">"));

    const jsonParsed = JSON.parse(reports.generateJson(filtered));
    assert.equal(jsonParsed.tablas.length, 2);

    const pdfCalls = [];
    class FakeJsPDF {
        setDrawColor() {}
        rect() {}
        setTextColor() {}
        setFont() {}
        setFontSize() {}
        setFillColor() {}
        splitTextToSize(text) { return [String(text)]; }
        text(t) { pdfCalls.push(String(t)); }
        addPage() {}
        save(name) { pdfCalls.push(`SAVE:${name}`); }
    }
    reports.downloadPdf(filtered, FakeJsPDF);
    assert.ok(pdfCalls.includes("SAVE:Reporte_AEEH_expediente.pdf"));
});

test("soporta reporte de buzón filtrado y snapshot vacío", () => {
    const buzonReport = reports.applyReportFilters(SAMPLE_SNAPSHOT, {
        reportType: "buzon",
        dateFrom: "2026-06-01",
        dateTo: "2026-06-30"
    });
    const tables = reports.buildReportTables(buzonReport);
    assert.equal(tables.length, 1);
    assert.equal(tables[0].name, "Buzon_Mensajes");
    assert.equal(tables[0].rows.length, 1);

    const emptySnapshot = reports.collectExpedienteSnapshot({});
    assert.equal(emptySnapshot.services.length, 0);
    assert.equal(emptySnapshot.censusRows.length, 0);
});
