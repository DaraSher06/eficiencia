const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function loadUiInDom({ confirmAction = "confirm" } = {}) {
    const appended = [];
    const ended = { count: 0 };

    function makeNode(tag) {
        const listeners = new Map();
        const children = [];
        let innerHtml = "";
        const node = {
            tagName: tag.toUpperCase(),
            className: "",
            id: "",
            open: false,
            textContent: "",
            classList: {
                add() {},
                remove() {}
            },
            setAttribute() {},
            addEventListener(type, fn) {
                listeners.set(type, fn);
            },
            appendChild(child) {
                children.push(child);
                return child;
            },
            showModal() {
                this.open = true;
                setTimeout(() => {
                    const target = listeners.get(confirmAction === "cancel" ? "cancel" : "click");
                    if (confirmAction === "cancel" && listeners.has("cancel")) {
                        listeners.get("cancel")({ preventDefault() {} });
                    } else if (confirmAction === "confirm") {
                        this._confirmHandler?.();
                    } else if (confirmAction === "dismiss") {
                        this._cancelHandler?.();
                    }
                }, 0);
            },
            close() {
                this.open = false;
            },
            remove() {},
            set innerHTML(val) {
                innerHtml = val;
            },
            get innerHTML() {
                return innerHtml;
            },
            querySelector(sel) {
                if (sel === "[data-ui-confirm]") {
                    return {
                        addEventListener: (_, fn) => { this._confirmHandler = fn; },
                        focus() {}
                    };
                }
                if (sel === "[data-ui-cancel]") {
                    return {
                        addEventListener: (_, fn) => { this._cancelHandler = fn; }
                    };
                }
                if (sel === "[data-ui-close]") {
                    return {
                        addEventListener: () => {}
                    };
                }
                return null;
            }
        };
        return node;
    }

    const document = {
        body: {
            appendChild(node) { appended.push(node); }
        },
        createElement(tag) { return makeNode(tag); },
        getElementById() { return null; }
    };

    const browserWindow = {
        location: { href: "pages/menu_prog.html" },
        AEEHSecurity: {
            endLocalSession() { ended.count++; }
        },
        alert() {}
    };
    browserWindow.window = browserWindow;

    const context = vm.createContext({
        window: browserWindow,
        document,
        setTimeout,
        clearTimeout,
        Promise,
        Error,
        Map,
        String,
        Number,
        Boolean
    });

    const source = fs.readFileSync(path.join(__dirname, "..", "assets", "js", "core", "app_ui.js"), "utf8");
    vm.runInContext(source, context);
    return { ui: browserWindow.AEEHUI, window: browserWindow, appended, ended };
}

test("showAlert encola alertas temáticas y reemplaza window.alert en navegador", async () => {
    const env = loadUiInDom({ confirmAction: "confirm" });
    await env.window.alert("Mensaje institucional de prueba");
    assert.equal(env.appended.length, 1);
    assert.match(env.appended[0].className, /aeeh-dialog-notice/);
    assert.match(env.appended[0].innerHTML, /Mensaje institucional de prueba/);
});

test("showConfirm resuelve true o false según la acción del usuario", async () => {
    const yesEnv = loadUiInDom({ confirmAction: "confirm" });
    assert.equal(await yesEnv.ui.confirm("¿Confirmar?"), true);

    const noEnv = loadUiInDom({ confirmAction: "dismiss" });
    assert.equal(await noEnv.ui.confirm("¿Confirmar?"), false);
});

test("confirmLogout solo cierra sesión y redirige cuando el usuario confirma", async () => {
    const cancelEnv = loadUiInDom({ confirmAction: "dismiss" });
    const cancelled = await cancelEnv.ui.confirmLogout("../index.html");
    assert.equal(cancelled, false);
    assert.equal(cancelEnv.ended.count, 0);
    assert.equal(cancelEnv.window.location.href, "pages/menu_prog.html");

    const okEnv = loadUiInDom({ confirmAction: "confirm" });
    const confirmed = await okEnv.ui.confirmLogout("../index.html");
    assert.equal(confirmed, true);
    assert.equal(okEnv.ended.count, 1);
    assert.equal(okEnv.window.location.href, "../index.html");
});

test("showToast crea notificación institucional en el DOM", () => {
    const env = loadUiInDom();
    const toast = env.ui.toast("Cambios guardados", "success", 1200);
    assert.ok(toast);
    assert.match(toast.className, /aeeh-toast-success/);
    assert.equal(toast.textContent, "Cambios guardados");
});
