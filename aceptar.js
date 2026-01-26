(async function () {
    const A = window.aws_amplify?.default || window.aws_amplify;
    const amplifyObj = A.configure ? A : A.Amplify;
    amplifyObj.configure(window.aws_exports);
    const { API, Auth } = A;
  
    const GET_INVITACION = `
      query GetInvitacion($token: String!) {
        listInvitacions(filter: { token: { eq: $token } }) {
          items { id hogarId rol email token createdAt }
        }
      }
    `;
  
    const LIST_INVIT_BY_EMAIL = `
      query ListInvitByEmail($email: String!) {
        listInvitacions(filter: { email: { eq: $email } }) {
          items { id hogarId rol email token createdAt }
        }
      }
    `;
  
    const GET_HOGAR = `
      query GetHogar($id: ID!) {
        getHogar(id: $id) { id nombre }
      }
    `;
  
    const CREATE_USUARIO_HOGAR = `
      mutation CreateUsuarioHogar($input: CreateUsuarioHogarInput!) {
        createUsuarioHogar(input: $input) { id usuarioId hogarId rol }
      }
    `;
  
    const DELETE_INVITACION = `
      mutation DeleteInvitacion($input: DeleteInvitacionInput!) {
        deleteInvitacion(input: $input) { id }
      }
    `;
  
    const statusEl = document.getElementById("status");
    const inviteBox = document.getElementById("inviteBox");
    const homeNameEl = document.getElementById("homeName");
    const roleNameEl = document.getElementById("roleName");
    const invitedEmailEl = document.getElementById("invitedEmail");
    const btnAceptar = document.getElementById("btnAceptar");
    const selfLink = document.getElementById("selfLink");
  
    const url = new URL(window.location.href);
    const tokenFromUrl = url.searchParams.get("token");
    let token = tokenFromUrl;
    let cameFromEmailLookup = false;
    let inv = null;
  
    function showNoInvites() {
      statusEl.textContent = "No tienes invitaciones pendientes.";
      inviteBox.hidden = true;
    }
  
    function paintLink(tk) {
      const link = `${window.location.origin}/aceptar.html?token=${tk}`;
      selfLink.href = link;
      selfLink.textContent = link;
    }
  
    if (!token) {
      try {
        const user = await Auth.currentAuthenticatedUser();
        const email = user.attributes.email;
  
        const res = await API.graphql({
          query: LIST_INVIT_BY_EMAIL,
          variables: { email },
          authMode: "AMAZON_COGNITO_USER_POOLS"
        });
  
        let items = res?.data?.listInvitacions?.items || [];
        items.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  
        for (const it of items) {
          const hogarRes = await API.graphql({
            query: GET_HOGAR,
            variables: { id: it.hogarId },
            authMode: "AMAZON_COGNITO_USER_POOLS"
          });
  
          if (hogarRes?.data?.getHogar) {
            token = it.token;
            cameFromEmailLookup = true;
            break;
          }
  
          await API.graphql({
            query: DELETE_INVITACION,
            variables: { input: { id: it.id } },
            authMode: "AMAZON_COGNITO_USER_POOLS"
          });
        }
      } catch {}
    }
  
    if (!token) return showNoInvites();
  
    paintLink(token);
  
    const invRes = await API.graphql({
      query: GET_INVITACION,
      variables: { token },
      authMode: "AMAZON_COGNITO_USER_POOLS"
    });
  
    inv = invRes?.data?.listInvitacions?.items?.[0];
    if (!inv) return showNoInvites();
  
    const hogarRes = await API.graphql({
      query: GET_HOGAR,
      variables: { id: inv.hogarId },
      authMode: "AMAZON_COGNITO_USER_POOLS"
    });
  
    const hogar = hogarRes?.data?.getHogar;
    if (!hogar) return showNoInvites();
  
    homeNameEl.textContent = hogar.nombre;
    roleNameEl.textContent = inv.rol;
    invitedEmailEl.textContent = inv.email || "—";
    statusEl.hidden = true;
    inviteBox.hidden = false;
  
    btnAceptar.addEventListener("click", async () => {
      btnAceptar.disabled = true;
  
      try {
        const user = await Auth.currentAuthenticatedUser();
        const usuarioId = user.attributes.sub;
  
        await API.graphql({
          query: CREATE_USUARIO_HOGAR,
          variables: { input: { usuarioId, hogarId: inv.hogarId, rol: inv.rol }},
          authMode: "AMAZON_COGNITO_USER_POOLS"
        });
  
        await API.graphql({
          query: DELETE_INVITACION,
          variables: { input: { id: inv.id }},
          authMode: "AMAZON_COGNITO_USER_POOLS"
        });
  
        localStorage.setItem("currentHomeId", inv.hogarId);
        window.location.replace(`inicio.html?h=${inv.hogarId}`);
      } catch (err) {
        alert("Error al aceptar la invitación");
        btnAceptar.disabled = false;
      }
    });
  })();
  