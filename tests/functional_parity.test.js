const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");

function createStorage(seed = {}) {
    const map = new Map(Object.entries(seed));
    return {
        getItem(k) { return map.has(k) ? map.get(k) : null; },
        setItem(k, v) { map.set(k, String(v)); },
        removeItem(k) { map.delete(k); },
        clear() { map.clear(); }
    };
}

test("todas las páginas HTML tienen sintaxis JS válida, cero <style> inline y recursos resueltos", () => {
    const htmlFiles = [
        path.join(root, "index.html"),
        ...fs.readdirSync(path.join(root, "pages"))
            .filter(f => f.endsWith(".html"))
            .sort()
            .map(f => path.join(root, "pages", f))
    ];

    for (const filePath of htmlFiles) {
        const html = fs.readFileSync(filePath, "utf8");
        const dir = path.dirname(filePath);
        const rel = path.relative(root, filePath);

        assert.equal(/<style\b/i.test(html), false, `${rel} no debe contener <style> inline`);
        assert.match(html, /fonts\.googleapis\.com\/css2\?family=Montserrat/, `${rel} debe cargar Montserrat`);
        assert.match(html, /base\.css/, `${rel} debe cargar base.css`);
        assert.match(html, /components\.css/, `${rel} debe cargar components.css`);
        assert.equal(/chart\.js["']/i.test(html), false, `${rel} no debe usar CDN Chart.js sin versión`);

        const inlineScripts = [...html.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/gi)];
        inlineScripts.forEach((m, idx) => {
            assert.doesNotThrow(
                () => new vm.Script(m[1], { filename: `${rel}#inline-${idx + 1}` }),
                `Error de sintaxis en ${rel}#inline-${idx + 1}`
            );
        });

        for (const m of html.matchAll(/(?:src|href)=["']([^"']+)["']/gi)) {
            const ref = m[1];
            if (/^(https?:|mailto:|tel:|#|javascript:|about:)/i.test(ref)) continue;
            const target = path.resolve(dir, decodeURIComponent(ref.split("?")[0].split("#")[0]));
            assert.ok(fs.existsSync(target), `${rel} referencia inexistente: ${ref}`);
        }

        for (const m of html.matchAll(/location\.href\s*=\s*["']([^"']+)["']/gi)) {
            const ref = m[1];
            if (/^(https?:|about:)/i.test(ref) || ref.includes("${")) continue;
            const target = path.resolve(dir, decodeURIComponent(ref.split("?")[0].split("#")[0]));
            assert.ok(fs.existsSync(target), `${rel} navegación rota: ${ref}`);
        }
    }

    assert.ok(fs.existsSync(path.join(root, "assets", "formatos", "Censo de Carga.xlsx")));
});

test("flujo real de login en index.html valida credenciales, inicia sesión y redirige a pages/menu_prog.html", () => {
    const indexHtml = fs.readFileSync(path.join(root, "index.html"), "utf8");
    const scriptMatch = indexHtml.match(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/i);
    assert.ok(scriptMatch);

    const sessionStorage = createStorage();
    const localStorage = createStorage();
    const elements = {
        usuario: { value: "", focused: false, focus() { this.focused = true; } },
        password: { value: "", type: "password", focused: false, focus() { this.focused = true; } },
        loginError: { textContent: "", hidden: true }
    };
    const document = {
        getElementById(id) { return elements[id] || null; },
        addEventListener() {}
    };
    const browserWindow = {
        sessionStorage,
        localStorage,
        crypto: { randomUUID: () => "uuid-login-test" },
        location: { href: "index.html" }
    };
    browserWindow.window = browserWindow;

    const context = vm.createContext({
        window: browserWindow,
        document,
        sessionStorage,
        localStorage,
        alert(msg) { elements.lastAlert = msg; },
        Uint8Array, Blob, Promise, Error, Map, Set, Object, String, Array, Number, Math, Date, JSON, console
    });

    vm.runInContext(fs.readFileSync(path.join(root, "assets", "js", "core", "app_security.js"), "utf8"), context);
    vm.runInContext(fs.readFileSync(path.join(root, "assets", "js", "core", "recibos_indexeddb.js"), "utf8"), context);
    vm.runInContext(scriptMatch[1], context);

    // 1. Campos vacíos
    context.ingresar();
    assert.equal(elements.loginError.hidden, false);
    assert.match(elements.loginError.textContent, /Capture usuario/);

    // 2. Usuario inexistente
    elements.usuario.value = "desconocido";
    elements.password.value = "12345";
    context.ingresar();
    assert.match(elements.loginError.textContent, /no existe/);

    // 3. Contraseña incorrecta
    elements.usuario.value = "admin";
    elements.password.value = "wrong";
    context.ingresar();
    assert.match(elements.loginError.textContent, /incorrecta/);
    assert.equal(elements.password.value, "");

    // 4. Credenciales válidas
    elements.usuario.value = "admin";
    elements.password.value = "12345";
    context.ingresar();
    assert.equal(browserWindow.location.href, "pages/menu_prog.html");
    assert.equal(sessionStorage.getItem("usuario"), "admin");
    assert.equal(sessionStorage.getItem("programaAsignado"), "edificios");
});

test("app_state.js guarda, restaura y reconcilia etapas bajo rutas /pages/*.html", () => {
    const sessionStorage = createStorage({
        usuario: "admin",
        nombre: "Ejemplo SEDECO",
        "aeeh.receipts.sessionId": "sess-1"
    });
    const controls = [
        { id: "dependencia", type: "text", tagName: "INPUT", value: "SEDECO", disabled: false, readOnly: false, hasAttribute: () => false },
        { id: "municipio", type: "text", tagName: "INPUT", value: "Pachuca", disabled: false, readOnly: false, hasAttribute: () => false }
    ];
    const stageButtons = [
        {
            dataset: {},
            classList: { toggle() {} },
            setAttribute() {},
            querySelector() { return null; },
            appendChild() {},
            getAttribute(attr) { return attr === "onclick" ? "window.location.href='datos_generales.html'" : null; },
            textContent: "Datos Generales"
        }
    ];
    const document = {
        readyState: "complete",
        body: {},
        createElement() {
            return { className: "", dataset: {}, textContent: "" };
        },
        querySelectorAll(sel) {
            if (sel === "input, select, textarea") return controls;
            if (sel === ".etapas .etapa") return stageButtons;
            return [];
        },
        getElementById(id) { return controls.find(c => c.id === id) || null; },
        addEventListener() {}
    };
    const browserWindow = {
        sessionStorage,
        location: { href: "http://localhost:8080/pages/datos_generales.html", pathname: "/pages/datos_generales.html" },
        addEventListener() {}
    };
    browserWindow.window = browserWindow;

    const context = vm.createContext({
        window: browserWindow,
        document,
        sessionStorage,
        URL,
        MutationObserver: function () { return { observe() {} }; },
        clearTimeout, setTimeout,
        Map, Set, Object, String, Array, Number, Math, Date, JSON, console
    });

    vm.runInContext(fs.readFileSync(path.join(root, "assets", "js", "core", "app_security.js"), "utf8"), context);
    vm.runInContext(fs.readFileSync(path.join(root, "assets", "js", "core", "app_state.js"), "utf8"), context);

    assert.equal(browserWindow.AEEHState.save(), true);
    assert.equal(browserWindow.AEEHState.confirmStageCompletion("datos_generales.html"), true);

    const fields = browserWindow.AEEHState.getModuleFields("datos_generales.html");
    assert.equal(fields.dependencia, "SEDECO");
    assert.equal(fields.municipio, "Pachuca");

    const progress = browserWindow.AEEHState.getStageProgress("datos_generales.html");
    assert.equal(progress.status, "completado");
});
