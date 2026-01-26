
/** Polyfill window.gql usando Amplify API.graphql */
(function ensureGql(){
  // Obtenemos el namespace correcto según cómo se haya cargado aws-amplify
  const A = window.aws_amplify?.default || window.aws_amplify || window.Amplify || {};
  const API = A.API || A?.Amplify?.API;

  if (!API?.graphql) {
    console.warn('Amplify API.graphql no disponible aún. Se reintentará…');
    let tries = 0;
    const iv = setInterval(() => {
      const A2 = window.aws_amplify?.default || window.aws_amplify || window.Amplify || {};
      const API2 = A2.API || A2?.Amplify?.API;
      if (API2?.graphql) {
        clearInterval(iv);
        window.gql = async (query, variables) => {
          const res = await API2.graphql({ query, variables, authMode: 'AMAZON_COGNITO_USER_POOLS' });
          return res?.data || res;
        };
        console.log('window.gql listo (retry)');
      } else if (++tries > 60) {
        clearInterval(iv);
        console.error('No se pudo inicializar window.gql (API.graphql no disponible).');
      }
    }, 50);
    return;
  }

  // Define window.gql si no existe
  if (!window.gql) {
    window.gql = async (query, variables) => {
      // authMode: ajusta si usas otro (ej: 'AWS_IAM' o 'API_KEY')
      const res = await API.graphql({ query, variables, authMode: 'AMAZON_COGNITO_USER_POOLS' });
      return res?.data || res;
    };
    console.log('window.gql listo');
  }
})();

