function openStore() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('krishora-operator-demo', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('findings', { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function readFindings() {
  const db = await openStore();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('findings', 'readonly');
    const request = tx.objectStore('findings').getAll();
    tx.oncomplete = () => { db.close(); resolve(request.result); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}

export async function saveFinding(finding) {
  const db = await openStore();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('findings', 'readwrite');
    tx.objectStore('findings').put(finding);
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
    tx.onabort = () => { db.close(); reject(tx.error || new Error('Storage aborted')); };
  });
}
