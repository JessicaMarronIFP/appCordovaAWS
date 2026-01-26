// ===========================================================
//  tareas.js
//  Gestión de tareas relacionadas con usuarios y eventos
// ===========================================================
document.addEventListener('deviceready', function () {
  const Amplify = window.aws_amplify.Amplify;
  const API = window.aws_amplify.API;
  Amplify.configure(window.aws_exports);

  // ===========================================================
  //  QUERIES Y MUTACIONES GRAPHQL
  // ===========================================================
  const queryTareasRelacionadas = `
    query {
      listTareas {
        items {
          id
          titulo
          descripcion
          usuario { nombre }
          evento { titulo }
        }
      }
    }
  `;

  const createTareaMutation = `
    mutation CreateTarea($input: CreateTareaInput!) {
      createTarea(input: $input) {
        id
        titulo
        descripcion
        usuario { nombre }
        evento { titulo }
      }
    }
  `;

  const queryUsuarios = `
    query {
      listUsuarios {
        items {
          id
          nombre
        }
      }
    }
  `;

  const queryEventos = `
    query {
      listEventos {
        items {
          id
          titulo
        }
      }
    }
  `;

  // ===========================================================
  //  FUNCIONES AUXILIARES
  // ===========================================================

  // Cargar usuarios y eventos en los <select>
  function cargarSelects() {
    const usuarioSelect = document.getElementById("usuarioSelect");
    const eventoSelect = document.getElementById("eventoSelect");

    // ---- Usuarios ----
    API.graphql({ query: queryUsuarios })
      .then(res => {
        const usuarios = res.data.listUsuarios.items;
        usuarioSelect.innerHTML = '<option value="">Selecciona un usuario</option>';
        usuarios.forEach(u => {
          const opt = document.createElement("option");
          opt.value = u.id;
          opt.textContent = u.nombre;
          usuarioSelect.appendChild(opt);
        });
      })
      .catch(err => {
        console.error("Error al cargar usuarios:", err);
        usuarioSelect.innerHTML = '<option>Error al cargar</option>';
      });

    // ---- Eventos ----
    API.graphql({ query: queryEventos })
      .then(res => {
        const eventos = res.data.listEventos.items;
        eventoSelect.innerHTML = '<option value="">Selecciona un evento</option>';
        eventos.forEach(e => {
          const opt = document.createElement("option");
          opt.value = e.id;
          opt.textContent = e.titulo;
          eventoSelect.appendChild(opt);
        });
      })
      .catch(err => {
        console.error("Error al cargar eventos:", err);
        eventoSelect.innerHTML = '<option>Error al cargar</option>';
      });
  }

  // Cargar tareas con relaciones (usuario y evento)
  function cargarTareas() {
    API.graphql({ query: queryTareasRelacionadas })
      .then(res => {
        const tareas = res.data.listTareas.items;
        const contenedor = document.getElementById("listaTareasRelacionadas");
        contenedor.innerHTML = "";

        if (tareas.length === 0) {
          contenedor.innerHTML = "<p>No hay tareas registradas.</p>";
          return;
        }

        tareas.forEach(t => {
          const div = document.createElement("div");
          div.innerHTML = `
            <hr>
            <p><strong>${t.titulo}</strong></p>
            <p>${t.descripcion || ""}</p>
            <p>Usuario: ${t.usuario?.nombre || "Desconocido"}</p>
            <p>Evento: ${t.evento?.titulo || "Desconocido"}</p>
          `;
          contenedor.appendChild(div);
        });
      })
      .catch(err => {
        console.error("Error al cargar tareas:", err);
        document.getElementById("listaTareasRelacionadas").textContent = "Error al cargar tareas.";
      });
  }

  // ===========================================================
  //  EVENTOS PRINCIPALES
  // ===========================================================
  const crearBtn = document.getElementById("crearTareaRelacionadaBtn");

  if (crearBtn) {
    crearBtn.addEventListener("click", function () {
      const titulo = document.getElementById("tituloTarea").value.trim();
      const descripcion = document.getElementById("descripcionTarea").value.trim();
      const eventoId = document.getElementById("eventoSelect").value;
      const usuarioId = document.getElementById("usuarioSelect").value;

      if (!titulo || !eventoId || !usuarioId) {
        alert("Título, Evento y Usuario son obligatorios.");
        return;
      }

      const nuevaTarea = { titulo, descripcion, eventoId, usuarioId };

      API.graphql({
        query: createTareaMutation,
        variables: { input: nuevaTarea }
      })
        .then(() => {
          alert("Tarea creada con éxito.");
          document.getElementById("tituloTarea").value = "";
          document.getElementById("descripcionTarea").value = "";
          cargarTareas(); // Recargar lista
        })
        .catch(err => {
          console.error("Error al crear tarea:", err);
          alert("Error al crear la tarea.");
        });
    });
  }

  // ===========================================================
  //  INICIALIZACIÓN
  // ===========================================================
  cargarSelects();
  cargarTareas();
});
