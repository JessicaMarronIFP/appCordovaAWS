// js/agregargasto.js
(function () {
  const M_CREATE_GASTO = /* GraphQL */ `
    mutation CreateGasto($input: CreateGastoInput!) {
      createGasto(input: $input) { id }
    }
  `; 

  function monthToYYYYMM01(value) {
    if (!value || !/^\d{4}-\d{2}$/.test(value)) return null;
    return value + "-01";
  }

  function defaultMonthValue() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  }

  async function getCreatorInfo() {
    try {
      const user = await (window.Auth?.currentAuthenticatedUser?.() || Promise.reject());
      const sub = user?.attributes?.sub || null;
      const name = user?.attributes?.name || user?.attributes?.email || "Usuario";
      return { id: sub, nombre: name };
    } catch {
      return { id: null, nombre: "Usuario" };
    }
  }

  async function onSubmit(ev) {
    ev.preventDefault();
    const form = ev.currentTarget;

    const mesVal = form.querySelector("#mes")?.value || "";
    const mes = monthToYYYYMM01(mesVal);
    const cantidad = Number(form.querySelector("#cantidad")?.value || "0");
    const descripcion = form.querySelector("#descripcion")?.value?.trim() || null;

    if (!mes) return alert("Selecciona un mes válido.");
    if (!(cantidad > 0)) return alert("Introduce una cantidad mayor que 0.");

    const home = (typeof window.getCurrentHome === "function") ? window.getCurrentHome() : null;
    if (!home?.id) return alert("Selecciona un hogar en la barra superior.");

    const creador = await getCreatorInfo();

    const input = {
      hogarId: home.id,
      cantidad,
      descripcion,
      mes,
      creadorId: creador.id,
      creadorNombre: creador.nombre,
    };

    const btn = form.querySelector("button[type=submit]");
    try {
      btn?.setAttribute("disabled", "true");
      await window.gql(M_CREATE_GASTO, { input });
      alert("Gasto guardado ✅");
      window.location.href = "presupuestos.html";
    } catch (e) {
      console.error(e);
      alert(e?.errors?.[0]?.message || e?.message || "No se pudo guardar el gasto.");
    } finally {
      btn?.removeAttribute("disabled");
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    const mesInput = document.getElementById("mes");
    if (mesInput && !mesInput.value) mesInput.value = defaultMonthValue();
    document.getElementById("formGasto")?.addEventListener("submit", onSubmit);
  });
})();