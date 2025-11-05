// === Código movido 1: lógica principal de retos diarios ===
(function () {
  const gql = window.gql;

  // Mutex para evitar cargas simultáneas
  window.__retosLoading = false;

  // ===== Utilidades =====
  const hoyISO = () => {
    const d = new Date(); const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${dd}`;
  };

  const $estado = () => document.getElementById("estado");
  const $lista  = () => document.getElementById("listaRetos");
  const showEstado = (t) => { const e=$estado(); if(e){ e.textContent=t; e.style.display="block"; } };
  const hideEstado = () => { const e=$estado(); if(e){ e.style.display="none"; } };
  const setHomeSubtitle = () => {
    const h = window.getCurrentHome?.();
    const el = document.getElementById("nombreHogar");
    if (el) el.textContent = h?.nombre ? `Hogar: ${h.nombre}` : "";
  };
  const escapeHTML = (s) =>
    String(s ?? "").replace(/[&<>\"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));

  // Emoji + texto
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
        items{ id codigo titulo descripcion puntos activo } nextToken
      }
    }`;

  const Q_RETOS_ASIG_BY_USER = `
    query RetosAsignadosByUsuarioByFecha($key:String!){
      retosAsignadosByUsuarioByFecha(byUsuarioByFecha:$key){
        items { id hogarId fecha retoId puntos orden usuarioId juniorId createdAt }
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
    query GetReto($id:ID!){ getReto(id:$id){ id codigo titulo descripcion puntos } }`;

  const Q_COMPLETADOS_BY_USER = `
    query RetosCompletadosByUsuarioByFecha($key:String!, $filter:ModelRetoCompletadoFilterInput){
      retosCompletadosByUsuarioByFecha(byUsuarioByFecha:$key, filter:$filter){ items{ id retoId } }
    }`;

  const M_CREATE_COMPLETADO = `
    mutation CreateRetoCompletado($input:CreateRetoCompletadoInput!){
      createRetoCompletado(input:$input){ id retoId puntosOtorgados completedAt }
    }`;

  const M_CREATE_RETO = `
    mutation CreateReto($input:CreateRetoInput!){ createReto(input:$input){ id } }`;

  // ==== Seed si catálogo vacío ====
  async function seedIfEmpty() {
    let items = [], next = null;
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
            id: reto.id, codigo: reto.codigo, titulo: reto.titulo,
            descripcion: reto.descripcion, puntos: reto.puntos, activo: reto.activo
          },
        });
      }
    } catch (e) {
      console.error("Seed retos error", e);
    }
  }

  // ==== Asegurar 3 retos asignados a la persona (estables todo el día) ====
  async function asegurarRetosAsignadosPersona() {
    const home = window.getCurrentHome?.(); if (!home) return [];
    const profile = window.getCurrentProfile?.(); if (!profile) return [];
    const fecha = hoyISO();

    const personaId = profile.id;
    const esJunior = profile.type === "JUNIOR";
    const keyUser = `${personaId}#${fecha}`;
    const keyHome = `${home.id}#${fecha}`;

    const r0 = await gql(Q_RETOS_ASIG_BY_USER, { key: keyUser });
    let items = r0?.retosAsignadosByUsuarioByFecha?.items || [];

    if (items.length > 3) {
      items.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
      const keep = new Set(items.slice(0, 3).map((i) => i.id));
      const del = items.filter((i) => !keep.has(i.id));
      for (const it of del) { try { await gql(M_DELETE_RETO_ASIG, { input: { id: it.id } }); } catch {} }
      return items.slice(0, 3).sort((a, b) => (a.orden || 0) - (b.orden || 0));
    }

    if (items.length === 3) return items.sort((a, b) => (a.orden || 0) - (b.orden || 0));

    // catálogo
    let activos = [], next = null;
    do {
      const q = await gql(Q_LIST_RETOS_ACTIVOS, { limit: 200, nextToken: next });
      activos = activos.concat(q?.listRetos?.items || []);
      next = q?.listRetos?.nextToken || null;
    } while (next);

    if (activos.length === 0) { await seedIfEmpty(); return asegurarRetosAsignadosPersona(); }

    // elegir aleatorios y crear los que falten
    const faltan = 3 - items.length;
    const pool = [...activos]; const pick = [];
    for (let i = 0; i < faltan && pool.length; i++) {
      const idx = Math.floor(Math.random() * pool.length);
      pick.push(pool.splice(idx, 1)[0]);
    }

    for (let i = 0; i < pick.length; i++) {
      const orden = items.length + 1 + i;
      const deterministicId = `${esJunior ? "J" : "U"}#${personaId}#${fecha}#${orden}`;
      const input = {
        id: deterministicId,
        hogarId: home.id, fecha, retoId: pick[i].id, puntos: null, orden,
        usuarioId: esJunior ? null : personaId,
        juniorId: esJunior ? personaId : null,
        byUsuarioByFecha: keyUser, byHogarByFecha: keyHome,
      };
      try { await gql(M_CREATE_RETO_ASIG, { input }); } catch {}
    }

    const r2 = await gql(Q_RETOS_ASIG_BY_USER, { key: keyUser });
    return (r2?.retosAsignadosByUsuarioByFecha?.items || []).sort((a, b) => (a.orden || 0) - (b.orden || 0));
  }

  // ==== Render ====
  function render(retosAsignados, hechosSet, metas) {
    const cont = $lista();
    cont.innerHTML = retosAsignados.map((r) => {
      const meta = metas[r.retoId] || {};
      const pts = r.puntos ?? meta.puntos ?? 0;
      const done = hechosSet.has(r.retoId);
      const { emoji, text } = splitEmojiFromTitle(meta.titulo || "");
      return `
        <article class="card" data-id="${r.id}" data-retoid="${r.retoId}">
          <div class="card-head">
            <div class="left">
              ${emoji ? `<div class="icon">${emoji}</div>` : ""}
              <div class="title">${escapeHTML(text || meta.titulo || "")}</div>
            </div>
            <div class="pill">+${pts} <small>pts</small></div>
          </div>
          <div class="desc">${escapeHTML(meta.descripcion || "")}</div>
          <div class="actions">
            <button class="reto-btn" ${done ? "disabled" : ""}>${done ? "Completado" : "Completar"}</button>
          </div>
        </article>
      `;
    }).join("");
  }

  // ==== Cargar + mostrar ====
  async function cargarYMostrar() {
    if (window.__retosLoading) return;
    window.__retosLoading = true;
    try {
      setHomeSubtitle();
      showEstado("Cargando retos…");

      const home = window.getCurrentHome?.();
      if (!home) { showEstado("Selecciona un hogar."); return; }

      const fecha = hoyISO();

      let retosAsignados = await asegurarRetosAsignadosPersona();
      if (!retosAsignados || retosAsignados.length === 0) { showEstado("No hay retos para hoy."); return; }

      const metas = {};
      for (const r of retosAsignados) {
        const gr = await gql(Q_GET_RETO, { id: r.retoId });
        metas[r.retoId] = gr?.getReto || {};
      }

      const profile = window.getCurrentProfile?.();
      const keyUser = `${profile?.id}#${fecha}`;
      let hechos = [];
      try {
        const resp = await gql(Q_COMPLETADOS_BY_USER, { key: keyUser, filter: {} });
        hechos = resp?.retosCompletadosByUsuarioByFecha?.items || [];
      } catch (e) { console.error(e); }
      const setHechos = new Set(hechos.map((x) => x.retoId));

      hideEstado();
      render(retosAsignados, setHechos, metas);
    } finally {
      window.__retosLoading = false;
    }
  }

  // ==== Completar ====
  document.addEventListener("click", async (e) => {
    const btn = e.target.closest(".card .reto-btn"); if (!btn) return;
    const card = e.target.closest(".card"); const retoId = card?.dataset?.retoid; if (!retoId) return;
    try {
      btn.disabled = true; btn.textContent = "Guardando…";
      const home = window.getCurrentHome?.(); const profile = window.getCurrentProfile?.();
      const fecha = hoyISO(); const keyUser = `${profile.id}#${fecha}`; const keyHome = `${home.id}#${fecha}`;

      const ex = await gql(Q_COMPLETADOS_BY_USER, { key: keyUser, filter: { retoId: { eq: retoId } } });
      if (ex?.retosCompletadosByUsuarioByFecha?.items?.length) { btn.textContent = "Completado"; return; }

      const pts = Number(card.querySelector(".pill")?.textContent.replace(/[^\d]/g, "") || 0);

      await gql(M_CREATE_COMPLETADO, {
        input: {
          hogarId: home.id, fecha, retoId,
          usuarioId: (profile?.type === "JUNIOR") ? null : profile?.id,
          juniorId:  (profile?.type === "JUNIOR") ? profile?.id  : null,
          puntosOtorgados: pts, completedAt: new Date().toISOString(),
          byUsuarioByFecha: keyUser, byHogarByFecha: keyHome,
        },
      });
      btn.textContent = "Completado";
    } catch (err) {
      console.error("Completar reto:", err);
      btn.disabled = false; btn.textContent = "Completar";
      alert("No se pudo completar el reto.");
    }
  });

  // ==== Listeners con debounce ====
  let __debounceTimer;
  function safeReload() { clearTimeout(__debounceTimer); __debounceTimer = setTimeout(() => cargarYMostrar(), 120); }
  window.addEventListener("DOMContentLoaded", cargarYMostrar);
  window.addEventListener("homeChanged", safeReload);
  window.addEventListener("profileChanged", safeReload);
})();
