
/* =========================================================
   🚀 LÓGICA DE CREACIÓN DE HOGAR
   ---------------------------------------------------------
   - Configurar Amplify (si está disponible)
   - Forzar Authorization en las llamadas GraphQL
   - Mutaciones CREATE_HOGAR y CREATE_USUARIO_HOGAR
   - Manejar submit del formulario
   ========================================================= */
(function crearHogarLogic() {
  if (!window.aws_amplify) {
    console.error("❌ Amplify no cargó. Revisa lib/aws-amplify.min.js");
    return;
  }
  if (!window.aws_exports) {
    console.error("❌ No se encontró aws-exports.js en /www");
    return;
  }

  const { Amplify, Auth, API, graphqlOperation } = window.aws_amplify;


  // Forzar JWT en Authorization para GraphQL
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

  // Útil para verificar sesión/token al cargar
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

  // Mutaciones GraphQL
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
  if (!form) return; // si no hay formulario, salimos

  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    const nombre = document.getElementById("nombrehogar")?.value?.trim();
    if (!nombre) {
      alert("Por favor, escribe un nombre para el hogar.");
      return;
    }

    try {
      // Asegura sesión (si ya la hay, no hace nada)
      await Auth.currentAuthenticatedUser();

      // id de usuario (sub) para vincularlo al hogar nuevo
      const user = await Auth.currentAuthenticatedUser();
      const usuarioId = user?.attributes?.sub || user?.username;

      // 1) Crear Hogar
      const resHogar = await API.graphql({
        ...graphqlOperation(CREATE_HOGAR, { input: { nombre } }),
        authMode: "AMAZON_COGNITO_USER_POOLS",
      });
      const hogar = resHogar?.data?.createHogar;
      if (!hogar?.id) throw new Error("No se recibió el ID del hogar.");

      // 2) Relacionar usuario con rol ADMIN en ese hogar
      await API.graphql({
        ...graphqlOperation(CREATE_USUARIO_HOGAR, {
          input: { hogarId: hogar.id, usuarioId, rol: "ADMIN" },
        }),
        authMode: "AMAZON_COGNITO_USER_POOLS",
      });

      // 3) Avisar y volver a inicio
      alert(`✅ Hogar "${hogar.nombre}" creado correctamente.`);
      window.location.href = "inicio.html";
    } catch (err) {
      // Detalle legible (GraphQL o error genérico)
      const gqlErrors = err?.errors || err?.data?.errors || err?.response?.errors || [];
      if (gqlErrors.length) {
        console.error("GraphQL error:", gqlErrors[0].message, "path:", gqlErrors[0].path);
      } else {
        console.error("Unknown error:", err);
      }
      alert("No se pudo crear el hogar. Mira la consola (mensaje GraphQL).");
    }
  });
})();
