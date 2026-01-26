(function () {
  const AVATAR_USER   = "img/Usuario1.png";
  const AVATAR_OWNER  = "img/Mujer2.png";
  const AVATAR_JUNIOR = "img/nino.png";

  // === Amplify Auth (para saber quién soy) ===
  const A = window.aws_amplify?.default || window.aws_amplify;
  const Auth = A?.Auth || (A?.Amplify && A.Amplify.Auth) || window.Auth || null;

  // === QUERIES ===
const QUERY_USUARIOS = /* GraphQL */ `
  query UsuariosDeHogar($hogarId: ID!) {
    usuarioHogarByHogar(hogarId: $hogarId) {
      items {
        id
        rol
        usuarioId
        usuario { 
          id 
          nombre
          avatarUrl   # ⬅️ NUEVO
        }
      }
    }
  }
`;


  const QUERY_JUNIORS = /* GraphQL */ `
    query JuniorsDeHogar($hogarId: ID!) {
      juniorHogarByHogar(hogarId: $hogarId) {
        items {
          id
          rol
          junior { id nombre avatarUrl }
        }
      }
    }
  `;

  const JUNIOR_HOGAR_BY_JUNIOR = /* GraphQL */ `
    query JuniorHogarByJunior($juniorId: ID!, $limit: Int, $nextToken: String) {
      juniorHogarByJunior(juniorId: $juniorId, limit: $limit, nextToken: $nextToken) {
        items { id hogarId }
        nextToken
      }
    }
  `;

  // Para contar admins en un hogar
  const USUARIO_HOGAR_BY_HOGAR = /* GraphQL */ `
    query UsuarioHogarByHogar($hogarId: ID!, $limit: Int, $nextToken: String) {
      usuarioHogarByHogar(hogarId: $hogarId, limit: $limit, nextToken: $nextToken) {
        items {
          id
          usuarioId
          rol
        }
        nextToken
      }
    }
  `;

  // === MUTACIONES ===
  const DELETE_USUARIO_HOGAR = /* GraphQL */ `
    mutation DeleteUsuarioHogar($input: DeleteUsuarioHogarInput!) {
      deleteUsuarioHogar(input: $input) { id }
    }
  `;

  const DELETE_JUNIOR_HOGAR = /* GraphQL */ `
    mutation DeleteJuniorHogar($input: DeleteJuniorHogarInput!) {
      deleteJuniorHogar(input: $input) { id }
    }
  `;

  const DELETE_JUNIOR = /* GraphQL */ `
    mutation DeleteJunior($input: DeleteJuniorInput!) {
      deleteJunior(input: $input) { id }
    }
  `;

  const UPDATE_USUARIO_HOGAR = /* GraphQL */ `
    mutation UpdateUsuarioHogar($input: UpdateUsuarioHogarInput!) {
      updateUsuarioHogar(input: $input) { id rol }
    }
  `;

  // === HEADER / ESTADO VACÍO ===

  function setHeader(home) {
    const h1  = document.getElementById("hogarNombre");
    const sub = document.getElementById("hogarRol");
    if (h1) {
      h1.textContent = home?.nombre ? `Miembros — ${home.nombre}` : "Miembros";
    }

    if (!sub) return;
    if (home?.rol === "ADMIN") {
      sub.textContent = "Tu rol en este hogar: ADMIN. Puedes cambiar roles y eliminar miembros.";
    } else if (home?.rol) {
      sub.textContent = `Tu rol en este hogar: ${home.rol}`;
    } else {
      sub.textContent = "—";
    }
  }

  function renderEmpty(show) {
    const el = document.getElementById("emptyState");
    if (!el) return;
    if (show) el.removeAttribute("hidden");
    else el.setAttribute("hidden", "hidden");
  }

  // === UI: pintar un miembro ===

  /**
   * member:
   *  {
   *    id: personaId (usuarioId o juniorId),
   *    relId: id de UsuarioHogar o JuniorHogar,
   *    nombre,
   *    tipo: "USUARIO" | "JUNIOR",
   *    rol,
   *    avatarUrl
   *  }
   */
  function liMember(member, isAdmin) {
  const li = document.createElement("li");
  li.className = "member-item";
  li.dataset.relId = member.relId;
  li.dataset.memberId = member.id;
  li.dataset.tipo = member.tipo;

  const avatar =
    member.avatarUrl ||
    (member.tipo === "JUNIOR"
      ? AVATAR_JUNIOR
      : member.rol === "ADMIN"
      ? AVATAR_OWNER
      : AVATAR_USER);

  // === Bloque superior: avatar + nombre + acciones ===
  const top = document.createElement("div");
  top.className = "member-top";

  const main = document.createElement("div");
  main.className = "member-main";
  main.innerHTML = `
      <img class="member-avatar" src="${avatar}" alt="${member.tipo}">
      <div class="member-content">
        <div class="member-name">${member.nombre}</div>
        <div class="member-meta">${member.tipo} · ${member.rol}</div>
      </div>
    `;
  top.appendChild(main);

  let actions = null;

  if (isAdmin) {
    actions = document.createElement("div");
    actions.className = "member-actions";

    if (member.tipo === "USUARIO") {
      const label = document.createElement("label");
      label.className = "role-label";
      label.textContent = "Rol en este hogar:";

      const select = document.createElement("select");
      select.className = "role-select";

      [
        { value: "ADMIN",   label: "Admin" },
        { value: "MIEMBRO", label: "Miembro" },
        { value: "JUNIOR",  label: "Junior" },
      ].forEach((opt) => {
        const o = document.createElement("option");
        o.value = opt.value;
        o.textContent = opt.label;
        select.appendChild(o);
      });

      if (!member.rol) member.rol = "MIEMBRO";
      select.value = member.rol;

      select.addEventListener("change", async () => {
        const oldRol = member.rol || "MIEMBRO";
        const newRol = select.value;

        // === Evitar que el único ADMIN se quite el rol ===
        try {
          let currentUserId = null;
          if (Auth && Auth.currentAuthenticatedUser) {
            const u = await Auth.currentAuthenticatedUser();
            currentUserId = u?.attributes?.sub || u?.username || null;
          }

          const home =
            typeof window.getCurrentHome === "function"
              ? window.getCurrentHome()
              : null;

          const intentaQuitarseAdmin =
            currentUserId &&
            member.id === currentUserId &&
            oldRol === "ADMIN" &&
            newRol !== "ADMIN" &&
            home?.id;

          if (intentaQuitarseAdmin) {
            const hayOtro = await existeOtroAdmin(home.id, currentUserId);
            if (!hayOtro) {
              alert(
                "No puedes cambiar tu rol porque actualmente eres el único ADMIN de este hogar.\n\n" +
                  "Asigna primero otro ADMIN en la lista de miembros."
              );
              select.value = oldRol;
              return;
            }
          }
        } catch (e) {
          console.warn("No se pudo comprobar admins al cambiar rol:", e);
        }

        // Cambio de rol normal
        select.disabled = true;
        try {
          await changeRoleUsuario(member, newRol);
          const meta = li.querySelector(".member-meta");
          if (meta) meta.textContent = `${member.tipo} · ${newRol}`;
          member.rol = newRol;
        } catch (e) {
          console.error("Error cambiando rol:", e);
          alert("No se pudo cambiar el rol. Revisa la consola.");
          select.value = member.rol;
        } finally {
          select.disabled = false;
        }
      });

      label.appendChild(select);
      actions.appendChild(label);
    } else {
      // Junior: solo texto de rol (sin selector)
      const p = document.createElement("p");
      p.className = "role-label";
      p.textContent = "Rol: JUNIOR";
      actions.appendChild(p);
    }

    const btnDel = document.createElement("button");
    btnDel.type = "button";
    btnDel.className = "btn btn-member-delete";
    btnDel.textContent = "Eliminar del hogar";

    btnDel.addEventListener("click", async () => {
      try {
        const deleted = await deleteMember(member);
        if (!deleted) return;
        li.remove();
        const list = document.getElementById("memberList");
        if (!list || !list.children.length) renderEmpty(true);
      } catch (e) {
        console.error("Error eliminando miembro:", e);
        alert("No se pudo eliminar el miembro. Mira la consola para más detalles.");
      }
    });

    actions.appendChild(btnDel);
    top.appendChild(actions);
  }

  // añadimos el bloque superior
  li.appendChild(top);

  // === Mensaje de junior DEBAJO (a todo ancho) ===
  if (isAdmin && member.tipo === "JUNIOR") {
    const hint = document.createElement("p");
    hint.className = "member-hint";
    hint.textContent =
      "Este usuario Junior existe solo en este hogar. Se eliminará también su perfil.";
    li.appendChild(hint);
  }

  return li;
}


  // === Helpers de rol ===

  async function changeRoleUsuario(member, newRol) {
    await window.gql(UPDATE_USUARIO_HOGAR, {
      input: { id: member.relId, rol: newRol },
    });
  }

  // Comprueba si existe otro ADMIN distinto de usuarioIdActual
  async function existeOtroAdmin(hogarId, usuarioIdActual) {
    let nextToken = null;
    let hayOtro = false;

    do {
      const res = await window.gql(USUARIO_HOGAR_BY_HOGAR, {
        hogarId,
        nextToken,
        limit: 100,
      });
      const data  = res?.usuarioHogarByHogar;
      const items = data?.items || [];

      for (const it of items) {
        if (it.rol === "ADMIN" && it.usuarioId && it.usuarioId !== usuarioIdActual) {
          hayOtro = true;
          break;
        }
      }

      nextToken = data?.nextToken || null;
    } while (nextToken && !hayOtro);

    return hayOtro;
  }

  // === Eliminar miembro ===

    async function deleteMember(member) {
      if (member.tipo === "USUARIO") {
        // Comprobar si intenta eliminarse a sí mismo y es el único admin
        let currentUserId = null;
        try {
          if (Auth && Auth.currentAuthenticatedUser) {
            const u = await Auth.currentAuthenticatedUser();
            currentUserId = u?.attributes?.sub || u?.username || null;
          }
        } catch (e) {
          console.warn("No se pudo obtener usuario actual para comprobar admin único:", e);
        }

        const home =
          typeof window.getCurrentHome === "function"
            ? window.getCurrentHome()
            : null;

        if (currentUserId && member.id === currentUserId && home?.id) {
          const hayOtro = await existeOtroAdmin(home.id, currentUserId);
          if (!hayOtro) {
            alert(
              "No puedes eliminar tu propio usuario de este hogar porque actualmente eres el único administrador.\n\n" +
                "Asigna primero otro ADMIN en la lista de miembros."
            );
            return false; // ⬅️ NO se ha borrado
          }
        }

        const ok = window.confirm(
          `Vas a eliminar a "${member.nombre}" de este hogar.\n\n` +
            "Su cuenta seguirá existiendo, pero dejará de pertenecer a este hogar.\n\n" +
            "¿Continuar?"
        );
        if (!ok) return false; // usuario canceló

        await window.gql(DELETE_USUARIO_HOGAR, { input: { id: member.relId } });
        return true; // ✅ borrado correcto
      }

      if (member.tipo === "JUNIOR") {
        const ok = window.confirm(
          `Vas a eliminar al junior "${member.nombre}" de este hogar.\n\n` +
            "Si no pertenece a ningún otro hogar, también se eliminará su perfil por completo.\n\n" +
            "¿Continuar?"
        );
        if (!ok) return false;

        // 1) Borrar la relación con este hogar
        await window.gql(DELETE_JUNIOR_HOGAR, { input: { id: member.relId } });

        // 2) Ver si sigue en algún otro hogar
        let sigueEnAlgunHogar = false;
        let nextToken = null;
        do {
          const res = await window.gql(JUNIOR_HOGAR_BY_JUNIOR, {
            juniorId: member.id,
            nextToken,
            limit: 50,
          });
          const data  = res?.juniorHogarByJunior;
          const items = data?.items || [];
          if (items.length > 0) {
            sigueEnAlgunHogar = true;
          }
          nextToken = data?.nextToken || null;
        } while (nextToken && !sigueEnAlgunHogar);

        // 3) Si ya no cuelga de ningún hogar, borramos el junior
        if (!sigueEnAlgunHogar) {
          await window.gql(DELETE_JUNIOR, { input: { id: member.id } });
        }

        return true; // ✅ borrado correcto (del vínculo y, si tocaba, del junior)
      }

      return false;
    }


  // === Control de concurrencia carga de miembros ===

  let _reqId = 0;
  let _debounce = null;

  async function loadMembers() {
    const list = document.getElementById("memberList");
    if (!list) return;
    const myReq = ++_reqId;

    const home =
      typeof window.getCurrentHome === "function"
        ? window.getCurrentHome()
        : null;
    setHeader(home);

    const isAdmin = home?.rol === "ADMIN";

    if (!home?.id) {
      if (myReq !== _reqId) return;
      list.innerHTML = "";
      renderEmpty(true);
      return;
    }

    try {
      const [uRes, jRes] = await Promise.all([
        window.gql(QUERY_USUARIOS, { hogarId: home.id }),
        window.gql(QUERY_JUNIORS, { hogarId: home.id }),
      ]);

      if (myReq !== _reqId) return;

      const itemsU = uRes?.usuarioHogarByHogar?.items || [];
      const usuarios = itemsU
        .map((i) => {
          if (i?.usuario?.id) {
            return {
              id: i.usuario.id,
              relId: i.id,
              nombre: i.usuario.nombre || "Usuario",
              tipo: "USUARIO",
              rol: i.rol || "MIEMBRO",
              avatarUrl: i.usuario.avatarUrl || null,   // ⬅️ AQUÍ
            };
          }
          if (i?.usuarioId) {
            return {
              id: i.usuarioId,
              relId: i.id,
              nombre: "Usuario " + String(i.usuarioId).slice(0, 8),
              tipo: "USUARIO",
              rol: i.rol || "MIEMBRO",
              avatarUrl: null,                          // sin datos, usamos fallback
            };
          }
          return null;
        })
        .filter(Boolean);


      const juniors = (jRes?.juniorHogarByHogar?.items || [])
        .filter((x) => x?.junior?.id)
        .map((x) => ({
          id: x.junior.id,
          relId: x.id,
          nombre: x.junior.nombre || "Junior",
          tipo: "JUNIOR",
          rol: x.rol || "JUNIOR",
          avatarUrl: x.junior.avatarUrl || null,
        }));

      const members = [...usuarios, ...juniors].sort((a, b) =>
        a.nombre.localeCompare(b.nombre, "es")
      );

      if (myReq !== _reqId) return;
      list.innerHTML = "";
      if (!members.length) {
        renderEmpty(true);
        return;
      }
      renderEmpty(false);
      for (const m of members) list.appendChild(liMember(m, isAdmin));
    } catch (err) {
      if (myReq !== _reqId) return;
      console.error("Error cargando miembros:", err);
      list.innerHTML = "";
      renderEmpty(true);
    }
  }

  // === Listeners con debounce ===
  function triggerLoad() {
    clearTimeout(_debounce);
    _debounce = setTimeout(loadMembers, 150);
  }

  document.addEventListener("DOMContentLoaded", triggerLoad);
  window.addEventListener("homeChanged", triggerLoad);
  window.addEventListener("profileChanged", triggerLoad);
})();
