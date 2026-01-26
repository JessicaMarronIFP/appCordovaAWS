// ===============================================
//  PREMIUM - NOTIFICACIÓN GLOBAL REUTILIZABLE
//  Llama a: actualizarPremium("id_del_div")
// ===============================================

function actualizarPremium(idDestino) {
  const contenedor = document.getElementById(idDestino);
  if (!contenedor) return;

  contenedor.innerHTML = `
    <div class="premium-box premium-box--clickable">
      <div class="premium-box__content">
        <h3 class="premium-box__title">Convierte tu Hogar en un Hogar TOP</h3>
        <div class="premium-crown">👑</div>
        <p class="premium-box__text">¡Actualiza a Premium y desbloquea todos los privilegios!</p>
      </div>
    </div>
  `;

  // 🔥 Hacer que todo el cuadro lleve a premium.html
  const box = contenedor.querySelector(".premium-box--clickable");
  if (box) {
    box.addEventListener("click", () => {
      window.location.href = "premium.html";
    });
  }
}


