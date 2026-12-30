const test = require("node:test");
const assert = require("node:assert/strict");
const previewApi = require("../assets/js/censo/censo_excel_preview.js");

const SECTIONS = [
    {
        id: "iluminacion",
        sheet: "ILUMINACIÓN",
        columns: [
            ["A", "edificio", "Edificio", "text"],
            ["B", "nivel", "Nivel", "text"],
            ["E", "descripcion", "Descripción de la luminaria", "text"],
            ["F", "cantidadLuminarios", "Cantidad de Luminarios", "number"],
            ["G", "lamparasPorLuminario", "Lámpara por Luminario", "number"],
            ["H", "totalLamparas", "Total de lámparas", "calculated"],
            ["I", "potenciaLamparaW", "Potencia (W) por lámpara", "number"],
            ["J", "potenciaTotalW", "Total de consumo (W)", "calculated"],
            ["K", "horasSemanaLaboral", "Horas de operación (Lun-Vie)", "number"],
            ["L", "horasFinSemana", "Horas de Operación (Sáb-Dom)", "number"],
            ["M", "horasSemana", "Horas totales", "calculated"],
            ["O", "consumoAnualKwh", "Consumo (KWh/año)", "calculated"]
        ]
    },
    {
        id: "computo",
        sheet: "CÓMPUTO",
        columns: [
            ["A", "edificio", "Edificio", "text"],
            ["E", "descripcion", "Descripción del equipo", "text"],
            ["F", "cantidad", "Cantidad", "number"],
            ["H", "potenciaW", "Potencia (W)", "number"],
            ["I", "potenciaTotalW", "Total de consumo (W)", "calculated"],
            ["J", "horasSemanaLaboral", "Horas Lun-Vie", "number"],
            ["K", "horasFinSemana", "Horas Sáb-Dom", "number"],
            ["M", "consumoAnualKwh", "Consumo en KWh/año", "calculated"]
        ]
    }
];

const SAMPLE_CENSUS = {
    serviceId: "svc-1",
    serviceNumber: "CFE-001",
    importProvenance: {
        sourceFileName: "Censo_Edificio_A.xlsx",
        importedAt: "2026-12-01T12:00:00.000Z",
        sourceFileSha256: "abcdef1234567890"
    },
    sections: {
        iluminacion: {
            present: true,
            rows: [
                {
                    id: "1",
                    data: {
                        edificio: "Edificio A",
                        nivel: "PB",
                        descripcion: "Panel LED",
                        cantidadLuminarios: 10,
                        lamparasPorLuminario: 1,
                        potenciaLamparaW: 20,
                        horasSemanaLaboral: 40,
                        horasFinSemana: 0
                    }
                },
                {
                    id: "2",
                    requiresCompletion: true,
                    data: {
                        edificio: "Edificio B",
                        nivel: "P1",
                        descripcion: ""
                    }
                }
            ]
        },
        computo: {
            present: true,
            rows: [
                {
                    id: "3",
                    data: {
                        edificio: "Edificio A",
                        descripcion: "=SUM(A1:A2)",
                        cantidad: 2,
                        potenciaW: 100,
                        horasSemanaLaboral: 40,
                        horasFinSemana: 8
                    }
                }
            ]
        }
    }
};

test("construye vista previa estructurada con totales por hoja y estado", () => {
    const preview = previewApi.buildWorkbookPreview(SAMPLE_CENSUS, SECTIONS, "Servicio 1 · CFE-001");
    assert.equal(preview.hasFile, true);
    assert.equal(preview.hasRows, true);
    assert.equal(preview.fileName, "Censo_Edificio_A.xlsx");
    assert.equal(preview.sheetsCount, 2);
    assert.equal(preview.totalRows, 3);
    assert.equal(preview.completeCount, 2);
    assert.equal(preview.incompleteCount, 1);
    assert.equal(preview.totalPowerW, 400);
    assert.equal(preview.totalAnnualKwh, 915.2);
});

test("filtra correctamente por hoja, estado y búsqueda de texto", () => {
    const preview = previewApi.buildWorkbookPreview(SAMPLE_CENSUS, SECTIONS, "Servicio 1");
    assert.equal(previewApi.filterPreviewRows(preview, { sheetId: "iluminacion" }).length, 2);
    assert.equal(previewApi.filterPreviewRows(preview, { status: "complete" }).length, 2);
    assert.equal(previewApi.filterPreviewRows(preview, { status: "incomplete" }).length, 1);
    assert.equal(previewApi.filterPreviewRows(preview, { search: "panel led" }).length, 1);
    assert.equal(previewApi.filterPreviewRows(preview, { sheetId: "computo", search: "panel" }).length, 0);
});

test("exporta CSV con UTF-8 BOM y protege contra inyección de fórmulas Excel", () => {
    const preview = previewApi.buildWorkbookPreview(SAMPLE_CENSUS, SECTIONS, "Servicio 1");
    const csv = previewApi.exportPreviewToCsv(preview, { sheetId: "computo" });
    assert.ok(csv.startsWith("\uFEFF"));
    assert.ok(csv.includes("'=SUM(A1:A2)"), "Fórmula inicial debe neutralizarse con apóstrofe");
    assert.ok(!csv.includes("Panel LED"), "El filtro por hoja debe excluir ILUMINACIÓN");
});

test("maneja censo vacío sin errores", () => {
    const preview = previewApi.buildWorkbookPreview(null, SECTIONS, "");
    assert.equal(preview.hasFile, false);
    assert.equal(preview.hasRows, false);
    assert.equal(preview.totalRows, 0);
    assert.equal(previewApi.filterPreviewRows(preview, {}).length, 0);
});
