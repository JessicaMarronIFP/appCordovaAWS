 const $ = s=>document.querySelector(s);
    const statusEl=()=>$('#status');
    const setStatus=(m,e=false)=>{const el=statusEl();el.textContent=m||'';el.style.color=e?'#a00':'#697586';};
    const getParamId=()=>new URL(location.href).searchParams.get('id')||'';
    const toInputDate=v=>v||''; const fromInputDate=v=>v||null;

    // --- contador de tareas ---
    const plural = n => n === 1 ? '1 tarea' : `${n} tareas`;
    const updateCount = () => {
      const el = document.getElementById('countTareas');
      if (!el) return;
      el.textContent = tareas.length ? plural(tareas.length) : 'No hay tareas en este hogar';
    };

    // GraphQL
    const Q_TAREAS_BY_HOGAR=`query TareasByHogar($hogarId:ID!){tareasByHogar(hogarId:$hogarId,limit:1000){items{id titulo descripcion fecha fechaLimite estado prioridad puntuacion hogarId usuarioId juniorId}}}`;
    const Q_GET=`query GetTarea($id:ID!){getTarea(id:$id){id titulo descripcion fecha fechaLimite estado prioridad puntuacion hogarId usuarioId juniorId}}`;
    const M_UPDATE=`mutation UpdateTarea($input:UpdateTareaInput!){updateTarea(input:$input){id}}`;
    const M_DELETE=`mutation DeleteTarea($input:DeleteTareaInput!){deleteTarea(input:$input){id}}`;
    const Q_USUARIOS_HOGAR=`query UsuariosDeHogar($hogarId:ID!){usuarioHogarByHogar(hogarId:$hogarId){items{usuarioId usuario{id nombre}}}}`;
    const Q_JUNIORS_HOGAR=`query JuniorsDeHogar($hogarId:ID!){juniorHogarByHogar(hogarId:$hogarId){items{junior{id nombre}}}}`;

    let tareas=[],tarea=null,nombreUsuarios={},nombreJuniors={},miembrosLoadToken=0,tareasLoadToken=0;

    const toggleForm=en=>{
      $('#btnGuardar').disabled=!en;$('#btnEliminar').disabled=!en;
      ['titulo','descripcion','fecha','fechaLimite','estado','prioridad','puntuacion','asignado'].forEach(i=>{const e=$('#'+i);if(e)e.disabled=!en;});
    };

    async function cargarMiembros(hogarId){
      const token=++miembrosLoadToken;
      const sel=$('#asignado'); sel.innerHTML='<option value="">— Nadie —</option>';
      nombreUsuarios={}; nombreJuniors={};
      const uniq=a=>[...new Map(a.filter(Boolean).map(x=>[x.id,x])).values()];
      try{
        const gql=window.gql;
        const [du,dj]=await Promise.all([gql(Q_USUARIOS_HOGAR,{hogarId}),gql(Q_JUNIORS_HOGAR,{hogarId})]);
        if(token!==miembrosLoadToken)return;
        let usuarios=uniq((du?.usuarioHogarByHogar?.items||[]).map(i=>i?.usuario?i.usuario:(i?.usuarioId?{id:i.usuarioId,nombre:'Usuario '+i.usuarioId.slice(0,8)}:null)));
        let juniors=uniq((dj?.juniorHogarByHogar?.items||[]).map(i=>i?.junior));
        usuarios.forEach(u=>nombreUsuarios[u.id]=u.nombre||u.id);
        juniors.forEach(j=>nombreJuniors[j.id]=j.nombre||j.id);
        if(token!==miembrosLoadToken)return;
        const ogU=document.createElement('optgroup');ogU.label='Usuarios';
        usuarios.forEach(u=>{const o=document.createElement('option');o.value='U:'+u.id;o.textContent=u.nombre;ogU.appendChild(o);});
        sel.appendChild(ogU);
        const ogJ=document.createElement('optgroup');ogJ.label='Juniors';
        juniors.forEach(j=>{const o=document.createElement('option');o.value='J:'+j.id;o.textContent=j.nombre;ogJ.appendChild(o);});
        sel.appendChild(ogJ);
      }catch(e){console.warn('Miembros no cargados',e);}
    }

    async function cargarTareasDeHogar(hogarId,pre){
      const token=++tareasLoadToken;
      const sel=$('#selTarea');
      sel.innerHTML='<option value="">— Selecciona una tarea —</option>';
      tareas=[];tarea=null;toggleForm(false);setStatus('Cargando tareas…');
      try{
        const gql=window.gql;
        const {tareasByHogar}=await gql(Q_TAREAS_BY_HOGAR,{hogarId});
        if(token!==tareasLoadToken)return;
        tareas=(tareasByHogar?.items||[]);
        tareas.sort((a,b)=>String(b.fecha||'').localeCompare(a.fecha||''))
              .forEach(t=>{const o=document.createElement('option');o.value=t.id;o.textContent=t.titulo||'(sin título)';sel.appendChild(o);});
        updateCount(); // <-- contador correcto
        setStatus('');
        const wanted=pre||getParamId();if(wanted){sel.value=wanted;if(sel.value===wanted)onSelectTareaChange();}
      }catch(e){if(token===tareasLoadToken)setStatus('No se pudieron cargar las tareas.',true);}
    }

    function pintarFormulario(t){
      if(!t){toggleForm(false);return;}
    
      // Limpiar marcador técnico de tareas recurrentes (solo visual)

    const descLimpia = (t.descripcion || '').replace(/\[TR:[^\]]+\]/g, '').trim();

      $('#titulo').value = t.titulo || '';
      $('#descripcion').value = descLimpia;

      $('#fecha').value=toInputDate(t.fecha);$('#fechaLimite').value=toInputDate(t.fechaLimite);
      $('#estado').value=t.estado||'pendiente';$('#prioridad').value=t.prioridad||'media';
      $('#puntuacion').value=t.puntuacion??'';
      const sel=$('#asignado');
      if(t.usuarioId&&nombreUsuarios[t.usuarioId])sel.value='U:'+t.usuarioId;
      else if(t.juniorId&&nombreJuniors[t.juniorId])sel.value='J:'+t.juniorId;
      else sel.value='';
      toggleForm(true);
    }

    async function onSelectTareaChange(){
      const id=$('#selTarea').value;
      if(!id){tarea=null;toggleForm(false);setStatus('Elige una tarea para editar.');return;}
      setStatus('Cargando tarea…');
      try{
        const found=tareas.find(x=>x.id===id);
        tarea=found||(await window.gql(Q_GET,{id})).getTarea;
        pintarFormulario(tarea);setStatus('');
      }catch(e){console.error(e);setStatus('No se pudo cargar la tarea.',true);}
    }

    async function onSubmit(ev){
      ev.preventDefault();
      if(!tarea?.id)return;
      $('#btnGuardar').disabled=true;setStatus('Guardando…');
      const s=$('#asignado').value;let usuarioId=null,juniorId=null;
      if(s.startsWith('U:'))usuarioId=s.slice(2);else if(s.startsWith('J:'))juniorId=s.slice(2);
      const input={id:tarea.id,titulo:$('#titulo').value.trim(),descripcion:$('#descripcion').value.trim(),
        fecha:fromInputDate($('#fecha').value),fechaLimite:fromInputDate($('#fechaLimite').value),
        estado:$('#estado').value,prioridad:$('#prioridad').value,puntuacion:$('#puntuacion').value===''?null:Number($('#puntuacion').value),
        usuarioId,juniorId,hogarId:tarea.hogarId};
      try{await window.gql(M_UPDATE,{input});setStatus('Cambios guardados ✔️');}
      catch(e){console.error(e);setStatus('No se pudo guardar. Revisa los datos e inténtalo de nuevo.',true);}
      finally{$('#btnGuardar').disabled=false;}
    }

    async function onEliminar(){
      if(!tarea?.id)return;
      if(!confirm('¿Eliminar esta tarea? Esta acción no se puede deshacer.'))return;
      $('#btnEliminar').disabled=true;setStatus('Eliminando…');
      try{
        await window.gql(M_DELETE,{input:{id:tarea.id}});
        setStatus('Tarea eliminada ✔️');
        const sel=$('#selTarea');
        sel.querySelector(`option[value="${tarea.id}"]`)?.remove();
        sel.value='';
        tareas=tareas.filter(x=>x.id!==tarea.id);
        tarea=null;
        toggleForm(false);
        updateCount(); // <-- actualiza contador tras borrar
      }catch(e){console.error(e);setStatus('No se pudo eliminar.',true);$('#btnEliminar').disabled=false;}
    }

    window.addEventListener('DOMContentLoaded',async()=>{
      try{
        const mount=$('#site-topbar');
        const html=await fetch('topbar.html').then(r=>r.text());
        mount.innerHTML=html;window.initTopbar&&window.initTopbar(mount);window.refreshTopbar&&window.refreshTopbar(mount);
      }catch(e){console.warn(e);}
      $('#formTarea').addEventListener('submit',onSubmit);
      $('#btnEliminar').addEventListener('click',onEliminar);
      $('#selTarea').addEventListener('change',onSelectTareaChange);

      const waitHome=()=>new Promise((res,rej)=>{
        const start=Date.now();(function poll(){
          const h=window.getCurrentHome?.()||window.currentHome?.();
          if(h?.id)return res(h);
          if(Date.now()-start>6000)return rej(new Error('Selecciona un hogar en el topbar.'));
          setTimeout(poll,100);
        })();
      });

      try{const home=await waitHome();await Promise.all([cargarMiembros(home.id),cargarTareasDeHogar(home.id)]);}
      catch(e){setStatus(e.message||'No se pudo iniciar.',true);}

      window.addEventListener('homeChanged',async(ev)=>{
        const h=ev?.detail||window.getCurrentHome?.();
        if(!h?.id)return;
        await Promise.all([cargarMiembros(h.id),cargarTareasDeHogar(h.id)]);
      });
    });