/* ============================================================================
   documentos.js — HomeTaskManager
   ----------------------------------------------------------------------------
   Lógica de subida, consulta y eliminación de documentos (modo privado).

   Este módulo gestiona:
     • Cambio entre carpetas (Privado / Compartido)
     • Subida de archivos a S3 (solo privados en plan gratuito)
     • Listado, vista, descarga y eliminación
     • Control de visibilidad desde UI
     • Integración con la píldora de hogar (getCurrentHome)
   ============================================================================ */

(function () {
  // ---------------------------------------------------------------
  // 1) ACCESSOR RÁPIDO A Amplify (Auth + Storage)
  // ---------------------------------------------------------------
  const A = window.aws_amplify?.default || window.aws_amplify;
  const { Auth, Storage } = A || {};

  if (!A || !Auth || !Storage) {
    console.error("❌ Amplify no disponible en documentos.js");
    return;
  }

  // ---------------------------------------------------------------
  // 2) SELECTORES (helpers)
  // ---------------------------------------------------------------
  const $ = (s, r = document) => r.querySelector(s);

  // Elementos UI
  let lista, btnSubir, visSelect, filePicker, progressEl, emptyEl, folderButtons;

  // ---------------------------------------------------------------
  // 3) ESPERA A TENER HOGAR ACTIVO
  // ---------------------------------------------------------------
  async function waitForHome(timeout = 7000) {
    const t0 = Date.now();
    return new Promise((resolve, reject) => {
      (function poll() {
        const home = window.getCurrentHome?.();
        if (home?.id) return resolve(home);

        if (Date.now() - t0 > timeout)
          return reject(new Error("Selecciona un hogar en la barra superior."));

        setTimeout(poll, 120);
      })();
    });
  }

  // ---------------------------------------------------------------
  // 4) SELECCIÓN DE MODO (privado / compartido)
  // El plan gratuito solo permite PRIVADO
  // ---------------------------------------------------------------
  function getCurrentMode() {
    return visSelect.value === "shared" ? "shared" : "private";
  }

  // Activa PRIVADOS (modo permitido)
  function activarPrivados() {
    visSelect.value = "private";
    btnSubir.disabled = false;

    folderButtons.forEach(b =>
      b.classList.toggle("activa", b.dataset.mode === "private")
    );

    refreshList().catch(console.error);
  }

  // Cuando el usuario selecciona carpetas o cambia visibilidad
  function handleModeChange(mode) {
    if (!mode) return;

    if (mode === "shared") {
      // Marca la carpeta como activa
      folderButtons.forEach(b =>
        b.classList.toggle("activa", b.dataset.mode === "shared")
      );

      visSelect.value = "shared";
      btnSubir.disabled = true;

      // Vacía lista y muestra mensaje
      lista.innerHTML = "";
      emptyEl.textContent = "Los documentos compartidos son una función Premium.";
      emptyEl.hidden = false;

      // Si existe módulo de premium, mostrar tarjeta
      if (typeof actualizarPremium === "function") {
        actualizarPremium("documentosPremiumMsg");
      }

      return;
    }

    // Cualquier otro modo → privados
    const premiumMsg = $("#documentosPremiumMsg");
    if (premiumMsg) premiumMsg.innerHTML = "";

    activarPrivados();
  }

  // ---------------------------------------------------------------
  // 5) SUBIDA DE DOCUMENTOS A S3 (privado)
  // ---------------------------------------------------------------
  async function uploadFileToS3(file, onProgress) {
    const session = await Auth.currentSession();
    // const sub = session.getIdToken().payload.sub;  // si quisieras usarlo

    const home = window.getCurrentHome?.();
    if (!home?.id) throw new Error("Selecciona un hogar en el topbar.");

    const key = `homes/${home.id}/${Date.now()}-${file.name}`;
    const level = "private";

    await Storage.put(key, file, {
      level,
      contentType: file.type,
      progressCallback(p) {
        if (onProgress && p.total) {
          const pct = Math.min(100, Math.round((p.loaded / p.total) * 100));
          onProgress(pct);
        }
      }
    });

    return { key, level };
  }

  // ---------------------------------------------------------------
  // 6) LISTADO DE DOCUMENTOS (solo privados)
  // ---------------------------------------------------------------
  async function refreshList() {
    const home = window.getCurrentHome?.();

    if (!home?.id) {
      emptyEl.textContent = "Selecciona un hogar en el topbar.";
      emptyEl.hidden = false;
      lista.innerHTML = "";
      return;
    }

    const prefix = `homes/${home.id}/`;
    const level = "private";

    let response;
    try {
      response = await Storage.list(prefix, { level, pageSize: 1000 });
    } catch (err) {
      console.error("Error al listar documentos:", err);
      emptyEl.textContent = "Error al cargar los documentos.";
      emptyEl.hidden = false;
      return;
    }

    const results = Array.isArray(response)
      ? response
      : (response?.results || response?.items || []);

    lista.innerHTML = "";

    if (!results.length) {
      emptyEl.textContent = "No hay documentos en esta carpeta.";
      emptyEl.hidden = false;
      return;
    }

    emptyEl.hidden = true;

    // Ordenar por fecha desc.
    results
      .filter(o => o.key && !o.key.endsWith("/"))
      .sort((a, b) =>
        (b.lastModified?.getTime?.() || 0) -
        (a.lastModified?.getTime?.() || 0)
      )
      .forEach(renderDocumentCard);
  }

  // ---------------------------------------------------------------
  // 7) RENDER DE CADA DOCUMENTO
  // ---------------------------------------------------------------
  function renderDocumentCard(obj) {
    const key = obj.key;
    const name = key.split("/").pop() || "archivo";
    const ext = (name.split(".").pop() || "").toLowerCase();

    const icon =
      ext === "pdf" ? "🧾" :
      ["png", "jpg", "jpeg", "gif", "webp"].includes(ext) ? "🖼️" :
      "📄";

    const sizeKB = Math.max(1, Math.round((obj.size || 0) / 1024));
    const meta = `${ext.toUpperCase()} · ${sizeKB} KB · ${new Date(obj.lastModified).toLocaleDateString()}`;

    const card = document.createElement("article");
    card.className = "doc-card";
    card.dataset.key = key;

    card.innerHTML = `
      <div class="doc-info">
        <div class="doc-icono">${icon}</div>
        <div class="doc-textos">
          <h2 class="doc-nombre">${escapeHtml(name)}</h2>
          <p class="doc-meta">${meta}</p>
        </div>
      </div>

      <div class="doc-acciones">
        <button class="mini ver">Ver</button>
        <button class="mini descargar">Descargar</button>
        <button class="mini borrar">Borrar</button>
      </div>
    `;

    lista.appendChild(card);
  }

  // ---------------------------------------------------------------
  // 8) FUNCIONES UTILES
  // ---------------------------------------------------------------
  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // ---------------------------------------------------------------
  // 9) INICIALIZACIÓN PRINCIPAL
  // ---------------------------------------------------------------
  document.addEventListener("DOMContentLoaded", async () => {

    // Seleccionar elementos de la UI
    lista         = $("#listaDocumentos");
    btnSubir      = $("#btnSubir");
    visSelect     = $("#visibilidad");
    filePicker    = $("#filePicker");
    progressEl    = $("#progress");
    emptyEl       = $("#empty");
    folderButtons = document.querySelectorAll(".carpeta-card");

    // UI inicial
    btnSubir.disabled = true;
    emptyEl.textContent = "Elige una carpeta o visibilidad para ver los documentos.";
    emptyEl.hidden = false;

    // Espera a que la topbar prepare el hogar
    try { await waitForHome(); } catch (e) { alert(e.message); }

    // ---- Carpetas ----
    folderButtons.forEach(btn =>
      btn.addEventListener("click", () => handleModeChange(btn.dataset.mode))
    );

    // ---- Selector Visibilidad ----
    visSelect.addEventListener("change", () => handleModeChange(getCurrentMode()));

    // ---- Subida de archivos ----
    btnSubir.addEventListener("click", () => filePicker.click());

    filePicker.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;

      try {
        const { key } = await uploadFileToS3(file, pct => {
          progressEl.textContent = `Subiendo… ${pct}%`;
        });

        progressEl.textContent = "";
        renderDocumentCard({
          key,
          name: file.name,
          size: file.size,
          lastModified: new Date()
        });

        emptyEl.hidden = true;
      } catch (err) {
        console.error(err);
        alert(err.message || "No se pudo subir el archivo");
      } finally {
        e.target.value = "";
      }
    });

    // ---- Acciones en documentos ----
    lista.addEventListener("click", async (e) => {
      const card = e.target.closest(".doc-card");
      if (!card) return;

      const key = card.dataset.key;
      const level = "private";

      // Ver archivo
      if (e.target.matches(".mini.ver")) {
        try {
          const url = await Storage.get(key, { level, expires: 300 });
          window.open(url, "_blank");
        } catch {
          alert("No se pudo abrir el archivo");
        }
        return;
      }

      // Descargar (compatible Cordova / Play Store)
if (e.target.matches(".mini.descargar")) {
  try {
    const url = await Storage.get(key, { level, expires: 300 });

    if (window.cordova && window.cordova.InAppBrowser) {
      // 📱 App móvil
      window.cordova.InAppBrowser.open(
        url,
        "_system",
        "location=yes"
      );
    } else {
      // 🌐 Navegador
      window.open(url, "_blank");
    }

  } catch (e) {
    console.error(e);
    alert("No se pudo descargar el archivo");
  }
  return;
}


      // Borrar
      if (e.target.matches(".mini.borrar")) {
        if (!confirm("¿Eliminar este documento?")) return;

        try {
          await Storage.remove(key, { level });
          card.remove();

          if (!lista.querySelector(".doc-card")) {
            emptyEl.textContent = "No hay documentos en esta carpeta.";
            emptyEl.hidden = false;
          }
        } catch {
          alert("No se pudo borrar el documento.");
        }
      }
    });

    // Activamos privados por defecto al cargar
    activarPrivados();
  });
})();