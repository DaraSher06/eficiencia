        function mostrarErrorLogin(mensaje) {
            const errorNode = document.getElementById("loginError");
            if (!errorNode) {
                alert(mensaje);
                return;
            }
            if (!mensaje) {
                errorNode.textContent = "";
                errorNode.hidden = true;
                return;
            }
            errorNode.textContent = mensaje;
            errorNode.hidden = false;
        }

        function ingresar() {
            mostrarErrorLogin("");

            const usuario = document.getElementById("usuario").value.trim().toLowerCase();
            const password = document.getElementById("password").value.trim();

            if (usuario === "" || password === "") {
                mostrarErrorLogin("Capture usuario y contraseña.");
                if (usuario === "") {
                    document.getElementById("usuario").focus();
                } else {
                    document.getElementById("password").focus();
                }
                return;
            }

            // Usuarios temporales
            const usuarios = {

                admin: {
                    password: "12345",
                    programa: "edificios",
                    nombre: "Ejemplo SEDECO"
                },

                conagua: {
                    password: "12345",
                    programa: "bombeo",
                    nombre: "Comisión Estatal del Agua"
                },

                hospital: {
                    password: "12345",
                    programa: "residencial",
                    nombre: "Hospital General"
                }

            };

            // Buscar usuario
            const datosUsuario = usuarios[usuario];

            if (!datosUsuario) {
                mostrarErrorLogin("El usuario no existe.");
                document.getElementById("usuario").focus();
                return;
            }

            // Validar contraseña
            if (password !== datosUsuario.password) {
                mostrarErrorLogin("Contraseña incorrecta.");
                document.getElementById("password").value = "";
                document.getElementById("password").focus();
                return;
            }

            // El adaptador local conserva las claves históricas; no constituye autenticación de servidor.
            window.AEEHSecurity.beginLocalSession({
                userId: usuario,
                displayName: datosUsuario.nombre,
                programId: datosUsuario.programa
            });

            try {
                if (!window.AEEHReceipts?.startSession) {
                    throw new Error("No se carg\u00f3 el m\u00f3dulo de recibos.");
                }
                window.AEEHReceipts.startSession();
            } catch (error) {
                window.AEEHSecurity.endLocalSession();
                mostrarErrorLogin(`No se pudo iniciar el contexto local de recibos. ${error.message}`);
                return;
            }

            // Abrir menú de programas
            window.location.href = "pages/menu_prog.html";

        }

        document.addEventListener("DOMContentLoaded", () => {
            const toggleButton = document.getElementById("togglePassword");
            const passwordInput = document.getElementById("password");
            if (toggleButton && passwordInput) {
                toggleButton.addEventListener("click", () => {
                    const isHidden = passwordInput.type === "password";
                    passwordInput.type = isHidden ? "text" : "password";
                    toggleButton.setAttribute("aria-pressed", String(isHidden));
                });
            }

            ["usuario", "password"].forEach(id => {
                const input = document.getElementById(id);
                if (input) {
                    input.addEventListener("input", () => mostrarErrorLogin(""));
                    input.addEventListener("keydown", event => {
                        if (event.key === "Enter") ingresar();
                    });
                }
            });
        });