// js/crearlista.js
(() => {
  'use strict';

  // ---------------- Amplify/graphql helpers (comunes.js ya monta Amplify) ----------------
  function ensureGql() {
    if (typeof window.gql === 'function') return;

    const fromAmp = () => (window.__AMP__?.API && typeof window.__AMP__.API.graphql === 'function') ? window.__AMP__.API : null;
    const fromGlobal = () => {
      const A = window.aws_amplify?.default || window.aws_amplify || window.Amplify || {};
      return A.API || A?.Amplify?.API || null;
    };

    const API = fromAmp() || fromGlobal();
    if (API && typeof API.graphql === 'function') {
      window.gql = async (query, variables) => {
        const res = await API.graphql({ query, variables, authMode: 'AMAZON_COGNITO_USER_POOLS' });
        return res?.data || res;
      };
      return;
    }

    let tries = 0;
    const iv = setInterval(() => {
      const APIrt = fromAmp() || fromGlobal();
      if (APIrt && typeof APIrt.graphql === 'function') {
        clearInterval(iv);
        window.gql = async (query, variables) => {
          const res = await APIrt.graphql({ query, variables, authMode: 'AMAZON_COGNITO_USER_POOLS' });
          return res?.data || res;
        };
      } else if (++tries > 80) {
        clearInterval(iv);
        console.error('No se pudo inicializar window.gql');
      }
    }, 50);
  }
  ensureGql();

  // ---------------- Utils ----------------
  const $ = (id) => document.getElementById(id);

  const getHome = () => {
    if (typeof window.getCurrentHome === 'function') return window.getCurrentHome();
    try { return JSON.parse(localStorage.getItem('currentHome')); } catch { return null; }
  };

  const isJuniorProfile = () => {
    try {
      if (typeof window.getCurrentProfile === 'function') {
        const p = window.getCurrentProfile();
        if (p?.type === 'JUNIOR') return true;
      }
      const raw = localStorage.getItem('currentProfile');
      if (raw) {
        const p = JSON.parse(raw);
        if (p?.type === 'JUNIOR') return true;
      }
    } catch {}
    return false;
  };

  async function getAuthSub() {
    try {
      const s = await window.__AMP__?.Auth?.currentSession();
      return s.getIdToken().payload.sub;
    } catch { return null; }
  }

  function params() {
    const p = new URLSearchParams(location.search);
    return { id: p.get('id') || null, vis: (p.get('vis') || '').toUpperCase() || null };
    // vis puede venir preseleccionado cuando se edita
  }

  // ---------------- GraphQL ----------------
  const Q_GET_PUB   = `query($id:ID!){ getListaPublica(id:$id){ id nombre descripcion } }`;
  const Q_GET_PRI   = `query($id:ID!){ getListaPrivada(id:$id){ id nombre descripcion } }`;

  const M_CREATE_PUB= `mutation($input:CreateListaPublicaInput!){ createListaPublica(input:$input){ id } }`;
  const M_CREATE_PRI= `mutation($input:CreateListaPrivadaInput!){ createListaPrivada(input:$input){ id } }`;

  const M_UPDATE_PUB= `mutation($input:UpdateListaPublicaInput!){ updateListaPublica(input:$input){ id } }`;
  const M_UPDATE_PRI= `mutation($input:UpdateListaPrivadaInput!){ updateListaPrivada(input:$input){ id } }`;

  // ---------------- Carga de edición ----------------
  async function cargarEdicionSiAplica() {
    const { id, vis } = params();
    if (!id || !vis) return; // modo "crear"

    $('title').textContent = 'Editar lista';
    $('id').value = id;
    $('vis').value = vis;
    $('priv').value = vis;

    try {
      const q = vis === 'PUBLICA' ? Q_GET_PUB : Q_GET_PRI;
      const key = vis === 'PUBLICA' ? 'getListaPublica' : 'getListaPrivada';
      const res = await window.gql(q, { id });
      const it = res?.[key];
      if (!it) return;
      $('nombre').value = it.nombre || '';
      $('descripcion').value = it.descripcion || '';
    } catch (e) {
      console.error(e);
      alert(e?.errors?.[0]?.message || e?.message || 'No se pudo cargar la lista.');
    }
  }

  // ---------------- Guardar ----------------
  async function onSubmit(ev) {
    ev.preventDefault();

    const home = getHome();
    if (!home?.id) { alert('Selecciona un hogar.'); return; }

    const { id, vis: visFromUrl } = params();
    let vis = visFromUrl || $('priv').value;
    if (isJuniorProfile()) vis = 'PUBLICA'; // junior no puede crear privadas

    const nombre = $('nombre').value.trim();
    const descripcion = $('descripcion').value.trim() || null;
    if (!nombre) { alert('El nombre es obligatorio.'); return; }

    const base = { hogarId: home.id, nombre, descripcion };

    try {
      if (!id) {
        // crear
        if (vis === 'PUBLICA') {
          await window.gql(M_CREATE_PUB, { input: base });
        } else {
          const sub = await getAuthSub();
          await window.gql(M_CREATE_PRI, { input: { ...base, ownerId: sub } });
        }
      } else {
        // actualizar
        const upd = { id, nombre, descripcion };
        if (vis === 'PUBLICA') await window.gql(M_UPDATE_PUB, { input: upd });
        else                   await window.gql(M_UPDATE_PRI, { input: upd });
      }
      location.href = 'listas.html';
    } catch (e) {
      console.error(e);
      alert(e?.errors?.[0]?.message || e?.message || 'No se pudo guardar la lista.');
    }
  }

  // ---------------- Init ----------------
  window.addEventListener('DOMContentLoaded', async () => {
    // Si el perfil es junior, bloquear opción "Privada"
    if (isJuniorProfile()) {
      const sel = $('priv');
      if (sel) {
        sel.value = 'PUBLICA';
        Array.from(sel.options).forEach(o => { if (o.value === 'PRIVADA') o.hidden = true; });
      }
    }

    await cargarEdicionSiAplica();
    $('f')?.addEventListener('submit', onSubmit);

    // Si cambian el perfil desde la topbar, reflejarlo
    window.addEventListener('profileChanged', () => {
      if (isJuniorProfile()) {
        const sel = $('priv');
        if (sel) {
          sel.value = 'PUBLICA';
          Array.from(sel.options).forEach(o => { if (o.value === 'PRIVADA') o.hidden = true; });
        }
      }
    });
  });
})();
