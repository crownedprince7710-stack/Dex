
"use strict";

/* =========================================================
   PROJECT DEX — MAIN DESKTOP ENGINE
   Local-first browser desktop environment
========================================================= */

const DEX = {
  windows: new Map(),
  zIndex: 20,
  activeWindow: null,
  nextWindowId: 1,
  files: [],
  settings: {
    workspaceName: "Personal Workspace",
    accent: "#7c8cff",
    wallpaper: "",
    lightMode: false
  },
  db: null
};

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const APPS = {
  files: {
    name: "File Manager",
    icon: "📁",
    description: "Manage your local DEX files"
  },
  browser: {
    name: "Browser",
    icon: "🌐",
    description: "Browse websites"
  },
  editor: {
    name: "Code Studio",
    icon: "⌨️",
    description: "Write and save code"
  },
  settings: {
    name: "Settings",
    icon: "⚙️",
    description: "Personalize your workspace"
  },
  apps: {
    name: "Web Apps",
    icon: "▦",
    description: "Your online tools"
  },
  about: {
    name: "About DEX",
    icon: "ⓘ",
    description: "About this workspace"
  },
  notes: {
    name: "Notes",
    icon: "📝",
    description: "Your personal notes"
  }
};

/* =========================================================
   LOCAL DATABASE — INDEXEDDB
========================================================= */

function openDatabase() {
  return new Promise((resolve) => {
    if (!("indexedDB" in window)) {
      resolve(null);
      return;
    }

    const request = indexedDB.open("PROJECT_DEX_DATABASE", 1);

    request.onupgradeneeded = () => {
      const db = request.result;

      if (!db.objectStoreNames.contains("files")) {
        db.createObjectStore("files", { keyPath: "id" });
      }

      if (!db.objectStoreNames.contains("settings")) {
        db.createObjectStore("settings", { keyPath: "id" });
      }
    };

    request.onsuccess = () => {
      DEX.db = request.result;
      resolve(request.result);
    };

    request.onerror = () => resolve(null);
  });
}

function dbAction(storeName, mode, action) {
  return new Promise((resolve) => {
    if (!DEX.db) {
      resolve(null);
      return;
    }

    try {
      const transaction = DEX.db.transaction(storeName, mode);
      const store = transaction.objectStore(storeName);
      const request = action(store);

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function saveFile(file) {
  const existing = DEX.files.findIndex(item => item.id === file.id);

  if (existing >= 0) {
    DEX.files[existing] = file;
  } else {
    DEX.files.push(file);
  }

  if (DEX.db) {
    await dbAction("files", "readwrite", store => store.put(file));
  } else {
    try {
      localStorage.setItem("dex_files", JSON.stringify(DEX.files));
    } catch {
      notify("Storage is full. Export your backup or delete some files.");
    }
  }

  return file;
}

async function deleteFile(id) {
  DEX.files = DEX.files.filter(file => file.id !== id);

  if (DEX.db) {
    await dbAction("files", "readwrite", store => store.delete(id));
  } else {
    localStorage.setItem("dex_files", JSON.stringify(DEX.files));
  }

  renderFiles();
}

async function loadStoredData() {
  if (DEX.db) {
    const storedFiles = await dbAction(
      "files",
      "readonly",
      store => store.getAll()
    );

    const storedSettings = await dbAction(
      "settings",
      "readonly",
      store => store.get("main")
    );

    DEX.files = Array.isArray(storedFiles) ? storedFiles : [];

    if (storedSettings?.value) {
      DEX.settings = {
        ...DEX.settings,
        ...storedSettings.value
      };
    }
  } else {
    try {
      DEX.files = JSON.parse(
        localStorage.getItem("dex_files") || "[]"
      );

      DEX.settings = {
        ...DEX.settings,
        ...JSON.parse(
          localStorage.getItem("dex_settings") || "{}"
        )
      };
    } catch {
      DEX.files = [];
    }
  }

  applySettings();
}

async function saveSettings() {
  if (DEX.db) {
    await dbAction("settings", "readwrite", store =>
      store.put({
        id: "main",
        value: DEX.settings
      })
    );
  } else {
    try {
      localStorage.setItem(
        "dex_settings",
        JSON.stringify(DEX.settings)
      );
    } catch {
      notify("Unable to save settings. The wallpaper may be too large.");
    }
  }
}

/* =========================================================
   UTILITIES
========================================================= */

function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function makeId() {
  return "dex-" + Date.now() + "-" +
    Math.random().toString(36).slice(2, 8);
}

function notify(message) {
  const container = $("#toast-container");
  if (!container) return;

  const toast = document.createElement("div");
  toast.className = "toast";
  toast.textContent = message;

  container.appendChild(toast);

  setTimeout(() => toast.remove(), 3200);
}

function formatSize(bytes = 0) {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) {
    return (bytes / 1024).toFixed(1) + " KB";
  }
  return (bytes / (1024 * 1024)).toFixed(1) + " MB";
}

function downloadText(name, content, type = "text/plain") {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = name;
  link.click();

  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function normalizeURL(value) {
  const input = value.trim();

  if (!input) return "https://www.google.com";

  if (/^(https?:\/\/|about:blank)/i.test(input)) {
    return input;
  }

  if (
    /^[\w.-]+\.[a-z]{2,}([/:?#].*)?$/i.test(input) &&
    !input.includes(" ")
  ) {
    return "https://" + input;
  }

  return "https://www.google.com/search?q=" +
    encodeURIComponent(input);
}

/* =========================================================
   CLOCK
========================================================= */

function updateClock() {
  const now = new Date();

  const time = now.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit"
  });

  const date = now.toLocaleDateString([], {
    day: "2-digit",
    month: "short",
    year: "numeric"
  });

  $("#top-clock").textContent = time;
  $("#taskbar-time").textContent = time;
  $("#taskbar-date").textContent = date;
}

setInterval(updateClock, 1000);

/* =========================================================
   SETTINGS AND PERSONALIZATION
========================================================= */

function applySettings() {
  document.documentElement.style.setProperty(
    "--accent",
    DEX.settings.accent
  );

  document.body.classList.toggle(
    "light-mode",
    Boolean(DEX.settings.lightMode)
  );

  $("#workspace-label").textContent =
    DEX.settings.workspaceName || "Personal Workspace";

  const wallpaper = $("#desktop-wallpaper");

  if (DEX.settings.wallpaper) {
    wallpaper.style.backgroundImage =
      `url("${DEX.settings.wallpaper}")`;
  } else {
    wallpaper.style.backgroundImage = "";
  }
}

function settingsHTML() {
  return `
    <div class="app-heading">
      <h2>Personalization</h2>
      <small>Make this workspace yours.</small>
    </div>

    <div class="setting-row">
      <div>
        <strong>Workspace name</strong>
        <small>Change the name shown on your desktop.</small>
      </div>
      <input class="dex-input" id="workspace-name"
        type="text" value="${escapeHTML(DEX.settings.workspaceName)}">
    </div>

    <div class="setting-row">
      <div>
        <strong>Accent color</strong>
        <small>Choose your desktop highlight color.</small>
      </div>
      <input id="accent-color" type="color"
        value="${escapeHTML(DEX.settings.accent)}">
    </div>

    <div class="setting-row">
      <div>
        <strong>Light appearance</strong>
        <small>Switch between light and dark mode.</small>
      </div>
      <button class="dex-button" id="toggle-theme">
        ${DEX.settings.lightMode ? "Switch to dark" : "Switch to light"}
      </button>
    </div>

    <div class="setting-row">
      <div>
        <strong>Wallpaper</strong>
        <small>Choose an image from your device.</small>
      </div>
      <button class="dex-button" id="wallpaper-button">
        Choose image
      </button>
    </div>

    <div class="setting-row">
      <div>
        <strong>Reset wallpaper</strong>
        <small>Return to the default DEX background.</small>
      </div>
      <button class="dex-button" id="reset-wallpaper">
        Reset
      </button>
    </div>

    <div class="setting-row">
      <div>
        <strong>Backup workspace</strong>
        <small>Export your saved files and settings.</small>
      </div>
      <button class="dex-button primary" id="backup-button">
        Export backup
      </button>
    </div>

    <div class="setting-row">
      <div>
        <strong>Restore workspace</strong>
        <small>Import a previous DEX backup.</small>
      </div>
      <button class="dex-button" id="restore-button">
        Import backup
      </button>
    </div>

    <input type="file" id="wallpaper-input"
      accept="image/*" hidden>

    <input type="file" id="backup-input"
      accept=".json,application/json" hidden>
  `;
}

function bindSettingsEvents(body) {
  $("#workspace-name", body).addEventListener("change", async event => {
    DEX.settings.workspaceName =
      event.target.value.trim() || "Personal Workspace";

    applySettings();
    await saveSettings();
    notify("Workspace name saved.");
  });

  $("#accent-color", body).addEventListener("input", async event => {
    DEX.settings.accent = event.target.value;
    applySettings();
    await saveSettings();
  });

  $("#toggle-theme", body).addEventListener("click", async () => {
    DEX.settings.lightMode = !DEX.settings.lightMode;
    applySettings();
    await saveSettings();
    openApp("settings");
    notify("Appearance updated.");
  });

  $("#wallpaper-button", body).addEventListener("click", () => {
    $("#wallpaper-input", body).click();
  });

  $("#wallpaper-input", body).addEventListener("change", async event => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      notify("Please choose an image.");
      return;
    }

    if (file.size > 8 * 1024 * 1024) {
      notify("Choose an image smaller than 8 MB.");
      return;
    }

    const reader = new FileReader();

    reader.onload = async () => {
      DEX.settings.wallpaper = reader.result;
      applySettings();
      await saveSettings();
      notify("Wallpaper saved.");
    };

    reader.readAsDataURL(file);
  });

  $("#reset-wallpaper", body).addEventListener("click", async () => {
    DEX.settings.wallpaper = "";
    applySettings();
    await saveSettings();
    notify("Default wallpaper restored.");
  });

  $("#backup-button", body).addEventListener("click", exportBackup);

  $("#restore-button", body).addEventListener("click", () => {
    $("#backup-input", body).click();
  });

  $("#backup-input", body).addEventListener("change", async event => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      const data = JSON.parse(await file.text());

      if (!data || data.version !== 1 ||
          !Array.isArray(data.files) ||
          !data.settings || typeof data.settings !== "object") {
        throw new Error("Invalid backup");
      }

      if (!confirm("Restore this backup? Your current saved files and settings will be replaced.")) {
        return;
      }

      DEX.files = data.files;
      DEX.settings = {
        ...DEX.settings,
        ...data.settings
      };

      if (DEX.db) {
        await dbAction("files", "readwrite", store => store.clear());

        for (const item of DEX.files) {
          await saveFile(item);
        }

        await saveSettings();
      } else {
        localStorage.setItem("dex_files", JSON.stringify(DEX.files));
        await saveSettings();
      }

      applySettings();
      renderFiles();
      notify("Backup restored successfully.");
    } catch {
      notify("This backup file is invalid or damaged.");
    }
  });
}

/* =========================================================
   BACKUP AND RESTORE
========================================================= */

function exportBackup() {
  const backup = {
    product: "PROJECT DEX",
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: DEX.settings,
    files: DEX.files
  };

  downloadText(
    "PROJECT-DEX-BACKUP.json",
    JSON.stringify(backup, null, 2),
    "application/json"
  );

  notify("Backup exported.");
}

/* =========================================================
   WINDOW MANAGER
========================================================= */

function openApp(appName, options = {}) {
  if (!APPS[appName]) {
    notify("Application not found.");
    return;
  }

  const existing = [...DEX.windows.values()].find(
    item => item.app === appName
  );

  if (existing) {
    if (existing.minimized) {
      existing.element.classList.remove("hidden");
      existing.minimized = false;
    }

    focusWindow(existing.id);
    closeMenus();
    return;
  }

  const id = "window-" + DEX.nextWindowId++;
  const app = APPS[appName];

  const windowElement = document.createElement("section");
  windowElement.className = "dex-window";
  windowElement.dataset.windowId = id;

  const offset = (DEX.windows.size % 7) * 24;

  windowElement.style.left =
    `calc(50% - min(360px, 46vw) + ${offset}px)`;

  windowElement.style.top =
    `calc(50% - min(245px, 43vh) + ${offset}px)`;

  const content = getAppContent(appName, options);

  windowElement.innerHTML = `
    <div class="window-titlebar">
      <div class="window-title">
        <span>${app.icon}</span>
        <span>${escapeHTML(app.name)}</span>
      </div>

      <div class="window-controls">
        <button class="window-control minimize" title="Minimize">−</button>
        <button class="window-control maximize" title="Maximize">□</button>
        <button class="window-control close" title="Close">×</button>
      </div>
    </div>

    <div class="window-body">${content}</div>
  `;

  $("#window-layer").appendChild(windowElement);

  const record = {
    id,
    app: appName,
    element: windowElement,
    minimized: false,
    maximized: false,
    previousGeometry: null
  };

  DEX.windows.set(id, record);

  bindWindowEvents(record);
  bindAppEvents(appName, windowElement.querySelector(".window-body"), options);

  focusWindow(id);
  renderTaskbar();

  closeMenus();

  return id;
}

function focusWindow(id) {
  const record = DEX.windows.get(id);
  if (!record) return;

  DEX.activeWindow = id;
  DEX.zIndex++;

  for (const win of DEX.windows.values()) {
    win.element.classList.remove("active");
  }

  record.element.classList.add("active");
  record.element.style.zIndex = DEX.zIndex;

  renderTaskbar();
}

function closeWindow(id) {
  const record = DEX.windows.get(id);
  if (!record) return;

  record.element.remove();
  DEX.windows.delete(id);

  if (DEX.activeWindow === id) {
    DEX.activeWindow = null;

    const remaining = [...DEX.windows.values()]
      .filter(win => !win.minimized)
      .at(-1);

    if (remaining) focusWindow(remaining.id);
  }

  renderTaskbar();
}

function minimizeWindow(id) {
  const record = DEX.windows.get(id);
  if (!record) return;

  record.element.classList.add("hidden");
  record.minimized = true;

  if (DEX.activeWindow === id) {
    DEX.activeWindow = null;
  }

  renderTaskbar();
}

function toggleMaximize(id) {
  const record = DEX.windows.get(id);
  if (!record) return;

  if (!record.maximized) {
    record.previousGeometry = {
      left: record.element.style.left,
      top: record.element.style.top,
      width: record.element.style.width,
      height: record.element.style.height
    };

    record.element.classList.add("maximized");
    record.maximized = true;
  } else {
    record.element.classList.remove("maximized");

    if (record.previousGeometry) {
      Object.assign(record.element.style, record.previousGeometry);
    }

    record.maximized = false;
  }

  focusWindow(id);
}

function bindWindowEvents(record) {
  const el = record.element;
  const id = record.id;

  $(".close", el).addEventListener("click", () => closeWindow(id));
  $(".minimize", el).addEventListener("click", () => minimizeWindow(id));
  $(".maximize", el).addEventListener("click", () => toggleMaximize(id));

  el.addEventListener("pointerdown", () => focusWindow(id));

  const titlebar = $(".window-titlebar", el);

  titlebar.addEventListener("pointerdown", event => {
    if (event.target.closest(".window-controls")) return;
    if (record.maximized) return;

    event.preventDefault();

    const startX = event.clientX;
    const startY = event.clientY;
    const rect = el.getBoundingClientRect();

    titlebar.setPointerCapture(event.pointerId);

    const move = e => {
      const left = rect.left + e.clientX - startX;
      const top = rect.top + e.clientY - startY;

      const maxLeft = window.innerWidth - 80;
      const maxTop = window.innerHeight - 100;

      el.style.left = Math.max(
        0,
        Math.min(left, maxLeft)
      ) + "px";

      el.style.top = Math.max(
        0,
        Math.min(top - 38, maxTop)
      ) + "px";
    };

    const stop = () => {
      titlebar.removeEventListener("pointermove", move);
      titlebar.removeEventListener("pointerup", stop);
      titlebar.removeEventListener("pointercancel", stop);
    };

    titlebar.addEventListener("pointermove", move);
    titlebar.addEventListener("pointerup", stop);
    titlebar.addEventListener("pointercancel", stop);
  });

  // Double-click titlebar to maximize/restore.
  titlebar.addEventListener("dblclick", event => {
    if (event.target.closest(".window-controls")) return;
    toggleMaximize(id);
  });

  // Browser back/forward and other app keyboard interactions
  // are left to their own app controls.
}

function renderTaskbar() {
  const container = $("#taskbar-apps");
  if (!container) return;

  container.innerHTML = "";

  for (const record of DEX.windows.values()) {
    const button = document.createElement("button");

    button.className = "taskbar-app" +
      (record.id === DEX.activeWindow ? " active" : "");

    button.title = APPS[record.app].name;
    button.textContent = APPS[record.app].icon;

    button.addEventListener("click", () => {
      if (record.id === DEX.activeWindow && !record.minimized) {
        minimizeWindow(record.id);
      } else {
        record.element.classList.remove("hidden");
        record.minimized = false;
        focusWindow(record.id);
      }
    });

    container.appendChild(button);
  }
}

/* =========================================================
   APPLICATION CONTENT
========================================================= */

function getAppContent(name, options = {}) {
  switch (name) {
    case "files":
      return filesHTML();

    case "browser":
      return browserHTML(options);

    case "editor":
      return editorHTML(options);

    case "settings":
      return settingsHTML();

    case "apps":
      return appsHTML();

    case "about":
      return aboutHTML();

    case "notes":
      return notesHTML(options);

    default:
      return "<p>Application unavailable.</p>";
  }
}

/* =========================================================
   FILE MANAGER
========================================================= */

function filesHTML() {
  return `
    <div class="app-heading">
      <h2>My Files</h2>
      <small>Files saved inside this DEX workspace.</small>
    </div>

    <div class="dex-toolbar">
      <button class="dex-button primary" id="new-file">＋ New file</button>
      <button class="dex-button" id="import-file">↑ Import</button>
      <button class="dex-button" id="refresh-files">↻ Refresh</button>
      <input type="file" id="file-import-input" multiple hidden>
    </div>

    <div class="dex-row">
      <span style="font-size:12px;color:var(--muted)">
        Stored files
      </span>
      <span class="dex-spacer"></span>
      <strong id="file-count">${DEX.files.length}</strong>
    </div>

    <div class="file-list" id="file-list"></div>
  `;
}

function renderFiles() {
  const container = $("#file-list");
  if (!container) return;

  if (!DEX.files.length) {
    container.innerHTML = `
      <div style="padding:35px 10px;text-align:center">
        <div style="font-size:38px">📂</div>
        <h3>No files yet</h3>
        <p>Create a new file or import one from your device.</p>
      </div>
    `;
  } else {
    container.innerHTML = DEX.files.map(file => `
      <div class="file-item">
        <div class="dex-row" style="min-width:0">
          <span>📄</span>
          <div style="min-width:0">
            <strong style="display:block;overflow:hidden;text-overflow:ellipsis">
              ${escapeHTML(file.name)}
            </strong>
            <small style="color:var(--muted)">
              ${formatSize(file.size || 0)}
            </small>
          </div>
        </div>

        <div class="dex-row">
          <button class="dex-button" data-file-open="${escapeHTML(file.id)}">Open</button>
          <button class="dex-button" data-file-download="${escapeHTML(file.id)}">↓</button>
          <button class="dex-button" data-file-delete="${escapeHTML(file.id)}">×</button>
        </div>
      </div>
    `).join("");
  }

  const count = $("#file-count");
  if (count) count.textContent = DEX.files.length;
}

function bindFilesEvents(body) {
  $("#new-file", body).addEventListener("click", () => {
    openApp("editor", { newFile: true });
  });

  $("#import-file", body).addEventListener("click", () => {
    $("#file-import-input", body).click();
  });

  $("#refresh-files", body).addEventListener("click", renderFiles);

  $("#file-import-input", body).addEventListener("change", async event => {
    for (const file of event.target.files || []) {
      if (file.size > 5 * 1024 * 1024) {
        notify(file.name + " is too large. Maximum is 5 MB.");
        continue;
      }

      const content = await file.text();

      await saveFile({
        id: makeId(),
        name: file.name,
        content,
        size: file.size,
        updatedAt: new Date().toISOString()
      });
    }

    renderFiles();
    notify("Import complete.");
    event.target.value = "";
  });

  $("#file-list", body).addEventListener("click", event => {
    const openId = event.target.closest("[data-file-open]")?.dataset.fileOpen;
    const downloadId = event.target.closest("[data-file-download]")?.dataset.fileDownload;
    const deleteId = event.target.closest("[data-file-delete]")?.dataset.fileDelete;

    if (openId) {
      const file = DEX.files.find(item => item.id === openId);
      if (file) openApp("editor", { fileId: file.id });
    }

    if (downloadId) {
      const file = DEX.files.find(item => item.id === downloadId);
      if (file) downloadText(file.name, file.content || "");
    }

    if (deleteId) {
      if (confirm("Delete this saved file?")) {
        deleteFile(deleteId);
      }
    }
  });

  renderFiles();
}

/* =========================================================
   CODE STUDIO
========================================================= */

function editorHTML(options = {}) {
  const file = DEX.files.find(item => item.id === options.fileId);

  const initialName = file?.name || "untitled.txt";
  const initialContent = file?.content || "";

  return `
    <div class="dex-toolbar">
      <input class="dex-input" id="editor-filename"
        value="${escapeHTML(initialName)}"
        style="max-width:220px">

      <button class="dex-button primary" id="save-editor">Save</button>
      <button class="dex-button" id="download-editor">Download</button>
      <button class="dex-button" id="clear-editor">Clear</button>
    </div>

    <textarea id="code-editor" class="code-editor"
      spellcheck="false"
      placeholder="// Start writing your code here...">${escapeHTML(initialContent)}</textarea>

    <div class="dex-row" style="margin-top:9px">
      <small style="color:var(--muted)">
        Local text editor • Your content stays in this browser.
      </small>
      <span class="dex-spacer"></span>
      <small id="editor-status">Ready</small>
    </div>
  `;
}

function bindEditorEvents(body, options = {}) {
  const editor = $("#code-editor", body);
  const filename = $("#editor-filename", body);
  const status = $("#editor-status", body);

  let currentId = options.fileId || null;

  $("#save-editor", body).addEventListener("click", async () => {
    const name = filename.value.trim() || "untitled.txt";
    const content = editor.value;

    const existing = DEX.files.find(item => item.id === currentId);

    const file = {
      id: currentId || makeId(),
      name,
      content,
      size: new Blob([content]).size,
      updatedAt: new Date().toISOString()
    };

    await saveFile(file);
    currentId = file.id;

    status.textContent = "Saved";
    notify("File saved in DEX.");
  });

  $("#download-editor", body).addEventListener("click", () => {
    downloadText(
      filename.value.trim() || "untitled.txt",
      editor.value
    );
    notify("File downloaded.");
  });

  $("#clear-editor", body).addEventListener("click", () => {
    if (confirm("Clear the editor?")) {
      editor.value = "";
      status.textContent = "Empty";
    }
  });

  editor.addEventListener("input", () => {
    status.textContent = "Unsaved changes";
  });
}

/* =========================================================
   BROWSER
========================================================= */

function browserHTML(options = {}) {
  const initialURL = options.url || "https://www.google.com";

  return `
    <div class="browser-bar">
      <input class="dex-input" id="browser-url"
        type="text" value="${escapeHTML(initialURL)}"
        placeholder="Search or enter a website address">

      <button class="dex-button primary" id="browser-go">Go</button>
      <button class="dex-button" id="browser-external">↗</button>
    </div>

    <div id="browser-message"
      style="padding:5px 0 10px;color:var(--muted);font-size:11px">
      Some websites may block display inside another website.
      Use ↗ to open the address in a new tab.
    </div>

    <iframe class="browser-frame" id="browser-frame"
      title="DEX Browser"
      sandbox="allow-forms allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-downloads"
      referrerpolicy="strict-origin-when-cross-origin"
      src="${escapeHTML(normalizeURL(initialURL))}">
    </iframe>
  `;
}

function bindBrowserEvents(body) {
  const input = $("#browser-url", body);
  const frame = $("#browser-frame", body);

  function navigate() {
    const url = normalizeURL(input.value);
    input.value = url;
    frame.src = url;
  }

  $("#browser-go", body).addEventListener("click", navigate);

  input.addEventListener("keydown", event => {
    if (event.key === "Enter") navigate();
  });

  $("#browser-external", body).addEventListener("click", () => {
    const url = normalizeURL(input.value);
    window.open(url, "_blank", "noopener,noreferrer");
  });
}

/* =========================================================
   WEB APPS
========================================================= */

function appsHTML() {
  const apps = [
    {
      name: "VS Code Web",
      icon: "💻",
      description: "Code in your browser",
      url: "https://vscode.dev/"
    },
    {
      name: "GitHub",
      icon: "🐙",
      description: "Manage your repositories",
      url: "https://github.com/"
    },
    {
      name: "StackBlitz",
      icon: "⚡",
      description: "Online development workspace",
      url: "https://stackblitz.com/"
    },
    {
      name: "Google Drive",
      icon: "📁",
      description: "Online cloud storage",
      url: "https://drive.google.com/"
    },
    {
      name: "Canva",
      icon: "🎨",
      description: "Design and creativity",
      url: "https://www.canva.com/"
    },
    {
      name: "Figma",
      icon: "🖌️",
      description: "Interface design",
      url: "https://www.figma.com/"
    },
    {
      name: "Antigravity",
      icon: "🚀",
      description: "Google AI development tools",
      url: "https://antigravity.google/"
    },
    {
      name: "YouTube",
      icon: "▶️",
      description: "Videos and tutorials",
      url: "https://www.youtube.com/"
    }
  ];

  return `
    <div class="app-heading">
      <h2>Web Applications</h2>
      <small>Launch your favourite online tools.</small>
    </div>

    <div class="app-grid">
      ${apps.map((app, index) => `
        <button class="app-card" data-webapp="${index}">
          <span class="app-symbol">${app.icon}</span>
          <strong>${escapeHTML(app.name)}</strong>
          <small>${escapeHTML(app.description)}</small>
        </button>
      `).join("")}
    </div>
  `;
}

function bindAppsEvents(body) {
  const urls = [
    "https://vscode.dev/",
    "https://github.com/",
    "https://stackblitz.com/",
    "https://drive.google.com/",
    "https://www.canva.com/",
    "https://www.figma.com/",
    "https://antigravity.google/",
    "https://www.youtube.com/"
  ];

  body.addEventListener("click", event => {
    const card = event.target.closest("[data-webapp]");
    if (!card) return;

    const url = urls[Number(card.dataset.webapp)];
    if (url) {
      window.open(url, "_blank", "noopener,noreferrer");
    }
  });
}

/* =========================================================
   NOTES
========================================================= */

function notesHTML(options = {}) {
  return `
    <div class="app-heading">
      <h2>Quick Notes</h2>
      <small>Write a note and save it in your workspace.</small>
    </div>

    <input class="dex-input" id="note-title"
      placeholder="Note title" value="My Note">

    <textarea class="dex-textarea" id="note-content"
      placeholder="Start writing..."></textarea>

    <div class="dex-toolbar" style="margin-top:12px">
      <button class="dex-button primary" id="save-note">Save note</button>
      <button class="dex-button" id="download-note">Download</button>
    </div>
  `;
}

function bindNotesEvents(body) {
  $("#save-note", body).addEventListener("click", async () => {
    const title = $("#note-title", body).value.trim() || "My Note";
    const content = $("#note-content", body).value;

    await saveFile({
      id: makeId(),
      name: title + ".txt",
      content,
      size: new Blob([content]).size,
      updatedAt: new Date().toISOString()
    });

    notify("Note saved.");
  });

  $("#download-note", body).addEventListener("click", () => {
    const title = $("#note-title", body).value.trim() || "My Note";
    const content = $("#note-content", body).value;

    downloadText(title + ".txt", content);
  });
}

/* =========================================================
   ABOUT
========================================================= */

function aboutHTML() {
  return `
    <div style="text-align:center;padding:25px 10px">
      <div style="font-size:58px;font-weight:900;letter-spacing:-5px">
        D<span style="color:var(--accent)">EX</span>
      </div>

      <h2>PROJECT DEX</h2>
      <p>Your personal browser desktop workspace.</p>

      <div class="app-card" style="margin:20px auto;max-width:350px;text-align:left">
        <strong>Version</strong>
        <small>Final browser workspace edition</small>
        <strong>Storage</strong>
        <small>Local browser storage</small>
        <strong>Platform</strong>
        <small>Modern desktop and mobile browsers</small>
      </div>

      <p>
        DEX is a browser-based workspace. It does not replace
        your operating system or install native PC applications.
      </p>
    </div>
  `;
}

/* =========================================================
   APP EVENT ROUTER
========================================================= */

function bindAppEvents(name, body, options = {}) {
  switch (name) {
    case "files":
      bindFilesEvents(body);
      break;

    case "browser":
      bindBrowserEvents(body);
      break;

    case "editor":
      bindEditorEvents(body, options);
      break;

    case "settings":
      bindSettingsEvents(body);
      break;

    case "apps":
      bindAppsEvents(body);
      break;

    case "notes":
      bindNotesEvents(body);
      break;
  }
}

/* =========================================================
   START MENU
========================================================= */

function toggleStartMenu() {
  $("#start-menu").classList.toggle("hidden");
  $("#quick-panel").classList.add("hidden");
}

function closeMenus() {
  $("#start-menu").classList.add("hidden");
  $("#quick-panel").classList.add("hidden");
  $("#context-menu").classList.add("hidden");
}

function bindStartMenu() {
  $("#start-button").addEventListener("click", event => {
    event.stopPropagation();
    toggleStartMenu();
  });

  $("#taskbar-search").addEventListener("click", () => {
    $("#start-menu").classList.remove("hidden");
    $("#start-search-input").focus();
  });

  $("#start-menu").addEventListener("click", event => {
    const button = event.target.closest("[data-open]");
    if (!button) return;

    openApp(button.dataset.open);
  });

  $("#start-search-input").addEventListener("input", event => {
    const query = event.target.value.toLowerCase();

    $$(".start-app-grid button").forEach(button => {
      button.style.display =
        button.textContent.toLowerCase().includes(query)
          ? ""
          : "none";
    });
  });

  $("#restart-button").addEventListener("click", () => {
    if (confirm("Restart PROJECT DEX?")) {
      location.reload();
    }
  });

  document.addEventListener("click", event => {
    if (
      !event.target.closest("#start-menu") &&
      !event.target.closest("#start-button")
    ) {
      $("#start-menu").classList.add("hidden");
    }
  });
}

/* =========================================================
   QUICK SETTINGS
========================================================= */

function bindQuickPanel() {
  $("#quick-panel-button").addEventListener("click", () => {
    $("#quick-panel").classList.toggle("hidden");
    $("#start-menu").classList.add("hidden");
  });

  $("#quick-theme").addEventListener("click", async () => {
    DEX.settings.lightMode = !DEX.settings.lightMode;
    applySettings();
    await saveSettings();
    $("#quick-panel").classList.add("hidden");
    notify("Appearance changed.");
  });

  $("#quick-settings").addEventListener("click", () => {
    openApp("settings");
    closeMenus();
  });
}

/* =========================================================
   DESKTOP ICONS
========================================================= */

function bindDesktopIcons() {
  $("#desktop-icons").addEventListener("click", event => {
    const button = event.target.closest("[data-open]");
    if (!button) return;

    openApp(button.dataset.open);
  });

  $("#desktop-icons").addEventListener("dblclick", event => {
    const button = event.target.closest("[data-open]");
    if (button) openApp(button.dataset.open);
  });
}

/* =========================================================
   DESKTOP RIGHT CLICK MENU
========================================================= */

function bindContextMenu() {
  const desktop = $("#desktop");

  desktop.addEventListener("contextmenu", event => {
    if (event.target.closest(".dex-window") ||
        event.target.closest(".taskbar") ||
        event.target.closest(".start-menu")) {
      return;
    }

    event.preventDefault();

    const menu = $("#context-menu");

    menu.classList.remove("hidden");

    const maxX = window.innerWidth - menu.offsetWidth - 8;
    const maxY = window.innerHeight - menu.offsetHeight - 8;

    menu.style.left = Math.max(8, Math.min(event.clientX, maxX)) + "px";
    menu.style.top = Math.max(8, Math.min(event.clientY, maxY)) + "px";
  });

  $("#context-menu").addEventListener("click", event => {
    const action = event.target.closest("[data-context]")?.dataset.context;
    if (!action) return;

    closeMenus();

    if (action === "refresh") {
      notify("Desktop refreshed.");
    }

    if (action === "settings") {
      openApp("settings");
    }

    if (action === "new-note") {
      openApp("notes");
    }
  });

  document.addEventListener("click", event => {
    if (!event.target.closest("#context-menu")) {
      $("#context-menu").classList.add("hidden");
    }
  });
}

/* =========================================================
   KEYBOARD SHORTCUTS
========================================================= */

function bindKeyboardShortcuts() {
  document.addEventListener("keydown", event => {
    const active = document.activeElement;
    const editing = active &&
      ["INPUT", "TEXTAREA"].includes(active.tagName);

    if (event.key === "Escape") {
      closeMenus();
    }

    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      $("#start-menu").classList.remove("hidden");
      $("#start-search-input").focus();
    }

    if ((event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === "s" &&
        DEX.activeWindow) {
      const record = DEX.windows.get(DEX.activeWindow);

      if (record?.app === "editor") {
        event.preventDefault();
        $("#save-editor", record.element)?.click();
      }
    }

    if (!editing && event.key === "F2") {
      event.preventDefault();
      openApp("files");
    }
  });
}

/* =========================================================
   BOOT SEQUENCE
========================================================= */

async function initializeDEX() {
  updateClock();

  await openDatabase();
  await loadStoredData();

  bindStartMenu();
  bindQuickPanel();
  bindDesktopIcons();
  bindContextMenu();
  bindKeyboardShortcuts();

  renderTaskbar();
  renderFiles();

  setTimeout(() => {
    $("#boot-screen").classList.add("done");
    notify("Welcome to PROJECT DEX.");
  }, 900);

  // Open the welcome workspace on first launch.
  if (!sessionStorage.getItem("dex_started")) {
    sessionStorage.setItem("dex_started", "true");
    openApp("about");
  }
}

/* =========================================================
   START
========================================================= */

document.addEventListener("DOMContentLoaded", initializeDEX);


/* =========================================================
   PROJECT DEX — ENHANCEMENT PACK
   Add this block at the VERY END of app.js.
   Adds: resizable windows, snap layouts, video wallpaper,
   keyboard window controls and improved desktop behaviour.
========================================================= */

(() => {
  "use strict";

  /* ---------- SAFE STYLE INJECTION ---------- */

  const enhancementStyle = document.createElement("style");

  enhancementStyle.textContent = `
    .dex-window {
      min-width: 280px;
      min-height: 180px;
    }

    .dex-resize-handle {
      position: absolute;
      z-index: 50;
      touch-action: none;
    }

    .dex-resize-n,
    .dex-resize-s {
      left: 8px;
      right: 8px;
      height: 7px;
      cursor: ns-resize;
    }

    .dex-resize-n { top: -3px; }
    .dex-resize-s { bottom: -3px; }

    .dex-resize-e,
    .dex-resize-w {
      top: 8px;
      bottom: 8px;
      width: 7px;
      cursor: ew-resize;
    }

    .dex-resize-e { right: -3px; }
    .dex-resize-w { left: -3px; }

    .dex-resize-ne,
    .dex-resize-nw,
    .dex-resize-se,
    .dex-resize-sw {
      width: 13px;
      height: 13px;
    }

    .dex-resize-ne {
      top: -4px;
      right: -4px;
      cursor: nesw-resize;
    }

    .dex-resize-nw {
      top: -4px;
      left: -4px;
      cursor: nwse-resize;
    }

    .dex-resize-se {
      bottom: -4px;
      right: -4px;
      cursor: nwse-resize;
    }

    .dex-resize-sw {
      bottom: -4px;
      left: -4px;
      cursor: nesw-resize;
    }

    .dex-video-wallpaper {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      pointer-events: none;
      z-index: -1;
    }

    #desktop-wallpaper {
      overflow: hidden;
    }

    .dex-window.dex-snapped {
      border-radius: 12px;
    }

    @media (max-width: 700px) {
      .dex-window {
        min-width: 260px;
      }
    }
  `;

  document.head.appendChild(enhancementStyle);


  /* ---------- RESIZABLE WINDOWS ---------- */

  const originalBindWindowEvents = bindWindowEvents;

  bindWindowEvents = function(record) {
    originalBindWindowEvents(record);

    const el = record.element;

    const directions = [
      "n", "s", "e", "w",
      "ne", "nw", "se", "sw"
    ];

    directions.forEach(direction => {
      const handle = document.createElement("div");

      handle.className =
        "dex-resize-handle dex-resize-" + direction;

      handle.dataset.resize = direction;

      el.appendChild(handle);

      handle.addEventListener("pointerdown", event => {
        if (record.maximized) return;

        event.preventDefault();
        event.stopPropagation();

        focusWindow(record.id);

        const startX = event.clientX;
        const startY = event.clientY;
        const rect = el.getBoundingClientRect();

        const start = {
          left: rect.left,
          top: rect.top,
          width: rect.width,
          height: rect.height
        };

        const move = e => {
          const dx = e.clientX - startX;
          const dy = e.clientY - startY;

          let left = start.left;
          let top = start.top;
          let width = start.width;
          let height = start.height;

          if (direction.includes("e")) width += dx;
          if (direction.includes("s")) height += dy;

          if (direction.includes("w")) {
            width -= dx;
            left += dx;
          }

          if (direction.includes("n")) {
            height -= dy;
            top += dy;
          }

          const minWidth = 280;
          const minHeight = 180;

          if (width < minWidth) {
            if (direction.includes("w")) {
              left -= minWidth - width;
            }
            width = minWidth;
          }

          if (height < minHeight) {
            if (direction.includes("n")) {
              top -= minHeight - height;
            }
            height = minHeight;
          }

          width = Math.min(width, window.innerWidth);
          height = Math.min(height, window.innerHeight);

          left = Math.max(
            0,
            Math.min(left, window.innerWidth - 80)
          );

          top = Math.max(
            0,
            Math.min(top, window.innerHeight - 80)
          );

          Object.assign(el.style, {
            left: left + "px",
            top: top + "px",
            width: width + "px",
            height: height + "px"
          });
        };

        const stop = () => {
          document.removeEventListener("pointermove", move);
          document.removeEventListener("pointerup", stop);
          document.removeEventListener("pointercancel", stop);
        };

        document.addEventListener("pointermove", move);
        document.addEventListener("pointerup", stop);
        document.addEventListener("pointercancel", stop);
      });
    });

    /* Snap window when dragged to screen edges */

    const titlebar = el.querySelector(".window-titlebar");

    titlebar.addEventListener("pointerup", event => {
      if (record.maximized) return;

      const x = event.clientX;
      const y = event.clientY;
      const edge = 12;

      if (y <= edge) {
        record.previousGeometry = {
          left: el.style.left,
          top: el.style.top,
          width: el.style.width,
          height: el.style.height
        };

        el.classList.add("maximized");
        record.maximized = true;
        return;
      }

      el.classList.remove("dex-snapped");

      if (x <= edge) {
        snapWindow(record, "left");
      } else if (x >= window.innerWidth - edge) {
        snapWindow(record, "right");
      }
    });
  };


  function snapWindow(record, side) {
    const el = record.element;

    record.maximized = false;
    el.classList.remove("maximized");
    el.classList.add("dex-snapped");

    const half = window.innerWidth / 2;

    Object.assign(el.style, {
      left: side === "left" ? "0px" : half + "px",
      top: "0px",
      width: half + "px",
      height: window.innerHeight + "px"
    });

    focusWindow(record.id);
  }


  /* ---------- VIDEO WALLPAPER ---------- */

  const originalSettingsHTML = settingsHTML;
  const originalBindSettingsEvents = bindSettingsEvents;
  const originalApplySettings = applySettings;

  settingsHTML = function() {
    return originalSettingsHTML() + `
      <div class="setting-row">
        <div>
          <strong>Video wallpaper</strong>
          <small>Use a video from your device as your desktop background.</small>
        </div>

        <button class="dex-button" id="dex-video-wallpaper-button">
          Choose video
        </button>
      </div>

      <div class="setting-row">
        <div>
          <strong>Remove video wallpaper</strong>
          <small>Return to your image wallpaper or default background.</small>
        </div>

        <button class="dex-button" id="dex-remove-video">
          Remove video
        </button>
      </div>

      <input
        type="file"
        id="dex-video-input"
        accept="video/*"
        hidden
      />
    `;
  };


  applySettings = function() {
    originalApplySettings();

    const desktop = document.querySelector("#desktop-wallpaper");
    if (!desktop) return;

    let video = desktop.querySelector(".dex-video-wallpaper");

    if (DEX.settings.wallpaperVideo) {
      if (!video) {
        video = document.createElement("video");
        video.className = "dex-video-wallpaper";
        video.autoplay = true;
        video.loop = true;
        video.muted = true;
        video.playsInline = true;
        desktop.prepend(video);
      }

      if (video.src !== DEX.settings.wallpaperVideo) {
        video.src = DEX.settings.wallpaperVideo;
      }

      desktop.style.backgroundImage = "none";

      video.play().catch(() => {});
    } else {
      video?.remove();
    }
  };


  bindSettingsEvents = function(body) {
    originalBindSettingsEvents(body);

    const choose = body.querySelector("#dex-video-wallpaper-button");
    const input = body.querySelector("#dex-video-input");
    const remove = body.querySelector("#dex-remove-video");

    if (!choose || !input || !remove) return;

    choose.addEventListener("click", () => input.click());

    input.addEventListener("change", async event => {
      const file = event.target.files?.[0];
      if (!file) return;

      if (!file.type.startsWith("video/")) {
        notify("Please choose a video file.");
        return;
      }

      /* Large videos can exceed browser storage limits. */

      if (file.size > 15 * 1024 * 1024) {
        notify("Choose a video smaller than 15 MB.");
        return;
      }

      const reader = new FileReader();

      reader.onload = async () => {
        DEX.settings.wallpaperVideo = reader.result;

        applySettings();
        await saveSettings();

        notify("Video wallpaper saved.");
      };

      reader.onerror = () => {
        notify("Could not read this video.");
      };

      reader.readAsDataURL(file);
    });

    remove.addEventListener("click", async () => {
      DEX.settings.wallpaperVideo = "";

      applySettings();
      await saveSettings();

      notify("Video wallpaper removed.");
    });
  };


  /* ---------- KEYBOARD WINDOW CONTROLS ---------- */

  document.addEventListener("keydown", event => {
    if (event.defaultPrevented) return;

    const key = event.key.toLowerCase();
    const active = DEX.windows.get(DEX.activeWindow);

    /* Alt + F4: close active window */

    if (event.altKey && key === "f4" && active) {
      event.preventDefault();
      closeWindow(active.id);
      return;
    }

    /* Windows key + Left / Right: snap active window */

    if ((event.metaKey || event.key === "OS") && active) {
      if (key === "arrowleft") {
        event.preventDefault();
        snapWindow(active, "left");
      }

      if (key === "arrowright") {
        event.preventDefault();
        snapWindow(active, "right");
      }

      if (key === "arrowup") {
        event.preventDefault();
        toggleMaximize(active.id);
      }
    }

    /* Escape exits a maximized window */

    if (key === "escape" && active?.maximized) {
      toggleMaximize(active.id);
    }
  });


  /* ---------- CLEANUP AND SAFETY ---------- */

  window.addEventListener("resize", () => {
    for (const record of DEX.windows.values()) {
      if (record.maximized) continue;

      const rect = record.element.getBoundingClientRect();

      if (rect.left > window.innerWidth - 80) {
        record.element.style.left =
          Math.max(0, window.innerWidth - rect.width) + "px";
      }

      if (rect.top > window.innerHeight - 80) {
        record.element.style.top =
          Math.max(0, window.innerHeight - rect.height) + "px";
      }
    }
  });

  console.info("PROJECT DEX enhancement pack loaded.");
})();

