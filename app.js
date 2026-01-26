
console.log("🚀 app.js cargado!");

if (!window.aws_amplify) {
  console.error("❌ aws_amplify no está definido. Asegúrate de que el script de AWS Amplify se haya cargado antes de app.js");
} else {
  const { Amplify, API, graphqlOperation } = window.aws_amplify;

  // === CONFIGURAR AMPLIFY ===
  Amplify.configure({
    aws_project_region: 'eu-west-1',
    aws_appsync_graphqlEndpoint: 'https://nxiqoozklngczfa42o7jzjiqsm.appsync-api.eu-west-1.amazonaws.com/graphql',
    aws_appsync_region: 'eu-west-1',
    aws_appsync_authenticationType: 'API_KEY',
    aws_appsync_apiKey: 'da2-5uynhagehzd2hotvubgmk4bxga'
  });

  // === QUERIES Y MUTACIONES ===
  const createTaskMutation = /* GraphQL */ `
    mutation CreateTask($input: CreateTaskInput!) {
      createTask(input: $input) {
        id
        title
        dueDate
      }
    }
  `;

  const listTasksQuery = /* GraphQL */ `
    query ListTasks {
      listTasks {
        items {
          id
          title
          dueDate
        }
      }
    }
  `;

  // === FUNCIONES GLOBALES ===
  window.showEventForm = function () {
    document.getElementById('mainMenu').style.display = 'none';
    document.getElementById('eventForm').style.display = 'block';
  };

  window.goBack = function () {
    document.getElementById('eventForm').style.display = 'none';
    document.getElementById('calendarView').style.display = 'none';
    document.getElementById('mainMenu').style.display = 'block';
  };

  window.showCalendar = async function () {
    document.getElementById('mainMenu').style.display = 'none';
    document.getElementById('calendarView').style.display = 'block';

    const calendarEl = document.getElementById('calendar');
    calendarEl.innerHTML = ''; // limpia si ya estaba renderizado

    try {
      const response = await API.graphql(graphqlOperation(listTasksQuery));
      const events = response.data.listTasks.items.map(task => ({
        title: task.title,
        date: task.dueDate
      }));

      const calendar = new FullCalendar.Calendar(calendarEl, {
        initialView: 'dayGridMonth',
        events
      });

      calendar.render();
    } catch (error) {
      console.error("Error cargando eventos:", error);
    }
  };

  window.saveEvent = async function () {
    const title = document.getElementById('eventTitle').value;
    const dueDate = document.getElementById('eventDate').value;

    if (!title || !dueDate) {
      alert("Completa todos los campos");
      return;
    }

    try {
      await API.graphql(graphqlOperation(createTaskMutation, {
        input: {
          title,
          description: '',
          status: 'pendiente',
          dueDate,
          userId: 'demo-user' // puedes ajustar esto si usas auth real
        }
      }));

      alert("Evento guardado correctamente");
      window.goBack();
    } catch (error) {
      console.error("Error al guardar:", error);
      alert("Ocurrió un error al guardar el evento");
    }
  };

  // === INICIALIZAR CUANDO EL DOM ESTÉ LISTO ===
  document.addEventListener('DOMContentLoaded', function () {
    window.goBack();
  });
}