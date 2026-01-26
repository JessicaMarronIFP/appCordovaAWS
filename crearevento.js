/* ============================================================================
   crearevento.js
   ----------------------------------------------------------------------------
   Lógica para crear un nuevo evento en el calendario HTM.

   Gestiona:
     • Validación del formulario
     • Normalización de fechas (local → ISO)
     • Eventos públicos / privados
     • Restricciones del perfil JUNIOR
     • Envío de mutations GraphQL a AWS AppSync (Amplify API)
     • Mensajes de error / éxito
   ============================================================================ */

   (async function(){

    /* --------------------------------------------------------------------------
       ACCESO A AMPLIFY (API + Auth)
       -------------------------------------------------------------------------- */
    const A = window.aws_amplify || window.Amplify || window.aws_amplify_default;
    const { API, graphqlOperation, Auth } = A;
  
    /* --------------------------------------------------------------------------
       HELPERS DE ESTADO GLOBAL
  
       currentHome() → hogar activo { id, nombre }
       currentProfile() → perfil del usuario { type, ... }
  
       Ambos se almacenan en localStorage y son gestionados por topbar.js
       -------------------------------------------------------------------------- */
    const currentHome    = () => JSON.parse(localStorage.getItem("currentHome")    || "null");
    const currentProfile = () => JSON.parse(localStorage.getItem("currentProfile") || "null");
  
    /* --------------------------------------------------------------------------
       MUTATIONS GRAPHQL (EVENTOS PÚBLICOS Y PRIVADOS)
       -------------------------------------------------------------------------- */
    const M_CREAR_PUB = /* GraphQL */ `
      mutation CrearPublico($input: CreateEventoPublicoInput!) {
        createEventoPublico(input: $input) { id }
      }
    `;
  
    const M_CREAR_PRI = /* GraphQL */ `
      mutation CrearPrivado($input: CreateEventoPrivadoInput!) {
        createEventoPrivado(input: $input) { id }
      }
    `;
  
    /* --------------------------------------------------------------------------
       REFERENCIAS AL DOM Y PERFIL DEL USUARIO
       -------------------------------------------------------------------------- */
    const $form = document.getElementById('eventoForm');
    const $vis  = document.getElementById('visibilidad');
    const $nota = document.getElementById('visNota');
    const prof  = currentProfile();
  
    /* --------------------------------------------------------------------------
       PERFIL JUNIOR → solo puede crear eventos públicos.
       Se bloquea el selector.
       -------------------------------------------------------------------------- */
    if (prof?.type === "JUNIOR") {
      $vis.value = "publico";
      $vis.disabled = true;
      $nota.textContent = "Perfil JUNIOR: solo puede crear eventos públicos.";
    }
  
    /* --------------------------------------------------------------------------
       CHECKBOX "TODO EL DÍA"
       Normaliza las horas de inicio y fin al cambiar el checkbox.
       -------------------------------------------------------------------------- */
    const $todo = document.getElementById('todoElDia');
  
    $todo.addEventListener('change', () => {
  
      const setHour = (id, hour) => {
        const field = document.getElementById(id);
        if (!field.value) return;
  
        const d = new Date(field.value);
        d.setHours(hour, 0, 0, 0);  
        field.value = toLocalDatetime(d);
      };
  
      if ($todo.checked) {
        setHour('inicio', 0);   // 00:00
        setHour('fin',    23);  // 23:00
      }
    });
  
    /* --------------------------------------------------------------------------
       FORMATEADORES DE FECHA
       toLocalDatetime(Date) → "YYYY-MM-DDTHH:mm"
       toISO(stringLocal)    → ISO estándar válido para AppSync
       -------------------------------------------------------------------------- */
    function toLocalDatetime(d){
      const pad = n => String(n).padStart(2,"0");
      return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }
  
    function toISO(localString){
      return new Date(localString).toISOString();
    }
  
    /* --------------------------------------------------------------------------
       SUBMIT DEL FORMULARIO
       -------------------------------------------------------------------------- */
    $form.addEventListener('submit', async (e)=>{
      e.preventDefault();
  
      /* -------------------------------
         VALIDAR HOGAR SELECCIONADO
         ------------------------------- */
      const home = currentHome();
      if (!home?.id) return show("Selecciona un hogar en el topbar.");
  
      /* -------------------------------
         OBTENER USUARIO AUTENTICADO
         ------------------------------- */
      const user = await Auth.currentAuthenticatedUser();
      const ownerId = user?.attributes?.sub || user?.username;
  
      /* -------------------------------
         CONSTRUIR INPUT BASE PARA GRAPHQL
         ------------------------------- */
      const inputBase = {
        hogarId: home.id,
        ownerId,
        titulo:       document.getElementById('titulo').value.trim(),
        descripcion:  document.getElementById('descripcion').value.trim(),
        inicio:       toISO(document.getElementById('inicio').value),
        fin:          toISO(document.getElementById('fin').value),
        todoElDia:    document.getElementById('todoElDia').checked,
        color:        document.getElementById('color').value || null
      };
  
      /* -------------------------------
         VALIDACIONES
         ------------------------------- */
      if (!inputBase.titulo) return show("Falta el título.");
      if (!inputBase.inicio || !inputBase.fin) return show("Completa inicio y fin.");
  
      /* -------------------------------
         REGLA: solo NO-JUNIOR pueden crear privados
         ------------------------------- */
      const isPrivado = ($vis.value === "privado" && prof?.type !== "JUNIOR");
  
      /* -------------------------------
         ENVIAR MUTATION A APPSYNC
         ------------------------------- */
      try{
        await API.graphql({
          ...graphqlOperation(
            isPrivado ? M_CREAR_PRI : M_CREAR_PUB,
            { input: inputBase }
          ),
          authMode: "AMAZON_COGNITO_USER_POOLS"
        });
  
        show("Evento creado ✓");
  
        setTimeout(() => {
          window.location.href = "calendario.html";
        }, 600);
  
      } catch(err) {
        console.error(err);
        show("No se pudo crear el evento. " + (err?.errors?.[0]?.message || ""));
      }
    });
  
    /* --------------------------------------------------------------------------
       MOSTRAR MENSAJES EN LA INTERFAZ
       -------------------------------------------------------------------------- */
    function show(msg){
      document.getElementById('msg').textContent = msg;
    }
  
  })();
  