// db.js
const DB_NAME = "mini-anotador-db";
const DB_VERSION = 1;
const STORE_TASKS = "tasks";

// ---------- Apertura DB ----------
function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (e) => {
      const db = e.target.result;

      if (!db.objectStoreNames.contains(STORE_TASKS)) {
        const store = db.createObjectStore(STORE_TASKS, {
          keyPath: "id"
        });
        store.createIndex("updatedAt", "updatedAt");
        store.createIndex("archived", "archived");
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// ---------- API ----------
export async function loadTasks() {
  const db = await openDB();

  return new Promise((resolve) => {
    const tx = db.transaction(STORE_TASKS, "readonly");
    const store = tx.objectStore(STORE_TASKS);
    const req = store.getAll();

    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => resolve([]);
  });
}

export async function saveTasks(tasks) {
  const db = await openDB();

  return new Promise((resolve) => {
    const tx = db.transaction(STORE_TASKS, "readwrite");
    const store = tx.objectStore(STORE_TASKS);

    store.clear();
    tasks.forEach(t => store.put(t));

    tx.oncomplete = () => resolve();
  });
}

// ---------- Migración ----------
async function migrateFromLocalStorage() {
  const legacy = localStorage.getItem("mini-anotador");
  if (!legacy) return;

  let tasks;
  try {
    tasks = JSON.parse(legacy);
  } catch {
    return;
  }

  if (!Array.isArray(tasks) || !tasks.length) return;

  await saveTasks(tasks);
  localStorage.removeItem("mini-anotador");

  console.log("✔ Migración desde localStorage completada");
}

// ---------- Init ----------
export async function initDB() {
  const existing = await loadTasks();
  if (existing.length === 0) {
    await migrateFromLocalStorage();
  }
}
