// js/listas.js
(() => {
  'use strict';

  // =============== Dependencias de Amplify (inyectadas por comunes.js) ===============
  function ensureGql() {
    if (typeof window.gql === 'function') return;

    const fromAmp = () => {
      const { API } = window.__AMP__ || {};
      return API && typeof API.graphql === 'function' ? API : null;
    };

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

    // Retry si aún no está lista la API (carga asíncrona)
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

  // =============== Utilidades locales ===============
  const $      = (id) => document.getElementById(id);
  const $list  = () => $('container');
  const esc    = (s) => (s || '').replace(/[&<>]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));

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
      const { Auth } = window.__AMP__ || {};
      const s = await Auth.currentSession();
      return s.getIdToken().payload.sub;
    } catch { return null; }
  }

  // =============== GraphQL ===============
  const Q_LIST_PUB  = `query($hogarId:ID!, $limit:Int){ listasPublicasByHogar(hogarId:$hogarId, limit:$limit){ items{ id nombre descripcion updatedAt } } }`;
  const Q_LIST_PRI  = `query($hogarId:ID!, $limit:Int){ listasPrivadasByHogar(hogarId:$hogarId, limit:$limit){ items{ id nombre descripcion updatedAt } } }`;
  const M_CREATE_PUB= `mutation($input:CreateListaPublicaInput!){ createListaPublica(input:$input){ id } }`;
  const M_CREATE_PRI= `mutation($input:CreateListaPrivadaInput!){ createListaPrivada(input:$input){ id } }`;
  const M_UPDATE_PUB= `mutation($input:UpdateListaPublicaInput!){ updateListaPublica(input:$input){ id } }`;
  const M_UPDATE_PRI= `mutation($input:UpdateListaPrivadaInput!){ updateListaPrivada(input:$input){ id } }`;
  const M_DELETE_PUB= `mutation($input:DeleteListaPublicaInput!){ deleteListaPublica(input:$input){ id } }`;
  const M_DELETE_PRI= `mutation($input:DeleteListaPrivadaInput!){ deleteListaPrivada(input:$input){ id } }`;

  // =============== Estado ===============
  /** @type {Array<{id:string, nombre:string, descripcion?:string, updatedAt?:string, __vis__:'PUBLICA'|'PRIVADA'}>} */
  let LISTAS = [];

  // =============== UI (iconos + render) ===============
  const ICON_EDIT   = '<svg class="icon" viewBox="0 0 24 24" fill="none"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25Z" stroke="currentColor" stroke-width="1.5"/><path d="M14.06 6.19l3.75 3.75" stroke="currentColor" stroke-width="1.5"/></svg>';
  const ICON_LOCK   = '<svg class="icon" viewBox="0 0 24 24" fill="none"><rect x="3.5" y="10.5" width="17" height="10" rx="2" stroke="currentColor" stroke-width="1.5"/><path d="M7 10V7a5 5 0 1 1 10 0v3" stroke="currentColor" stroke-width="1.5"/></svg>';
  const ICON_UNLOCK = '<svg class="icon" viewBox="0 0 24 24" fill="none"><rect x="3.5" y="10.5" width="17" height="10" rx="2" stroke="currentColor" stroke-width="1.5"/><path d="M8 10V8a4 4 0 1 1 8 0" stroke="currentColor" stroke-width="1.5"/></svg>';
  const ICON_TRASH  = '<svg class="icon" viewBox="0 0 24 24" fill="none"><path d="M4 7h16M9 7v-.5A1.5 1.5 0 0 1 10.5 5h3A1.5 1.5 0 0 1 15 6.5V7m2 0v12a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V7" stroke="currentColor" stroke-width="1.5"/></svg>';

  function card(x) {
    const lockIcon = x.__vis__ === 'PUBLICA' ? ICON_LOCK : ICON_UNLOCK;
    return `
      <article class="card" data-id="${x.id}" data-vis="${x.__vis__}">
        <div class="meta">
          <h4 class="title" title="${esc(x.nombre)}">${esc(x.nombre)}</h4>
          <span class="chip">${x.__vis__}</span>
          <p class="sub"></p>
        </div>
        <div class="actions">
          <button class="iconbtn" title="Editar" data-action="edit">${ICON_EDIT}</button>
          <button class="iconbtn" title="${x.__vis__==='PUBLICA' ? 'Hacer privada' : 'Hacer pública'}" data-action="toggle">${lockIcon}</button>
          <button class="iconbtn danger" title="Eliminar" data-action="del">${ICON_TRASH}</button>
        </div>
      </article>
    `;
  }

  function render() {
    const term   = ($('q')?.value || '').trim().toLowerCase();
    const visSel = $('visFilter');
    let vis      = visSel?.value || 'ALL';

    // JUNIOR → solo públicas (y ocultar PRIVADA en el select)
    if (isJuniorProfile()) {
      vis = 'PUBLICA';
      if (visSel) {
        visSel.value = 'PUBLICA';
        Array.from(visSel.options).forEach(o => { if (o.value === 'PRIVADA') o.hidden = true; });
      }
    }

    const items = LISTAS
      .filter(x => !term || (x.nombre || '').toLowerCase().includes(term))
      .filter(x => vis === 'ALL' ? true : x.__vis__ === vis)
      .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));

    if (!items.length) {
      $list().innerHTML = `<div class="card" style="justify-content:center"><span style="font-size:13px;color:#6B7A8A">No hay listas.</span></div>`;
      return;
    }

    $list().innerHTML = items.map(card).join('');

    // Enlaces y acciones de tarjeta
    $list().querySelectorAll('.card').forEach(el => {
      el.addEventListener('click', (e) => {
        if (e.target.closest('.iconbtn')) return; // evitar conflicto con botones
        const id = el.dataset.id; const v = el.dataset.vis;
        location.href = `lista.html?id=${encodeURIComponent(id)}&vis=${encodeURIComponent(v)}`;
      });

      const id = el.dataset.id; const v = el.dataset.vis;
      el.querySelector('[data-action="edit"]')?.addEventListener('click', () => {
        location.href = `crearlista.html?id=${encodeURIComponent(id)}&vis=${encodeURIComponent(v)}`;
      });
      el.querySelector('[data-action="toggle"]')?.addEventListener('click', async () => {
        if (isJuniorProfile()) return alert('Este perfil no puede cambiar la privacidad.');
        await togglePriv(id, v);
      });
      el.querySelector('[data-action="del"]')?.addEventListener('click', async () => {
        if (isJuniorProfile() && v === 'PRIVADA') return alert('Este perfil no puede eliminar listas privadas.');
        await eliminar(id, v);
      });
    });
  }

  // =============== Data fetching / acciones ===============
  async function cargar() {
    const home = getHome();
    if (!home?.id) { $list().innerHTML = ''; return; }

    try {
      if (isJuniorProfile()) {
        const pub = await window.gql(Q_LIST_PUB, { hogarId: home.id, limit: 500 });
        const pubItems = (pub?.listasPublicasByHogar?.items || []).map(x => ({ ...x, __vis__: 'PUBLICA' }));
        LISTAS = pubItems;
      } else {
        const [pub, pri] = await Promise.all([
          window.gql(Q_LIST_PUB, { hogarId: home.id, limit: 500 }),
          window.gql(Q_LIST_PRI, { hogarId: home.id, limit: 500 }),
        ]);
        const pubItems = (pub?.listasPublicasByHogar?.items || []).map(x => ({ ...x, __vis__: 'PUBLICA' }));
        const priItems = (pri?.listasPrivadasByHogar?.items || []).map(x => ({ ...x, __vis__: 'PRIVADA' }));
        LISTAS = [...pubItems, ...priItems];
      }
    } catch (e) {
      console.error(e);
      alert('No se pudieron cargar las listas.');
      LISTAS = [];
    }

    render();
  }

  async function togglePriv(id, current) {
    try {
      const it = LISTAS.find(x => x.id === id && x.__vis__ === current);
      if (!it) return;
      const home = getHome(); if (!home?.id) return;

      const base = { hogarId: home.id, nombre: it.nombre, descripcion: it.descripcion || null };

      if (current === 'PUBLICA') {
        const sub = await getAuthSub();
        await window.gql(M_CREATE_PRI, { input: { ...base, ownerId: sub } });
        await window.gql(M_DELETE_PUB, { input: { id } });
      } else {
        await window.gql(M_CREATE_PUB, { input: base });
        await window.gql(M_DELETE_PRI, { input: { id } });
      }
      await cargar();
    } catch (e) {
      console.error(e);
      alert(e?.errors?.[0]?.message || e?.message || 'No se pudo cambiar la privacidad.');
    }
  }

  async function eliminar(id, vis) {
    if (!confirm('¿Eliminar esta lista?')) return;
    try {
      if (vis === 'PUBLICA') await window.gql(M_DELETE_PUB, { input: { id } });
      else                    await window.gql(M_DELETE_PRI, { input: { id } });
      await cargar();
    } catch (e) {
      console.error(e);
      alert(e?.errors?.[0]?.message || e?.message || 'No se pudo eliminar.');
    }
  }

  // =============== Init ===============
  window.addEventListener('DOMContentLoaded', async () => {
    $('btnCrear')?.addEventListener('click', () => location.href = 'crearlista.html');
    $('q')?.addEventListener('input', render);
    $('visFilter')?.addEventListener('change', render);

    await cargar();

    // reaccionar a cambios de hogar y de perfil
    window.addEventListener('homeChanged', cargar);
    window.addEventListener('profileChanged', cargar);
  });
})();
