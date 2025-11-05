(function () {
  async function init() {
    // Asegurar hogar y preparar select de asignación
    await Tasks.waitForHome();
    const sel = Tasks.convertUsuarioInputToSelect("usuario", "asignado");
    await Tasks.loadAssigneeSelect(sel);

    // Fecha por defecto a hoy si está vacío
    const fechaInput = document.getElementById("fecha");
    if (fechaInput && !fechaInput.value) {
      const d = new Date();
      const yyyy = d.getFullYear();
      const mm = String(d.getMonth() + 1).padStart(2, "0");
      const dd = String(d.getDate()).padStart(2, "0");
      fechaInput.value = `${yyyy}-${mm}-${dd}`;
    }

    // Si cambia el hogar en la topbar, recargo el select
    window.addEventListener("homeChanged", () => Tasks.loadAssigneeSelect(sel));

    // Submit
    const form = document.getElementById("formCrearTarea");
    form?.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const btn = form.querySelector('button[type="submit"]');
      btn?.setAttribute("disabled", "true");
      try {
        await Tasks.createTaskFromForm(form);
        alert("Tarea creada ✅");
        form.reset();
        sel.selectedIndex = 0;
      } catch (e) {
        console.error(e);
        alert(e?.message || "No se pudo crear la tarea.");
      } finally {
        btn?.removeAttribute("disabled");
      }
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    init().catch(err => {
      console.warn(err);
      if (err?.message) alert(err.message);
    });
  });
})();
