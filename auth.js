// js/auth.js
(function initAmplify() {
  const cfg = window.aws_exports;
  // Amplify v5 desde CDN está en window.aws_amplify.default
  const Amplify = window.aws_amplify?.default || window.aws_amplify;

  Amplify.configure({
    Auth: {
      region: cfg.aws_cognito_region || cfg.aws_project_region,
      userPoolId: cfg.aws_user_pools_id,
      userPoolWebClientId: cfg.aws_user_pools_web_client_id,
    },
  });

  // Helpers comunes
  window.Auth = Amplify.Auth;

  // GraphQL helper: usa el idToken de Cognito en la cabecera Authorization
  window.gql = async function gql(query, variables = {}) {
    const session = await Auth.currentSession(); // lanza si no estás logueado
    const idToken = session.getIdToken().getJwtToken();
    const res = await fetch(cfg.aws_appsync_graphqlEndpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: idToken,
      },
      body: JSON.stringify({ query, variables }),
    });
    const json = await res.json();
    if (!res.ok || json.errors) {
      throw new Error(
        (json.errors && JSON.stringify(json.errors)) || res.statusText
      );
    }
    return json.data;
  };

  // ==========================================================
  // 🧩 NUEVO: asegura que existe el perfil "Usuario" en la tabla
  // ==========================================================
  window.ensureUsuarioPerfil = async function ensureUsuarioPerfil() {
    try {
      const user = await window.Auth.currentAuthenticatedUser();
      const id = user.attributes.sub;
      const nombre =
        user.attributes.name ||
        user.attributes.nickname ||
        user.attributes.email ||
        "Usuario";

      const GET = /* GraphQL */ `
        query ($id: ID!) {
          getUsuario(id: $id) {
            id
          }
        }
      `;
      const CREATE = /* GraphQL */ `
        mutation ($input: CreateUsuarioInput!) {
          createUsuario(input: $input) {
            id
            nombre
          }
        }
      `;

      // ¿Ya existe?
      const r = await window.gql(GET, { id }).catch(() => null);
      if (r?.getUsuario?.id) {
        console.log("👤 Perfil Usuario existente:", r.getUsuario.id);
        return r.getUsuario.id;
      }

      // Crear si no existe
      const c = await window.gql(CREATE, { input: { id, nombre } });
      console.log("✅ Perfil Usuario creado:", c.createUsuario.id);
      return c.createUsuario.id;
    } catch (err) {
      console.warn("⚠️ No se pudo asegurar perfil Usuario:", err.message);
      return null;
    }
  };

  // Llamar automáticamente en cada carga (opcional)
  // Puedes descomentar si quieres que siempre se asegure al abrir cualquier página
  
  window.ensureUsuarioPerfil()
    .then(() => console.log("✔️ Perfil de usuario verificado"))
    .catch(console.warn);
  
})();
