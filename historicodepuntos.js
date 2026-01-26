// =================== HISTÓRICO DE PUNTOS – LÓGICA ===================

(function () {
  const gql = window.gql; // provisto por js/auth.js

  // ====================== QUERIES ======================
  const Q_TAREAS_USUARIO = `
    query TareasPorUsuario($usuarioId: ID!, $nextToken: String) {
      tareasByUsuario(usuarioId: $usuarioId, limit: 200, nextToken: $nextToken) {
        items { id titulo fecha estado puntuacion hogarId usuarioId juniorId updatedAt }
        nextToken
      }
    }`;

  const Q_TAREAS_JUNIOR = `
    query TareasPorJunior($juniorId: ID!, $nextToken: String) {
      tareasByJunior(juniorId: $juniorId, limit: 200, nextToken: $nextToken) {
        items { id titulo fecha estado puntuacion hogarId usuarioId juniorId updatedAt }
        nextToken
      }
    }`;

  // Nuevos: retos completados para sumarlos al histórico
  const Q_LIST_RETO_COMPLETADOS = `
    query ListRetoCompletados($filter: ModelRetoCompletadoFilterInput, $limit: Int, $nextToken: String) {
      listRetoCompletados(filter: $filter, limit: $limit, nextToken: $nextToken) {
        items { id hogarId fecha usuarioId juniorId puntosOtorgados retoId completedAt }
        nextToken
      }
    }`;


  // ====================== UTILIDADES DE FECHA ======================
  const toISODate = d => d.toISOString().slice(0, 10);

  // Formato local YYYY-MM-DD (sin desfase UTC)
  function toLocalYMD(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${dd}`;
  }

  const fromISODate = s => {
    const [y, m, dd] = s.split('-').map(Number);
    return new Date(y, m - 1, dd);
  };

  function fmtES(d) {
    const pad = n => String(n).padStart(2, "0");
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
  }

  function rangoSemanalActual() {
    const now = new Date();
    const dow = (now.getDay() + 6) % 7; // 0 = lunes
    const ini = new Date(now); ini.setDate(now.getDate() - dow); ini.setHours(0, 0, 0, 0);
    const fin = new Date(ini); fin.setDate(ini.getDate() + 6); fin.setHours(23, 59, 59, 999);
    return { ini, fin };
  }

  function rangoMensualActual() {
    const now = new Date();
    const ini = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    const fin = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
    return { ini, fin };
  }


  // ====================== ESTADO DOM ======================
  const $lista = () => document.getElementById('listaTareas');
  const $total = () => document.getElementById('puntosTotales');
  const $cargando = () => document.getElementById('estadoCarga');
  const $vacio = () => document.getElementById('estadoVacio');
  const $selector = () => document.getElementById('selectorPeriodo');


  // ====================== RENDER ======================
  function setTotal(num) {
    const el = $total();
    if (!el) return;

    el.textContent = num;
    el.classList.remove('pop');
    void el.offsetWidth; // fuerza reflow → permite animación
    el.classList.add('pop');
  }

  function renderLista(items) {
    const ul = $lista();
    if (!ul) return;

    ul.innerHTML = items.map(t => `
      <li class="tarea">
        <div class="info">
          <span class="nombre">${escapeHTML(t.nombre)}</span>
          <span class="fecha">${escapeHTML(t.fechaHuman)}</span>
        </div>
        <span class="puntos">${Number(t.puntos || 0)} pts</span>
      </li>
    `).join('');
  }

  function escapeHTML(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;',
      '"': '&quot;', "'": '&#39;'
    })[c]);
  }


  // ====================== CARGA DE DATOS ======================
  async function cargarTareasPerfilActivo() {
    const profile = window.getCurrentProfile?.();
    let tareas = [], next = null;

    if (profile?.type === 'JUNIOR') {
      // Tareas asignadas al junior
      do {
        const r = await gql(Q_TAREAS_JUNIOR, { juniorId: profile.id, nextToken: next });
        tareas = tareas.concat(r?.tareasByJunior?.items || []);
        next = r?.tareasByJunior?.nextToken || null;
      } while (next);

    } else {
      // Tareas del usuario OWNER
      const A = window.aws_amplify || window.Amplify;
      const Auth = A?.Auth || A?.Amplify?.Auth;
      const user = await Auth.currentAuthenticatedUser();
      const usuarioId = user?.attributes?.sub || user?.username;

      do {
        const r = await gql(Q_TAREAS_USUARIO, { usuarioId, nextToken: next });
        tareas = tareas.concat(r?.tareasByUsuario?.items || []);
        next = r?.tareasByUsuario?.nextToken || null;
      } while (next);
    }

    return tareas;
  }


  async function cargarRetosPerfilActivo(rango) {
    const home = window.getCurrentHome?.();
    if (!home?.id) return [];

    const profile = window.getCurrentProfile?.();

    let filter = {
      hogarId: { eq: home.id },
      fecha: { between: [toLocalYMD(rango.ini), toLocalYMD(rango.fin)] }
    };

    if (profile?.type === 'JUNIOR') {
      filter.juniorId = { eq: profile.id };
    } else {
      const A = window.aws_amplify || window.Amplify;
      const Auth = A?.Auth || A?.Amplify?.Auth;
      const user = await Auth.currentAuthenticatedUser();
      const usuarioId = user?.attributes?.sub || user?.username;
      filter.usuarioId = { eq: usuarioId };
    }

    let retos = [], next = null;

    do {
      const r = await gql(Q_LIST_RETO_COMPLETADOS, { filter, limit: 500, nextToken: next });
      const list = r?.listRetoCompletados || r;
      retos = retos.concat(list?.items || []);
      next = list?.nextToken || null;
    } while (next);

    return retos;
  }


  // ====================== MAPEO DE DATOS ======================
  function filtrarYMapearTareas(tareas, rango) {
    const home = window.getCurrentHome?.();
    if (!home) return [];

    const completadas = (tareas || []).filter(t =>
      (t.estado || '').toLowerCase() === 'completada' &&
      t.hogarId === home.id
    );

    const dentro = completadas.filter(t => {
      const d = new Date(t.updatedAt || t.fecha + "T00:00:00Z");
      return d >= rango.ini && d <= rango.fin;
    });

    return dentro.map(t => {
      const d = new Date(t.updatedAt || t.fecha + "T00:00:00Z");
      return {
        id: t.id,
        tipo: "tarea",
        nombre: t.titulo || "(sin título)",
        fecha: toISODate(d),
        fechaHuman: fmtES(d),
        puntos: Number(t.puntuacion || 0)
      };
    });
  }


  function mapearRetos(retos) {
    return (retos || []).map(rc => {
      const d = rc.completedAt ? new Date(rc.completedAt) : fromISODate(rc.fecha);
      return {
        id: rc.id,
        tipo: "reto",
        nombre: "Reto completado",
        fecha: toISODate(d),
        fechaHuman: fmtES(d),
        puntos: Number(rc.puntosOtorgados || 0)
      };
    });
  }


  // ====================== REFRESCO ======================
  let _cache = { tareas: null };

  async function refrescar() {
    const periodo = $selector().value;
    const rango = (periodo === 'mensual') ? rangoMensualActual() : rangoSemanalActual();

    $cargando().style.display = 'block';
    $vacio().style.display = 'none';

    try {
      if (!_cache.tareas) {
        _cache.tareas = await cargarTareasPerfilActivo();
      }

      const datosTareas = filtrarYMapearTareas(_cache.tareas, rango);
      const retos = await cargarRetosPerfilActivo(rango);
      const datosRetos = mapearRetos(retos);

      const datos = [...datosTareas, ...datosRetos]
        .sort((a, b) => b.fecha.localeCompare(a.fecha));

      const total = datos.reduce((acc, x) => acc + (x.puntos || 0), 0);

      setTotal(total);
      renderLista(datos);

      if (!datos.length) $vacio().style.display = 'block';

    } catch (e) {
      console.error("Error cargando histórico:", e);
    } finally {
      $cargando().style.display = 'none';
    }
  }


  // ====================== EVENTOS ======================
  window.addEventListener("DOMContentLoaded", refrescar);

  window.addEventListener("homeChanged", () => {
    _cache.tareas = _cache.tareas || null;
    refrescar();
  });

  window.addEventListener("profileChanged", async () => {
    _cache.tareas = null;
    await refrescar();
  });

  document.addEventListener("change", (e) => {
    if (e.target?.id === "selectorPeriodo") refrescar();
  });

})();


// =================== BOTÓN ATRÁS ===================
document.addEventListener("DOMContentLoaded", () => {
  const atras = document.querySelector(".atras");
  if (atras) atras.href = "rankingprincipal.html";
});