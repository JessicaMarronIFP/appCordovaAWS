// Lógica 
  
(function () {
  // Aseguramos que gql exista en esta página
  function ensureGql() {
    const A = window.aws_amplify?.default || window.aws_amplify || window.Amplify;
    const AmplifyNS = (typeof A?.configure === "function") ? A : A?.Amplify;
    const API = A?.API || AmplifyNS?.API;
    if (!window.gql && API?.graphql) {
      window.gql = async (query, variables) => {
        const res = await API.graphql({
          query,
          variables,
          authMode: "AMAZON_COGNITO_USER_POOLS",
        });
        return res?.data || res;
      };
    }
  }
  ensureGql();

  const gql = (...args) => window.gql(...args);

  // ====== Mutex global para evitar cargas simultáneas ======
  window.__retosLoading = false;

  // ====== Utilidades ======
  const hoyISO = () => {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${dd}`;
  };

  const $estado = () => document.getElementById("estado");
  const $lista = () => document.getElementById("listaRetos");
  const showEstado = (t) => {
    const e = $estado();
    if (e) {
      e.textContent = t;
      e.style.display = "block";
    }
  };
  const hideEstado = () => {
    const e = $estado();
    if (e) {
      e.style.display = "none";
    }
  };
  const setHomeSubtitle = () => {
    const h = window.getCurrentHome?.();
    const el = document.getElementById("nombreHogar");
    if (el) el.textContent = h?.nombre ? `Hogar: ${h.nombre}` : "";
  };
  const escapeHTML = (s) =>
    String(s ?? "").replace(/[&<>\"']/g, (m) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[m]));

  // Extrae primer emoji del título (si existe)
  function splitEmojiFromTitle(title) {
    const t = String(title || "");
    const re =
      /^([\u231A-\u231B\u23E9-\u23F3\u23F8-\u23FA\u2600-\u27BF\u2B50\u2B55\u3030\u303D\u3297\u3299\u{1F000}-\u{1FAFF}])\s*/u;
    const m = t.match(re);
    if (m) return { emoji: m[1], text: t.slice(m[0].length) };
    return { emoji: "", text: t };
  }

  // ==== GQL (Reto, RetoAsignado, RetoCompletado) ====
  const Q_LIST_RETOS_ACTIVOS = `
      query ListRetosActivos($limit:Int,$nextToken:String){
        listRetos(filter:{activo:{eq:true}}, limit:$limit, nextToken:$nextToken){
          items{ id codigo titulo descripcion puntos activo }
          nextToken
        }
      }`;

  const Q_RETOS_ASIG_BY_USER = `
      query RetosAsignadosByUsuarioByFecha($key:String!){
        retosAsignadosByUsuarioByFecha(byUsuarioByFecha:$key){
          items {
            id hogarId fecha retoId puntos orden usuarioId juniorId createdAt
          }
        }
      }`;

  const M_CREATE_RETO_ASIG = `
      mutation CreateRetoAsignado($input:CreateRetoAsignadoInput!){
        createRetoAsignado(input:$input){ id }
      }`;

  const M_DELETE_RETO_ASIG = `
      mutation DeleteRetoAsignado($input: DeleteRetoAsignadoInput!){
        deleteRetoAsignado(input:$input){ id }
      }`;

  const Q_GET_RETO = `
      query GetReto($id:ID!){
        getReto(id:$id){
          id codigo titulo descripcion puntos
        }
      }`;

  const Q_COMPLETADOS_BY_USER = `
      query RetosCompletadosByUsuarioByFecha($key:String!, $filter:ModelRetoCompletadoFilterInput){
        retosCompletadosByUsuarioByFecha(byUsuarioByFecha:$key, filter:$filter){
          items{ id retoId }
        }
      }`;

  const M_CREATE_COMPLETADO = `
      mutation CreateRetoCompletado($input:CreateRetoCompletadoInput!){
        createRetoCompletado(input:$input){
          id retoId puntosOtorgados completedAt
        }
      }`;

  const M_CREATE_RETO = `
      mutation CreateReto($input:CreateRetoInput!){
        createReto(input:$input){ id }
      }`;

  // ==== Seed si catálogo vacío (opcional) ====
  async function seedIfEmpty() {
    let items = [];
    let next = null;
    do {
      const r = await gql(Q_LIST_RETOS_ACTIVOS, { limit: 100, nextToken: next });
      items = items.concat(r?.listRetos?.items || []);
      next = r?.listRetos?.nextToken || null;
    } while (next);

    if (items.length > 0) return;

    try {
      showEstado("Cargando catálogo de retos…");
      const resp = await fetch("retos_seed.json");
      const data = await resp.json();
      for (const reto of data) {
        await gql(M_CREATE_RETO, {
          input: {
            id: reto.id,
            codigo: reto.codigo,
            titulo: reto.titulo,
            descripcion: reto.descripcion,
            puntos: reto.puntos,
            activo: reto.activo,
          },
        });
      }
    } catch (e) {
      console.error("Seed retos error", e);
    }
  }

  // ===== Asegurar 3 RETOS ASIGNADOS por PERSONA + HOGAR + DÍA =====
  async function asegurarRetosAsignadosPersona() {
    const home = window.getCurrentHome?.();
    const profile = window.getCurrentProfile?.();
    if (!home || !profile) return [];

    const fecha = hoyISO();
    const personaId = profile.id;
    const esJunior = profile.type === "JUNIOR";

    // 👉 CLAVES: por persona + hogar + fecha
    const keyUser = `${home.id}#${personaId}#${fecha}`;
    const keyHome = `${home.id}#${fecha}`;

    // 1) leer existentes
    const r0 = await gql(Q_RETOS_ASIG_BY_USER, { key: keyUser });
    let items = r0?.retosAsignadosByUsuarioByFecha?.items || [];

    // si hay >3, dejamos 3 más antiguos
    if (items.length > 3) {
      items.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
      const keep = new Set(items.slice(0, 3).map((i) => i.id));
      const del = items.filter((i) => !keep.has(i.id));
      for (const it of del) {
        try {
          await gql(M_DELETE_RETO_ASIG, { input: { id: it.id } });
        } catch {}
      }
      return items.slice(0, 3).sort((a, b) => (a.orden || 0) - (b.orden || 0));
    }

    // si ya hay 3 → devolverlos
    if (items.length === 3) {
      return items.sort((a, b) => (a.orden || 0) - (b.orden || 0));
    }

    // 2) cargar catálogo de retos activos
    let activos = [];
    let next = null;
    do {
      const q = await gql(Q_LIST_RETOS_ACTIVOS, { limit: 200, nextToken: next });
      activos = activos.concat(q?.listRetos?.items || []);
      next = q?.listRetos?.nextToken || null;
    } while (next);

    if (activos.length === 0) {
      await seedIfEmpty();
      // reintentar una vez
      return asegurarRetosAsignadosPersona();
    }

    // 3) elegir retos aleatorios para completar hasta 3
    const faltan = 3 - items.length;
    const pool = [...activos];
    const pick = [];
    for (let i = 0; i < faltan && pool.length; i++) {
      const idx = Math.floor(Math.random() * pool.length);
      pick.push(pool.splice(idx, 1)[0]);
    }

    for (let i = 0; i < pick.length; i++) {
      const orden = items.length + 1 + i;

      const deterministicId = `${esJunior ? "J" : "U"}#${home.id}#${personaId}#${fecha}#${orden}`;

      const input = {
        id: deterministicId,
        hogarId: home.id,
        fecha,
        retoId: pick[i].id,
        puntos: null,
        orden,
        usuarioId: esJunior ? null : personaId,
        juniorId: esJunior ? personaId : null,
        byUsuarioByFecha: keyUser,
        byHogarByFecha: keyHome,
      };

      try {
        await gql(M_CREATE_RETO_ASIG, { input });
      } catch (e) {
        // si choca el id determinista, ignoramos
        console.warn("CreateRetoAsignado error (posible id duplicado):", e);
      }
    }

    const r2 = await gql(Q_RETOS_ASIG_BY_USER, { key: keyUser });
    return (r2?.retosAsignadosByUsuarioByFecha?.items || []).sort(
      (a, b) => (a.orden || 0) - (b.orden || 0)
    );
  }

  // ==== Render ====
  function render(retosAsignados, hechosSet, metas) {
    const cont = $lista();
    if (!cont) return;

    cont.innerHTML = retosAsignados
      .map((r) => {
        const meta = metas[r.retoId] || {};
        const pts = r.puntos ?? meta.puntos ?? 0;
        const done = hechosSet.has(r.retoId);
        const { emoji, text } = splitEmojiFromTitle(meta.titulo || "");
        return `
          <article class="card" data-id="${escapeHTML(r.id)}" data-retoid="${escapeHTML(
            r.retoId
          )}">
            <div class="card-head">
              <div class="left">
                ${emoji ? `<div class="icon">${emoji}</div>` : ""}
                <div class="title">${escapeHTML(text || meta.titulo || "")}</div>
              </div>
              <div class="pill">+${pts} <small>pts</small></div>
            </div>
            <div class="desc">${escapeHTML(meta.descripcion || "")}</div>
            <div class="actions">
              <!-- CAMBIO: usamos btn-completar y añadimos clase completado si ya está hecho -->
              <button class="btn-completar${done ? " completado" : ""}" ${done ? "disabled" : ""}>
                ${done ? "Completado" : "Completar"}
              </button>
            </div>
          </article>
        `;
      })
      .join("");
  }

  // ==== Cargar + mostrar (con mutex) ====
  async function cargarYMostrar() {
    if (window.__retosLoading) return;
    window.__retosLoading = true;
    try {
      setHomeSubtitle();
      showEstado("Cargando retos…");

      const home = window.getCurrentHome?.();
      const profile = window.getCurrentProfile?.();

      if (!home) {
        showEstado("Selecciona un hogar.");
        return;
      }
      if (!profile) {
        showEstado("Selecciona un usuario.");
        return;
      }

      const fecha = hoyISO();

      let retosAsignados = await asegurarRetosAsignadosPersona();
      if (!retosAsignados || retosAsignados.length === 0) {
        showEstado("No hay retos para hoy.");
        return;
      }

      // cargar metadata de cada reto
      const metas = {};
      for (const r of retosAsignados) {
        try {
          const gr = await gql(Q_GET_RETO, { id: r.retoId });
          metas[r.retoId] = gr?.getReto || {};
        } catch (e) {
          console.error("GetReto error:", e);
        }
      }

      // completados por persona+hogar+fecha
      const keyUser = `${home.id}#${profile.id}#${fecha}`;
      let hechos = [];
      try {
        const resp = await gql(Q_COMPLETADOS_BY_USER, { key: keyUser, filter: {} });
        hechos = resp?.retosCompletadosByUsuarioByFecha?.items || [];
      } catch (e) {
        console.error("RetosCompletados error:", e);
      }
      const setHechos = new Set(hechos.map((x) => x.retoId));

      hideEstado();
      render(retosAsignados, setHechos, metas);
    } catch (err) {
      console.error("Error cargando retos:", err);
      showEstado("No se pudieron cargar los retos.");
    } finally {
      window.__retosLoading = false;
    }
  }

  // ==== Completar ====
  document.addEventListener("click", async (e) => {
    // CAMBIO: ahora buscamos .btn-completar
    const btn = e.target.closest(".card .btn-completar");
    if (!btn) return;
    const card = e.target.closest(".card");
    const retoId = card?.dataset?.retoid;
    if (!retoId) return;

    const home = window.getCurrentHome?.();
    const profile = window.getCurrentProfile?.();
    if (!home || !profile) return;

    const fecha = hoyISO();
    const keyUser = `${home.id}#${profile.id}#${fecha}`;
    const keyHome = `${home.id}#${fecha}`;

    try {
      btn.disabled = true;
      btn.textContent = "Guardando…";

      // evitar duplicado por persona+hogar+fecha+reto
      const ex = await gql(Q_COMPLETADOS_BY_USER, {
        key: keyUser,
        filter: { retoId: { eq: retoId } },
      });
      if (ex?.retosCompletadosByUsuarioByFecha?.items?.length) {
        // CAMBIO: marcar visualmente como completado
        btn.textContent = "Completado";
        btn.classList.add("completado");
        btn.disabled = true;
        return;
      }

      const pill = card.querySelector(".pill");
      const pts = pill
        ? Number(pill.textContent.replace(/[^\d]/g, "")) || 0
        : 0;

      await gql(M_CREATE_COMPLETADO, {
        input: {
          hogarId: home.id,
          fecha,
          retoId,
          usuarioId: profile.type === "JUNIOR" ? null : profile.id,
          juniorId: profile.type === "JUNIOR" ? profile.id : null,
          puntosOtorgados: pts,
          completedAt: new Date().toISOString(),
          byUsuarioByFecha: keyUser,
          byHogarByFecha: keyHome,
        },
      });

      // CAMBIO: al completar, ponemos estado verde
      btn.textContent = "Completado";
      btn.classList.add("completado");
      btn.disabled = true;
    } catch (err) {
      console.error("Completar reto:", err);
      btn.disabled = false;
      btn.textContent = "Completar";
      alert("No se pudo completar el reto.");
    }
  });

  // ==== Listeners con debounce ====
  let __debounceTimer;
  function safeReload() {
    clearTimeout(__debounceTimer);
    __debounceTimer = setTimeout(() => cargarYMostrar(), 120);
  }

  window.addEventListener("DOMContentLoaded", cargarYMostrar);
  window.addEventListener("homeChanged", safeReload);
  window.addEventListener("profileChanged", safeReload);
})();