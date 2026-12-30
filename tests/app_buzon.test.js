const test = require("node:test");
const assert = require("node:assert/strict");
const buzon = require("../assets/js/core/app_buzon.js");

function makeStorage() {
    const map = new Map();
    return {
        getItem(k) { return map.has(k) ? map.get(k) : null; },
        setItem(k, v) { map.set(k, String(v)); },
        removeItem(k) { map.delete(k); }
    };
}

test("inicializa con mensajes base y mantiene conteo de no leídos", () => {
    const store = buzon.createBuzonStore(makeStorage(), "admin");
    const stats = store.getStats();
    assert.equal(stats.total, 2);
    assert.equal(stats.noLeidos, 1);
    assert.equal(stats.abiertos, 1);
    assert.equal(stats.enRevision, 1);
});

test("valida campos requeridos al crear mensaje y aísla por usuario", () => {
    const storage = makeStorage();
    const adminStore = buzon.createBuzonStore(storage, "admin");
    const conaguaStore = buzon.createBuzonStore(storage, "conagua");

    assert.throws(() => adminStore.createMessage({ module: "", subject: "A", body: "B" }), /módulo/);
    assert.throws(() => adminStore.createMessage({ module: "Línea Base", subject: "", body: "B" }), /asunto/);
    assert.throws(() => adminStore.createMessage({ module: "Línea Base", subject: "Asunto", body: "" }), /detalle/);

    const created = adminStore.createMessage({
        module: "Censo de Carga",
        subject: "Duda sobre motores de bombeo",
        body: "Solicito confirmación de la hoja FUERZA.",
        priority: "alta",
        author: "Ejemplo SEDECO"
    });

    assert.match(created.folio, /^Ticket #\d{4}-\d{4}$/);
    assert.equal(adminStore.getStats().total, 3);
    assert.equal(conaguaStore.getStats().total, 2, "Otros usuarios no deben ver mensajes privados de admin");
});

test("filtra por estado, módulo y búsqueda; permite responder, cambiar estado y eliminar", () => {
    const store = buzon.createBuzonStore(makeStorage(), "admin");
    const msg = store.createMessage({
        module: "Servicios Eléctricos",
        subject: "Ajuste de tarifa GDMTH",
        body: "Revisar recibo de marzo",
        priority: "media"
    });

    assert.equal(store.listMessages({ module: "Servicios Eléctricos" }).length, 1);
    assert.equal(store.listMessages({ search: "gdmth" }).length, 1);

    const replied = store.replyMessage(msg.id, { body: "Se adjuntó el PDF actualizado.", author: "Capturista" });
    assert.equal(replied.replies.length, 1);

    const updated = store.updateStatus(msg.id, "resuelto");
    assert.equal(updated.status, "resuelto");
    assert.equal(store.listMessages({ status: "resuelto" }).length, 1);

    assert.equal(store.deleteMessage(msg.id), true);
    assert.equal(store.listMessages({ module: "Servicios Eléctricos" }).length, 0);
});

test("marca como leído y exporta CSV seguro", () => {
    const store = buzon.createBuzonStore(makeStorage(), "admin");
    const unread = store.listMessages().find(m => !m.leido);
    assert.ok(unread);
    assert.equal(store.markAsRead(unread.id), true);
    assert.equal(store.getStats().noLeidos, 0);

    store.createMessage({
        module: "Línea Base",
        subject: "=CMD()",
        body: "Texto normal"
    });
    const csv = store.exportMessagesCsv({ module: "Línea Base" });
    assert.ok(csv.startsWith("\uFEFF"));
    assert.ok(csv.includes("'=CMD()"));
});

test("incluye el módulo Programas y registra solicitudes de adscripción localizables por clave", () => {
    assert.ok(buzon.MODULES_CATALOG.includes("Programas"));

    const store = buzon.createBuzonStore(makeStorage(), "admin");
    const created = store.createMessage({
        module: "Programas",
        subject: "Solicitud de inscripción: PROGRAMA DE EFICIENCIA ENERGÉTICA PARA SISTEMAS DE BOMBEO",
        body: 'La dependencia "Ejemplo SEDECO" solicita inscripción al programa "PROGRAMA DE EFICIENCIA ENERGÉTICA PARA SISTEMAS DE BOMBEO" (clave: bombeo).',
        priority: "media"
    });

    assert.equal(created.module, "Programas");
    assert.equal(created.status, "abierto");
    assert.match(created.folio, /^Ticket #\d{4}-\d{4}$/);

    const solicitudes = store.listMessages({ module: "Programas" });
    assert.equal(solicitudes.length, 1);
    assert.ok(solicitudes.some(msg => msg.body.includes("(clave: bombeo)")));
    assert.equal(solicitudes.some(msg => msg.body.includes("(clave: comercial)")), false);
});
