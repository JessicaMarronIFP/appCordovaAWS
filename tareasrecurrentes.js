// ================= Lógica =================
(function () {
  // Utilidades básicas
  const esES = new Intl.DateTimeFormat("es-ES", { dateStyle: "medium" });

  function hoyISO() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function aISODate(d) {
    if (typeof d === "string") return d;
    const dd = new Date(d);
    const y = dd.getFullYear();
    const m = String(dd.getMonth() + 1).padStart(2, "0");
    const day = String(dd.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function joinDefined(obj) {
    return Object.fromEntries(
      Object.entries(obj).filter(([_, v]) => v !== undefined && v !== null)
    );
  }

  // ================= TOAST (mensaje flotante) =================
  function ensureToast() {
    let t = document.getElementById("toast");
    if (t) return t;

    t = document.createElement("div");
    t.id = "toast";

    const root = document.getElementById("toastRoot") || document.body;
    root.appendChild(t);
    return t;
  }

  function notify(msg, type = "success") {
    const t = ensureToast();
    t.classList.remove("toast-success", "toast-warn", "toast-error", "show");

    if (type === "error") t.classList.add("toast-error");
    else if (type === "warn") t.classList.add("toast-warn");
    else t.classList.add("toast-success");

    t.textContent = msg;

    requestAnimationFrame(() => t.classList.add("show"));

    clearTimeout(t._hideTimer);
    t._hideTimer = setTimeout(() => t.classList.remove("show"), 2400);
  }

  // ================= RESUMEN BONITO (runSummary) =================
  function logEl() {
    return document.getElementById("log");
  }
  function toggleBtn() {
    return document.getElementById("btnToggleLog");
  }

  function setDetailsLog(msg, append = true) {
    const pre = logEl();
    if (!pre) return;
    pre.textContent = append ? pre.textContent + "\n" + msg : msg;
    pre.scrollTop = pre.scrollHeight;
  }

  function setSummary({ creadas = 0, omitidas = 0, meta = "—", title = null }) {
    const c = document.getElementById("statCreadas");
    const o = document.getElementById("statOmitidas");
    const m = document.getElementById("runMeta");
    const t = document.querySelector(".run-summary__title");

    if (c) c.textContent = String(creadas);
    if (o) o.textContent = String(omitidas);
    if (m) m.textContent = meta;
    if (t && title !== null) t.textContent = title;
  }

  function ensureDetailsHiddenByDefault() {
    const pre = logEl();
    const btn = toggleBtn();
    if (!pre || !btn) return;

    pre.hidden = true;
    btn.textContent = "Ver detalles";
    btn.setAttribute("aria-expanded", "false");

    btn.addEventListener("click", () => {
      const willShow = pre.hidden;
      pre.hidden = !willShow;
      btn.textContent = willShow ? "Ocultar detalles" : "Ver detalles";
      btn.setAttribute("aria-expanded", willShow ? "true" : "false");
      if (willShow) pre.scrollTop = pre.scrollHeight;
    });
  }

  // ================= MAPS en memoria para "Asignado" =================
  let MAP_USUARIOS = {}; // { [usuarioId]: nombre }
  let MAP_JUNIORS = {}; // { [juniorId]: nombre }

  function nombreAsignadoDesdeMap({ usuarioId, juniorId }) {
    if (usuarioId)
      return (
        MAP_USUARIOS[usuarioId] || "Usuario " + String(usuarioId).slice(0, 8)
      );
    if (juniorId)
      return MAP_JUNIORS[juniorId] || "Junior " + String(juniorId).slice(0, 8);
    return "—";
  }

  // Devuelve el nombre a partir del select "Asignar a"
  function nombreAsignadoDesdeSelect({ usuarioId, juniorId }) {
    const sel = document.getElementById("asignado");
    if (!sel) return "";

    const id = usuarioId || juniorId;
    const prefix = usuarioId ? "U:" : juniorId ? "J:" : "";
    if (!id || !prefix) return "";

    const opt = sel.querySelector(`option[value="${prefix}${id}"]`);
    return opt ? opt.textContent || "" : "";
  }

  const gql = window.gql;
  if (typeof gql !== "function") {
    alert("No se encontró window.gql. Asegúrate de cargar js/auth.js antes.");
    return;
  }

  // ================= GraphQL =================
  const Q_USUARIOS_HOGAR = /* GraphQL */ `
    query UsuariosDeHogar($hogarId: ID!) {
      usuarioHogarByHogar(hogarId: $hogarId) {
        items { id rol usuarioId usuario { id nombre } }
      }
    }
  `;
  const Q_JUNIORS_HOGAR = /* GraphQL */ `
    query JuniorsDeHogar($hogarId: ID!) {
      juniorHogarByHogar(hogarId: $hogarId) {
        items { id rol junior { id nombre id } }
      }
    }
  `;
  const Q_REGLAS_BY_HOGAR = /* GraphQL */ `
    query Reglas($hogarId: ID!) {
      tareasRecurrentesByHogar(hogarId: $hogarId) {
        items {
          id hogarId tareaId usuarioId juniorId tipoRecurrencia diasSemana hora fechaInicio fechaFin puntosOverride activa createdAt updatedAt
        }
      }
    }
  `;
  const M_CREATE_REGLA = /* GraphQL */ `
    mutation CreateTR($input: CreateTareaRecurrenteInput!){
      createTareaRecurrente(input:$input){ id }
    }
  `;
  const M_UPDATE_REGLA = /* GraphQL */ `
    mutation UpdateTR($input: UpdateTareaRecurrenteInput!){
      updateTareaRecurrente(input:$input){ id }
    }
  `;
  const M_DELETE_REGLA = /* GraphQL */ `
    mutation DeleteTR($input: DeleteTareaRecurrenteInput!){
      deleteTareaRecurrente(input:$input){ id }
    }
  `;
  const M_CREATE_TAREA = /* GraphQL */ `
    mutation CreateTarea($input: CreateTareaInput!) {
      createTarea(input:$input){ id titulo fecha usuarioId juniorId hogarId descripcion }
    }
  `;
  const Q_TAREAS_BY_HOGAR = /* GraphQL */ `
    query TareasByHogar($hogarId: ID!, $filter: ModelTareaFilterInput){
      tareasByHogar(hogarId: $hogarId, filter:$filter){
        items{ id titulo fecha usuarioId juniorId hogarId descripcion }
      }
    }
  `;

  // ================= Carga de miembros para selector Asignado =================
  async function cargarMiembros() {
    const sel = document.getElementById("asignado");
    sel.innerHTML = '<option value="">Cargando…</option>';

    const home = (window.getCurrentHome && window.getCurrentHome()) || null;
    if (!home?.id) throw new Error("Selecciona un hogar en la barra superior.");

    const [dataU, dataJ] = await Promise.all([
      gql(Q_USUARIOS_HOGAR, { hogarId: home.id }),
      gql(Q_JUNIORS_HOGAR, { hogarId: home.id }),
    ]);

    sel.innerHTML = "";

    const optNone = document.createElement("option");
    optNone.value = "";
    optNone.textContent = "— Sin asignar —";
    sel.appendChild(optNone);

    const usuarios = (dataU?.usuarioHogarByHogar?.items || [])
      .map((i) =>
        i?.usuario
          ? i.usuario
          : i?.usuarioId
          ? { id: i.usuarioId, nombre: "Usuario " + String(i.usuarioId).slice(0, 8) }
          : null
      )
      .filter(Boolean);

    const juniors = (dataJ?.juniorHogarByHogar?.items || [])
      .map((i) => i?.junior)
      .filter(Boolean);

    // rellenar mapas
    MAP_USUARIOS = Object.fromEntries(usuarios.map((u) => [u.id, u.nombre || u.id]));
    MAP_JUNIORS = Object.fromEntries(juniors.map((j) => [j.id, j.nombre || j.id]));

    const ogU = document.createElement("optgroup");
    ogU.label = "Usuarios";
    (usuarios.length ? usuarios : [{ id: "", nombre: "— No hay usuarios —", _d: true }]).forEach(
      (u) => {
        const o = document.createElement("option");
        if (u._d) {
          o.disabled = true;
          o.textContent = u.nombre;
        } else {
          o.value = "U:" + u.id;
          o.textContent = u.nombre || u.id;
        }
        ogU.appendChild(o);
      }
    );
    sel.appendChild(ogU);

    const ogJ = document.createElement("optgroup");
    ogJ.label = "Juniors";
    (juniors.length ? juniors : [{ id: "", nombre: "— No hay juniors —", _d: true }]).forEach(
      (j) => {
        const o = document.createElement("option");
        if (j._d) {
          o.disabled = true;
          o.textContent = j.nombre;
        } else {
          o.value = "J:" + j.id;
          o.textContent = j.nombre || j.id;
        }
        ogJ.appendChild(o);
      }
    );
    sel.appendChild(ogJ);
  }

  // ================= Persistencia local de meta por regla =================
  function getReglaMeta(id) {
    try {
      return JSON.parse(localStorage.getItem("TR_META_" + id)) || null;
    } catch {
      return null;
    }
  }
  function setReglaMeta(id, meta) {
    try {
      localStorage.setItem("TR_META_" + id, JSON.stringify(meta || {}));
    } catch {}
  }

  // ================= CRUD UI =================
  function limpiarFormulario() {
    document.getElementById("reglaId").value = "";
    document.getElementById("titulo").value = "";
    document.getElementById("descripcion").value = "";
    document.getElementById("asignado").selectedIndex = 0;
    document.getElementById("tipo").value = "semanal";
    document.querySelectorAll("#diasSemana input").forEach((el) => (el.checked = false));
    document.getElementById("fechaInicio").value = hoyISO();
    document.getElementById("caducaDias").value = "";
    document.getElementById("diaMes").value = "";
    document.getElementById("prioridad").value = "media";
    document.getElementById("puntosOverride").value = "";
    document.getElementById("activa").checked = true;
    document.getElementById("cancelarEdicion").style.display = "none";
    document.getElementById("btnGuardar").textContent = "Guardar regla";
    actualizarUIporTipo();
  }

  function renderReglas(list) {
    const mount = document.getElementById("reglas");
    mount.innerHTML = "";
    if (!list?.length) {
      const div = document.createElement("div");
      div.className = "muted";
      div.textContent = "No hay reglas todavía.";
      mount.appendChild(div);
      return;
    }

    list.forEach((r) => {
      const row = document.createElement("div");
      row.className = "row";
      const left = document.createElement("div");
      const right = document.createElement("div");

      const title = document.createElement("div");
      title.className = "title";
      const metaTitle = getReglaMeta(r.id);
      title.textContent = (metaTitle && metaTitle.titulo) || r.titulo || "(sin título)";

      const detalles = [];
      detalles.push({ label: "Tipo", value: r.tipoRecurrencia || "—" });

      // Asignado siempre
      detalles.push({
        label: "Asignado",
        value: nombreAsignadoDesdeMap({ usuarioId: r.usuarioId, juniorId: r.juniorId }),
      });

      const metaR = getReglaMeta(r.id) || {};

      if (r.tipoRecurrencia === "mensual" && metaR.diaMes) {
        detalles.push({ label: "Día mes", value: metaR.diaMes });
      }

      if (r.tipoRecurrencia === "semanal" && r.diasSemana?.length) {
        const map = { 0: "D", 1: "L", 2: "M", 3: "X", 4: "J", 5: "V", 6: "S" };
        detalles.push({
          label: "Días",
          value: r.diasSemana.map((n) => map[n] || n).join(", "),
        });
      }

      if (metaR.expiraDias) detalles.push({ label: "Caduca en", value: metaR.expiraDias + " días" });
      if ((metaR.prioridad || "").trim()) detalles.push({ label: "Prioridad", value: metaR.prioridad });
      if (r.fechaInicio) detalles.push({ label: "Inicio", value: esES.format(new Date(r.fechaInicio)) });
      if (r.puntosOverride != null) detalles.push({ label: "Puntos", value: r.puntosOverride });

      const subtitle = document.createElement("div");
      subtitle.className = "subtitle";
      subtitle.innerHTML = detalles
        .map((d) => `<span class="tag"><strong>${d.label}:</strong> ${d.value}</span>`)
        .join(" ");

      left.appendChild(title);
      left.appendChild(subtitle);

      // Acciones
      const actions = document.createElement("div");
      actions.className = "fila";

      const btnEdit = document.createElement("button");
      btnEdit.className = "btn btn-ghost";
      btnEdit.textContent = "Editar";
      btnEdit.addEventListener("click", () => {
        document.getElementById("reglaId").value = r.id;
        const metaEdit = getReglaMeta(r.id) || {};
        document.getElementById("titulo").value = metaEdit.titulo || r.titulo || "";
        document.getElementById("descripcion").value = metaEdit.descripcion || r.descripcion || "";
        document.getElementById("prioridad").value = metaEdit.prioridad || "media";

        // asignado
        const sel = document.getElementById("asignado");
        const v = r.usuarioId ? "U:" + r.usuarioId : r.juniorId ? "J:" + r.juniorId : "";
        if (v) sel.value = v;

        document.getElementById("tipo").value = r.tipoRecurrencia || "semanal";
        actualizarUIporTipo();

        document.querySelectorAll("#diasSemana input").forEach((el) => {
          el.checked = (r.diasSemana || []).includes(Number(el.value));
        });

        document.getElementById("fechaInicio").value = aISODate(r.fechaInicio);
        document.getElementById("caducaDias").value = metaEdit.expiraDias || "";
        document.getElementById("diaMes").value = metaEdit.diaMes || "";
        document.getElementById("puntosOverride").value = r.puntosOverride ?? "";
        document.getElementById("activa").checked = !!r.activa;

        document.getElementById("cancelarEdicion").style.display = "inline-block";
        document.getElementById("btnGuardar").textContent = "Actualizar regla";
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
      actions.appendChild(btnEdit);

      const btnRunOne = document.createElement("button");
      btnRunOne.className = "btn btn-ghost";
      btnRunOne.textContent = "Crear hoy";
      btnRunOne.addEventListener("click", () => runDisparador([r], { force: true }));
      actions.appendChild(btnRunOne);

      const btnDel = document.createElement("button");
      btnDel.className = "btn btn-ghost danger";
      btnDel.textContent = "Eliminar";
      btnDel.addEventListener("click", async () => {
        if (!confirm("¿Eliminar esta regla?")) return;
        await gql(M_DELETE_REGLA, { input: { id: r.id } });
        setDetailsLog(`Regla eliminada ${r.id}`);
        await recargar();
      });
      actions.appendChild(btnDel);

      right.appendChild(actions);

      row.appendChild(left);
      row.appendChild(right);
      mount.appendChild(row);
    });
  }

  async function recargar() {
    const home = (window.getCurrentHome && window.getCurrentHome()) || null;
    if (!home?.id) {
      alert("Selecciona un hogar en la barra superior.");
      return;
    }

    const data = await gql(Q_REGLAS_BY_HOGAR, { hogarId: home.id });
    const items = data?.tareasRecurrentesByHogar?.items || [];
    renderReglas(items.sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))));
  }

  // ================= Guardado de regla =================
  async function onSubmitRegla(ev) {
    ev.preventDefault();
    const home = (window.getCurrentHome && window.getCurrentHome()) || null;
    if (!home?.id) return alert("Selecciona un hogar en la barra superior.");
    const id = document.getElementById("reglaId").value || undefined;

    const asignadoVal = document.getElementById("asignado").value || "";
    let usuarioId = null,
      juniorId = null;
    if (asignadoVal.startsWith("U:")) usuarioId = asignadoVal.slice(2);
    if (asignadoVal.startsWith("J:")) juniorId = asignadoVal.slice(2);

    const tipoRecurrencia = document.getElementById("tipo").value;
    const diasSemana = Array.from(document.querySelectorAll("#diasSemana input:checked")).map((el) =>
      Number(el.value)
    );

    const inputBase = joinDefined({
      id,
      hogarId: home.id,
      tareaId: "TPL_" + Math.random().toString(36).slice(2),
      usuarioId,
      juniorId,
      tipoRecurrencia,
      diasSemana: tipoRecurrencia === "semanal" ? diasSemana : [],
      fechaInicio: document.getElementById("fechaInicio").value,
      fechaFin: null,
      puntosOverride: document.getElementById("puntosOverride").value
        ? Number(document.getElementById("puntosOverride").value)
        : null,
      activa: document.getElementById("activa").checked,
    });

    if (!usuarioId && !juniorId) return alert("Debes asignar la regla a un usuario o junior.");
    if (tipoRecurrencia === "semanal" && !diasSemana.length) return alert("Selecciona al menos un día de la semana.");
    if (tipoRecurrencia === "mensual") {
      const dm = Number(document.getElementById("diaMes").value || 0);
      if (!dm || dm < 1 || dm > 31) return alert("Indica un día del mes válido (1-31).");
    }

    try {
      if (!id) {
        const res = await gql(M_CREATE_REGLA, { input: inputBase });
        const newId = res?.createTareaRecurrente?.id;

        if (newId) {
          setReglaMeta(newId, {
            titulo: document.getElementById("titulo").value || "",
            descripcion: document.getElementById("descripcion").value || "",
            expiraDias: document.getElementById("caducaDias").value || "",
            diaMes: document.getElementById("diaMes").value || "",
            prioridad: document.getElementById("prioridad").value || "media",
          });
        }

        setDetailsLog("Regla creada ✅");
        notify("✅ Regla creada correctamente");
      } else {
        await gql(M_UPDATE_REGLA, { input: inputBase });
        const rid = document.getElementById("reglaId").value;

        if (rid) {
          setReglaMeta(rid, {
            titulo: document.getElementById("titulo").value || "",
            descripcion: document.getElementById("descripcion").value || "",
            expiraDias: document.getElementById("caducaDias").value || "",
            diaMes: document.getElementById("diaMes").value || "",
            prioridad: document.getElementById("prioridad").value || "media",
          });
        }

        setDetailsLog("Regla actualizada ✅");
        notify("✅ Regla actualizada correctamente");
      }

      limpiarFormulario();
      await recargar();
    } catch (e) {
      console.error(e);
      const msg =
        e?.message || (e?.errors && e.errors[0] && e.errors[0].message) || "Error inesperado";
      alert("No se pudo guardar la regla: " + msg);
      setDetailsLog("❌ Error al guardar: " + msg);
      notify("❌ Error: " + msg, "error");
    }
  }

  // ================= Disparador =================
  function coincideHoy(regla) {
    if (!regla?.activa) return false;
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);

    const fi = regla.fechaInicio ? new Date(regla.fechaInicio) : null;
    const ff = regla.fechaFin ? new Date(regla.fechaFin) : null;
    if (fi && hoy < new Date(fi.setHours(0, 0, 0, 0))) return false;
    if (ff && hoy > new Date(ff.setHours(0, 0, 0, 0))) return false;

    const dow = hoy.getDay();
    if (regla.tipoRecurrencia === "diaria") return true;
    if (regla.tipoRecurrencia === "semanal") {
      return Array.isArray(regla.diasSemana) && regla.diasSemana.includes(dow);
    }
    if (regla.tipoRecurrencia === "mensual") {
      const meta = getReglaMeta(regla.id) || {};
      const diaElegido = Number(meta.diaMes) || (fi ? fi.getDate() : hoy.getDate());
      return hoy.getDate() === diaElegido;
    }
    return false;
  }

  // Fechas locales seguras (sin UTC)
  function parseISODateLocal(isoDate) {
    const [y, m, d] = isoDate.split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    dt.setHours(0, 0, 0, 0);
    return dt;
  }
  function toISODateLocal(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function nextFechaDesdeRegla(r, hoyStr, opts = {}) {
    const base = parseISODateLocal(hoyStr);
    const expiraDias = Number(opts.expiraDias || 0);
    if (expiraDias > 0) {
      const d = new Date(base);
      d.setDate(d.getDate() + expiraDias);
      return toISODateLocal(d);
    }

    if (r.tipoRecurrencia === "diaria") {
      const d = new Date(base);
      d.setDate(d.getDate() + 1);
      return toISODateLocal(d);
    }

    if (r.tipoRecurrencia === "semanal") {
      const dowToday = base.getDay();
      const dias = Array.isArray(r.diasSemana) && r.diasSemana.length ? r.diasSemana.slice().sort() : [];
      if (!dias.length) {
        const d = new Date(base);
        d.setDate(d.getDate() + 7);
        return toISODateLocal(d);
      }
      for (let i = 1; i <= 7; i++) {
        const cand = (dowToday + i) % 7;
        if (dias.includes(cand)) {
          const d = new Date(base);
          d.setDate(d.getDate() + i);
          return toISODateLocal(d);
        }
      }
      const d = new Date(base);
      d.setDate(d.getDate() + 7);
      return toISODateLocal(d);
    }

    if (r.tipoRecurrencia === "mensual") {
      const diaRef =
        Number(opts.diaMes) ||
        (r.fechaInicio ? parseISODateLocal(r.fechaInicio).getDate() : base.getDate());
      const y = base.getFullYear();
      const m = base.getMonth();
      const next = new Date(y, m + 1, diaRef);
      next.setHours(0, 0, 0, 0);
      return toISODateLocal(next);
    }

    const d = new Date(base);
    d.setDate(d.getDate() + 1);
    return toISODateLocal(d);
  }

  async function tareasDeHoy(hogarId) {
    const today = hoyISO();
    const data = await gql(Q_TAREAS_BY_HOGAR, { hogarId, filter: { fecha: { eq: today } } });
    return data?.tareasByHogar?.items || [];
  }

  async function runDisparador(reglasFiltradas, opts = {}) {
    const force = !!opts.force;
    const home = (window.getCurrentHome && window.getCurrentHome()) || null;
    if (!home?.id) return alert("Selecciona un hogar en la barra superior.");

    const startAt = new Date();
    setSummary({
      creadas: 0,
      omitidas: 0,
      title: "Ejecutando…",
      meta: "Última ejecución: " + startAt.toLocaleString(),
    });

    // ✅ SOLO CAMBIO DE TEXTO (log)
    setDetailsLog(`📅 Ejecución del ${startAt.toLocaleString()}`, false);

    const data = await gql(Q_REGLAS_BY_HOGAR, { hogarId: home.id });
    const reglas = (data?.tareasRecurrentesByHogar?.items || []).filter(
      (r) => !reglasFiltradas || reglasFiltradas.some((rr) => rr.id === r.id)
    );

    const hoy = hoyISO();
    const ya = await tareasDeHoy(home.id);

    // Index idempotente por Regla + asignación + fecha (usa tag en descripción [TR:<id>])
    const yaSet = new Set();
    ya.forEach((t) => {
      const m = (t.descripcion || "").match(/\[TR:([^\]]+)\]/);
      const rid = m ? m[1] : "";
      const k = [home.id, rid, t.usuarioId || "", t.juniorId || "", t.fecha].join("#");
      yaSet.add(k);
    });

    let creadas = 0,
      omitidas = 0;

    for (const r of reglas) {
      // ⬅️ primero obtenemos el título (SOLO lectura)
      const metaR = getReglaMeta(r.id) || {};
      const titulo = metaR.titulo || "Tarea recurrente";

      // ⬅️ ahora ya podemos usarlo en el log
      if (!force && !coincideHoy(r)) {
        omitidas++; // ✅ contar también las que hoy no tocan
        setDetailsLog(`⏭️ Hoy no toca: ${titulo}`);
        continue;
      }

      // ⬅️ el resto queda EXACTAMENTE igual
      const descripcion = metaR.descripcion || null;
      const expiraDias = metaR.expiraDias ? Number(metaR.expiraDias) : 0;
      const diaMes = metaR.diaMes ? Number(metaR.diaMes) : undefined;
      const prioridad = metaR.prioridad || "media";

      const key = [home.id, r.id, r.usuarioId || "", r.juniorId || "", hoy].join("#");
      if (yaSet.has(key)) {
        omitidas++;
        // ✅ SOLO CAMBIO DE TEXTO (log)
        setDetailsLog(`⚠️ Ya estaba creada hoy: ${titulo}`);
        continue;
      }

      const descripcionFinal = ((descripcion || "") + ` [TR:${r.id}]`).trim();

      const input = joinDefined({
        titulo,
        descripcion: descripcionFinal,
        fecha: hoy,
        fechaLimite: nextFechaDesdeRegla(r, hoy, { expiraDias, diaMes }),
        estado: "en_progreso",
        prioridad,
        puntuacion: r.puntosOverride ?? 0,
        hogarId: home.id,
        usuarioId: r.usuarioId || null,
        juniorId: r.juniorId || null,
      });

      await gql(M_CREATE_TAREA, { input });
      creadas++;

      const asignadoNombre = nombreAsignadoDesdeSelect({ usuarioId: r.usuarioId, juniorId: r.juniorId });
      // ✅ SOLO CAMBIO DE TEXTO (log)
      setDetailsLog(`✅ Creada: ${titulo} · Asignada a ${asignadoNombre || "—"}`);
      notify(`✅ Tarea creada: ${titulo}\n👤 Asignada a: ${asignadoNombre || "—"}`);
    }

    // ✅ SOLO CAMBIO DE TEXTO (log)
    setDetailsLog(`📌 Resumen: ${creadas} creadas · ${omitidas} omitidas`);

    setSummary({
      creadas,
      omitidas,
      title: creadas > 0 ? "Completado ✅" : "Completado (sin nuevas tareas)",
      meta: "Última ejecución: " + new Date().toLocaleString(),
    });

    if (creadas > 0) notify(`Creadas: ${creadas} · Omitidas: ${omitidas}`);
    else notify(`Creadas: 0 · Omitidas: ${omitidas}`, "warn");
  }

  function simular() {
    const home = (window.getCurrentHome && window.getCurrentHome()) || null;
    if (!home?.id) return alert("Selecciona un hogar en la barra superior.");
    setDetailsLog("--- Simulación ---", false);

    gql(Q_REGLAS_BY_HOGAR, { hogarId: home.id }).then((data) => {
      const reglas = data?.tareasRecurrentesByHogar?.items || [];
      reglas.forEach((r) => {
        const aplica = coincideHoy(r);
        setDetailsLog(`· ${r.id} (${r.tipoRecurrencia}) ${aplica ? "✅ aplica hoy" : "— no aplica hoy"}`);
      });
    });
  }

  function actualizarUIporTipo() {
    const tipo = document.getElementById("tipo").value;
    const wDias = document.getElementById("wrapDiasSemana");
    const wDiaMes = document.getElementById("wrapDiaMes");
    const wCaduca = document.getElementById("wrapCaducaDias");

    if (tipo === "semanal") {
      wDias.style.display = "";
      wDiaMes.style.display = "none";
      wCaduca.style.display = "";
    } else if (tipo === "mensual") {
      wDias.style.display = "none";
      wDiaMes.style.display = "";
      wCaduca.style.display = "";
      const dm = document.getElementById("diaMes");
      if (!dm.value) dm.value = String(new Date().getDate());
    } else {
      // diaria
      wDias.style.display = "none";
      wDiaMes.style.display = "none";
      wCaduca.style.display = "none";
    }
  }

  async function mountTopbarSafe() {
    const mount = document.getElementById("site-topbar");
    if (!mount) return;

    // Si ya hay contenido, solo inicializa/refresca
    if (mount.children.length) {
      if (window.initTopbar) await window.initTopbar(mount);
      if (window.refreshTopbar) await window.refreshTopbar(mount);
      return;
    }

    // Cargar HTML del topbar
    const html = await fetch("topbar.html").then((r) => r.text());
    mount.innerHTML = html;

    if (window.initTopbar) await window.initTopbar(mount);
    if (window.refreshTopbar) await window.refreshTopbar(mount);
  }

  // ================= Boot =================
  window.addEventListener("DOMContentLoaded", async () => {
    try {
      await (window.Auth?.currentSession?.() || Promise.resolve());
    } catch {}
    try {
      await (window.Auth?.currentSession?.() || Promise.resolve());
    } catch {}

    // ✅ TOPBAR primero
    await mountTopbarSafe();

    ensureDetailsHiddenByDefault();
    setSummary({
      creadas: 0,
      omitidas: 0,
      title: "Listo ✅",
      meta: "Aún no se ha ejecutado hoy",
    });

    // Inputs iniciales (con seguridad)
    const fechaInicioEl = document.getElementById("fechaInicio");
    if (fechaInicioEl) fechaInicioEl.value = hoyISO();

    actualizarUIporTipo();

    // Cargas
    await cargarMiembros();
    await recargar();

    // Listeners (TODOS con ?. por si falta algún elemento)
    document.getElementById("formRegla")?.addEventListener("submit", onSubmitRegla);
    document.getElementById("cancelarEdicion")?.addEventListener("click", limpiarFormulario);
    document.getElementById("btnRun")?.addEventListener("click", () => runDisparador());

    // Si NO existe btnSimular en tu HTML, no pasa nada
    document.getElementById("btnSimular")?.addEventListener("click", simular);

    // Tipo
    document.getElementById("tipo")?.addEventListener("change", actualizarUIporTipo);

    // Si cambia de hogar o perfil en la topbar
    window.addEventListener("homeChanged", async () => {
      if (window.pintarEstado) window.pintarEstado();
      await cargarMiembros();
      await recargar();
      setSummary({ creadas: 0, omitidas: 0, title: "Listo ✅", meta: "Hogar cambiado · sin ejecutar" });
      const pre = logEl();
      if (pre) pre.textContent = "Listo.";
    });

    window.addEventListener("profileChanged", async () => {
      if (window.pintarEstado) window.pintarEstado();
      await cargarMiembros();
      await recargar();
      setSummary({ creadas: 0, omitidas: 0, title: "Listo ✅", meta: "Perfil cambiado · sin ejecutar" });
      const pre = logEl();
      if (pre) pre.textContent = "Listo.";
    });
  });
})();
