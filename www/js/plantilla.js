/* ==============================
   🚀 LÓGICA DE CREACIÓN DE HOGAR
   ============================== */

    if (!window.aws_amplify) {
      console.error("❌ Amplify no cargó. Revisa lib/aws-amplify.min.js");
    } else if (!window.aws_exports) {
      console.error("❌ No se encontró aws-exports.js en /www");
    } else {
      const { Amplify, Auth, API, graphqlOperation } = window.aws_amplify;

      // Configurar Amplify
      Amplify.configure(window.aws_exports);
      console.log("✅ Amplify configurado.");

      // 👉 Fuerza que cada llamada GraphQL lleve el JWT en Authorization
      API.configure({
        graphql_headers: async () => {
          try {
            const s = await Auth.currentSession();
            const token = s.getIdToken().getJwtToken();
            return { Authorization: token };
          } catch (e) {
            console.warn("⚠️ No hay sesión; no se enviará Authorization:", e);
            return {};
          }
        },
      });

      // Util para verificar sesión/token
      (async () => {
        try {
          const s = await Auth.currentSession();
          const id = s.getIdToken().getJwtToken();
          const payload = JSON.parse(atob(id.split('.')[1]));
          console.log("🔐 Token OK. aud:", payload.aud, "iss:", payload.iss);
        } catch (e) {
          console.warn("⚠️ Sin sesión Cognito en esta pestaña:", e);
        }
      })();

      // Mutaciones
      const CREATE_HOGAR = /* GraphQL */ `
        mutation CreateHogar($input: CreateHogarInput!) {
          createHogar(input: $input) { id nombre createdAt }
        }`;

      const CREATE_USUARIO_HOGAR = /* GraphQL */ `
        mutation CreateUsuarioHogar($input: CreateUsuarioHogarInput!) {
          createUsuarioHogar(input: $input) { id hogarId usuarioId rol }
        }`;

      // Handler del formulario
      const form = document.querySelector(".formCrearHogar form");
      form.addEventListener("submit", async (event) => {
        event.preventDefault();

        const nombre = document.getElementById("nombrehogar").value.trim();
        if (!nombre) return alert("Por favor, escribe un nombre para el hogar.");

        try {
          // Asegura sesión (si ya la hay, no hace nada)
          await Auth.currentAuthenticatedUser();

          const user = await Auth.currentAuthenticatedUser();
          const usuarioId = user?.attributes?.sub || user?.username;

          const resHogar = await API.graphql({
            ...graphqlOperation(CREATE_HOGAR, { input: { nombre } }),
            authMode: "AMAZON_COGNITO_USER_POOLS",
          });
          const hogar = resHogar?.data?.createHogar;
          if (!hogar?.id) throw new Error("No se recibió el ID del hogar.");

          await API.graphql({
            ...graphqlOperation(CREATE_USUARIO_HOGAR, {
              input: { hogarId: hogar.id, usuarioId, rol: "ADMIN" },
            }),
            authMode: "AMAZON_COGNITO_USER_POOLS",
          });

          alert(`✅ Hogar "${hogar.nombre}" creado correctamente.`);
          window.location.href = "inicio.html";
        } catch (err) {
        // Detalle legible
        const gqlErrors = err?.errors || err?.data?.errors || err?.response?.errors || [];
        if (gqlErrors.length) {
          console.error("GraphQL error:", gqlErrors[0].message, "path:", gqlErrors[0].path);
        } else {
          console.error("Unknown error:", err);
        }
        alert("No se pudo crear el hogar. Mira la consola (mensaje GraphQL).");
        }

      });
    }
  