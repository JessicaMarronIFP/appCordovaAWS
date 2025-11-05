(function(){
  // Utilidades
  function prioridadToNum(p){ if(p==='alta')return 3; if(p==='media')return 2; if(p==='baja')return 1; return 0; }
  function fmtFecha(s){ if(!s)return '—'; try{ return new Date(s).toLocaleDateString(); }catch{ return s; } }

  // Espera al hogar seleccionado expuesto por topbar.js
  function waitForHome(timeoutMs=12000){
    return new Promise((resolve,reject)=>{
      const t0=Date.now();
      function check(){
        try{
          const h = typeof window.getCurrentHome==='function' ? window.getCurrentHome() : null;
          if(h && h.id) return resolve(h);
        }catch{}
        if(Date.now()-t0>timeoutMs) return reject(new Error('No se encontró un hogar seleccionado.'));
      }
      const iv=setInterval(check,120);
      function done(){ clearInterval(iv); window.removeEventListener('homeChanged',onChange); }
      function onChange(ev){ const h=ev?.detail; if(h&&h.id){ done(); resolve(h); } }
      window.addEventListener('homeChanged',onChange);
      check();
    });
  }

  // gql compat (usa window.gql o fallback a API.graphql)
  function gqlCompat() {
    if (typeof window.gql === 'function') return window.gql;
    const API = window.__AMP__?.API || window.aws_amplify?.API;
    if (!API?.graphql) throw new Error('gql no disponible (carga comunes.js antes)');
    return async (query, variables) => {
      const res = await API.graphql({ query, variables, authMode: "AMAZON_COGNITO_USER_POOLS" });
      return res?.data || null;
    };
  }
  const gql = gqlCompat();

  // GraphQL
  const Q_TAREAS = /* GraphQL */ `
    query ListTareas($filter: ModelTareaFilterInput) {
      listTareas(filter: $filter, limit: 1000) {
        items {
          id titulo descripcion fecha fechaLimite estado prioridad
          puntuacion hogarId usuarioId juniorId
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

  // Estado
  let tareasRaw = [];
  let mode = 'todas';
  let nombreUsuarios = {};
  let nombreJuniors = {};
  let miembrosLoadToken = 0;

  // Sincronización
  let membersReady = false;
  let tasksReady = false;
  function maybeRender() {
    if (membersReady && tasksReady) applyFilters();
  }

  // DOM
  const homeNameBadge = document.getElementById('homeNameBadge');
  const lista = document.getElementById('lista');
  const segBtns = [...document.querySelectorAll('.seg-btn')];
  const filtroUsuario = document.getElementById('filtroUsuario');
  const filtroPrioridad = document.getElementById('filtroPrioridad');
  const selAsignado = document.getElementById('selAsignado');
  const selPrioridad = document.getElementById('selPrioridad');
  const selEstado = document.getElementById('selEstado');
  const selOrden = document.getElementById('selOrden');
  const filtroCompletadas = document.getElementById('filtroCompletadas');
  const selRangoCompletadas = document.getElementById('selRangoCompletadas');

  // Fechas
  function startOfDay(d){ const x=new Date(d); x.setHours(0,0,0,0); return x; }
  function endOfDay(d){ const x=new Date(d); x.setHours(23,59,59,999); return x; }
  function startOfWeek(d){ const x=startOfDay(d); const day=(x.getDay()+6)%7; x.setDate(x.getDate()-day); return x; }
  function endOfWeek(d){ const x=startOfWeek(d); x.setDate(x.getDate()+6); return endOfDay(x); }
  function startOfMonth(d){ const x=startOfDay(d); x.setDate(1); return x; }
  function endOfMonth(d){ const x=startOfMonth(d); x.setMonth(x.getMonth()+1); x.setDate(0); return endOfDay(x); }
  function inRange(dateStr,from,to){ if(!dateStr)return false; const t=new Date(dateStr).getTime(); return t>=from.getTime() && t<=to.getTime(); }

  // UI
  function updateHomeBadge(home){
    if(!homeNameBadge) return;
    const nombre = home?.nombre || '';
    homeNameBadge.textContent = nombre;
    homeNameBadge.hidden = !home || !home.id;
  }

  function renderEmpty(msg){ lista.innerHTML = '<div class="empty">'+(msg||'Sin resultados')+'</div>'; }

  function renderTareas(tareas){
    if(!tareas?.length){ renderEmpty('No hay tareas que coincidan.'); return; }
    lista.innerHTML = tareas.map(t=>{
      const asignado = t.usuarioId ? `👤 ${nombreUsuarios[t.usuarioId]||'Usuario'}`
                     : t.juniorId  ? `🧒 ${nombreJuniors[t.juniorId]||'Junior'}` : '—';
      const prio = t.prioridad ? t.prioridad[0].toUpperCase()+t.prioridad.slice(1) : '—';
      const estado = t.estado ? t.estado.replace('_',' ') : '—';
      return `
        <article class="tarea-card" data-id="${t.id}">
          <div class="tarea-head">
            <h3 class="tarea-titulo">${t.titulo}</h3>
            <span class="pill prio-${t.prioridad||'none'}">${prio}</span>
          </div>
          <p class="tarea-desc">${(t.descripcion||'').slice(0,120)}${(t.descripcion||'').length>120?'…':''}</p>
          <div class="tarea-meta">
            <span>📅 ${fmtFecha(t.fecha)}</span>
            <span>⏳ ${fmtFecha(t.fechaLimite)}</span>
            <span>🏷️ ${estado}</span>
            <span>${asignado}</span>
          </div>
        </article>`;
    }).join('');
  }

  function applyFilters(){
    const estado = selEstado.value;
    const prio = selPrioridad.value;
    const asignado = selAsignado.value;

    let items = tareasRaw.slice();

    filtroUsuario.hidden = (mode!=='usuario');
    filtroPrioridad.hidden = (mode!=='prioridad');
    filtroCompletadas.hidden = (estado!=='completada');

    if(estado==='completada' && !selRangoCompletadas.value){
      selRangoCompletadas.value = 'semana';
    }

    if(estado) items = items.filter(t => (t.estado||'')===estado);

    if(estado==='completada'){
      const hoy=new Date(); let from,to;
      if(selRangoCompletadas.value==='semana'){ from=startOfWeek(hoy); to=endOfWeek(hoy); }
      else if(selRangoCompletadas.value==='mes'){ from=startOfMonth(hoy); to=endOfMonth(hoy); }
      if(from && to) items = items.filter(t => inRange(t.fecha,from,to));
    }

    if(mode==='prioridad' && prio) items = items.filter(t => (t.prioridad||'')===prio);
    if(mode==='usuario' && asignado){
      if(asignado.startsWith('U:')) items = items.filter(t => (t.usuarioId||'')===asignado.slice(2));
      if(asignado.startsWith('J:')) items = items.filter(t => (t.juniorId ||'')===asignado.slice(2));
    }

    const ord = selOrden.value;
    if(ord==='fecha_desc') items.sort((a,b)=>String(b.fecha).localeCompare(String(a.fecha)));
    if(ord==='fecha_asc')  items.sort((a,b)=>String(a.fecha).localeCompare(String(b.fecha)));
    if(ord==='prioridad_desc') items.sort((a,b)=>prioridadToNum(b.prioridad)-prioridadToNum(a.prioridad));
    if(ord==='prioridad_asc')  items.sort((a,b)=>prioridadToNum(a.prioridad)-prioridadToNum(b.prioridad));

    renderTareas(items);
  }

  async function cargarMiembros(hogarId){
    const token=++miembrosLoadToken;
    selAsignado.innerHTML='<option value="">— Cualquiera —</option>';
    nombreUsuarios={}; nombreJuniors={};

    const uniq=(arr)=>{ const m=new Map(); arr.forEach(x=>{ if(x&&x.id&&!m.has(x.id))m.set(x.id,x); }); return [...m.values()]; };

    try{
      const [dataU,dataJ] = await Promise.all([
        gql(Q_USUARIOS_HOGAR,{hogarId}),
        gql(Q_JUNIORS_HOGAR,{hogarId})
      ]);
      if(token!==miembrosLoadToken) return;

      let usuarios = (dataU?.usuarioHogarByHogar?.items||[])
        .map(i=> i?.usuario ? i.usuario : (i?.usuarioId ? {id:i.usuarioId,nombre:'Usuario '+String(i.usuarioId).slice(0,8)} : null))
        .filter(Boolean);
      let juniors = (dataJ?.juniorHogarByHogar?.items||[]).map(i=>i?.junior).filter(Boolean);

      usuarios=uniq(usuarios); juniors=uniq(juniors);
      usuarios.forEach(u=>{ if(u?.id) nombreUsuarios[u.id]=u.nombre||u.id; });
      juniors.forEach(j=>{ if(j?.id) nombreJuniors[j.id]=j.nombre||j.id; });

      if(token!==miembrosLoadToken) return;

      const ogU=document.createElement('optgroup'); ogU.label='Usuarios';
      (usuarios.length?usuarios:[{id:'',nombre:'— No hay usuarios —',_d:true}]).forEach(u=>{
        const o=document.createElement('option');
        if(u._d){ o.disabled=true; o.textContent=u.nombre; }
        else { o.value='U:'+u.id; o.textContent=u.nombre||u.id; }
        ogU.appendChild(o);
      });
      selAsignado.appendChild(ogU);

      const ogJ=document.createElement('optgroup'); ogJ.label='Juniors';
      (juniors.length?juniors:[{id:'',nombre:'— No hay juniors —',_d:true}]).forEach(j=>{
        const o=document.createElement('option');
        if(j._d){ o.disabled=true; o.textContent=j.nombre; }
        else { o.value='J:'+j.id; o.textContent=j.nombre||j.id; }
        ogJ.appendChild(o);
      });
      selAsignado.appendChild(ogJ);

      // listo miembros
      membersReady = true;
      maybeRender();
    }catch(e){
      console.warn('Miembros no cargados',e);
      membersReady = true; // no bloquear
      maybeRender();
    }
  }

  async function cargarTareas(hogarId){
    renderEmpty('Cargando…');
    try{
      const { listTareas } = await gql(Q_TAREAS,{ filter:{ hogarId:{ eq: hogarId } } });
      tareasRaw = (listTareas?.items||[]);
      tasksReady = true;
      maybeRender();
    }catch(e){
      console.error(e);
      renderEmpty('No se pudieron cargar las tareas.');
      tasksReady = true; // no bloquear
      maybeRender();
    }
  }

  function bindUI(){
    segBtns.forEach(btn=>{
      btn.addEventListener('click',()=>{
        segBtns.forEach(b=>{ b.classList.remove('active'); b.setAttribute('aria-pressed','false'); });
        btn.classList.add('active'); btn.setAttribute('aria-pressed','true');
        mode = btn.dataset.mode; applyFilters();
      });
    });

    selEstado.addEventListener('change',()=>{
      if(selEstado.value==='completada' && !selRangoCompletadas.value){
        selRangoCompletadas.value='semana';
      }
      applyFilters();
    });

    [selAsignado,selPrioridad,selOrden,selRangoCompletadas].forEach(el=>el.addEventListener('change',applyFilters));
  }

  window.addEventListener('DOMContentLoaded', async ()=>{
    bindUI();

    // Valores por defecto
    selEstado.value='en_progreso';
    selRangoCompletadas.value='semana';

    try{
      const home = await waitForHome();
      updateHomeBadge(home);

      // reset flags y mostrar "Cargando…" antes de pedir datos
      membersReady = false;
      tasksReady   = false;
      renderEmpty('Cargando…');

      await Promise.all([cargarMiembros(home.id), cargarTareas(home.id)]);
      // el render lo dispara maybeRender() al terminar ambas
    }catch(e){
      renderEmpty(e?.message || 'Selecciona un hogar en la barra superior.');
    }

    // Cambios de hogar
    window.addEventListener('homeChanged', async (ev)=>{
      const h = ev?.detail || window.getCurrentHome?.();
      if(!h?.id) return;
      updateHomeBadge(h);

      membersReady = false;
      tasksReady   = false;
      renderEmpty('Cargando…');

      await Promise.all([cargarMiembros(h.id), cargarTareas(h.id)]);
    });
  });
})();
