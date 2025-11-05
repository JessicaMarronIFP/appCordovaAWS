(function () {
  // UI
  const $ = s => document.querySelector(s);
  const setStatus = (m, err=false) => {
    const el = $('#status');
    if (!el) return;
    el.textContent = m || '';
    el.style.color = err ? '#a00' : '#697586';
  };
  const toInputDate = v => v || '';
  const fmt = v => v || '—';
  const plural = n => (n === 1 ? '1 tarea' : `${n} tareas`);
  const updateCount = () => {
    const el = $('#countTareas');
    if (el) el.textContent = tareas.length ? plural(tareas.length) : 'No hay tareas en este hogar';
  };

  // gql compat
  function gql() {
    if (typeof window.gql === 'function') return window.gql;
    const API = window.__AMP__?.API || window.aws_amplify?.API;
    if (!API?.graphql) throw new Error('gql no disponible (carga comunes.js antes)');
    return async (query, variables) => {
      const res = await API.graphql({ query, variables, authMode: "AMAZON_COGNITO_USER_POOLS" });
      return res?.data || null;
    };
  }
  const call = gql();

  // GraphQL
  const Q_TAREAS_BY_HOGAR = /* GraphQL */ `
    query TareasByHogar($hogarId: ID!) {
      tareasByHogar(hogarId: $hogarId, limit: 1000) {
        items { id titulo descripcion fecha fechaLimite estado prioridad puntuacion hogarId usuarioId juniorId }
      }
    }
  `;
  const Q_GET = /* GraphQL */ `
    query GetTarea($id: ID!) {
      getTarea(id: $id) { id titulo descripcion fecha fechaLimite estado prioridad puntuacion hogarId usuarioId juniorId }
    }
  `;
  const M_DELETE = /* GraphQL */ `
    mutation DeleteTarea($input: DeleteTareaInput!) { deleteTarea(input: $input) { id } }
  `;
  const Q_USUARIOS_HOGAR = /* GraphQL */ `
    query UsuariosDeHogar($hogarId: ID!) {
      usuarioHogarByHogar(hogarId: $hogarId) { items { usuarioId usuario { id nombre } } }
    }
  `;
  const Q_JUNIORS_HOGAR = /* GraphQL */ `
    query JuniorsDeHogar($hogarId: ID!) {
      juniorHogarByHogar(hogarId: $hogarId) { items { junior { id nombre } } }
    }
  `;

  // Estado
  let tareas = [];
  let tareaSel = null;
  let nombreUsuarios = {};
  let nombreJuniors  = {};
  let miembrosLoadToken = 0;
  let tareasLoadToken   = 0;

  // Esperar hogar del topbar
  function waitForHome(timeout = 6000) {
    const t0 = Date.now();
    return new Promise((resolve, reject) => {
      (function poll(){
        const h = window.getCurrentHome?.() || window.currentHome?.();
        if (h?.id) return resolve(h);
        if (Date.now() - t0 > timeout) return reject(new Error('Selecciona un hogar en el topbar.'));
        setTimeout(poll, 100);
      })();
    });
  }

  // Miembros
  async function cargarMiembros(hogarId) {
    const token = ++miembrosLoadToken;
    nombreUsuarios = {}; nombreJuniors = {};
    const uniq = arr => {
      const m = new Map();
      arr.forEach(x => { if (x && x.id && !m.has(x.id)) m.set(x.id, x); });
      return [...m.values()];
    };

    try {
      const [du, dj] = await Promise.all([
        call(Q_USUARIOS_HOGAR, { hogarId }),
        call(Q_JUNIORS_HOGAR,  { hogarId }),
      ]);
      if (token !== miembrosLoadToken) return;

      const usuarios = uniq((du?.usuarioHogarByHogar?.items || [])
        .map(i => i?.usuario ? i.usuario
               : (i?.usuarioId ? { id: i.usuarioId, nombre: 'Usuario ' + String(i.usuarioId).slice(0,8) } : null)));
      const juniors  = uniq((dj?.juniorHogarByHogar?.items || []).map(i => i?.junior).filter(Boolean));

      usuarios.forEach(u => nombreUsuarios[u.id] = u.nombre || u.id);
      juniors .forEach(j => nombreJuniors [j.id] = j.nombre  || j.id);
    } catch (e) {
      console.warn('Miembros no cargados', e);
    }
  }

  // Tareas del hogar
  async function cargarTareasDeHogar(hogarId) {
    const token = ++tareasLoadToken;
    const sel = $('#selTarea');
    sel.innerHTML = '<option value="">— Selecciona una tarea —</option>';
    tareas = []; tareaSel = null;
    $('#preview').classList.add('hidden');
    $('#btnEliminar').disabled = true;
    setStatus('Cargando tareas…');

    try {
      const { tareasByHogar } = await call(Q_TAREAS_BY_HOGAR, { hogarId });
      if (token !== tareasLoadToken) return;

      tareas = (tareasByHogar?.items || []);
      tareas
        .sort((a,b)=> String(b.fecha||'').localeCompare(String(a.fecha||'')))
        .forEach(t => {
          const o = document.createElement('option');
          o.value = t.id;
          o.textContent = t.titulo || '(sin título)';
          sel.appendChild(o);
        });

      updateCount();
      setStatus('');
    } catch (e) {
      if (token === tareasLoadToken) setStatus('No se pudieron cargar las tareas.', true);
    }
  }

  // Preview
  function pintarPreview(t){
    const pv = $('#preview');
    if (!t) { pv.classList.add('hidden'); return; }
    $('#pvTitulo').textContent = t.titulo || '(sin título)';

    const prio = t.prioridad || '—';
    const prioEl = $('#pvPrio');
    prioEl.textContent = prio[0] ? prio[0].toUpperCase() + prio.slice(1) : '—';
    prioEl.className = 'pill ' + (t.prioridad ? `prio-${t.prioridad}` : '');

    $('#pvDesc').textContent = t.descripcion || '';
    $('#pvFecha').textContent  = '📅 ' + fmt(toInputDate(t.fecha));
    $('#pvLimite').textContent = '⏳ ' + fmt(toInputDate(t.fechaLimite));
    $('#pvEstado').textContent = '🏷️ ' + fmt(t.estado ? t.estado.replace('_',' ') : '');

    let asignado = '—';
    if (t.usuarioId) asignado = '👤 ' + (nombreUsuarios[t.usuarioId] || 'Usuario');
    else if (t.juniorId) asignado = '🧒 ' + (nombreJuniors[t.juniorId] || 'Junior');
    $('#pvAsignado').textContent = asignado;

    pv.classList.remove('hidden');
  }

  // Select change
  async function onSelectChange(){
    const id = $('#selTarea').value;
    $('#btnEliminar').disabled = !id;
    if (!id) { tareaSel=null; pintarPreview(null); setStatus(''); return; }
    setStatus('Cargando tarea…');
    try{
      const found = tareas.find(x => x.id === id);
      tareaSel = (found && found.descripcion !== undefined)
        ? found
        : (await call(Q_GET, { id })).getTarea;
      pintarPreview(tareaSel);
      setStatus('');
    }catch(e){
      console.error(e);
      setStatus('No se pudo cargar la tarea seleccionada.', true);
    }
  }

  // Eliminar
  async function onEliminar(){
    if (!tareaSel?.id) return;
    if (!confirm(`¿Eliminar la tarea "${tareaSel.titulo || ''}"? Esta acción no se puede deshacer.`)) return;
    $('#btnEliminar').disabled = true; setStatus('Eliminando…');
    try{
      await call(M_DELETE, { input: { id: tareaSel.id } });
      setStatus('Tarea eliminada ✔️');

      const sel = $('#selTarea');
      sel.querySelector(`option[value="${tareaSel.id}"]`)?.remove();
      tareas = tareas.filter(x => x.id !== tareaSel.id);

      sel.value = '';
      tareaSel = null;
      $('#preview').classList.add('hidden');
      $('#btnEliminar').disabled = true;
      updateCount();
    }catch(e){
      console.error(e);
      setStatus('No se pudo eliminar.', true);
      $('#btnEliminar').disabled = false;
    }
  }

  // Init
  document.addEventListener('DOMContentLoaded', async () => {
    $('#selTarea')?.addEventListener('change', onSelectChange);
    $('#btnEliminar')?.addEventListener('click', onEliminar);

    try {
      const home = await waitForHome();
      await Promise.all([ cargarMiembros(home.id), cargarTareasDeHogar(home.id) ]);
    } catch (e) {
      setStatus(e?.message || 'No se pudo iniciar.', true);
    }

    // Si cambias de hogar desde el topbar, recargar
    window.addEventListener('homeChanged', async (ev) => {
      const h = ev?.detail || window.getCurrentHome?.();
      if (!h?.id) return;
      await Promise.all([ cargarMiembros(h.id), cargarTareasDeHogar(h.id) ]);
    });
  });
})();
