/* =================== Queries =================== */
const Q_TAREAS_USUARIO = /* GraphQL */ `
  query TareasPorUsuario($usuarioId: ID!, $nextToken: String) {
    tareasByUsuario(usuarioId: $usuarioId, limit: 200, nextToken: $nextToken) {
      items { id titulo fecha estado puntuacion hogarId usuarioId juniorId updatedAt }
      nextToken
    }
  }`;

const Q_TAREAS_JUNIOR = /* GraphQL */ `
  query TareasPorJunior($juniorId: ID!, $nextToken: String) {
    tareasByJunior(juniorId: $juniorId, limit: 200, nextToken: $nextToken) {
      items { id titulo fecha estado puntuacion hogarId usuarioId juniorId updatedAt }
      nextToken
    }
  }`;

const Q_LIST_RETO_COMPLETADOS = /* GraphQL */ `
  query ListRetoCompletados($filter: ModelRetoCompletadoFilterInput, $limit: Int, $nextToken: String) {
    listRetoCompletados(filter: $filter, limit: $limit, nextToken: $nextToken) {
      items { id hogarId fecha usuarioId juniorId puntosOtorgados retoId completedAt }
      nextToken
    }
  }`;

/* =================== Fechas =================== */
function toISODate(d){ return new Date(d).toISOString().slice(0,10); } // YYYY-MM-DD (UTC cut)
function toLocalYMD(d){
  const y = d.getFullYear();
  const m = String(d.getMonth()+1).padStart(2,'0');
  const dd = String(d.getDate()).padStart(2,'0');
  return `${y}-${m}-${dd}`;
}
function fromISODate(s){ const [y,m,dd] = s.split('-').map(Number); return new Date(y, m-1, dd); }
function fmtES(d){ const pad=n=>String(n).padStart(2,'0'); return `${pad(d.getDate())}/${pad(d.getMonth()+1)}/${d.getFullYear()}`; }

function rangoSemanalActual(){
  const now = new Date();
  const dow = (now.getDay() + 6) % 7; // 0=lunes..6=domingo
  const monday = new Date(now); monday.setDate(now.getDate()-dow); monday.setHours(0,0,0,0);
  const sunday = new Date(monday); sunday.setDate(monday.getDate()+6); sunday.setHours(23,59,59,999);
  return { ini: monday, fin: sunday };
}
function rangoMensualActual(){
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth(), 1, 0,0,0,0);
  const last  = new Date(now.getFullYear(), now.getMonth()+1, 0, 23,59,59,999);
  return { ini: first, fin: last };
}

/* =================== DOM helpers =================== */
const $nombreHogar  = () => document.getElementById('nombreHogar');
const $lista        = () => document.getElementById('listaTareas');
const $total        = () => document.getElementById('puntosTotales');
const $cargando     = () => document.getElementById('estadoCarga');
const $vacio        = () => document.getElementById('estadoVacio');
const $selector     = () => document.getElementById('selectorPeriodo');

function setHomeSubtitle(){
  try {
    const home = typeof window.getCurrentHome === 'function' ? window.getCurrentHome() : null;
    const el = $nombreHogar();
    if (el) el.textContent = home?.nombre ? `Hogar: ${home.nombre}` : '';
  } catch {}
}
function setTotal(num){
  const el=$total(); if (!el) return;
  el.textContent = num;
  el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
}
function escapeHTML(s){
  return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','\'':'&#39;'}[c]));
}
function renderLista(items){
  const ul = $lista(); if (!ul) return;
  ul.innerHTML = items.map(t => (
    `<li class="tarea">
      <div class="info">
        <span class="nombre">${escapeHTML(t.nombre)}</span>
        <span class="fecha">${escapeHTML(t.fechaHuman)}</span>
      </div>
      <span class="puntos">${Number(t.puntos||0)} pts</span>
    </li>`
  )).join('');
}

/* =================== Carga de datos =================== */
async function obtenerOwnerSub() {
  // Amplify ya está configurado por comunes.js
  const A = window.aws_amplify || window.Amplify || window.aws_amplify_default || {};
  const Auth = A.Auth || A?.Amplify?.Auth;
  if (!Auth?.currentAuthenticatedUser) return null;
  try {
    const user = await Auth.currentAuthenticatedUser();
    return user?.attributes?.sub || user?.username || null;
  } catch { return null; }
}

async function cargarTareasPerfilActivo(){
  const gql = window.gql;
  const profile = typeof window.getCurrentProfile === 'function' ? window.getCurrentProfile() : null;

  let tareas = [], next = null;
  if (profile?.type === 'JUNIOR') {
    do {
      const r = await gql(Q_TAREAS_JUNIOR, { juniorId: profile.id, nextToken: next });
      tareas = tareas.concat(r?.tareasByJunior?.items || []);
      next = r?.tareasByJunior?.nextToken || null;
    } while(next);
  } else {
    const usuarioId = await obtenerOwnerSub();
    do {
      const r = await gql(Q_TAREAS_USUARIO, { usuarioId, nextToken: next });
      tareas = tareas.concat(r?.tareasByUsuario?.items || []);
      next = r?.tareasByUsuario?.nextToken || null;
    } while(next);
  }
  return tareas;
}

async function cargarRetosPerfilActivo(rango){
  const gql = window.gql;
  const home = typeof window.getCurrentHome === 'function' ? window.getCurrentHome() : null;
  if (!home?.id) return [];

  const profile = typeof window.getCurrentProfile === 'function' ? window.getCurrentProfile() : null;

  const filter = {
    hogarId: { eq: home.id },
    // Fechas en local YYYY-MM-DD para evitar desfases UTC
    fecha:   { between: [toLocalYMD(rango.ini), toLocalYMD(rango.fin)] }
  };
  if (profile?.type === 'JUNIOR') {
    filter.juniorId = { eq: profile.id };
  } else {
    const usuarioId = await obtenerOwnerSub();
    if (usuarioId) filter.usuarioId = { eq: usuarioId };
  }

  let retos = [], next = null;
  do {
    const r = await gql(Q_LIST_RETO_COMPLETADOS, { filter, limit: 500, nextToken: next });
    const list = r?.listRetoCompletados || r;
    retos = retos.concat(list?.items || []);
    next = list?.nextToken || null;
  } while(next);

  return retos;
}

function filtrarYMapearTareas(tareas, rango){
  const home = typeof window.getCurrentHome === 'function' ? window.getCurrentHome() : null;
  if (!home) return [];

  const completadas = (tareas||[]).filter(t =>
    (t.estado||'').toLowerCase()==='completada' && t.hogarId===home.id
  );

  const dentro = completadas.filter(t => {
    const d = new Date(t.updatedAt || (t.fecha ? `${t.fecha}T00:00:00` : Date.now()));
    return d >= rango.ini && d <= rango.fin;
  });

  return dentro.map(t => {
    const d = new Date(t.updatedAt || (t.fecha ? `${t.fecha}T00:00:00` : Date.now()));
    return {
      id: t.id,
      tipo: 'tarea',
      nombre: t.titulo || '(sin título)',
      fecha: toISODate(d),
      fechaHuman: fmtES(d),
      puntos: Number(t.puntuacion || 0)
    };
  });
}

function mapearRetos(retos){
  return (retos||[]).map(rc => {
    const d = rc.completedAt ? new Date(rc.completedAt) : fromISODate(rc.fecha);
    return {
      id: rc.id,
      tipo: 'reto',
      nombre: 'Reto completado',
      fecha: toISODate(d),
      fechaHuman: fmtES(d),
      puntos: Number(rc.puntosOtorgados || 0)
    };
  });
}

/* =================== Orquestación =================== */
let _cache = { tareas: null };

async function refrescar(){
  setHomeSubtitle();
  const periodo = $selector().value;
  const rango = (periodo==='mensual') ? rangoMensualActual() : rangoSemanalActual();

  $cargando().style.display = 'block';
  $vacio().style.display = 'none';

  try {
    if (!_cache.tareas) {
      _cache.tareas = await cargarTareasPerfilActivo();
    }
    const datosTareas = filtrarYMapearTareas(_cache.tareas, rango);
    const retos = await cargarRetosPerfilActivo(rango);
    const datosRetos = mapearRetos(retos);

    const datos = [...datosTareas, ...datosRetos].sort((a,b)=> b.fecha.localeCompare(a.fecha));
    const total = datos.reduce((acc,x)=> acc + (x.puntos||0), 0);

    setTotal(total);
    renderLista(datos);
    if (!datos.length) $vacio().style.display = 'block';
  } catch (e) {
    console.error('Error cargando histórico:', e);
  } finally {
    $cargando().style.display = 'none';
  }
}

/* =================== Eventos =================== */
window.addEventListener('DOMContentLoaded', refrescar);
window.addEventListener('homeChanged', () => { _cache.tareas = _cache.tareas || null; refrescar(); });
window.addEventListener('profileChanged', async () => { _cache.tareas = null; await refrescar(); });
document.addEventListener('change', (e)=>{ if (e.target && e.target.id==='selectorPeriodo') refrescar(); });

/* Botón atrás (por si cambia la ruta en el futuro) */
document.addEventListener("DOMContentLoaded", () => {
  const atras = document.querySelector(".atras");
  if (atras) atras.href = "rankingprincipal.html";
});
