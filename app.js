import { initDB, loadTasks, saveTasks } from "./db.js";

let tasks = [];
let selectedId = null;
let theme = localStorage.getItem("mini-anotador-theme") || "blue";
    document.body.classList.add("theme-" + theme);
    // marcar botón activo al cargar
document.querySelectorAll(".themeSelector button").forEach(b => {
  b.classList.toggle("active", b.dataset.theme === theme);
});
let historyOpen = false;
let searchQuery = "";
let focusMode = false;

// filtros y orden
let filterColor = "all";     // all | red | yellow | green
let sortMode = "recent";     // recent | old | az | color
let viewMode = "active";      // active | archived

const el = {
  taskList: document.getElementById("taskList"),
  taskSearch: document.getElementById("taskSearch"),
  searchHint: document.getElementById("searchHint"),

  btnOpenNewTask: document.getElementById("btnOpenNewTask"),
  newTaskRow: document.getElementById("newTaskRow"),
  newTaskInput: document.getElementById("newTaskInput"),
  btnCreateTask: document.getElementById("btnCreateTask"),
  btnCancelCreateTask: document.getElementById("btnCancelCreateTask"),
  btnEmptyNewTask: document.getElementById("btnEmptyNewTask"),

  emptyState: document.getElementById("emptyState"),
  taskPanel: document.getElementById("taskPanel"),
  taskTitle: document.getElementById("taskTitle"),
  taskUpdated: document.getElementById("taskUpdated"),

  btnEditTitle: document.getElementById("btnEditTitle"),
  titleEditRow: document.getElementById("titleEditRow"),
  titleEditInput: document.getElementById("titleEditInput"),
  btnSaveTitle: document.getElementById("btnSaveTitle"),
  btnCancelTitle: document.getElementById("btnCancelTitle"),

  colorPills: Array.from(document.querySelectorAll(".pill")),

  currentView: document.getElementById("currentView"),
  currentText: document.getElementById("currentText"),
  btnStartEditCurrent: document.getElementById("btnStartEditCurrent"),
  btnEditCurrent: document.getElementById("btnEditCurrent"),
  currentEdit: document.getElementById("currentEdit"),
  currentTextarea: document.getElementById("currentTextarea"),
  btnSaveCurrent: document.getElementById("btnSaveCurrent"),
  btnCancelCurrent: document.getElementById("btnCancelCurrent"),

  btnToggleHistory: document.getElementById("btnToggleHistory"),
  historyWrap: document.getElementById("historyWrap"),
  historyList: document.getElementById("historyList"),
  historyEmpty: document.getElementById("historyEmpty"),
  historyCount: document.getElementById("historyCount"),

  btnDeleteTask: document.getElementById("btnDeleteTask"),

  modalOverlay: document.getElementById("modalOverlay"),
  modalText: document.getElementById("modalText"),
  btnModalCancel: document.getElementById("btnModalCancel"),
  btnModalConfirm: document.getElementById("btnModalConfirm"),

  filterChips: Array.from(document.querySelectorAll(".chip")),
  sortSelect: document.getElementById("sortSelect"),
  
  btnFocus: document.getElementById("btnFocus"),

  viewBtns: Array.from(document.querySelectorAll(".viewBtn")),
  statGreen: document.getElementById("statGreen"),
  statYellow: document.getElementById("statYellow"),
  statRed: document.getElementById("statRed"),
  btnArchiveTask: document.getElementById("btnArchiveTask"),
  archiveBadge: document.getElementById("archiveBadge"),
  modalTitle: document.getElementById("modalTitle"),
};

document.querySelectorAll(".themeSelector button").forEach(btn => {
  btn.addEventListener("click", () => {
    const t = btn.dataset.theme;

    // quitar clases theme-*
    document.body.classList.forEach(cls => {
      if (cls.startsWith("theme-")) {
        document.body.classList.remove(cls);
      }
    });

    // aplicar nuevo tema
    document.body.classList.add("theme-" + t);
    localStorage.setItem("mini-anotador-theme", t);

    // 🔹 MARCAR BOTÓN ACTIVO
    document.querySelectorAll(".themeSelector button").forEach(b => {
      b.classList.toggle("active", b.dataset.theme === t);
    });
  });
});

let modalConfirmAction = null;

function now() { return Date.now(); }

function ensureId() {
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function clampText(s, n = 90) {
  if (!s) return "";
  const t = s.trim();
  if (t.length <= n) return t;
  return t.slice(0, n - 1) + "…";
}

function escapeHtml(str) {
  return (str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function highlight(text, q) {
  const raw = text ?? "";
  if (!q) return escapeHtml(raw);

  const query = q.toLowerCase();
  const low = raw.toLowerCase();
  const idx = low.indexOf(query);
  if (idx === -1) return escapeHtml(raw);

  const before = raw.slice(0, idx);
  const match = raw.slice(idx, idx + q.length);
  const after = raw.slice(idx + q.length);

  return `${escapeHtml(before)}<mark>${escapeHtml(match)}</mark>${escapeHtml(after)}`;
}

function colorToCss(color) {
  switch (color) {
    case "green": return "#22c55e";
    case "yellow": return "#eab308";
    case "red": return "#ef4444";
    default: return "#6b7280";
  }
}

function formatWhen(ts) {
  const d = new Date(ts);
  const fmtDay = new Intl.DateTimeFormat("es-AR", { year:"numeric", month:"2-digit", day:"2-digit" });
  const fmtTime = new Intl.DateTimeFormat("es-AR", { hour:"2-digit", minute:"2-digit" });

  const today = new Date();
  const dayA = fmtDay.format(d);
  const dayB = fmtDay.format(today);

  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const dayY = fmtDay.format(yesterday);

  if (dayA === dayB) return `Hoy · ${fmtTime.format(d)}`;
  if (dayA === dayY) return `Ayer · ${fmtTime.format(d)}`;
  return `${dayA} · ${fmtTime.format(d)}`;
}

function formatWhenCompact(ts) {
  const d = new Date(ts);
  const fmtDay = new Intl.DateTimeFormat("es-AR", { month:"2-digit", day:"2-digit" });
  const fmtTime = new Intl.DateTimeFormat("es-AR", { hour:"2-digit", minute:"2-digit" });

  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  if (sameDay) return `Hoy ${fmtTime.format(d)}`;
  return `${fmtDay.format(d)} ${fmtTime.format(d)}`;
}

// ==================== Persistence + Migration ====================
async function load() {
  await initDB();
  tasks = await loadTasks();
  
  // cargar preferencias de trabajo (filtros y orden)
  try {
    const prefs = JSON.parse(localStorage.getItem("mini-anotador-prefs") || "{}");
    if (prefs.filterColor) filterColor = prefs.filterColor;
    if (prefs.sortMode) sortMode = prefs.sortMode;
    if (prefs.viewMode) viewMode = prefs.viewMode;
  } catch {
    // si falla, usar defaults
  }
}

function save() {
  saveTasks(tasks);
}

function savePrefs() {
  const prefs = { filterColor, sortMode, viewMode };
  localStorage.setItem("mini-anotador-prefs", JSON.stringify(prefs));
}

function normalize() {
  tasks = (tasks || []).map(t => {
    const createdAt = t.createdAt || now();
    const updatedAt = t.updatedAt || createdAt;

    const history = Array.isArray(t.history) ? t.history : [];
    const fixedHistory = history.map(h => {
      if (typeof h === "string") return { text: h, ts: updatedAt };
      if (h && typeof h.text === "string") return { text: h.text, ts: h.ts || updatedAt };
      return null;
    }).filter(Boolean);

    return {
      id: t.id || ensureId(),
      title: t.title || "Sin título",
      color: t.color || "yellow",
      currentNote: t.currentNote || "",
      history: fixedHistory,
      createdAt,
      updatedAt,
      archived: t.archived || false,
      pinned: t.pinned || false,
      attentionCleared: t.attentionCleared || false
    };
  });
}

// ==================== Data helpers ====================
function getTask(id) {
  return tasks.find(t => t.id === id) || null;
}

const INACTIVITY_DAYS = 10;
const INACTIVITY_MS = INACTIVITY_DAYS * 24 * 60 * 60 * 1000;

function needsAttention(task) {
  if (task.archived) return false;

  const inactive =
    now() - (task.updatedAt || task.createdAt) >= INACTIVITY_MS;

  if (!inactive) return false;

  // si ya fue vista, no molestar hasta la próxima inactividad real
  return !task.attentionCleared;
}

function bumpUpdated(task) {
  task.updatedAt = now();
}

function matchesView(task) {
  if (viewMode === "active") return !task.archived;
  if (viewMode === "archived") return task.archived;
  return true;
}

function pinnedCount() {
  return tasks.filter(t => t.pinned && !t.archived).length;
}

function togglePin(id) {
  const task = getTask(id);
  if (!task) return;

  if (!task.pinned && pinnedCount() >= 2) {
    // límite alcanzado → no hacer nada (simple y no invasivo)
    return;
  }

  task.pinned = !task.pinned;
  bumpUpdated(task);
  save();
  render();
}


function calculateStats() {
  const active = tasks.filter(t => !t.archived);
  return {
    green: active.filter(t => t.color === "green").length,
    yellow: active.filter(t => t.color === "yellow").length,
    red: active.filter(t => t.color === "red").length,
  };
}

function toggleArchive(id) {
  const task = getTask(id);
  if (!task) return;
  task.archived = !task.archived;
  bumpUpdated(task);
  save();
  render();
}

function matchesColor(task) {
  if (filterColor === "all") return true;
  return task.color === filterColor;
}

function matchesSearch(task, q) {
  if (!q) return true;
  const s = q.toLowerCase().trim();
  if (!s) return true;

  if ((task.title || "").toLowerCase().includes(s)) return true;
  if ((task.currentNote || "").toLowerCase().includes(s)) return true;
  if (Array.isArray(task.history) && task.history.some(h => (h.text || "").toLowerCase().includes(s))) return true;
  return false;
}

function sortTasks(list) {
  const copy = [...list];

  if (sortMode === "recent") {
    copy.sort((a,b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  } else if (sortMode === "old") {
    copy.sort((a,b) => (a.updatedAt || 0) - (b.updatedAt || 0));
  } else if (sortMode === "az") {
    copy.sort((a,b) => (a.title || "").localeCompare((b.title || ""), "es"));
  } else if (sortMode === "color") {
    const order = { red: 0, yellow: 1, green: 2 };
    copy.sort((a,b) => {
      const ca = order[a.color] ?? 9;
      const cb = order[b.color] ?? 9;
      if (ca !== cb) return ca - cb;
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });
  }

  return copy;
}

function filteredTasks() {
    const base = tasks.filter(
    t => matchesColor(t) && matchesView(t) && matchesSearch(t, searchQuery)
);

const pinned = base.filter(t => t.pinned);
const attention = base.filter(t => !t.pinned && needsAttention(t));
const normal = base.filter(t => !t.pinned && !needsAttention(t));

return [
  ...sortTasks(pinned),
  ...sortTasks(attention),
  ...sortTasks(normal)
];

}

function showSaveFlash() {
  const elFlash = document.getElementById("saveFlash");
  if (!elFlash) return;

  elFlash.classList.remove("hidden");
  elFlash.classList.add("show");

  setTimeout(() => {
    elFlash.classList.remove("show");
  }, 300);

  setTimeout(() => {
    elFlash.classList.add("hidden");
  }, 600);
}


// ==================== Modal ====================
function openModal(text, onConfirm, title = "Eliminar tarea", confirmText = "Eliminar", confirmDanger = true) {
  modalConfirmAction = onConfirm;
  if (el.modalTitle) el.modalTitle.textContent = title;
  if (el.modalText) el.modalText.textContent = text;
  if (el.btnModalConfirm) {
    el.btnModalConfirm.textContent = confirmText;
    el.btnModalConfirm.className = confirmDanger ? "btnDanger" : "btnWarning";
  }
  if (el.modalOverlay) {
    el.modalOverlay.classList.remove("hidden");
    el.modalOverlay.setAttribute("aria-hidden", "false");
  }
}
function closeModal() {
  if (el.modalOverlay) {
    el.modalOverlay.classList.add("hidden");
    el.modalOverlay.setAttribute("aria-hidden", "true");
  }
  modalConfirmAction = null;
}

// ==================== UI Modes ====================
function setCurrentEditMode(edit) {
  if (!el.currentView || !el.currentEdit || !el.currentTextarea) return;

  if (edit) {
    el.currentView.classList.add("hidden");
    el.currentEdit.classList.remove("hidden");
    el.currentTextarea.focus();
  } else {
    el.currentEdit.classList.add("hidden");
    el.currentView.classList.remove("hidden");
  }
}

function setTitleEditMode(edit) {
  if (!el.titleEditRow || !el.btnEditTitle || !el.titleEditInput) return;

  if (edit) {
    el.titleEditRow.classList.remove("hidden");
    el.btnEditTitle.classList.add("hidden");
    el.titleEditInput.focus();
    el.titleEditInput.select();
  } else {
    el.titleEditRow.classList.add("hidden");
    el.btnEditTitle.classList.remove("hidden");
  }
}

function openNewTaskRow(open) {
  if (!el.newTaskRow || !el.newTaskInput) return;

  if (open) {
    el.newTaskRow.classList.remove("hidden");
    el.newTaskInput.value = "";
    el.newTaskInput.focus();
  } else {
    el.newTaskRow.classList.add("hidden");
  }
}

function toggleFocus() {
  focusMode = !focusMode;
  document.body.classList.toggle("focus", focusMode);
}

// ==================== Actions ====================
function createTask(title) {
  const t = {
    id: ensureId(),
    title: title.trim(),
    color: "yellow",
    currentNote: "",
    history: [],
    createdAt: now(),
    updatedAt: now(),
    archived: false,
  };
  tasks.push(t);
  save();
  selectedId = t.id;
  openNewTaskRow(false);
  render();
}

function startEditCurrent(id) {
  const task = getTask(id);
  if (!task) return;

  if (el.currentTextarea) {
    el.currentTextarea.value = task.currentNote || "";
  }

  setCurrentEditMode(true);
}

function startUpdateCurrent(id) {
  const task = getTask(id);
  if (!task) return;

  // pasar estado actual al historial
  if (task.currentNote && task.currentNote.trim()) {
    task.history.unshift({
      text: task.currentNote,
      ts: task.updatedAt || now()
    });
  }

  // limpiar estado actual
  task.currentNote = "";
  bumpUpdated(task);
  save();

  // abrir editor vacío
  if (el.currentTextarea) {
    el.currentTextarea.value = "";
  }

  setCurrentEditMode(true);
}

function renderStats() {
  const stats = calculateStats();
  if (el.statGreen) el.statGreen.textContent = stats.green;
  if (el.statYellow) el.statYellow.textContent = stats.yellow;
  if (el.statRed) el.statRed.textContent = stats.red;
}

function renderSidebarControls() {
  if (el.filterChips && el.filterChips.length) {
    el.filterChips.forEach(ch => {
      const val = ch.dataset.color || ch.dataset.filter || "all";
      ch.classList.toggle("active", val === filterColor);
    });
  }
  
  if (el.viewBtns && el.viewBtns.length) {
    el.viewBtns.forEach(btn => {
      const val = btn.dataset.view || "active";
      btn.classList.toggle("active", val === viewMode);
    });
  }
}

function deleteTask(id) {
  tasks = tasks.filter(t => t.id !== id);
  save();

  const list = filteredTasks();
  selectedId = list.length ? list[0].id : null;
  render();
}

function updateTitle(id, title) {
  const task = getTask(id);
  if (!task) return;
  task.title = title.trim() || "Sin título";
  bumpUpdated(task);
  save();
  render();
}

function updateColor(id, color) {
  const task = getTask(id);
  if (!task) return;
  task.color = color;
  bumpUpdated(task);
  save();
  render();
}

function updateCurrentNote(id, text) {
  const task = getTask(id);
  if (!task) return;

  const value = (text ?? "").trim();
  if (!value) return;

  // mover actual a historial
  if (task.currentNote && task.currentNote.trim()) {
    task.history.unshift({ text: task.currentNote, ts: task.updatedAt || now() });
  }

  task.currentNote = value;
  bumpUpdated(task);
  save();
  render();
  showSaveFlash();
}

function restoreHistoryEntry(id, index) {
  const task = getTask(id);
  if (!task) return;
  if (!Array.isArray(task.history) || index < 0 || index >= task.history.length) return;

  const entry = task.history[index];

  if (task.currentNote && task.currentNote.trim()) {
    task.history.unshift({ text: task.currentNote, ts: task.updatedAt || now() });
  }

  task.currentNote = entry.text || "";
  task.history.splice(index, 1);
  bumpUpdated(task);

  save();
  render();
}

function deleteHistoryEntry(id, index) {
  const task = getTask(id);
  if (!task) return;
  if (!Array.isArray(task.history) || index < 0 || index >= task.history.length) return;

  task.history.splice(index, 1);
  bumpUpdated(task);
  save();
  render();
}

// ==================== Render ====================
function renderSidebar() {
  if (!el.taskList) return;

  renderSidebarControls();
  renderStats(); 

  const list = filteredTasks();

  if (el.searchHint) {
    if (searchQuery && searchQuery.trim()) {
      el.searchHint.textContent = `${list.length} resultado(s)`;
      el.searchHint.classList.remove("hidden");
    } else {
      el.searchHint.classList.add("hidden");
    }
  }

  el.taskList.innerHTML = "";

  const fragment = document.createDocumentFragment();

  list.forEach(task => {
    const li = document.createElement("li");
    li.className =
    "taskItem" +
    (task.id === selectedId ? " active" : "") +
    (task.archived ? " archived" : "") +
    (needsAttention(task) ? " inactive" : "");


    li.classList.add("enter");

    li.addEventListener("click", () => {
      selectedId = task.id;
      render();
    });

    const dot = document.createElement("div");
    dot.className = "dot";
    dot.style.background = colorToCss(task.color);

    const textWrap = document.createElement("div");
    textWrap.className = "taskText";

    const title = document.createElement("div");
    title.className = "taskTitleLine";

    const titleSpan = document.createElement("span");
    titleSpan.innerHTML = highlight(task.title, searchQuery);

    if (task.pinned) {
  const pin = document.createElement("span");
  pin.textContent = " 📌";
  pin.style.opacity = "0.7";
  titleSpan.appendChild(pin);
  }

  if (needsAttention(task)) {
  li.classList.add("attentionOnly");

  const alert = document.createElement("div");
  alert.className = "attentionOnlyContent";
  alert.textContent = "Hace más de 10 días sin cambios";

  li.appendChild(alert);
  fragment.appendChild(li);
  return;
}

    const dateSpan = document.createElement("span");
    dateSpan.className = "taskDate";
    dateSpan.textContent = formatWhenCompact(task.updatedAt || task.createdAt);

    title.appendChild(titleSpan);
    title.appendChild(dateSpan);

    const sub = document.createElement("div");
    sub.className = "taskSubLine";
    const best = task.currentNote?.trim()
      ? task.currentNote
      : (task.history?.[0]?.text || "");
    sub.innerHTML = best
      ? highlight(clampText(best), searchQuery)
      : "<span class='muted'>(sin estado)</span>";

    textWrap.appendChild(title);
    textWrap.appendChild(sub);

    li.appendChild(dot);
    li.appendChild(textWrap);

    fragment.appendChild(li);
  });

  el.taskList.appendChild(fragment);

  requestAnimationFrame(() => {
    el.taskList
      .querySelectorAll(".taskItem.enter")
      .forEach(el => el.classList.remove("enter"));
  });
}

function renderHistory(task) {
  if (!el.historyWrap || !el.btnToggleHistory || !el.historyList || !el.historyEmpty) return;

  if (!historyOpen) {
    el.historyWrap.classList.add("hidden");
    el.btnToggleHistory.textContent = "Mostrar";
    return;
  }

  el.historyWrap.classList.remove("hidden");
  el.btnToggleHistory.textContent = "Ocultar";

  el.historyList.innerHTML = "";

  const history = Array.isArray(task.history) ? task.history : [];

  if (history.length === 0) {
    el.historyEmpty.classList.remove("hidden");
    return;
  }
  el.historyEmpty.classList.add("hidden");

  history.forEach((entry, idx) => {
    const li = document.createElement("li");
    li.className = "historyItem";

    const dot = document.createElement("div");
    dot.className = "timelineDot";

    const body = document.createElement("div");
    body.className = "historyBody";

    const when = document.createElement("div");
    when.className = "historyWhen";
    when.textContent = formatWhen(entry.ts || task.updatedAt || now());

    const text = document.createElement("div");
    text.className = "historyText";
    text.textContent = entry.text || "";

    body.appendChild(when);
    body.appendChild(text);

    const actions = document.createElement("div");
    actions.className = "historyActions";

    const btnRestore = document.createElement("button");
    btnRestore.className = "btnGhost";
    btnRestore.textContent = "Restaurar";
    btnRestore.addEventListener("click", (e) => {
      e.stopPropagation();
      restoreHistoryEntry(task.id, idx);
    });

    const btnDel = document.createElement("button");
    btnDel.className = "btnGhost";
    btnDel.style.borderColor = "rgba(239,68,68,.35)";
    btnDel.style.background = "rgba(239,68,68,.12)";
    btnDel.textContent = "Borrar";
    btnDel.addEventListener("click", (e) => {
      e.stopPropagation();
      deleteHistoryEntry(task.id, idx);
    });

    actions.appendChild(btnRestore);
    actions.appendChild(btnDel);

    li.appendChild(dot);
    li.appendChild(body);
    li.appendChild(actions);

    el.historyList.appendChild(li);
  });
}

function renderMain() {
  const task = getTask(selectedId);
if (task && needsAttention(task)) {
  task.attentionCleared = true;
  save(); // ojo: NO bumpUpdated
}


  if (!task || !el.emptyState || !el.taskPanel) {
    if (el.emptyState) el.emptyState.classList.remove("hidden");
    if (el.taskPanel) el.taskPanel.classList.add("hidden");
    return;
  }

  el.emptyState.classList.add("hidden");
  el.taskPanel.classList.remove("hidden");

  // título
  if (el.taskTitle) el.taskTitle.textContent = task.title;
  if (el.taskUpdated) {
    el.taskUpdated.textContent = `Actualizado: ${formatWhen(task.updatedAt || task.createdAt)}`;
  }

  // color activo
  if (el.colorPills && el.colorPills.length) {
    el.colorPills.forEach(btn =>
      btn.classList.toggle("active", btn.dataset.color === task.color)
    );
  }

  // estado actual
  const hasCurrent = task.currentNote && task.currentNote.trim();
  if (el.currentText) {
    el.currentText.textContent = hasCurrent ? task.currentNote : "(sin estado actual)";
    el.currentText.classList.toggle("muted", !hasCurrent);
  }

  // historial
  renderHistory(task);

  // reset modos
  setCurrentEditMode(false);
  setTitleEditMode(false);

  // ---------------- PIN BUTTON ----------------
  const pinBtnId = "btnPinTask";
  let btnPin = document.getElementById(pinBtnId);

  if (!btnPin) {
    btnPin = document.createElement("button");
    btnPin.id = pinBtnId;
    btnPin.className = "iconBtn subtle";
    btnPin.title = "Fijar tarea";
    btnPin.textContent = "📌";

    if (el.btnArchiveTask && el.btnArchiveTask.parentNode) {
      el.btnArchiveTask.parentNode.insertBefore(btnPin, el.btnArchiveTask);
    }
  }

  btnPin.onclick = () => {
    togglePin(task.id);
  };

  btnPin.style.opacity = task.pinned ? "1" : "0.5";
}


function render() {
  const visible = filteredTasks();
  if (selectedId && !visible.some(t => t.id === selectedId)) {
    selectedId = visible.length ? visible[0].id : null;
  }

  renderSidebar();
  renderMain();
}

// ==================== Events (defensivo) ====================
function on(target, evt, fn) {
  if (target) target.addEventListener(evt, fn);
}

function bindEvents() {
  on(el.btnOpenNewTask, "click", () => openNewTaskRow(true));
  on(el.btnEmptyNewTask, "click", () => openNewTaskRow(true));

  on(el.btnCreateTask, "click", () => {
    const v = el.newTaskInput?.value;
    if (!v || !v.trim()) return;
    createTask(v);
  });
if (el.viewBtns && el.viewBtns.length) {
    el.viewBtns.forEach(btn => {
      on(btn, "click", () => {
        viewMode = btn.dataset.view || "active";
        savePrefs();
        render();
      });
    });
  }
  on(el.btnArchiveTask, "click", () => {
    const task = getTask(selectedId);
    if (!task) return;
    const action = task.archived ? "desarchivar" : "archivar";
    openModal(
      `¿Querés ${action} "${task.title}"?`,
      () => {
        toggleArchive(task.id);
        closeModal();
      },
      task.archived ? "Desarchivar tarea" : "Archivar tarea",
      task.archived ? "Desarchivar" : "Archivar",
      false
    );
  });
  on(el.btnCancelCreateTask, "click", () => openNewTaskRow(false));

  on(el.newTaskInput, "keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      const v = el.newTaskInput?.value;
      if (v && v.trim()) createTask(v);
    }
    if (e.key === "Escape") {
      e.preventDefault();
      openNewTaskRow(false);
    }
  });

  on(el.taskSearch, "input", (e) => {
    searchQuery = e.target.value || "";
    render();
  });


  if (el.filterChips && el.filterChips.length) {
    el.filterChips.forEach(ch => {
      on(ch, "click", () => {
        filterColor = ch.dataset.color || ch.dataset.filter || "all";
        savePrefs();
        render();
      });
    });
  }


  on(el.sortSelect, "change", (e) => {
    sortMode = e.target.value;
    savePrefs();
    render();
  });

  on(document, "keydown", (e) => {
    if (e.ctrlKey && (e.key === "k" || e.key === "K")) {
      e.preventDefault();
      if (el.taskSearch) {
        el.taskSearch.focus();
        el.taskSearch.select();
      }
    }
    if (e.ctrlKey && (e.key === "n" || e.key === "N")) {
      e.preventDefault();
      openNewTaskRow(true);
    }
    if (e.key === "Escape" && el.modalOverlay && !el.modalOverlay.classList.contains("hidden")) {
      closeModal();
    }
  });

  on(el.btnEditTitle, "click", () => {
    const task = getTask(selectedId);
    if (!task) return;
    if (el.titleEditInput) el.titleEditInput.value = task.title;
    setTitleEditMode(true);
  });

  on(el.btnSaveTitle, "click", () => {
    updateTitle(selectedId, el.titleEditInput?.value || "");
    setTitleEditMode(false);
  });

  on(el.btnCancelTitle, "click", () => setTitleEditMode(false));

  on(el.titleEditInput, "keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      updateTitle(selectedId, el.titleEditInput?.value || "");
      setTitleEditMode(false);
    }
    if (e.key === "Escape") {
      e.preventDefault();
      setTitleEditMode(false);
    }
  });

  if (el.colorPills && el.colorPills.length) {
    el.colorPills.forEach(btn => {
      on(btn, "click", () => updateColor(selectedId, btn.dataset.color));
    });
  }

  on(el.btnDeleteTask, "click", () => {
    const task = getTask(selectedId);
    if (!task) return;
    openModal(`Vas a eliminar "${task.title}" y TODO su historial. No se puede deshacer.`, () => {
      deleteTask(task.id);
      closeModal();
    });
  });

  on(el.btnModalCancel, "click", closeModal);
  on(el.btnModalConfirm, "click", () => {
    if (typeof modalConfirmAction === "function") modalConfirmAction();
  });
  on(el.modalOverlay, "click", (e) => {
    if (e.target === el.modalOverlay) closeModal();
  });

  on(el.currentView, "click", () => {
  startEditCurrent(selectedId);
});

on(el.btnEditCurrent, "click", () => {
  startEditCurrent(selectedId);
});

on(el.btnStartEditCurrent, "click", () => {
  startUpdateCurrent(selectedId);
});


  on(el.btnSaveCurrent, "click", () => {
    updateCurrentNote(selectedId, el.currentTextarea?.value || "");
    setCurrentEditMode(false);
  });

  on(el.btnCancelCurrent, "click", () => setCurrentEditMode(false));

  on(el.currentTextarea, "keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      updateCurrentNote(selectedId, el.currentTextarea?.value || "");
      setCurrentEditMode(false);
    }
    if (e.key === "Escape") {
      e.preventDefault();
      setCurrentEditMode(false);
    }
  });

  on(el.btnToggleHistory, "click", () => {
    historyOpen = !historyOpen;
    render();
  });

  on(el.btnFocus, "click", toggleFocus);
}

// ==================== Init ====================
(async () => {
  await load();
  normalize();

  // selección inicial: respetar el sort actual
  if (tasks.length) {
    selectedId = sortTasks(tasks)[0].id;
  }

  bindEvents();
  render();
})();