// [CLIENTE] Lógica de listado de tareas (extraída de listartareas.html)
// Conserva el comportamiento original, solo separada a un archivo JS.

function prioridadToNum(p){
    if(p==='alta')  return 3;
    if(p==='media') return 2;
    if(p==='baja')  return 1;
    return 0;
  }
  
  function fmtFecha(s){
    if(!s) return '—';
    try{
      return new Date(s).toLocaleDateString();
    }catch{
      return s;
    }
  }
  
  (function(){
    const gql = window.gql;
    if (typeof gql !== 'function') {
      alert('No se encontró window.gql. Asegúrate de cargar js/auth.js antes.');
      return;
    }
  
    // ===== Queries GraphQL =====
    const Q_TAREAS = /* GraphQL */ `
      query ListTareas($filter: ModelTareaFilterInput) {
        listTareas(filter: $filter, limit: 1000) {
          items {
            id titulo descripcion fecha fechaLimite estado prioridad
            puntuacion hogarId usuarioId juniorId eliminada
          }
        }
      }`;
  
    const Q_USUARIOS_HOGAR = /* GraphQL */ `
      query UsuariosDeHogar($hogarId: ID!) {
        usuarioHogarByHogar(hogarId: $hogarId) {
          items { id rol usuarioId usuario { id nombre } }
        }
      }`;
  
    const Q_JUNIORS_HOGAR = /* GraphQL */ `
      query JuniorsDeHogar($hogarId: ID!) {
        juniorHogarByHogar(hogarId: $hogarId) {
          items { id rol junior { id nombre } }
        }
      }`;
  
    // ===== Estado interno =====
    let tareasRaw = [];
    let mode = 'todas';
    let nombreUsuarios = {};
    let nombreJuniors = {};
    let miembrosLoadToken = 0;
  
    // ===== Referencias DOM =====
    const homePill           = document.getElementById("homePill");
    const lista              = document.getElementById('lista');
    const filtroUsuario      = document.getElementById('filtroUsuario');
    const filtroPrioridad    = document.getElementById('filtroPrioridad');
    const selAsignado        = document.getElementById('selAsignado');
    const selPrioridad       = document.getElementById('selPrioridad');
    const selEstado          = document.getElementById('selEstado');
    const selOrden           = document.getElementById('selOrden');
    const filtroCompletadas  = document.getElementById('filtroCompletadas');
    const selRangoCompletadas= document.getElementById('selRangoCompletadas');
  
    // ===== Render helpers =====
    function renderEmpty(msg){
      lista.innerHTML = '<div class="empty">'+(msg||'Sin resultados')+'</div>';
    }
  
    function renderTareas(tareas){
      if(!tareas?.length){
        renderEmpty('No hay tareas que coincidan.');
        return;
      }
      lista.innerHTML = tareas.map(t=>{
        const asignado = t.usuarioId
          ? `👤 ${nombreUsuarios[t.usuarioId]||'Usuario'}`
          : (t.juniorId
              ? `🧒 ${nombreJuniors[t.juniorId]||'Junior'}`
              : '—');
  
        const prio   = t.prioridad ? t.prioridad[0].toUpperCase()+t.prioridad.slice(1) : '—';
        const estado = t.estado ? t.estado.replace('_',' ') : '—';
  
        return `
          <article class="tarea-card" data-id="${t.id}">
            <div class="tarea-head">
              <h3 class="tarea-titulo">${t.titulo}</h3>
              <span class="pill prio-${t.prioridad||'none'}">${prio}</span>
            </div>
            <p class="tarea-desc">
              ${(t.descripcion||'').slice(0,120)}${(t.descripcion||'').length>120?'…':''}
            </p>
            <div class="tarea-meta">
              <span>📅 ${fmtFecha(t.fecha)}</span>
              <span>⏳ ${fmtFecha(t.fechaLimite)}</span>
              <span>🏷️ ${estado}</span>
              <span>${asignado}</span>
            </div>
          </article>`;
      }).join('');
    }
  
    // ===== Filtros =====
    function applyFilters(){
      let items = tareasRaw.slice();
      const estado   = selEstado.value;
      const prio     = selPrioridad.value;
      const asignado = selAsignado.value;
  
      filtroUsuario.hidden     = (mode!=='usuario');
      filtroPrioridad.hidden   = (mode!=='prioridad');
      filtroCompletadas.hidden = (estado!=='completada');
  
      if (estado === 'caducada') {
        const hoy = new Date();
        const limiteHoy = hoy.setHours(23,59,59,999);
        items = items.filter(t=>{
          if (!t.fechaLimite) return false;
          const due = new Date(t.fechaLimite).getTime();
          return due < limiteHoy && t.estado !== 'completada';
        });
      } else if (estado) {
        items = items.filter(t=>t.estado===estado);
      }
  
      if (prio) {
        items = items.filter(t=>t.prioridad===prio);
      }
  
      if (asignado) {
        if (asignado.startsWith('U:')) {
          const id = asignado.slice(2);
          items = items.filter(t=>t.usuarioId===id);
        } else if (asignado.startsWith('J:')) {
          const id = asignado.slice(2);
          items = items.filter(t=>t.juniorId===id);
        }
      }
  
      const ord = selOrden.value;
      if (ord === 'fecha_desc') {
        items.sort((a,b)=>(b.fecha||'').localeCompare(a.fecha||''));
      } else if (ord === 'fecha_asc') {
        items.sort((a,b)=>(a.fecha||'').localeCompare(b.fecha||''));
      } else if (ord === 'prioridad_desc') {
        items.sort((a,b)=>prioridadToNum(b.prioridad)-prioridadToNum(a.prioridad));
      } else if (ord === 'prioridad_asc') {
        items.sort((a,b)=>prioridadToNum(a.prioridad)-prioridadToNum(b.prioridad));
      }
  
      renderTareas(items);
    }
  
    // ===== Cargar miembros (usuarios/juniors) =====
    async function cargarMiembros(hogarId){
      const token = ++miembrosLoadToken;
      selAsignado.innerHTML = '<option value="">— Cualquiera —</option>';
      nombreUsuarios = {};
      nombreJuniors  = {};
  
      try{
        const [dataU,dataJ] = await Promise.all([
          gql(Q_USUARIOS_HOGAR,{hogarId}),
          gql(Q_JUNIORS_HOGAR,{hogarId})
        ]);
        if(token!==miembrosLoadToken) return;
  
        const usuarios = (dataU?.usuarioHogarByHogar?.items||[])
          .map(i=>i?.usuario).filter(Boolean);
        const juniors = (dataJ?.juniorHogarByHogar?.items||[])
          .map(i=>i?.junior).filter(Boolean);
  
        usuarios.forEach(u=>nombreUsuarios[u.id]=u.nombre);
        juniors.forEach(j=>nombreJuniors[j.id]=j.nombre);
  
        const ogU=document.createElement('optgroup'); ogU.label='Usuarios';
        usuarios.forEach(u=>{
          const o=document.createElement('option');
          o.value='U:'+u.id;
          o.textContent=u.nombre;
          ogU.appendChild(o);
        });
        selAsignado.appendChild(ogU);
  
        const ogJ=document.createElement('optgroup'); ogJ.label='Juniors';
        juniors.forEach(j=>{
          const o=document.createElement('option');
          o.value='J:'+j.id;
          o.textContent=j.nombre;
          ogJ.appendChild(o);
        });
        selAsignado.appendChild(ogJ);
  
      }catch(e){
        console.warn('No se pudieron cargar los miembros',e);
      }
    }
  
    // ===== Cargar tareas =====
    async function cargarTareas(hogarId){
      renderEmpty('Cargando…');
      try{
        const { listTareas } = await gql(Q_TAREAS,{
          filter:{ hogarId:{ eq: hogarId }, eliminada: { ne: true } }
        });
        tareasRaw = (listTareas?.items||[]);
        applyFilters();
      }catch(e){
        renderEmpty('No se pudieron cargar las tareas.');
      }
    }
  
    // ===== Eventos UI =====
    function bindUI(){
      [selAsignado,selPrioridad,selOrden,selRangoCompletadas]
        .forEach(el=>el.addEventListener('change',applyFilters));
      selEstado.addEventListener('change',applyFilters);
    }
  
    // ===== Arranque =====
    window.addEventListener('DOMContentLoaded', async ()=>{
      bindUI();
      selEstado.value = 'en_progreso';
      selRangoCompletadas.value = 'semana';
  
      try{
        const home = await waitForHome();
        homePill.textContent = `Hogar: ${home.nombre}`;
        homePill.hidden = false;
  
        await Promise.all([
          cargarMiembros(home.id),
          cargarTareas(home.id)
        ]);
  
      }catch(e){
        renderEmpty(e?.message || 'Selecciona un hogar en la barra superior.');
      }
  
      window.addEventListener('homeChanged', async (ev)=>{
        const h = ev?.detail || window.getCurrentHome?.();
        if(!h?.id) return;
  
        homePill.textContent = `Hogar: ${h.nombre}`;
        homePill.hidden = false;
  
        await Promise.all([
          cargarMiembros(h.id),
          cargarTareas(h.id)
        ]);
      });
    });
  })();
  