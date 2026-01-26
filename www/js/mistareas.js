// ===== Lógica ===== 
  
  (function(){
    const gql = window.gql;

    /* ============ GraphQL ============ */
    const Q_TAREAS_USUARIO = `
      query TareasPorUsuario($usuarioId: ID!, $nextToken: String) {
        tareasByUsuario(usuarioId: $usuarioId, limit: 200, nextToken: $nextToken) {
          items { id titulo descripcion fecha fechaLimite estado prioridad hogarId usuarioId juniorId updatedAt }
          nextToken
        }
      }`;
    const Q_TAREAS_JUNIOR = `
      query TareasPorJunior($juniorId: ID!, $nextToken: String) {
        tareasByJunior(juniorId: $juniorId, limit: 200, nextToken: $nextToken) {
          items { id titulo descripcion fecha fechaLimite estado prioridad hogarId usuarioId juniorId updatedAt }
          nextToken
        }
      }`;
    const Q_HOGARES_DE_USUARIO = `
      query HogaresDelUsuario($usuarioId: ID!) {
        usuarioHogarByUsuario(usuarioId: $usuarioId) {
          items { hogar { id nombre } rol }
        }
      }`;
    const Q_HOGARES_DE_JUNIOR = `
      query HogaresDelJunior($juniorId: ID!) {
        juniorHogarByJunior(juniorId: $juniorId) {
          items { hogar { id nombre } rol }
        }
      }`;
    const M_UPDATE_TAREA = `mutation UpdateTarea($input: UpdateTareaInput!) {
      updateTarea(input: $input) { id estado updatedAt }
    }`;
    const M_DELETE_TAREA = `mutation DeleteTarea($input: DeleteTareaInput!) {
      deleteTarea(input: $input) { id }
    }`;

    /* ============ Utils ============ */
    function hoyISO(){const d=new Date();return`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}
    function horasHasta(f){if(!f)return Infinity;const[y,m,d]=f.split('-').map(Number);return(new Date(y,m-1,d,23,59,59)-Date.now())/36e5;}
    function colorSegunTiempo(t){
      const hrs=horasHasta(t.fechaLimite);
      const p=(t.prioridad||"").toLowerCase();
      if(p==="alta"||hrs<=48) return "rojo";
      if(p==="media"||(hrs>48&&hrs<=120)) return "amarillo";
      return "verde";
    }
    function getUrgencia(t){
      const hrs = horasHasta(t.fechaLimite);
      const prio = (t.prioridad || "").toLowerCase();

      // Alta por prioridad
      if (prio === "alta") return { rank: 0, icon: "🔥", label: "Importante" };

      // Alta por tiempo
      if (hrs <= 48) return { rank: 0, icon: "🔥", label: "¡Corre!" };

      // Media por prioridad o tiempo
      if (prio === "media" || (hrs > 48 && hrs <= 120))
        return { rank: 1, icon: "⏳", label: "Vamos bien" };

      // Baja
      return { rank: 2, icon: "🕒", label: "Sin prisa" };
    }

    function estaCaducada(t){return t.fechaLimite && t.fechaLimite<hoyISO();}
    function toast(msg){const t=document.getElementById("toast");t.textContent=msg;t.classList.add("show");clearTimeout(toast._tmr);toast._tmr=setTimeout(()=>t.classList.remove("show"),1800);}
    function byHomeGroup(tasks){const m={};for(const t of tasks){(m[t.hogarId]=m[t.hogarId]||[]).push(t);}return m;}

    /* ============ Item UI ============ */
    function tareaItem(t,opts){
      const {tipo, textoBoton, onValidar, onEliminar, puedeEliminarCad} = opts;
      // tipo: "progreso" | "caducada" | "pendiente"

      const outer = document.createElement("div");
      outer.className = "tarea-wrap";

      const card = document.createElement("div");
      card.className = `tarea ${tipo}`;

      const info = document.createElement("div");
      info.className = "info";

      // Fila superior: título + chip
      const head = document.createElement("div");
      head.className = "info-head";

      const title = document.createElement("span");
      title.className = "titulo-tarea";
      title.textContent = t.titulo || "(sin título)";
      head.appendChild(title);

      // Chip de urgencia solo en progreso
      if (tipo === "progreso") {
        const urg = getUrgencia(t);
        const chip = document.createElement("span");
        chip.className = "urg-chip";
        chip.textContent = `${urg.icon} ${urg.label}`;
        head.appendChild(chip);
      }

      info.appendChild(head);

      // Fila inferior: descripción
      if (t.descripcion) {
   // Fila inferior: descripción (limpia)
const descLimpia = (t.descripcion || "")
  .replace(/\s*\[TR:[^\]]+\]\s*/gi, "")   // quita cualquier [TR:...]
  .trim();

if (descLimpia) {
  const desc = document.createElement("p");
  desc.className = "desc-tarea";
  desc.textContent = descLimpia;
  info.appendChild(desc);
}

      }

      card.appendChild(info);
      outer.appendChild(card);

      // Botones (debajo de la tarjeta)
      if (tipo === "progreso") {
        const acc = document.createElement("div"); acc.className = "acciones";
        const b = document.createElement("button"); b.className = "btn validar"; b.textContent = textoBoton || "Validar tarea";
        b.onclick = () => onValidar?.(t, outer);
        acc.appendChild(b); outer.appendChild(acc);
      }
      if (tipo === "caducada" && puedeEliminarCad) {
        const acc = document.createElement("div"); acc.className = "acciones";
        const b = document.createElement("button"); b.className = "btn eliminar"; b.textContent = "Eliminar";
        b.onclick = () => onEliminar?.(t, outer);
        acc.appendChild(b); outer.appendChild(acc);
      }

      return outer;
    }


    function seccion(titulo, extraClass){
      const box=document.createElement("div"); box.className="seccion";
      const h3=document.createElement("h3"); h3.textContent=titulo; if (extraClass) h3.classList.add(extraClass);
      const lista=document.createElement("div");
      box.append(h3,lista);
      return{box,lista};
    }

    function setSubtituloPerfil(profile, homeMap) {
      const el = document.getElementById("subtituloPerfil");
      if (!el) return;
      let texto = "Perfil no seleccionado";
      if (profile?.type === "JUNIOR") {
        texto = `Perfil: ${profile.nombre || "Junior"} (Junior)`;
      } else {
        texto = `Perfil: ${profile?.nombre || "Yo"} ${
          [...homeMap.values()].some(v => v.rol === "ADMIN") ? "(Admin)" : "(Usuario)"
        }`;
      }
      el.textContent = texto;
    }

    /* ============ Carga principal ============ */
    async function cargarDatosYRender(){
      const profile = window.getCurrentProfile?.();

      // Hogares y roles
      let homeMap=new Map();
      if(profile?.type==="JUNIOR"){
        const r=await gql(Q_HOGARES_DE_JUNIOR,{juniorId:profile.id});
        for(const it of r?.juniorHogarByJunior?.items||[]) homeMap.set(it.hogar.id,{nombre:it.hogar.nombre,rol:it.rol||"JUNIOR"});
      }else{
        const user=await window.Auth.currentAuthenticatedUser();
        const usuarioId=user?.attributes?.sub||user?.username;
        const r=await gql(Q_HOGARES_DE_USUARIO,{usuarioId});
        for(const it of r?.usuarioHogarByUsuario?.items||[]) homeMap.set(it.hogar.id,{nombre:it.hogar.nombre,rol:it.rol||"MIEMBRO"});
      }

      // Subtítulo
      setSubtituloPerfil(profile, homeMap);

      // Tareas del perfil activo
      let tareas=[], next=null;
      if (profile?.type==="JUNIOR") {
        do {
          const r=await gql(Q_TAREAS_JUNIOR,{juniorId:profile.id,nextToken:next});
          tareas=tareas.concat(r?.tareasByJunior?.items||[]);
          next=r?.tareasByJunior?.nextToken||null;
        } while(next);
      } else {
        const user=await window.Auth.currentAuthenticatedUser();
        const usuarioId=user?.attributes?.sub||user?.username;
        do {
          const r=await gql(Q_TAREAS_USUARIO,{usuarioId,nextToken:next});
          tareas=tareas.concat(r?.tareasByUsuario?.items||[]);
          next=r?.tareasByUsuario?.nextToken||null;
        } while(next);
      }

      // Visibles: todo excepto completadas
      const visibles = tareas.filter(t => (t.estado||"").toLowerCase() !== "completada");
      const enValidacion = visibles.filter(t => (t.estado||"").toLowerCase()==="pendiente");
      const restantes    = visibles.filter(t => (t.estado||"").toLowerCase()!=="pendiente");

      const progreso = restantes.filter(t=>!estaCaducada(t)); // “Pendientes / próximas”
      const caducadas = restantes.filter(t=>estaCaducada(t));

      // Agrupación por hogar
      const gProg = byHomeGroup(progreso);
      const gCad  = byHomeGroup(caducadas);
      const gPend = byHomeGroup(enValidacion);

      const root=document.getElementById("contenedorTareas");
      root.innerHTML="";

      // Hogares a pintar
      const hogarIds = new Set([...Object.keys(gProg), ...Object.keys(gCad), ...Object.keys(gPend)]);
      if (!hogarIds.size) {
        const p = document.createElement("p"); p.className = "empty"; p.textContent = "No tienes tareas asignadas.";
        root.appendChild(p);
        return;
      }

      const esJunior = (profile?.type === "JUNIOR");

      for (const hogarId of hogarIds) {
        const grupo=document.createElement("section"); 
        grupo.className="grupo-hogar";

        // Rol y clase de acento
        const rolRaw = homeMap.get(hogarId)?.rol || "MIEMBRO";
        const rolClass = rolRaw === "ADMIN" ? "rol-admin" : (rolRaw === "JUNIOR" ? "rol-junior" : "rol-usuario");
        grupo.classList.add(rolClass);

        // Título con icono
        const h2=document.createElement("h2");
        const img=document.createElement("img");
        img.src = "img/Hogar.png";  // ajusta la ruta si es necesario
        img.alt = "Hogar";
        h2.appendChild(img);
        h2.appendChild(document.createTextNode(homeMap.get(hogarId)?.nombre || "Hogar"));
        grupo.appendChild(h2);

        const esAdmin = (rolRaw === "ADMIN");
        const esJuniorOUsuario = esJunior || !esAdmin;

        // ¿Hogar vacío?
        const count =
          (gProg[hogarId]?.length||0) + (gCad[hogarId]?.length||0) + (gPend[hogarId]?.length||0);
        if (!count) {
          const p = document.createElement("p"); p.className = "empty"; p.textContent = "Nada por aquí ✨";
          grupo.appendChild(p);
          root.appendChild(grupo);
          continue;
        }

        // 1) Pendientes / próximas (progreso)
        if ((gProg[hogarId]||[]).length) {
          const s1 = seccion("Pendientes / próximas", null);

          // Ordenar por urgencia y proximidad
          const arr = [...gProg[hogarId]].sort((a,b)=>{
            const ua=getUrgencia(a), ub=getUrgencia(b);
            if (ua.rank!==ub.rank) return ua.rank-ub.rank;
            return horasHasta(a.fechaLimite)-horasHasta(b.fechaLimite);
          });

          for (const t of arr) {
            const item = tareaItem(t, {
              tipo: "progreso",
              textoBoton: esJuniorOUsuario ? "Completar tarea" : "Validar tarea",
              onValidar: async (tarea, node) => {
                const estadoNuevo = esJuniorOUsuario ? "pendiente" : "completada";
                await gql(M_UPDATE_TAREA, { input: { id: tarea.id, estado: estadoNuevo } });
                if (estadoNuevo === "pendiente") {
                  toast("Enviada a validación");
                  if (!contenedoresPend[hogarId]) contenedoresPend[hogarId] = sPend(listaPend(hogarId)).lista;
                  contenedoresPend[hogarId].appendChild(tareaItem(tarea, { tipo:"pendiente" }));
                } else {
                  toast("Tarea completada");
                }
                node.remove();
              }
            });
            s1.lista.appendChild(item);
          }

          // Leyenda de iconos de urgencia dentro de la sección
          const ley = document.createElement("div");
          ley.className = "legend-icons";
          ley.innerHTML = `
            <span>🔥 Alta </span>
            <span>⏳ Media </span>
            <span>🕒 Baja </span>
          `;
          s1.box.appendChild(ley);

          grupo.appendChild(s1.box);
        }

        // 2) Caducadas (título rojo; Junior no puede borrar)
        if ((gCad[hogarId]||[]).length) {
          const s2 = seccion("Caducadas", "red");
          for (const t of gCad[hogarId]) {
            const item = tareaItem(t, {
              tipo: "caducada",
              puedeEliminarCad: !esJunior,
              onEliminar: async (tarea, node) => {
                if (!confirm("¿Eliminar esta tarea caducada?")) return;
                await gql(M_DELETE_TAREA, { input: { id: tarea.id } });
                node.remove(); toast("Tarea eliminada");
              }
            });
            s2.lista.appendChild(item);
          }
          grupo.appendChild(s2.box);
        }

        // 3) Pendientes de validación (título verde)
        let s3 = null;
        if ((gPend[hogarId]||[]).length) {
          s3 = seccion("Pendientes de validación", "green");
          for (const t of gPend[hogarId]) {
            s3.lista.appendChild( tareaItem(t, { tipo: "pendiente" }) );
          }
          grupo.appendChild(s3.box);
        }

        // Guardar contenedor para poder mover tarjetas al vuelo
        contenedoresPend[hogarId] = s3 ? s3.lista : contenedoresPend[hogarId] || null;

        root.appendChild(grupo);
      }
    }

    // Donde guardamos el contenedor de "Pendientes de validación" por hogar
    const contenedoresPend = {};
    function sPend(lista){ return { lista: lista }; }
    function listaPend(id){ const d=document.createElement("div"); return d; }

    // Init / eventos
    window.addEventListener("DOMContentLoaded", cargarDatosYRender);
    window.addEventListener("profileChanged", cargarDatosYRender);
  })();
  




document.addEventListener("DOMContentLoaded", async () => {
  const atras = document.querySelector(".atras");
  if (!atras) return;

  try {
    // Obtenemos el perfil actual (puede ser Junior o Usuario)
    const profile = typeof window.getCurrentProfile === "function"
      ? window.getCurrentProfile()
      : null;

    // Si es Junior => va a inicio directamente
    if (profile?.type === "JUNIOR") {
      atras.href = "inicio.html";
      return;
    }

    // Si no es junior, comprobamos el hogar activo del topbar
    const home = typeof window.getCurrentHome === "function"
      ? window.getCurrentHome()
      : null;
    const rol = (home?.rol || "").toUpperCase();

    // ADMIN -> tareas.html, cualquier otro -> inicio.html
    atras.href = (rol === "ADMIN") ? "tareas.html" : "inicio.html";

  } catch (e) {
    console.error("Error ajustando botón Atrás:", e);
    // Por defecto, si algo falla, que vaya al inicio
    atras.href = "inicio.html";
  }
});