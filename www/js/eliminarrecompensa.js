
  (function () {
    // Fallback rápido por si topbar aún no montó
    if (typeof window.currentHome !== "function") {
      window.currentHome = function () {
        try { const h = localStorage.getItem("currentHome"); return h ? JSON.parse(h) : null; }
        catch { return null; }
      };
    }
    const getHome = () => (typeof window.getCurrentHome === "function" ? window.getCurrentHome() : window.currentHome());

    const gql = window.gql;
    if (typeof gql !== "function") {
      alert("No se encontró window.gql. Asegúrate de cargar js/auth.js antes.");
      return;
    }

    // --------- Queries / Mutations ----------
    const Q_RECOMPENSAS_BY_HOGAR = /* GraphQL */ `
      query RecompensasByHogar($hogarId: ID!, $limit: Int, $nextToken: String) {
        recompensasByHogar(hogarId: $hogarId, limit: $limit, nextToken: $nextToken) {
          items { id nombre puntos activa }
          nextToken
        }
      }
    `;

    const M_DELETE_RECOMPENSA = /* GraphQL */ `
      mutation DeleteRecompensa($input: DeleteRecompensaInput!) {
        deleteRecompensa(input: $input) { id nombre }
      }
    `;

    // --------- Utilidades ----------
    const $ = (sel) => document.querySelector(sel);
    const progress = $("#progress");
    const btnEliminarTodas = $("#btnEliminarTodas");
    const btnEliminarSeleccionada = $(".btn-eliminar");

    function setBusy(isBusy, msg = "") {
      btnEliminarTodas.disabled = isBusy;
      btnEliminarSeleccionada.disabled = isBusy;
      if (isBusy) {
        progress.style.display = "block";
        progress.textContent = msg || "Procesando…";
      } else {
        progress.style.display = "none";
        progress.textContent = "";
      }
    }

    function chunk(arr, size) {
      const out = [];
      for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
      return out;
    }

    // --------- Cargar TODAS (activas e inactivas) con paginación ----------
    async function cargarRecompensas() {
      const home = getHome();
      if (!home?.id) return alert("Selecciona un hogar en la barra superior.");

      const select = document.getElementById("recompensa");
      select.innerHTML = `<option value="">— Selecciona —</option>`;

      try {
        let nextToken = null;
        const all = [];
        do {
          const res = await gql(Q_RECOMPENSAS_BY_HOGAR, { hogarId: home.id, limit: 200, nextToken });
          const page = res?.recompensasByHogar?.items || [];
          all.push(...page);
          nextToken = res?.recompensasByHogar?.nextToken || null;
        } while (nextToken);

        all
          .filter(Boolean)
          .sort((a,b) => (a.nombre || "").localeCompare(b.nombre || ""))
          .forEach(r => {
            const opt = document.createElement("option");
            opt.value = r.id;
            opt.textContent = `${r.nombre} (${r.puntos} pts${r.activa ? "" : " · inactiva"})`;
            select.appendChild(opt);
          });

        if (all.length === 0) {
          const opt = document.createElement("option");
          opt.value = "";
          opt.textContent = "No hay recompensas en este hogar";
          select.appendChild(opt);
        }
      } catch (e) {
        console.error("Error al cargar recompensas:", e);
        alert("No se pudieron cargar las recompensas.");
      }
    }

    // --------- Eliminar una (form) ----------
    async function onSubmit(ev) {
      ev.preventDefault();
      const sel = document.getElementById("recompensa");
      const id = sel.value;
      if (!id) return alert("Debes seleccionar una recompensa.");

      const confirmar = confirm("¿Seguro que deseas eliminar esta recompensa? Esta acción no se puede deshacer.");
      if (!confirmar) return;

      try {
        setBusy(true, "Eliminando recompensa seleccionada…");
        await gql(M_DELETE_RECOMPENSA, { input: { id } });
        alert("Recompensa eliminada correctamente ✅");
        await cargarRecompensas();
      } catch (e) {
        console.error(e);
        alert(e?.errors?.[0]?.message || e?.message || "No se pudo eliminar la recompensa.");
      } finally {
        setBusy(false);
      }
    }

    // --------- Eliminar TODAS ----------
    async function eliminarTodas() {
      const home = getHome();
      if (!home?.id) return alert("Selecciona un hogar en la barra superior.");

      // 1) Obtener todas primero
      setBusy(true, "Leyendo recompensas…");
      let nextToken = null;
      const all = [];
      try {
        do {
          const res = await gql(Q_RECOMPENSAS_BY_HOGAR, { hogarId: home.id, limit: 200, nextToken });
          const page = res?.recompensasByHogar?.items || [];
          all.push(...page);
          nextToken = res?.recompensasByHogar?.nextToken || null;
        } while (nextToken);
      } catch (e) {
        console.error(e);
        setBusy(false);
        return alert("No se pudieron leer las recompensas.");
      }

      if (!all.length) {
        setBusy(false);
        return alert("No hay recompensas que eliminar.");
      }

      // 2) Doble confirmación
      const total = all.length;
      if (!confirm(`Vas a eliminar ${total} recompensas (activas e inactivas). ¿Seguro?`)) { setBusy(false); return; }
      const texto = prompt('Escribe ELIMINAR para confirmar el borrado masivo:');
      if (texto !== 'ELIMINAR') { setBusy(false); return alert("Operación cancelada."); }

      // 3) Borrado en lotes
      try {
        const batches = chunk(all, 10); // lotes de 10 para ir tranquilos
        let done = 0;

        for (let i = 0; i < batches.length; i++) {
          const batch = batches[i];
          setBusy(true, `Eliminando… ${done}/${total}`);

          await Promise.allSettled(
            batch.map(item => gql(M_DELETE_RECOMPENSA, { input: { id: item.id } }))
          );

          done += batch.length;
          setBusy(true, `Eliminando… ${done}/${total}`);
        }

        alert(`Listo ✅ Se eliminaron (intentado) ${total} recompensas.`);
        await cargarRecompensas();
      } catch (e) {
        console.error(e);
        alert("Hubo errores durante el borrado masivo. Revisa la consola para más detalles.");
      } finally {
        setBusy(false);
      }
    }

    // --------- Init ----------
    window.addEventListener("DOMContentLoaded", () => {
      cargarRecompensas();
      document.getElementById("formEliminarRecompensa").addEventListener("submit", onSubmit);
      document.getElementById("btnEliminarTodas").addEventListener("click", eliminarTodas);
      window.addEventListener("homeChanged", cargarRecompensas);
    });
  })();