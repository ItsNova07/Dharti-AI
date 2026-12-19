function open() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open('krishora-assignments', 1)
    r.onupgradeneeded = () => r.result.createObjectStore('days')
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
}
async function transact(mode, action) {
  const db = await open()
  return new Promise((resolve, reject) => {
    const tx = db.transaction('days', mode)
    const request = action(tx.objectStore('days'))
    tx.oncomplete = () => { db.close(); resolve(request.result) }
    tx.onerror = tx.onabort = () => { db.close(); reject(tx.error || new Error('Storage failed')) }
  })
}
export const saveAssignments = (key, data) => transact('readwrite', store => store.put(data, key))
export const readAssignments = key => transact('readonly', store => store.get(key))

export const clearAssignments = key => transact('readwrite', store => store.delete(key))
