/* ==============================
   🧨 ELIMINAR HOGAR (solo ADMIN)
   ============================== */

(function () {
  // ==========================
  // 0. Obtener API y Auth
  // ==========================
  const A = window.aws_amplify?.default || window.aws_amplify;
  if (!A) {
    console.error("❌ aws-amplify no disponible en window.aws_amplify");
    return;
  }

  const API  = A.API  || (A.Amplify && A.Amplify.API);
  const Auth = A.Auth || (A.Amplify && A.Amplify.Auth);

  if (!API || !Auth) {
    console.error("❌ No se ha encontrado API/Auth en aws-amplify.");
    return;
  }

  // Guardamos el id del usuario actual (admin que borra)
  let currentUserId = null;
  // Nombre bonito para mostrar y pedir en la confirmación (nombre / email / username)
  let currentUserDisplayName = null;

  // ==========================
  // 1. Queries y Mutaciones
  // ==========================

  const GET_USUARIO = /* GraphQL */ `
    query GetUsuario($id: ID!) {
      getUsuario(id: $id) {
        id
        nombre
        avatarUrl
      }
    }
  `;

  const USUARIO_HOGAR_BY_USUARIO = /* GraphQL */ `
    query UsuarioHogarByUsuario($usuarioId: ID!, $limit: Int, $nextToken: String) {
      usuarioHogarByUsuario(usuarioId: $usuarioId, limit: $limit, nextToken: $nextToken) {
        items {
          id
          hogarId
          rol
          hogar {
            id
            nombre
            avatarHogar
          }
        }
        nextToken
      }
    }
  `;

  const USUARIO_HOGAR_BY_HOGAR = /* GraphQL */ `
    query UsuarioHogarByHogar($hogarId: ID!, $limit: Int, $nextToken: String) {
      usuarioHogarByHogar(hogarId: $hogarId, limit: $limit, nextToken: $nextToken) {
        items {
          id
        }
        nextToken
      }
    }
  `;

  // JuniorHogar por hogar, con info del junior (para saber ownerId)
  const JUNIOR_HOGAR_BY_HOGAR = /* GraphQL */ `
    query JuniorHogarByHogar($hogarId: ID!, $limit: Int, $nextToken: String) {
      juniorHogarByHogar(hogarId: $hogarId, limit: $limit, nextToken: $nextToken) {
        items {
          id
          juniorId
          junior {
            id
            ownerId
          }
        }
        nextToken
      }
    }
  `;

  // Todas las relaciones de un junior con hogares
  const JUNIOR_HOGAR_BY_JUNIOR = /* GraphQL */ `
    query JuniorHogarByJunior($juniorId: ID!, $limit: Int, $nextToken: String) {
      juniorHogarByJunior(juniorId: $juniorId, limit: $limit, nextToken: $nextToken) {
        items {
          id
          hogarId
        }
        nextToken
      }
    }
  `;

  const TAREAS_BY_HOGAR = /* GraphQL */ `
    query TareasByHogar($hogarId: ID!, $limit: Int, $nextToken: String) {
      tareasByHogar(hogarId: $hogarId, limit: $limit, nextToken: $nextToken) {
        items {
          id
        }
        nextToken
      }
    }
  `;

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

  const DELETE_TAREA = /* GraphQL */ `
    mutation DeleteTarea($input: DeleteTareaInput!) {
      deleteTarea(input: $input) { id }
    }
  `;

  const DELETE_HOGAR = /* GraphQL */ `
    mutation DeleteHogar($input: DeleteHogarInput!) {
      deleteHogar(input: $input) { id }
    }
  `;

  // ==========================
  // 2. Utilidades DOM
  // ==========================

  function setMensajeEstado(msg) {
    const el = document.getElementById("mensajeEstado");
    if (el) el.textContent = msg || "";
  }

  function mostrarTextoVacio(mostrar) {
    const el = document.getElementById("textoVacio");
    if (el) el.style.display = mostrar ? "block" : "none";
  }

  // ==========================
  // 3. Cargar hogares ADMIN
  // ==========================

  async function obtenerHogaresAdmin(usuarioId) {
    let items = [];
    let nextToken = null;

    do {
      const res = await API.graphql({
        query: USUARIO_HOGAR_BY_USUARIO,
        variables: { usuarioId, nextToken, limit: 100 },
        authMode: "AMAZON_COGNITO_USER_POOLS",
      });

      const data = res?.data?.usuarioHogarByUsuario;
      if (data?.items) {
        items = items.concat(data.items);
      }
      nextToken = data?.nextToken || null;
    } while (nextToken);

    // Filtrar solo ADMIN y sacar hogares únicos
    const hogaresMap = new Map();
    for (const rel of items) {
      if (rel.rol !== "ADMIN") continue;
      const hogar = rel.hogar;
      if (!hogar?.id) continue;
      if (!hogaresMap.has(hogar.id)) {
        hogaresMap.set(hogar.id, hogar);
      }
    }

    return Array.from(hogaresMap.values());
  }

  function pintarHogaresAdmin(hogares) {
  const cont = document.getElementById("listaHogaresAdmin");
  if (!cont) return;

  cont.innerHTML = "";

  if (!hogares.length) {
    mostrarTextoVacio(true);
    return;
  }

  mostrarTextoVacio(false);

  hogares.forEach((hogar) => {
    const card = document.createElement("div");
    card.className = "hogar-card";
    card.dataset.hogarId = hogar.id;

    // ---- fila superior: avatar + nombre + botón ----
    const header = document.createElement("div");
    header.className = "hogar-header";

    const info = document.createElement("div");
    info.className = "hogar-info";

    const avatar = document.createElement("img");
    avatar.className = "hogar-avatar";
    avatar.alt = hogar.nombre || "Hogar";

    if (hogar.avatarHogar) {
      avatar.src = hogar.avatarHogar;
    } else {
      avatar.style.display = "none";
    }

    const nombre = document.createElement("div");
    nombre.className = "hogar-nombre";
    nombre.textContent = hogar.nombre || "(Sin nombre)";

    info.appendChild(avatar);
    info.appendChild(nombre);

    const btn = document.createElement("button");
    btn.className = "btn danger btn-delete-hogar";
    btn.textContent = "Eliminar";
    btn.addEventListener("click", () => onClickEliminarHogar(hogar, card));

    header.appendChild(info);
    header.appendChild(btn);

    // Añadimos header a la card
    card.appendChild(header);

    // El panel amarillo (.hogar-confirm) se añadirá después en onClickEliminarHogar
    cont.appendChild(card);
  });
}


  // ==========================
  // 4. Helpers de fetch
  // ==========================

  async function fetchAllByHogar(query, fieldName, hogarId) {
    let items = [];
    let nextToken = null;

    do {
      const res = await API.graphql({
        query,
        variables: { hogarId, nextToken, limit: 100 },
        authMode: "AMAZON_COGNITO_USER_POOLS",
      });

      const data = res?.data?.[fieldName];
      if (data?.items) items = items.concat(data.items);
      nextToken = data?.nextToken || null;
    } while (nextToken);

    return items;
  }

  // ==========================
  // 5. Borrado de relaciones
  // ==========================

async function borrarRelacionesHogar(hogarId) {
  // 1) UsuarioHogar → solo quitamos pertenencia, NO borramos Usuario
  const usuariosHogar = await fetchAllByHogar(
    USUARIO_HOGAR_BY_HOGAR,
    "usuarioHogarByHogar",
    hogarId
  );
  for (const item of usuariosHogar) {
    if (!item.id) continue;
    await API.graphql({
      query: DELETE_USUARIO_HOGAR,
      variables: { input: { id: item.id } },
      authMode: "AMAZON_COGNITO_USER_POOLS",
    });
  }

  // 2) JuniorHogar → guardamos TODOS los juniorId de este hogar.
  //    Después, si alguno se queda sin hogares, borramos ese Junior.
  let juniorsCandidatos = new Set();
  let nextTokenJ = null;

  do {
    const res = await API.graphql({
      query: JUNIOR_HOGAR_BY_HOGAR,
      variables: { hogarId, nextToken: nextTokenJ, limit: 100 },
      authMode: "AMAZON_COGNITO_USER_POOLS",
    });

    const data = res?.data?.juniorHogarByHogar;
    const items = data?.items || [];

    for (const jh of items) {
      if (jh.juniorId) {
        juniorsCandidatos.add(jh.juniorId);
      }

      // Borramos la relación JuniorHogar
      await API.graphql({
        query: DELETE_JUNIOR_HOGAR,
        variables: { input: { id: jh.id } },
        authMode: "AMAZON_COGNITO_USER_POOLS",
      });
    }

    nextTokenJ = data?.nextToken || null;
  } while (nextTokenJ);

  // Para cada junior candidato, miramos si sigue en algún otro hogar
  for (const juniorId of juniorsCandidatos) {
    let sigueEnAlgunHogar = false;
    let nt = null;

    do {
      const res = await API.graphql({
        query: JUNIOR_HOGAR_BY_JUNIOR,
        variables: { juniorId, nextToken: nt, limit: 50 },
        authMode: "AMAZON_COGNITO_USER_POOLS",
      });

      const data = res?.data?.juniorHogarByJunior;
      const items = data?.items || [];

      if (items.length > 0) {
        // Si queda al menos una relación, este junior sigue vivo en algún hogar
        sigueEnAlgunHogar = true;
      }

      nt = data?.nextToken || null;
    } while (nt && !sigueEnAlgunHogar);

    // Si ya no tiene ningún hogar → borramos el Junior
    if (!sigueEnAlgunHogar) {
      await API.graphql({
        query: DELETE_JUNIOR,
        variables: { input: { id: juniorId } },
        authMode: "AMAZON_COGNITO_USER_POOLS",
      });
    }
  }

  // 3) Tareas → borramos todas las tareas del hogar
  const tareas = await fetchAllByHogar(
    TAREAS_BY_HOGAR,
    "tareasByHogar",
    hogarId
  );
  for (const item of tareas) {
    if (!item.id) continue;
    await API.graphql({
      query: DELETE_TAREA,
      variables: { input: { id: item.id } },
      authMode: "AMAZON_COGNITO_USER_POOLS",
    });
  }
}


  // ==========================
  // 6. Confirmación en la propia página
  // ==========================

  async function onClickEliminarHogar(hogar, cardEl) {
    // Si ya existe panel de confirmación en esta tarjeta, solo lo alternamos
    let panel = cardEl.querySelector(".hogar-confirm");
    if (panel && panel.style.display !== "none") {
      panel.style.display = "none";
      return;
    }

    // Cerramos otros paneles abiertos
    document
      .querySelectorAll(".hogar-confirm")
      .forEach((p) => (p.style.display = "none"));

    if (!panel) {
      panel = document.createElement("div");
      panel.className = "hogar-confirm";

      const expectedUser = currentUserDisplayName || "";

      panel.innerHTML = `
        <div class="confirm-text">
          <p class="confirm-warning">
            ⚠ Ten en cuenta que al eliminar el hogar <strong>"${hogar.nombre}"</strong>:
          </p>
          <ul>
            <li>Los demás miembros dejarán de pertenecer a este hogar, pero sus cuentas <strong>NO</strong> se eliminarán.</li>
            <li>Se eliminarán los juniors que hayas creado tú y que solo estén en este hogar.</li>
            <li>Se eliminarán todas las tareas de este hogar.</li>
          </ul>
          <p>Esta acción es permanente y no se puede deshacer.</p>
        </div>
        <div class="confirm-inputs">
          <label class="confirm-label">
            Escribe tu nombre o email exactamente como aparece:
            <div class="confirm-usuario-expected">${expectedUser}</div>
            <input type="text" class="confirm-input confirm-usuario" placeholder="Tu nombre o email" />
          </label>
          <label class="confirm-label">
            Escribe el nombre del hogar:
            <div class="confirm-hogar-expected">${hogar.nombre}</div>
            <input type="text" class="confirm-input confirm-hogar" placeholder="Nombre del hogar" />
          </label>
        </div>
        <div class="confirm-buttons">
          <button type="button" class="btn danger btn-confirmar-eliminar">Confirmar eliminación</button>
          <button type="button" class="btn btn-secundario btn-cancelar-eliminar">Cancelar</button>
        </div>
      `;

      cardEl.appendChild(panel);

      const inputUsuario = panel.querySelector(".confirm-usuario");
      const inputHogar = panel.querySelector(".confirm-hogar");
      const btnConfirmar = panel.querySelector(".btn-confirmar-eliminar");
      const btnCancelar = panel.querySelector(".btn-cancelar-eliminar");

      btnConfirmar.addEventListener("click", async () => {
        const esperadoUsuario = (currentUserDisplayName || "").trim();
        const esperadoHogar = (hogar.nombre || "").trim();
        const valorUsuario = (inputUsuario.value || "").trim();
        const valorHogar = (inputHogar.value || "").trim();

        if (!esperadoUsuario) {
          setMensajeEstado(
            "❌ No se ha podido obtener tu nombre de usuario. Inténtalo más tarde."
          );
          return;
        }

        if (!valorUsuario || valorUsuario !== esperadoUsuario) {
          setMensajeEstado(
            "❌ El nombre o email no coincide. El hogar no se ha eliminado."
          );
          return;
        }

        if (!valorHogar || valorHogar !== esperadoHogar) {
          setMensajeEstado(
            "❌ El nombre del hogar no coincide. El hogar no se ha eliminado."
          );
          return;
        }

        panel
          .querySelectorAll("button")
          .forEach((b) => (b.disabled = true));
        setMensajeEstado("Eliminando hogar y relaciones asociadas...");

        try {
          await borrarRelacionesHogar(hogar.id);


          await API.graphql({
            query: DELETE_HOGAR,
            variables: { input: { id: hogar.id } },
            authMode: "AMAZON_COGNITO_USER_POOLS",
          });

          if (cardEl && cardEl.parentNode) {
            cardEl.parentNode.removeChild(cardEl);
          }

          const cont = document.getElementById("listaHogaresAdmin");
          if (!cont || !cont.children.length) {
            mostrarTextoVacio(true);
          }

          setMensajeEstado(
            `✅ Hogar "${hogar.nombre}" eliminado correctamente.`
          );
        } catch (error) {
          console.error("Error eliminando hogar:", error);
          setMensajeEstado(
            "❌ No se pudo eliminar el hogar. Mira la consola para más detalles."
          );
          panel
            .querySelectorAll("button")
            .forEach((b) => (b.disabled = false));
        }
      });

      btnCancelar.addEventListener("click", () => {
        inputUsuario.value = "";
        inputHogar.value = "";
        panel.style.display = "none";
      });
    }

    panel.style.display = "block";
  }

  // ==========================
  // 7. Init
  // ==========================

  async function initEliminarHogar() {
    try {
      setMensajeEstado("Cargando hogares de los que eres administrador...");

      const user = await Auth.currentAuthenticatedUser();
      currentUserId = user?.attributes?.sub || user?.username || null;

      // Intentamos obtener el perfil Usuario (para el nombre bonito)
      let displayName = null;
      if (currentUserId) {
        try {
          const resPerfil = await API.graphql({
            query: GET_USUARIO,
            variables: { id: currentUserId },
            authMode: "AMAZON_COGNITO_USER_POOLS",
          });
          displayName = resPerfil?.data?.getUsuario?.nombre || null;
        } catch (e) {
          console.warn("No se pudo obtener perfil Usuario:", e);
        }
      }

      currentUserDisplayName =
        displayName ||
        user?.attributes?.email ||
        user?.username ||
        "";

      const hogaresAdmin = await obtenerHogaresAdmin(currentUserId);

      pintarHogaresAdmin(hogaresAdmin);

      if (!hogaresAdmin.length) {
        setMensajeEstado("");
        mostrarTextoVacio(true);
      } else {
        setMensajeEstado("");
      }
    } catch (error) {
      console.error("Error inicializando eliminarhogar:", error);
      setMensajeEstado(
        "❌ No se pudieron cargar los hogares. Revisa la consola."
      );
    }
  }

  document.addEventListener("DOMContentLoaded", initEliminarHogar);
})();
