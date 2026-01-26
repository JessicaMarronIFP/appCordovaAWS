/* ========================================
   LÓGICA DE PASOS DEL TUTORIAL ONBOARDING
   ======================================== */

/**
 * Cambia al siguiente paso del tutorial.
 * @param {number} n - Paso actual.
 */
function siguientePaso(n) {
    const actual = document.getElementById(`paso-${n}`);
    const siguiente = document.getElementById(`paso-${n + 1}`);

    if (actual) actual.classList.remove("activo");
    if (siguiente) siguiente.classList.add("activo");
}

/**
 * El usuario termina el tutorial normalmente.
 * NO guarda nada. 
 * Así, si no tiene hogar, el tutorial volverá a aparecer al iniciar sesión.
 */
function finalizarTutorial() {
    window.location.href = "inicio.html";
}

/**
 * El usuario decide que NO quiere volver a ver el tutorial.
 * Guardamos preferencia permanente en localStorage.
 */
function omitirTutorial() {
    localStorage.setItem("htm_tutorial_ocultar", "true");
    window.location.href = "inicio.html";
}