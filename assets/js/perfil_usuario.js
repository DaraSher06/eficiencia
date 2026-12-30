function actualizar_visibilidad_operador() {
    const seccion_operador = document.getElementById("datosFuncionarioOperador");
    const radio_no = document.getElementById("operadorMismoEnlaceNo");
    if (!seccion_operador || !radio_no) return;
    seccion_operador.hidden = !radio_no.checked;
}

function guardar() {
    const ok = window.AEEHState?.save("perfil_usuario.html") || false;
    const status = document.getElementById("estadoGuardadoPerfil");
    if (status) {
        status.textContent = ok
            ? "Información de usuario conservada en esta sesión."
            : "No fue posible conservar la información en esta sesión.";
    }
    return ok;
}

function continuar() {
    if (!guardar()) return;
    window.location.href = "datos_generales.html";
}

function regresar() {
    guardar();
    window.location.href = "menu_prog.html";
}

document.addEventListener("DOMContentLoaded", () => {
    window.AEEHState?.restore("perfil_usuario.html");

    const radio_si = document.getElementById("operadorMismoEnlaceSi");
    const radio_no = document.getElementById("operadorMismoEnlaceNo");
    radio_si?.addEventListener("change", actualizar_visibilidad_operador);
    radio_no?.addEventListener("change", actualizar_visibilidad_operador);
    actualizar_visibilidad_operador();

    const nombre = window.AEEHSecurity?.getCurrentIdentity()?.displayName || "";
    const el_nombre = document.getElementById("nombreUsuario");
    if (nombre && el_nombre) {
        el_nombre.textContent = nombre;
    }
});

function cerrarSesion() {
    if (window.AEEHUI?.confirmLogout) {
        window.AEEHUI.confirmLogout("../index.html");
        return;
    }
    if (confirm("¿Desea cerrar la sesión?")) {
        window.AEEHSecurity.endLocalSession();
        window.location.href = "../index.html";
    }
}