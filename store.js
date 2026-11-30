const db = new Promise((resolve, reject) => {
  const request = indexedDB.open("my-belongings", 1);
  request.onupgradeneeded = () => {
    for (const name of ["items", "outfits"]) request.result.createObjectStore(name, { keyPath: "id" });
  };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
  request.onblocked = () => reject(new Error("Close other My Belongings tabs, then reopen this page."));
});

async function transaction(stores, mode, work) {
  const database = await db;
  return new Promise((resolve, reject) => {
    const tx = database.transaction(stores, mode);
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error || new Error("The library change was cancelled."));
    try {
      work(tx);
    } catch (error) {
      tx.abort();
      reject(error);
    }
  });
}

export async function readLibrary() {
  const library = {};
  await transaction(["items", "outfits"], "readonly", tx => {
    for (const name of ["items", "outfits"]) {
      const request = tx.objectStore(name).getAll();
      request.onsuccess = () => { library[name] = request.result; };
    }
  });
  return library;
}

export function saveRecord(name, record) {
  if (name === "items") return transaction([name], "readwrite", tx => tx.objectStore(name).put(record));
  return transaction(["items", "outfits"], "readwrite", tx => {
    const request = tx.objectStore("items").getAllKeys();
    request.onsuccess = () => {
      const available = new Set(request.result);
      if (!record.itemIds.every(id => available.has(id))) {
        tx.abort();
        return;
      }
      tx.objectStore(name).put(record);
    };
  });
}

export function deleteRecord(name, id) {
  if (name === "outfits") return transaction([name], "readwrite", tx => tx.objectStore(name).delete(id));
  return transaction(["items", "outfits"], "readwrite", tx => {
    tx.objectStore("items").delete(id);
    const request = tx.objectStore("outfits").openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      if (cursor.value.itemIds.includes(id)) {
        cursor.update({ ...cursor.value, itemIds: cursor.value.itemIds.filter(value => value !== id) });
      }
      cursor.continue();
    };
  });
}

export function replaceLibrary(library) {
  return transaction(["items", "outfits"], "readwrite", tx => {
    for (const name of ["items", "outfits"]) {
      const store = tx.objectStore(name);
      store.clear();
      for (const record of library[name]) store.put(record);
    }
  });
}
