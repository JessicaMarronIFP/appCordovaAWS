(async function(){
  const A = window.aws_amplify || window.Amplify || window.aws_amplify_default;
  const { API, graphqlOperation, Auth } = A;

  // helpers topbar
  const currentHome = () => JSON.parse(localStorage.getItem("currentHome")||"null");
  const currentProfile = () => JSON.parse(localStorage.getItem("currentProfile")||"null");

  // GraphQL mutations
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

  // UI refs
  const $form = document.getElementById('eventoForm');
  const $vis = document.getElementById('visibilidad');
  const $nota = document.getElementById('visNota');
  const prof = currentProfile();

  // Forzar público si JUNIOR
  if (prof?.type === "JUNIOR") {
    $vis.value = "publico";
    $vis.disabled = true;
    $nota.textContent = "Perfil JUNIOR: solo puede crear eventos públicos.";
  }

  // Todo el día → normaliza horas
  const $todo = document.getElementById('todoElDia');
  $todo.addEventListener('change', () => {
    const set = (id,h) => {
      const el = document.getElementById(id);
      if (!el.value) return;
      const d = new Date(el.value);
      if ($todo.checked) { d.setHours(h,0,0,0); }
      el.value = toLocalDatetime(d);
    };
    set('inicio',0);
    set('fin',23);
  });

  function toLocalDatetime(d){
    const pad = (n)=> String(n).padStart(2,"0");
    return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function toISO(localValue){
    // local "yyyy-mm-ddThh:mm" → ISO
    return new Date(localValue).toISOString();
  }

  $form.addEventListener('submit', async (e)=>{
    e.preventDefault();
    const home = currentHome();
    if (!home?.id) return show("Selecciona un hogar en el topbar.");

    const user = await Auth.currentAuthenticatedUser();
    const ownerId = user?.attributes?.sub || user?.username;

    const inputBase = {
      hogarId: home.id,
      ownerId,
      titulo: document.getElementById('titulo').value.trim(),
      descripcion: document.getElementById('descripcion').value.trim(),
      inicio: toISO(document.getElementById('inicio').value),
      fin: toISO(document.getElementById('fin').value),
      todoElDia: document.getElementById('todoElDia').checked,
      color: document.getElementById('color').value || null
    };

    if (!inputBase.titulo) return show("Falta el título.");
    if (!inputBase.inicio || !inputBase.fin) return show("Completa inicio y fin.");

    const isPrivado = ($vis.value === "privado") && (prof?.type !== "JUNIOR");

    try{
      const res = await API.graphql({
        ...graphqlOperation(isPrivado ? M_CREAR_PRI : M_CREAR_PUB, {
          input: inputBase
        }),
        authMode: "AMAZON_COGNITO_USER_POOLS"
      });

      show("Evento creado ✓");
      setTimeout(()=>{ window.location.href = "calendario.html"; }, 600);
    }catch(err){
      console.error(err);
      show("No se pudo crear el evento. " + (err?.errors?.[0]?.message || ""));
    }
  });

  function show(msg){ document.getElementById('msg').textContent = msg; }
})();
