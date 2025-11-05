/* =========================================================
   Crear Junior colgando del usuario actual
   - Usamos API/Auth expuestos por comunes.js (window.__AMP__)
   - Evitamos re-configurar Amplify para no duplicar
   ========================================================= */

// Atajos a elementos del DOM
const $ = (sel) => document.querySelector(sel);
const msgEl = $('#juniorMsg');
const say = (html, cls='') => { if (msgEl) { msgEl.className = 'center ' + cls; msgEl.innerHTML = html; } };
const clearSay = () => { if (msgEl) { msgEl.textContent = ''; msgEl.className = 'center'; } };

document.addEventListener('DOMContentLoaded', () => {
  // Referencias UI
  const form = $('#formJunior');
  const nameEl = $('#juniorNombre');
  const avatarEl = $('#juniorAvatar');
  const addHomeEl = $('#chkAddHome');
  const btnCrear = $('#btnCrearJunior');
  const btnLimpiar = $('#btnLimpiar');
  const btnLogout = $('#btnLogout');

  const { API, Auth } = window.__AMP__ || {};
  if (!API || !Auth) {
    console.warn('API/Auth no disponibles. ¿Se cargó comunes.js antes?');
  }

  // Mutaciones GraphQL (mismas que usabas)
  const CREATE_JUNIOR = /* GraphQL */ `
    mutation CreateJunior($input: CreateJuniorInput!) {
      createJunior(input: $input) { id nombre avatarUrl ownerId }
    }
  `;
  const CREATE_JUNIOR_HOGAR = /* GraphQL */ `
    mutation CreateJuniorHogar($input: CreateJuniorHogarInput!) {
      createJuniorHogar(input: $input) { id juniorId hogarId rol }
    }
  `;

  // Submit del formulario
  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearSay();
    if (btnCrear) btnCrear.disabled = true;

    try {
      // dueñ@ actual del subperfil
      const user = await Auth.currentAuthenticatedUser();
      const ownerId = user?.attributes?.sub;
      if (!ownerId) throw new Error('No se pudo obtener tu ID (sub).');

      const nombre = nameEl?.value?.trim();
      if (!nombre) { say('Introduce un nombre.', 'err'); if (btnCrear) btnCrear.disabled = false; return; }

      const avatarUrl = avatarEl?.value?.trim() || null;

      // 1) Crear junior
      const r1 = await API.graphql({
        query: CREATE_JUNIOR,
        variables: { input: { ownerId, nombre, avatarUrl } },
        authMode: "AMAZON_COGNITO_USER_POOLS"
      });
      const junior = r1?.data?.createJunior;
      if (!junior?.id) throw new Error('No se pudo crear el junior.');

      // 2) (opcional) añadir al hogar actual como JUNIOR
      const home = (window.getCurrentHome?.() || window.currentHome?.());
      if (addHomeEl?.checked && home?.id) {
        try {
          await API.graphql({
            query: CREATE_JUNIOR_HOGAR,
            variables: { input: { ownerId, juniorId: junior.id, hogarId: home.id, rol: "JUNIOR" } },
            authMode: "AMAZON_COGNITO_USER_POOLS"
          });
        } catch (e) {
          console.warn('No se pudo añadir al hogar:', e);
          say('Junior creado, pero no se pudo añadir al hogar actual.', 'err');
        }
      }

      // refrescar topbar si procede
      try { localStorage.setItem("topbarNeedsRefresh", "1"); } catch {}
      if (window.refreshTopbar) window.refreshTopbar();

      say('✅ Junior creado correctamente.', 'ok');

      // limpiar formulario
      if (form) form.reset();
    } catch (err) {
      console.error(err);
      say('Error creando el junior: ' + (err?.errors?.[0]?.message || err.message), 'err');
    } finally {
      if (btnCrear) btnCrear.disabled = false;
    }
  });

  // Botón limpiar
  btnLimpiar?.addEventListener('click', () => { form?.reset(); clearSay(); });

  // Cerrar sesión para registrarse con cuenta nueva
  btnLogout?.addEventListener('click', async () => {
    const ok = confirm('Vas a cerrar sesión para crear una cuenta nueva.\n\n¿Continuar?');
    if (!ok) return;
    try { await Auth?.signOut?.(); } catch (e) { console.warn('signOut:', e); }
    window.location.replace('login.html');
  });
});
