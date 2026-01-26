(function () {

  const gql = window.gql || (() => { throw new Error("Falta window.gql"); });

  const Q_GET_PUB = `
    query($id:ID!){
      getListaPublica(id:$id){
        id nombre descripcion ownerId createdAt updatedAt items
      }
    }`;

  const Q_GET_PRI = `
    query($id:ID!){
      getListaPrivada(id:$id){
        id nombre descripcion ownerId createdAt updatedAt items
      }
    }`;

  const $ = id => document.getElementById(id);

  function escapeHtml(str){
    return (str || '').replace(/[&<>"]/g, c =>
      ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])
    );
  }

  function renderItems(items){
    const mount = $('items');
    const empty = $('items-empty');

    mount.innerHTML = '';
    empty.style.display = 'none';

    if (!Array.isArray(items) || !items.length){
      empty.style.display = 'block';
      return;
    }

    mount.innerHTML = items.map(txt => `
      <div class="item">
        <input type="checkbox" disabled>
        <div class="txt">${escapeHtml(txt)}</div>
      </div>
    `).join('');
  }

  async function cargar(){

    const { id, vis } = params();
    if (!id) return;

    const q = vis === "PUBLICA" ? Q_GET_PUB : Q_GET_PRI;
    const key = vis === "PUBLICA" ? "getListaPublica" : "getListaPrivada";

    const data = await gql(q, { id });
    const it = data?.[key];
    if (!it) return;

    $('titulo').textContent = it.nombre || "Lista";
    $('descripcion').textContent = it.descripcion || "—";
    $('f-creacion').textContent = fmtDate(it.createdAt);
    $('f-edicion').textContent  = fmtDate(it.updatedAt);
    $('chip').textContent = vis;

    renderItems(it.items || []);

    // Funcionalidad del botón Editar
    const btnEditar = $('btnEditar');
    if (btnEditar) {
      btnEditar.addEventListener("click", () => {
        // Redirige a la página de edición pasando el id y visibilidad
        location.href = `crearlista.html?id=${encodeURIComponent(id)}&vis=${encodeURIComponent(vis)}`;
      });
    }
  }

  window.addEventListener("DOMContentLoaded", cargar);

})();