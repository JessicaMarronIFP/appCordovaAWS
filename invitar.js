

  (async function () {
    // Montar topbar (inyecta el HTML y la inicializa)
    document.addEventListener('DOMContentLoaded', async () => {
      try {
        const mount = document.getElementById('site-topbar');
        const html = await fetch('topbar.html').then(r => r.text());
        mount.innerHTML = html;
        if (window.initTopbar) window.initTopbar(document);
      } catch (e) {
        console.warn('No se pudo montar la topbar:', e);
      }
    });

   
    const LIST_INVITACIONES = /* GraphQL */ `
      query ListInvitaciones($filter: ModelInvitacionFilterInput, $limit: Int, $nextToken: String) {
        listInvitacions(filter: $filter, limit: $limit, nextToken: $nextToken) {
          items { id email rol token createdAt hogarId }
          nextToken
        }
      }
    `;
    const DELETE_INVITACION = /* GraphQL */ `
      mutation DeleteInvitacion($input: DeleteInvitacionInput!) {
        deleteInvitacion(input: $input) { id }
      }
    `;

    // === Helpers ===
    function randomToken(len = 20) {
      const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
      let t = "";
      for (let i = 0; i < len; i++) t += chars[Math.floor(Math.random() * chars.length)];
      return t;
    }

    // === DOM ===
    const form = document.getElementById("formInvitacion");
    const btn = document.getElementById("btnGenerar");
    const linkBox = document.getElementById("linkBox");
    const linkEl = document.getElementById("inviteLink");
    const inviteContainer = document.getElementById("inviteContainer");

    // === Refrescar lista de invitaciones del hogar activo ===
    async function refreshInvites() {
      try {
        const me = await Auth.currentAuthenticatedUser();
        const ownerId = me.attributes.sub;
        const home = window.getCurrentHome?.();

        if (!home?.id) {
          inviteContainer.innerHTML = "<p>Selecciona un hogar en la barra superior para ver sus invitaciones.</p>";
          return;
        }

        let nextToken = null;
        let items = [];
        do {
          const res = await API.graphql({
            query: LIST_INVITACIONES,
            variables: {
              filter: { ownerId: { eq: ownerId }, hogarId: { eq: home.id } },
              limit: 1000,
              nextToken
            },
            authMode: "AMAZON_COGNITO_USER_POOLS"
          });
          const page = res?.data?.listInvitacions;
          items.push(...(page?.items || []));
          nextToken = page?.nextToken || null;
        } while (nextToken);

        if (!items.length) {
          inviteContainer.innerHTML = "<p>No hay invitaciones activas.</p>";
          return;
        }

        inviteContainer.innerHTML = items.map(i => {
          const link = `${window.location.origin}/aceptar.html?token=${i.token}`;
          return `
            <div class="invite-item" data-id="${i.id}">
              <div><strong>${i.email || '(sin email)'}</strong> — ${i.rol}</div>
              <div class="muted" style="word-break:break-all;">${link}</div>
              <button class="btn-del" data-del="${i.id}">Borrar</button>
            </div>
          `;
        }).join("");

        // Borrar invitación
        inviteContainer.querySelectorAll("[data-del]").forEach(btnDel => {
          btnDel.addEventListener("click", async () => {
            const id = btnDel.getAttribute("data-del");
            try {
              await API.graphql({
                query: DELETE_INVITACION,
                variables: { input: { id } },
                authMode: "AMAZON_COGNITO_USER_POOLS"
              });
              const row = inviteContainer.querySelector(`.invite-item[data-id="${id}"]`);
              if (row) row.remove();
              if (!inviteContainer.children.length) inviteContainer.innerHTML = "<p>No hay invitaciones activas.</p>";
            } catch (e) {
              alert("Error borrando invitación: " + (e?.errors?.[0]?.message || e.message));
            }
          });
        });

      } catch (e) {
        console.warn("Error al listar invitaciones:", e);
        inviteContainer.innerHTML = "<p>Error al cargar invitaciones.</p>";
      }
    }

    // === Crear invitación ===
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      btn.disabled = true;

      const data = new FormData(form);
      const email = data.get("email");
      const rol = data.get("rol");

      const home = window.getCurrentHome?.();
      if (!home) {
        alert("Selecciona un hogar primero desde la barra superior.");
        btn.disabled = false;
        return;
      }

      const token = randomToken();

      try {
        const user = await Auth.currentAuthenticatedUser();
        const ownerId = user.attributes.sub;

        await API.graphql({
          query: CREATE_INVITACION,
          variables: {
            input: { ownerId, hogarId: home.id, rol, email, token }
          },
          authMode: "AMAZON_COGNITO_USER_POOLS"
        });

        const link = `${window.location.origin}/aceptar.html?token=${token}`;
        linkEl.href = link;
        linkEl.textContent = link;
        linkBox.style.display = "block";

        await refreshInvites(); // actualizar lista tras crear

      } catch (err) {
        console.error(err);
        alert("Error creando invitación: " + (err?.errors?.[0]?.message || err.message));
      } finally {
        btn.disabled = false;
      }
    });

    // Cargas/Refrescos
    document.addEventListener("DOMContentLoaded", refreshInvites);
    window.addEventListener("homeChanged", refreshInvites);      // si cambia de hogar en la topbar
    window.addEventListener("pageshow", (ev) => { if (ev.persisted) refreshInvites(); });
  })();
