// ============================================================
// 🌐 ARCHIVO GLOBAL: comun.js
// ------------------------------------------------------------
// Contiene:
//  - Funciones comunes para toda la app
//  - Lectura del hogar actual (localStorage)
//  - Píldora "Hogar: X"
//  - Píldora "Usuario: X"
//  - Gestión de eventos cuando cambia de perfil
//  - Helpers globales: params, fmtDate, getAuthSub, gql
// ============================================================


// ============================================================
// 0️⃣ Inicializar window.gql (wrapper de API.graphql de Amplify)
// ============================================================
(function ensureGql(){
  const A = window.aws_amplify?.default || window.aws_amplify || window.Amplify || {};
  const API = A.API || A?.Amplify?.API;

  // Si todavía no está listo API.graphql, reintenta varias veces
  if (!API?.graphql) {
    let tries = 0;
    const iv = setInterval(() => {
      const A2  = window.aws_amplify?.default || window.aws_amplify || window.Amplify || {};
      const API2 = A2.API || A2?.Amplify?.API;

      if (API2?.graphql) {
        clearInterval(iv);
        if (!window.gql) {
          window.gql = async (query, variables) => {
            const res = await API2.graphql({
              query,
              variables,
              authMode: 'AMAZON_COGNITO_USER_POOLS'
            });
            return res?.data || res;
          };
        }
      } else if (++tries > 60) {
        clearInterval(iv);
        console.error("No se pudo inicializar window.gql");
      }
    }, 50);
    return;
  }

  // Si API.graphql ya está listo
  if (!window.gql) {
    window.gql = async (query, variables) => {
      const res = await API.graphql({
        query,
        variables,
        authMode: 'AMAZON_COGNITO_USER_POOLS'
      });
      return res?.data || res;
    };
  }
})();


// ============================================================
// 1️⃣ Obtener hogar actual desde localStorage
// ============================================================
if (typeof window.currentHome !== "function") {
  window.currentHome = function () {
    try {
      const data = localStorage.getItem("currentHome");
      return data ? JSON.parse(data) : null;
    } catch {
      return null;
    }
  };
}


// ============================================================
// 2️⃣ WaitForHome → Esperar a que el topbar cargue el hogar
// ============================================================
async function waitForHome(timeoutMs = 6000) {
  const start = Date.now();

  return new Promise((resolve, reject) => {
    (function check() {
      const home = window.currentHome?.();
      if (home?.id) return resolve(home);

      if (Date.now() - start > timeoutMs) {
        return reject(new Error("Selecciona un hogar en la barra superior."));
      }

      setTimeout(check, 100);
    })();
  });
}


// ============================================================
// 3️⃣ Toast — Mensaje flotante de notificación rápida
// ============================================================
function toast(msg) {
  const el = document.getElementById("toast");
  if (!el) return;

  el.textContent = msg;
  el.style.display = "block";

  clearTimeout(el._t);
  el._t = setTimeout(() => (el.style.display = "none"), 1600);
}


// ============================================================
// 4️⃣ PÍLDORA DE HOGAR (Hogar: X)
// ============================================================
async function initHomePill() {
  const pill = document.getElementById("homePill");
  if (!pill) return;

  try {
    const home = await waitForHome(); // espera a que el topbar cargue datos
    pill.textContent = `Hogar: ${home.nombre ?? home.id}`;
  }
  catch (err) {
    pill.textContent = "Hogar: —";
  }
}


// ============================================================
// 5️⃣ PÍLDORA DE USUARIO (Usuario: X)
// ============================================================
async function initUserPill() {
  const pill = document.getElementById("userPill");
  if (!pill) return;

  try {
    const perfil = window.getCurrentProfile?.();
    pill.textContent = perfil?.nombre
      ? `Usuario: ${perfil.nombre}`
      : "Usuario: —";
  }
  catch {
    pill.textContent = "Usuario: —";
  }
}


// ============================================================
// 6️⃣ Inicialización automática en cada pantalla
// ============================================================
window.addEventListener("DOMContentLoaded", () => {
  initHomePill();
  initUserPill();
});


// ============================================================
// 7️⃣ REFRESCO de UserPill al cambiar de perfil
// ============================================================
window.addEventListener("profileChanged", () => {
  window.dispatchEvent(new Event("userProfileUpdated"));
});

window.addEventListener("userProfileUpdated", () => {
  initUserPill();
});


// ============================================================
// 8️⃣ Helpers globales: params, fmtDate, getAuthSub
// ============================================================
function params(){
  const p = new URLSearchParams(location.search);
  return { id: p.get('id') || null, vis: p.get('vis') || 'PUBLICA' };
}

function fmtDate(iso){
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    return d.toLocaleString([], {
      year:'numeric',
      month:'short',
      day:'2-digit',
      hour:'2-digit',
      minute:'2-digit'
    });
  } catch { return iso; }
}

async function getAuthSub(){
  try{
    const A = window.aws_amplify?.default || window.aws_amplify || window.Amplify || {};
    const Auth = A.Auth || A?.Amplify?.Auth;
    const s = await Auth.currentSession();
    return s.getIdToken().payload.sub;
  }catch{
    return null;
  }
}
// ============================================================
// 99️⃣ Función global GraphQL (Amplify)
// ============================================================
(function(){
  const A = window.aws_amplify?.default || window.aws_amplify;
  const API = A?.API || (A?.Amplify && A.Amplify.API);

  if (!API) {
    console.error("Amplify API no disponible");
    return;
  }

  window.gql = async function(query, variables = {}) {
    try {
      const r = await API.graphql({
        query,
        variables
      });
      return r.data;
    } catch (e) {
      console.error("Error GraphQL:", e);
      return null;
    }
  };
})();

// ============================================================
// 10 Función para el reto curioso
// ============================================================

// Registro de visitas para logros
function markVisited(key) {
  try {
    localStorage.setItem("visited:" + key, "1");
  } catch (e) {
    console.warn("No se pudo guardar visited:" + key, e);
  }
}

function markVisitedByPage() {
  const page = (location.pathname.split("/").pop() || "").toLowerCase();

  if (page === "inicio.html") {
    markVisited("inicio");
  } else if (page === "tareas.html") {
    markVisited("tareas");
  } else if (page === "rankingprincipal.html") {
    markVisited("ranking");
  } else if (page === "recompensas.html") {
    markVisited("recompensas");
  }
}

// Se ejecuta en todas las pantallas que carguen comun.js
window.addEventListener("DOMContentLoaded", () => {
  markVisitedByPage();
});
