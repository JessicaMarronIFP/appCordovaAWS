
  (function () {
    // ----- Fallback por si topbar aún no inyectó currentHome -----
    if (typeof window.currentHome !== "function") {
      window.currentHome = function () {
        try { const raw = localStorage.getItem("currentHome"); return raw ? JSON.parse(raw) : null; }
        catch { return null; }
      };
    }
    // Preferimos la API pública del topbar si existe
    const getHome = () => (typeof window.getCurrentHome === "function" ? window.getCurrentHome() : window.currentHome());

    // gql debe venir de js/auth.js
    const gql = window.gql;
    if (typeof gql !== "function") {
      console.error("No se encontró window.gql. Revisa js/auth.js");
    }

    // ----- GraphQL -----
    const M_CREATE = /* GraphQL */ `
      mutation CreateRecompensa($input: CreateRecompensaInput!) {
        createRecompensa(input: $input) {
          id nombre puntos politicaUso activa fechaExpiracion hogarId
        }
      }
    `;
    const Q_BY_HOGAR = /* GraphQL */ `
      query RecompensasByHogar($hogarId: ID!, $limit: Int) {
        recompensasByHogar(hogarId: $hogarId, limit: $limit) {
          items { id nombre descripcion puntos politicaUso activa fechaExpiracion updatedAt }
          nextToken
        }
      }
    `;

    // ----- Helpers -----
    async function waitForHome(timeoutMs = 7000) {
      const t0 = Date.now();
      return new Promise((resolve, reject) => {
        (function poll() {
          const h = getHome();
          if (h?.id) return resolve(h);
          if (Date.now() - t0 > timeoutMs) return reject(new Error("Selecciona un hogar en la barra superior."));
          setTimeout(poll, 120);
        })();
      });
    }

    const numericOrNull = (v) => {
      const n = Number(v);
      return Number.isFinite(n) ? n : null;
    };

    function fillFormFromReward(r) {
      if (!r) return;
      document.querySelector("#nombre").value = r.nombre || "";
      document.querySelector("#descripcion").value = r.descripcion || "";
      document.querySelector("#puntos").value = r.puntos ?? "";
      document.querySelector("#fechaExpiracion").value = r.fechaExpiracion || "";
      document.querySelector("#politicaUso").value = r.politicaUso || "PERMANENTE";
      document.querySelector("#activa").checked = typeof r.activa === "boolean" ? r.activa : true;
    }

    async function loadPreviousRewards() {
      const home = getHome();
      if (!home?.id || typeof gql !== "function") return;

      try {
        const res = await gql(Q_BY_HOGAR, { hogarId: home.id, limit: 50 });
        const items = (res?.recompensasByHogar?.items || [])
          .filter(Boolean)
          .sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));

        const select = document.getElementById("reutilizarSelect");
        if (!select) return;

        select.innerHTML = '<option value="">— Buscar/seleccionar —</option>';
        for (const r of items) {
          const opt = document.createElement("option");
          opt.value = r.id;
          opt.textContent = `${r.nombre} · ${r.puntos} pts${r.activa ? "" : " · inactiva"}`;
          opt.dataset.payload = JSON.stringify(r);
          select.appendChild(opt);
        }
      } catch (e) {
        console.warn("No se pudieron cargar recompensas previas:", e);
      }
    }

    async function onSubmit(ev) {
  ev.preventDefault();
  const form = ev.currentTarget;

  const nombre = form.querySelector("#nombre").value.trim();
  const descripcion = form.querySelector("#descripcion").value.trim();
  const puntos = Number(form.querySelector("#puntos").value);
  const fechaExpiracionRaw = form.querySelector("#fechaExpiracion").value; // <-- string o ""
  const politicaUso = form.querySelector("#politicaUso").value || "PERMANENTE";
  const activa = !!form.querySelector("#activa").checked;

  if (!nombre) return alert("El nombre es obligatorio.");
  if (!descripcion) return alert("La descripción es obligatoria.");
  if (!Number.isFinite(puntos) || puntos <= 0) return alert("Introduce una cantidad válida de puntos (> 0).");

  const home = (typeof window.getCurrentHome === 'function' ? window.getCurrentHome() : window.currentHome?.());
  if (!home?.id) return alert("Selecciona un hogar en la barra superior.");

  // 🚫 No pongas null; omite el campo si está vacío
  const input = {
    nombre,
    descripcion,
    puntos,
    politicaUso,
    activa,
    hogarId: home.id
  };
  if (fechaExpiracionRaw) {
    input.fechaExpiracion = fechaExpiracionRaw; // "YYYY-MM-DD"
  }

  const btn = form.querySelector("button[type=submit]");
  try {
    btn?.setAttribute("disabled", "true");
    await gql(M_CREATE, { input });
    alert("Recompensa creada correctamente ✅");
    form.reset();
    loadPreviousRewards();
  } catch (e) {
    console.error(e);
    alert(e?.errors?.[0]?.message || e?.message || "No se pudo crear la recompensa.");
  } finally {
    btn?.removeAttribute("disabled");
  }
}


    // ----- Init -----
    window.addEventListener("DOMContentLoaded", async () => {
      try { await waitForHome(); } catch (e) { if (e?.message) alert(e.message); }

      document.getElementById("formCrearRecompensa")?.addEventListener("submit", onSubmit);

      await loadPreviousRewards();

      const sel = document.getElementById("reutilizarSelect");
      sel?.addEventListener("change", (e) => {
        const opt = e.target.selectedOptions?.[0];
        if (!opt?.dataset?.payload) return;
        const reward = JSON.parse(opt.dataset.payload);
        fillFormFromReward(reward);
      });

      // Si el hogar cambia desde la topbar, recarga la lista
      window.addEventListener("homeChanged", loadPreviousRewards);
    });
  })();
