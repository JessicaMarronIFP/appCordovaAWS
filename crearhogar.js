/* ============================================================
   🚀 LÓGICA DE LA PANTALLA CREAR HOGAR
   ------------------------------------------------------------
   Controla:
   - Carga del selector de avatar
   - Vista previa
   - Avatares Premium bloqueados
   - Mutación GraphQL para crear hogar
   - Relación usuario ↔ hogar como ADMIN
   ============================================================ */

   (function () {

    // ------------------------------
    // 0️⃣ Comprobación de Amplify
    // ------------------------------
    if (!window.aws_amplify || !window.aws_exports) {
      console.error("❌ Amplify no está disponible.");
      return;
    }
  
    const { Amplify, Auth, API, graphqlOperation } = window.aws_amplify;
    Amplify.configure(window.aws_exports);
  
  
  
    // ============================================================
    // 1️⃣ AVATARES DE HOGAR (UI)
    // ============================================================
  
    const BASE_AVATAR_PATH = "img/hogares/";
  
    const AVATARS_HOGAR_HOGARES = Array.from(
      { length: 12 }, (_, i) => `${BASE_AVATAR_PATH}hogar${i + 1}.png`
    );
  
    const AVATARS_HOGAR_ESPECIALES = Array.from(
      { length: 9 }, (_, i) => `${BASE_AVATAR_PATH}hogarpremium${i + 1}.png`
    );
  
    const AVATARS_HOGAR_BY_CATEGORY = {
      hogares: AVATARS_HOGAR_HOGARES,
      especiales: AVATARS_HOGAR_ESPECIALES,
    };
  
    let avatarHogarSeleccionado = AVATARS_HOGAR_HOGARES[0];
  
  
    /* ------------------------------------------------------------
       🔧 Cargar UI del selector de avatares
       ------------------------------------------------------------ */
    function initAvatarHogarUI() {
  
      const select = document.getElementById("categoriaAvatarHogar");
      const grid   = document.getElementById("gridAvataresHogar");
      const preview = document.getElementById("avatarHogarPreview");
  
      if (!select || !grid || !preview) return;
  
  
      /* --------------------------------------
         🔧 Pintar grid según categoría elegida
         -------------------------------------- */
      function renderGrid(category) {
  
        const lista = AVATARS_HOGAR_BY_CATEGORY[category] ?? [];
        grid.innerHTML = "";
        const isPremium = category === "especiales";
        const msg = document.getElementById("avatarHogarMsg");
  
        if (isPremium && typeof actualizarPremium === "function") {
          actualizarPremium("avatarHogarMsg");
        } else {
          msg.textContent = "";
        }
  
        lista.forEach(url => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "avatar-btn";
          btn.innerHTML = `<img src="${url}" alt="Avatar hogar">`;
  
          // Premium bloqueado
          if (isPremium) {
            btn.classList.add("disabled");
          } else {
            if (url === avatarHogarSeleccionado)
              btn.classList.add("selected");
  
            btn.addEventListener("click", () => {
              avatarHogarSeleccionado = url;
              preview.src = url;
  
              grid.querySelectorAll(".avatar-btn")
                .forEach(b => b.classList.remove("selected"));
  
              btn.classList.add("selected");
            });
          }
  
          grid.appendChild(btn);
        });
      }
  
  
      // Cargar categoría inicial
      renderGrid(select.value);
      preview.src = avatarHogarSeleccionado;
  
      // Cambio entre "hogares" y "especiales"
      select.addEventListener("change", () => {
        renderGrid(select.value);
      });
    }
  
  
  
    // ============================================================
    // 2️⃣ MUTACIONES GRAPHQL
    // ============================================================
  
    const CREATE_HOGAR = `
      mutation CreateHogar($input: CreateHogarInput!) {
        createHogar(input: $input) {
          id nombre avatarHogar createdAt
        }
      }
    `;
  
    const CREATE_USUARIO_HOGAR = `
      mutation CreateUsuarioHogar($input: CreateUsuarioHogarInput!) {
        createUsuarioHogar(input: $input) {
          id hogarId usuarioId rol createdAt
        }
      }
    `;
  
  
  
    // ============================================================
    // 3️⃣ ENVÍO DEL FORMULARIO
    // ============================================================
  
    async function initForm() {
  
      const form = document.querySelector(".formCrearHogar form");
      if (!form) return;
  
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
  
        const nombre = document.getElementById("nombrehogar").value.trim();
        if (!nombre) return alert("Debes escribir un nombre para el hogar.");
  
        try {
  
          const user = await Auth.currentAuthenticatedUser();
          const usuarioId = user?.attributes?.sub;
  
          // Crear hogar
          const res = await API.graphql({
            ...graphqlOperation(CREATE_HOGAR, {
              input: { nombre, avatarHogar: avatarHogarSeleccionado }
            }),
            authMode: "AMAZON_COGNITO_USER_POOLS",
          });
  
          const hogar = res?.data?.createHogar;
  
          // Crear relación usuario → hogar (ADMIN)
          await API.graphql({
            ...graphqlOperation(CREATE_USUARIO_HOGAR, {
              input: { hogarId: hogar.id, usuarioId, rol: "ADMIN" }
            }),
            authMode: "AMAZON_COGNITO_USER_POOLS",
          });
  
          alert(`🏠 Hogar "${hogar.nombre}" creado correctamente`);
          window.location.href = "inicio.html";
  
        } catch (err) {
          console.error(err);
          alert("❌ No se pudo crear el hogar.");
        }
      });
    }
  
  
  
    // ============================================================
    // 4️⃣ INICIALIZACIÓN GLOBAL
    // ============================================================
    document.addEventListener("DOMContentLoaded", () => {
      initAvatarHogarUI();
      initForm();
    });
  
  })();
  