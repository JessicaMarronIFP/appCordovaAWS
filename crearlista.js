/* ============================================================================
   crearlista.js
   ----------------------------------------------------------------------------
   Lógica de creación y edición de Listas en HomeTaskManager.

   Gestión incluida:
     • Añadir / eliminar ítems dinámicamente
     • Cargar lista existente (modo edición)
     • Crear o actualizar lista pública / privada
     • Bloqueos automáticos para perfiles JUNIOR
     • Lectura de hogar activo (topbar)
     • Validación y envío a AWS AppSync (GraphQL)
   ============================================================================ */

(() => {

  /* ---------------------------------------------------------
     Acceso rápido al DOM
  --------------------------------------------------------- */
  const $ = id => document.getElementById(id);

  /* ---------------------------------------------------------
     Alias a window.gql (GraphQL de Amplify)
     IMPORTANTE: esto arregla el "gql is not defined"
  --------------------------------------------------------- */
  const gql = (...args) => window.gql(...args);

  // Lista de ítems (se renderiza dinámicamente)
  let itemsLista = [];

  /* ---------------------------------------------------------
     GraphQL Queries / Mutations necesarias
  --------------------------------------------------------- */
  const Q_GET_PUB = `query($id:ID!){
    getListaPublica(id:$id){ id nombre descripcion items }
  }`;

  const Q_GET_PRI = `query($id:ID!){
    getListaPrivada(id:$id){ id nombre descripcion items }
  }`;

  const M_CREATE_PUB = `mutation($input:CreateListaPublicaInput!){
    createListaPublica(input:$input){ id }
  }`;

  const M_CREATE_PRI = `mutation($input:CreateListaPrivadaInput!){
    createListaPrivada(input:$input){ id }
  }`;

  const M_UPDATE_PUB = `mutation($input:UpdateListaPublicaInput!){
    updateListaPublica(input:$input){ id }
  }`;

  const M_UPDATE_PRI = `mutation($input:UpdateListaPrivadaInput!){
    updateListaPrivada(input:$input){ id }
  }`;

  /* ---------------------------------------------------------
     Helpers globales (perfil + hogar)
  --------------------------------------------------------- */
  const getHome = () => {
    try { return JSON.parse(localStorage.getItem("currentHome")); }
    catch { return null; }
  };

  const isJunior = () => {
    try {
      const raw = localStorage.getItem("currentProfile");
      const p = raw ? JSON.parse(raw) : null;
      return p?.type === "JUNIOR";
    } catch { return false; }
  };

  /* ---------------------------------------------------------
     Renders de ítems dinámicos
  --------------------------------------------------------- */
  function escapeHtml(str) {
    return (str || "").replace(/[&<>"]/g, c => (
      { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]
    ));
  }

  function renderItems() {
    const ul = $("lista-items");
    ul.innerHTML = "";

    if (!itemsLista.length) {
      const li = document.createElement("li");
      li.className = "items-empty";
      li.textContent = "No hay elementos aún.";
      ul.appendChild(li);
      return;
    }

    itemsLista.forEach((txt, idx) => {
      const li = document.createElement("li");
      li.className = "item-row";
      li.innerHTML = `
        <span class="item-text">${escapeHtml(txt)}</span>
        <button type="button" class="item-del" data-idx="${idx}">✕</button>
      `;
      ul.appendChild(li);
    });
  }

  /* ---------------------------------------------------------
     Parámetros URL (modo editar)
  --------------------------------------------------------- */
  function getParams() {
    const p = new URLSearchParams(location.search);
    return {
      id:  p.get("id"),
      vis: p.get("vis"),
    };
  }

  /* ---------------------------------------------------------
     Cargar datos si se está editando
  --------------------------------------------------------- */
  async function cargarEdicion() {
    const { id, vis } = getParams();
    if (!id || !vis) return;     // modo "crear", no editar

    // Cambiar el título de la página si existe un <header><h1>
    const titleEl = document.querySelector("header h1");
    if (titleEl) titleEl.textContent = "Editar lista";

    // Guardar info en campos ocultos (si existen)
    if ($("id"))  $("id").value  = id;
    if ($("vis")) $("vis").value = vis;
    if ($("priv")) $("priv").value = vis;

    try {
      const query = vis === "PUBLICA" ? Q_GET_PUB : Q_GET_PRI;
      const key   = vis === "PUBLICA" ? "getListaPublica" : "getListaPrivada";
      const res   = await gql(query, { id });

      const data = res?.[key];
      if (!data) return;

      $("nombre").value      = data.nombre || "";
      $("descripcion").value = data.descripcion || "";

      itemsLista = Array.isArray(data.items) ? [...data.items] : [];
      renderItems();

    } catch (err) {
      console.error(err);
      alert("No se pudo cargar la lista.");
    }
  }

  /* ---------------------------------------------------------
     Guardar lista (crear o actualizar)
  --------------------------------------------------------- */
  async function onSubmit(ev) {
    ev.preventDefault();

    const home = getHome();
    if (!home?.id) return alert("Selecciona un hogar en la barra superior.");

    const { id, vis: visURL } = getParams();
    let vis = visURL || $("priv").value;

    // Junior NO puede crear listas privadas
    if (isJunior()) vis = "PUBLICA";

    const nombre = $("nombre").value.trim();
    const descripcion = $("descripcion").value.trim() || null;
    if (!nombre) return alert("El nombre es obligatorio.");

    const base = {
      hogarId: home.id,
      nombre,
      descripcion,
      items: itemsLista,
    };

    try {
      if (!id) {
        // ----- Crear -----
        if (vis === "PUBLICA") {
          await gql(M_CREATE_PUB, { input: base });
        } else {
          const sub = await getAuthSub();
          await gql(M_CREATE_PRI, { input: { ...base, ownerId: sub } });
        }
      } else {
        // ----- Actualizar -----
        const upd = { id, nombre, descripcion, items: itemsLista };

        if (vis === "PUBLICA") {
          await gql(M_UPDATE_PUB, { input: upd });
        } else {
          await gql(M_UPDATE_PRI, { input: upd });
        }
      }

      location.href = "listas.html";

    } catch (err) {
      console.error("Error guardando lista:", err);
      alert("No se pudo guardar la lista.");
    }
  }

  /* ---------------------------------------------------------
     Inicialización de la pantalla
  --------------------------------------------------------- */
  document.addEventListener("DOMContentLoaded", async () => {

    // Bloqueo por perfil JUNIOR
    if (isJunior()) {
      const priv = $("priv");
      if (priv) {
        priv.value = "PUBLICA";
        [...priv.options].forEach(o => {
          if (o.value === "PRIVADA") o.hidden = true;
        });
      }
    }

    // Lista vacía inicial
    renderItems();

    // Añadir ítems
    $("btn-add-item").addEventListener("click", () => {
      const txt = $("nuevo-item").value.trim();
      if (!txt) return;

      itemsLista.push(txt);
      $("nuevo-item").value = "";
      renderItems();
    });

    $("nuevo-item").addEventListener("keydown", ev => {
      if (ev.key === "Enter") {
        ev.preventDefault();
        $("btn-add-item").click();
      }
    });

    // Eliminar ítems
    $("lista-items").addEventListener("click", ev => {
      const btn = ev.target.closest(".item-del");
      if (!btn) return;

      const i = Number(btn.dataset.idx);
      itemsLista.splice(i, 1);
      renderItems();
    });

    // Cargar modo edición si corresponde
    await cargarEdicion();

    // Guardar
    $("f").addEventListener("submit", onSubmit);
  });

})();