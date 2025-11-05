
    if (typeof window.currentHome !== "function") {
      window.currentHome = function () {
        try { const h = localStorage.getItem("currentHome"); return h ? JSON.parse(h) : null; }
        catch { return null; }
      };
    }
    async function waitForHome(timeoutMs = 6000){
      const t0 = Date.now();
      return new Promise((resolve,reject)=>{
        (function loop(){
          const home = currentHome?.();
          if (home?.id) return resolve(home);
          if (Date.now()-t0>timeoutMs) return reject(new Error("Selecciona un hogar en la barra superior."));
          setTimeout(loop,100);
        })();
      });
    }
    function toast(msg){
      const el = document.getElementById('toast');
      el.textContent = msg; el.style.display='block';
      clearTimeout(el._t); el._t = setTimeout(()=> el.style.display='none', 1600);
    }


    (function(){
      const gql = window.gql;
      const A = window.aws_amplify?.default || window.aws_amplify;
      const Auth = (A?.Auth) || window.Auth;

      /* === Queries/Mutations (según tu schema) === */
      const Q_USUARIO_HOGAR_BY_USUARIO = /* GraphQL */ `
        query UsuarioHogarByUsuario($usuarioId: ID!) {
          usuarioHogarByUsuario(usuarioId: $usuarioId) { items { hogarId rol } }
        }
      `;
      const Q_LIST_TAREAS = /* GraphQL */ `
        query ListTareas($filter: ModelTareaFilterInput, $limit: Int, $nextToken: String) {
          listTareas(filter: $filter, limit: $limit, nextToken: $nextToken) {
            items {
              id titulo fecha prioridad estado puntuacion usuarioId juniorId
              usuario { id nombre }
              junior  { id nombre }
            }
            nextToken
          }
        }
      `;
      const M_UPDATE_TAREA = /* GraphQL */ `
        mutation UpdateTarea($input: UpdateTareaInput!) {
          updateTarea(input: $input) { id estado updatedAt }
        }
      `;

      const stateEl = document.getElementById('state');
      const listEl  = document.getElementById('list');
      const emptyEl = document.getElementById('empty');
      const noAdmin = document.getElementById('noAdmin');
      const homePill= document.getElementById('homePill');

      function setLoading(on){ stateEl.style.display = on ? 'block' : 'none'; stateEl.textContent = on ? 'Cargando tareas…' : ''; }

      function prioChip(p){
        if (!p) return '';
        const v = (p||'').toLowerCase();
        let label = `Prioridad: ${p}`;
        return `<span class="chip">${label}</span>`;
      }

      function renderCard(t) {
  const asignadoNombre =
    t.usuario?.nombre ||
    t.junior?.nombre ||
    (t.usuarioId
      ? `Usuario ${String(t.usuarioId).slice(0, 8)}`
      : t.juniorId
      ? `Junior ${String(t.juniorId).slice(0, 8)}`
      : "—");

  const asignadoTipo = t.usuarioId ? "Usuario" : (t.juniorId ? "Junior" : "—");
  const puntos = t.puntuacion ?? "—";

  const li = document.createElement("li");
  li.className = "tcard";
  li.innerHTML = `
    <div class="trow-top">
      <h3 class="t-title">${t.titulo}</h3>
      <div class="actions">
        <button data-action="validar">Validar</button>
        <button data-action="novalida">No válida</button>
      </div>
    </div>

    <p class="t-assign"><strong>Asignado a:</strong> ${asignadoNombre} (${asignadoTipo})</p>
    <p class="t-score"><strong>Puntuación al completar:</strong> ${puntos}</p>

    <div class="chips">
      ${t.fecha ? `<span class="chip">Fecha: ${t.fecha}</span>` : ""}
      ${prioChip(t.prioridad)}
      <span class="chip">Estado: ${t.estado || "—"}</span>
    </div>
  `;

  li.addEventListener("click", async (ev) => {
    const btn = ev.target.closest("button[data-action]");
    if (!btn) return;
    const action = btn.dataset.action;
    btn.disabled = true;
    try {
      if (action === "validar") {
        await gql(M_UPDATE_TAREA, { input: { id: t.id, estado: "completada" } });
        toast("Tarea validada ✓");
      } else {
        await gql(M_UPDATE_TAREA, { input: { id: t.id, estado: "en_progreso" } });
        toast("Devuelta a en progreso");
      }
      li.style.opacity = 0.55;
      setTimeout(() => li.remove(), 180);
      setTimeout(() => { if (!listEl.children.length) emptyEl.style.display = "block"; }, 220);
    } catch (e) {
      console.error(e);
      alert(e?.errors?.[0]?.message || e?.message || "No se pudo actualizar la tarea");
    } finally {
      btn.disabled = false;
    }
  });

  return li;
}


      async function getUsuarioId(){
        try { const u = await (Auth?.currentAuthenticatedUser?.() ?? Promise.reject()); return u?.attributes?.sub || u?.username || null; }
        catch { return null; }
      }
      async function isAdmin(hogarId){
        const uid = await getUsuarioId(); if (!uid) return false;
        const data = await gql(Q_USUARIO_HOGAR_BY_USUARIO, { usuarioId: uid });
        const items = data?.usuarioHogarByUsuario?.items || [];
        const me = items.find(m => m?.hogarId === hogarId);
        return me?.rol === 'ADMIN';
      }

      async function load(){
        setLoading(true); listEl.innerHTML=''; emptyEl.style.display='none'; noAdmin.style.display='none';
        try{
          const home = await waitForHome();
          homePill.textContent = `Hogar: ${home?.nombre || home?.id || '—'}`;

          const admin = await isAdmin(home.id);
          if (!admin){ noAdmin.style.display='block'; setLoading(false); return; }

          const filter = { hogarId: { eq: home.id }, estado: { eq: "pendiente" } };
          let nextToken = null, total = 0;
          do{
            const resp = await gql(Q_LIST_TAREAS, { filter, limit: 50, nextToken });
            const items = resp?.listTareas?.items || [];
            items.forEach(t => listEl.appendChild(renderCard(t)));
            total += items.length;
            nextToken = resp?.listTareas?.nextToken || null;
          } while(nextToken);

          if (!total) emptyEl.style.display='block';
        } catch(e){
          console.error(e);
          alert(e?.message || 'No se pudieron cargar las tareas.');
        } finally{ setTimeout(()=>setLoading(false), 50); }
      }

      window.addEventListener('DOMContentLoaded', load);
      window.addEventListener('homeChanged', load);
    })();
