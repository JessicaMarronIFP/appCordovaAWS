(function () {
  // Helpers UI
  const $ = s => document.querySelector(s);
  const statusEl = () => $('#status');
  const setStatus = (m, isErr = false) => {
    const el = statusEl();
    if (!el) return;
    el.textContent = m || '';
    el.style.color = isErr ? '#a00' : '#697586';
  };
  const getParamId = () => new URL(location.href).searchParams.get('id') || '';
  const toInputDate = v => v || '';
  const fromInputDate = v => v || null;

  // Contador de tareas
  const plural = n => (n === 1 ? '1 tarea' : `${n} tareas`);
  const updateCount = () => {
    const el = document.getElementById('countTareas');
    if (!el) return;
    el.textContent = tareas.length ? plural(tareas.length) : 'No hay tareas en este hogar';
  };

  // GraphQL
  const Q_TAREAS_BY_HOGAR = /* GraphQL */ `
    query TareasByHogar($hogarId:ID!){
      tareasByHogar(hogarId:$hogarId,limit:1000){
        items{ id titulo descripcion fecha fechaLimite estado prioridad puntuacion hogarId usuarioId juniorId }
      }
    }`;
  const Q_GET = /* GraphQL */ `
    query GetTarea($id:ID!){
      getTarea(id:$id){
        id titulo descripcion fecha fechaLimite estado prioridad puntuacion hogarId usuarioId juniorId
      }
    }`;
  const M_UPDATE = /* GraphQL */ `
    mutation UpdateTarea($input:UpdateTareaInput!){
      updateTarea(input:$input){ id }
    }`;
  const M_DELETE = /* GraphQL */ `
    mutation DeleteTarea($input:DeleteTareaInput!){
      deleteTarea(input:$input){ id }
    }`;
  const Q_USUARIOS_HOGAR = /* GraphQL */ `
    query UsuariosDeHogar($hogarId:ID!){
      usuarioHogarByHogar(hogarId:$hogarId){
        items{ usuarioId usuario{ id nombre } }
      }
    }`;
  const Q_JUNIORS_HOGAR = /* GraphQL */ `
    query JuniorsDeHogar($hogarId:ID!){
      juniorHogarByHogar(hogarId:$hogarId){
        items{ junior{ id nombre } }
      }
    }`;

  // Estado
  let tareas = [];
  let tarea = null;
  let nombreUsuarios = {};
  let nombreJuniors = {};
  let miembrosLoadToken = 0;
  let tareasLoadToken = 0;

  const toggleForm = en => {
    $('#btnGuardar').disabled = !en;
    $('#btnEliminar').disabled = !en;
    ['titulo','descripcion','fecha','fechaLimite','estado','prioridad','puntuacion','asignado']
      .forEach(id => { const e = $('#'+id); if (e) e.disabled = !en; });
  };

  // gql compat: usa window.gql si existe; si no, usa API.graphql de comunes.js
  function gql() {
    if (typeof window.gql === 'function') return window.gql;
    const API = window.__AMP__?.API || window.aws_amplify?.API;
    if (!API?.graphql) throw new Error('gql no disponible (falta comunes.js?)');
    return async (query, variables) => {
      const res = await API.graphql({ query, variables, authMode: "AMAZON_COGNITO_USER_POOLS" });
      return res?.data || null;
    };
  }
  const call = gql();

  async function cargarMiembros(hogarId) {
    const token = ++miembrosLoadToken;
    const sel = $('#asignado');
    sel.innerHTML = '<option value="">— Nadie —</option>';
    nombreUsuarios = {};
    nombreJuniors = {};

    const uniq = a => [...new Map(a.filter(Boolean).map(x => [x.id, x])).values()];
    try {
      const [du, dj] = await Promise.all([
        call(Q_USUARIOS_HOGAR, { hogarId }),
        call(Q_JUNIORS_HOGAR, { hogarId }),
      ]);
      if (token !== miembrosLoadToken) return;

      const usuarios = uniq((du?.usuarioHogarByHogar?.items || [])
        .map(i => i?.usuario ? i.usuario
               : (i?.usuarioId ? { id: i.usuarioId, nombre: 'Usuario ' + i.usuarioId.slice(0,8) } : null)));
      const juniors = uniq((dj?.juniorHogarByHogar?.items || []).map(i => i?.junior));

      usuarios.forEach(u => nombreUsuarios[u.id] = u.nombre || u.id);
      juniors.forEach(j => nombreJuniors[j.id] = j.nombre || j.id);

      const ogU = document.createElement('optgroup'); ogU.label = 'Usuarios';
      usuarios.forEach(u => { const o = document.createElement('option'); o.value = 'U:'+u.id; o.textContent = u.nombre; ogU.appendChild(o); });
      sel.appendChild(ogU);

      const ogJ = document.createElement('optgroup'); ogJ.label = 'Juniors';
      juniors.forEach(j => { const o = document.createElement('option'); o.value = 'J:'+j.id; o.textContent = j.nombre; ogJ.appendChild(o); });
      sel.appendChild(ogJ);
    } catch (e) {
      console.warn('Miembros no cargados', e);
    }
  }

  async function cargarTareasDeHogar(hogarId, pre) {
    const token = ++tareasLoadToken;
    const sel = $('#selTarea');
    sel.innerHTML = '<option value="">— Selecciona una tarea —</option>';
    tareas = []; tarea = null; toggleForm(false); setStatus('Cargando tareas…');

    try {
      const data = await call(Q_TAREAS_BY_HOGAR, { hogarId });
      if (token !== tareasLoadToken) return;

      tareas = (data?.tareasByHogar?.items || []);
      tareas
        .sort((a,b) => String(b.fecha || '').localeCompare(a.fecha || ''))
        .forEach(t => {
          const o = document.createElement('option');
          o.value = t.id;
          o.textContent = t.titulo || '(sin título)';
          sel.appendChild(o);
        });

      updateCount();
      setStatus('');
      const wanted = pre || getParamId();
      if (wanted) { sel.value = wanted; if (sel.value === wanted) onSelectTareaChange(); }
    } catch (e) {
      if (token === tareasLoadToken) setStatus('No se pudieron cargar las tareas.', true);
    }
  }

  function pintarFormulario(t) {
    if (!t) { toggleForm(false); return; }
    $('#titulo').value = t.titulo || '';
    $('#descripcion').value = t.descripcion || '';
    $('#fecha').value = toInputDate(t.fecha);
    $('#fechaLimite').value = toInputDate(t.fechaLimite);
    $('#estado').value = t.estado || 'pendiente';
    $('#prioridad').value = t.prioridad || 'media';
    $('#puntuacion').value = t.puntuacion ?? '';

    const sel = $('#asignado');
    if (t.usuarioId && nombreUsuarios[t.usuarioId]) sel.value = 'U:' + t.usuarioId;
    else if (t.juniorId && nombreJuniors[t.juniorId]) sel.value = 'J:' + t.juniorId;
    else sel.value = '';

    toggleForm(true);
  }

  async function onSelectTareaChange() {
    const id = $('#selTarea').value;
    if (!id) { tarea = null; toggleForm(false); setStatus('Elige una tarea para editar.'); return; }
    setStatus('Cargando tarea…');
    try {
      const found = tareas.find(x => x.id === id);
      tarea = found || (await call(Q_GET, { id })).getTarea;
      pintarFormulario(tarea);
      setStatus('');
    } catch (e) {
      console.error(e);
      setStatus('No se pudo cargar la tarea.', true);
    }
  }

  async function onSubmit(ev) {
    ev.preventDefault();
    if (!tarea?.id) return;
    $('#btnGuardar').disabled = true;
    setStatus('Guardando…');

    const s = $('#asignado').value;
    let usuarioId = null, juniorId = null;
    if (s.startsWith('U:')) usuarioId = s.slice(2);
    else if (s.startsWith('J:')) juniorId = s.slice(2);

    const input = {
      id: tarea.id,
      titulo: $('#titulo').value.trim(),
      descripcion: $('#descripcion').value.trim(),
      fecha: fromInputDate($('#fecha').value),
      fechaLimite: fromInputDate($('#fechaLimite').value),
      estado: $('#estado').value,
      prioridad: $('#prioridad').value,
      puntuacion: $('#puntuacion').value === '' ? null : Number($('#puntuacion').value),
      usuarioId, juniorId,
      hogarId: tarea.hogarId,
    };

    try {
      await call(M_UPDATE, { input });
      setStatus('Cambios guardados ✔️');
    } catch (e) {
      console.error(e);
      setStatus('No se pudo guardar. Revisa los datos e inténtalo de nuevo.', true);
    } finally {
      $('#btnGuardar').disabled = false;
    }
  }

  async function onEliminar() {
    if (!tarea?.id) return;
    if (!confirm('¿Eliminar esta tarea? Esta acción no se puede deshacer.')) return;
    $('#btnEliminar').disabled = true;
    setStatus('Eliminando…');
    try {
      await call(M_DELETE, { input: { id: tarea.id } });
      setStatus('Tarea eliminada ✔️');
      const sel = $('#selTarea');
      sel.querySelector(`option[value="${tarea.id}"]`)?.remove();
      sel.value = '';
      tareas = tareas.filter(x => x.id !== tarea.id);
      tarea = null;
      toggleForm(false);
      updateCount();
    } catch (e) {
      console.error(e);
      setStatus('No se pudo eliminar.', true);
      $('#btnEliminar').disabled = false;
    }
  }

  // Espera a que haya hogar seleccionado (usa lo que expone comunes/topbar)
  function waitHome(timeout = 6000) {
    const start = Date.now();
    return new Promise((res, rej) => {
      (function poll(){
        const h = window.getCurrentHome?.() || window.currentHome?.();
        if (h?.id) return res(h);
        if (Date.now() - start > timeout) return rej(new Error('Selecciona un hogar en el topbar.'));
        setTimeout(poll, 100);
      })();
    });
  }

  // Init
  document.addEventListener('DOMContentLoaded', async () => {
    // eventos UI
    $('#formTarea')?.addEventListener('submit', onSubmit);
    $('#btnEliminar')?.addEventListener('click', onEliminar);
    $('#selTarea')?.addEventListener('change', onSelectTareaChange);

    try {
      const home = await waitHome();
      await Promise.all([cargarMiembros(home.id), cargarTareasDeHogar(home.id)]);
    } catch (e) {
      setStatus(e?.message || 'No se pudo iniciar.', true);
    }

    // re-carga cuando cambie el hogar
    window.addEventListener('homeChanged', async (ev) => {
      const h = ev?.detail || window.getCurrentHome?.();
      if (!h?.id) return;
      await Promise.all([cargarMiembros(h.id), cargarTareasDeHogar(h.id)]);
    });
  });
})();
