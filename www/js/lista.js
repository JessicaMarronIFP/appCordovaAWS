// js/lista.js
(() => {
  'use strict';

  // -------- Helpers globales (aportados por comunes.js si existen) --------
  function ensureGql() {
    if (typeof window.gql === 'function') return;

    const fromAmp = () => (window.__AMP__?.API && typeof window.__AMP__.API.graphql === 'function') ? window.__AMP__.API : null;
    const fromGlobal = () => {
      const A = window.aws_amplify?.default || window.aws_amplify || window.Amplify || {};
      return A.API || A?.Amplify?.API || null;
    };

    const api = fromAmp() || fromGlobal();
    if (api) {
      window.gql = async (query, variables) => {
        const res = await api.graphql({ query, variables, authMode: 'AMAZON_COGNITO_USER_POOLS' });
        return res?.data || res;
      };
      return;
    }

    let tries = 0;
    const iv = setInterval(() => {
      const apiRt = fromAmp() || fromGlobal();
      if (apiRt) {
        clearInterval(iv);
        window.gql = async (query, variables) => {
          const res = await apiRt.graphql({ query, variables, authMode: 'AMAZON_COGNITO_USER_POOLS' });
          return res?.data || res;
        };
      } else if (++tries > 80) {
        clearInterval(iv);
        console.error('No se pudo inicializar window.gql');
      }
    }, 50);
  }
  ensureGql();

  const $ = (id) => document.getElementById(id);
  const esc = (s) => (s || '').replace(/[&<>]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));

  function params() {
    const p = new URLSearchParams(location.search);
    return { id: p.get('id') || null, vis: (p.get('vis') || 'PUBLICA').toUpperCase() };
  }

  function fmtDate(iso) {
    if (!iso) return '—';
    try {
      const d = new Date(iso);
      return d.toLocaleString([], { year: 'numeric', month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' });
    } catch { return iso; }
  }

  async function getAuthSub() {
    try {
      const s = await window.__AMP__?.Auth?.currentSession();
      return s.getIdToken().payload.sub;
    } catch { return null; }
  }

  // -------- GraphQL --------
  const Q_GET_PUB = `query($id:ID!){
    getListaPublica(id:$id){ id nombre descripcion ownerId createdAt updatedAt }
  }`;
  const Q_GET_PRI = `query($id:ID!){
    getListaPrivada(id:$id){ id nombre descripcion ownerId createdAt updatedAt }
  }`;

  // Variantes por si tu esquema de items usa distintas conexiones
  const Q_ITEMS_PUB_1 = `query($listaId:ID!){ itemsListaPublicaByLista(listaId:$listaId){ items{ id texto hecho createdAt } } }`;
  const Q_ITEMS_PUB_2 = `query($listaPublicaId:ID!){ itemsByListaPublica(listaPublicaId:$listaPublicaId){ items{ id texto hecho createdAt } } }`;
  const Q_ITEMS_PRI_1 = `query($listaId:ID!){ itemsListaPrivadaByLista(listaId:$listaId){ items{ id texto hecho createdAt } } }`;
  const Q_ITEMS_PRI_2 = `query($listaPrivadaId:ID!){ itemsByListaPrivada(listaPrivadaId:$listaPrivadaId){ items{ id texto hecho createdAt } } }`;

  // -------- Carga de metadatos --------
  async function cargarCabecera(id, vis) {
    const q = vis === 'PUBLICA' ? Q_GET_PUB : Q_GET_PRI;
    const key = vis === 'PUBLICA' ? 'getListaPublica' : 'getListaPrivada';

    const res = await window.gql(q, { id });
    const it = res?.[key];
    if (!it) throw new Error('No se encontró la lista');

    $('chip').textContent = vis;
    $('titulo').textContent = it.nombre || 'Lista';
    $('descripcion').textContent = it.descripcion || '—';
    $('f-creacion').textContent = fmtDate(it.createdAt);
    $('f-edicion').textContent = fmtDate(it.updatedAt);

    const sub = await getAuthSub();
    let creador = '—';
    if (it.ownerId) {
      creador = (sub && it.ownerId === sub) ? 'Tú' : (it.ownerId.length > 10 ? it.ownerId.slice(0, 10) + '…' : it.ownerId);
    }
    $('creador').textContent = creador;
  }

  // -------- Carga de elementos --------
  async function cargarItems(id, vis) {
    const mount = $('items');
    const empty = $('items-empty');
    mount.innerHTML = '';
    empty.style.display = 'none';

    const tries = vis === 'PUBLICA'
      ? [() => window.gql(Q_ITEMS_PUB_1, { listaId: id }),
         () => window.gql(Q_ITEMS_PUB_2, { listaPublicaId: id })]
      : [() => window.gql(Q_ITEMS_PRI_1, { listaId: id }),
         () => window.gql(Q_ITEMS_PRI_2, { listaPrivadaId: id })];

    let items = null;
    for (const fn of tries) {
      try {
        const r = await fn();
        const rootKey = Object.keys(r || {})[0];
        items = r?.[rootKey]?.items || null;
        if (Array.isArray(items)) break;
      } catch { /* probamos la siguiente convención */ }
    }

    if (!Array.isArray(items) || items.length === 0) {
      empty.style.display = 'block';
      empty.textContent = 'Esta lista aún no tiene elementos o el modelo de ítems no está creado.';
      return;
    }

    mount.innerHTML = items.map(x => `
      <div class="item" data-id="${x.id}">
        <input type="checkbox" ${x.hecho ? 'checked' : ''} disabled>
        <div class="txt">${esc(x.texto)}</div>
      </div>
    `).join('');
  }

  // -------- Init --------
  window.addEventListener('DOMContentLoaded', async () => {
    const { id, vis } = params();
    if (!id) { alert('Falta id de lista'); history.back(); return; }

    $('btnVolver')?.addEventListener('click', () => history.back());
    $('btnEditar')?.addEventListener('click', () => {
      location.href = `crearlista.html?id=${encodeURIComponent(id)}&vis=${encodeURIComponent(vis)}`;
    });

    try {
      await cargarCabecera(id, vis);
      await cargarItems(id, vis);
    } catch (e) {
      console.error(e);
      alert(e?.message || 'No se pudo cargar la lista.');
      history.back();
    }
  });
})();
