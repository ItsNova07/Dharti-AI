// The caller supplies the team's submission function once the API is connected.
export function createQueue(storage) {
  let flushing = false;
  return {
    async enqueue(event) {
      if (!event.client_event_id) throw new Error('A client event ID is required');
      await storage.put(event);
    },
    async flush(send, eligible = () => true) {
      if (flushing) return { sent: 0, busy: true };
      flushing = true;
      let sent = 0;
      const failed = [];
      try {
        const events = await storage.list();
        for (const event of events) {
          if (!eligible(event)) continue;
          // Keep the original event ID on retry. The API must deduplicate it.
          try {
            await send(event);
          } catch (error) {
            if (![400, 404, 409, 422].includes(error?.status)) throw error;
            failed.push({ id: event.client_event_id, message: error.message });
            continue;
          }
          await storage.remove(event.client_event_id);
          sent += 1;
        }
        return { sent, busy: false, failed };
      } finally {
        flushing = false;
      }
    }
  };
}

function openQueue() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('krishora-operator-queue', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('events', { keyPath: 'client_event_id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function transaction(mode, operation) {
  const db = await openQueue();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('events', mode);
    const request = operation(tx.objectStore('events'));
    tx.oncomplete = () => { db.close(); resolve(request.result); };
    tx.onerror = () => { db.close(); reject(tx.error); };
    tx.onabort = () => { db.close(); reject(tx.error || new Error('Queue transaction aborted')); };
  });
}

export const offlineQueue = createQueue({
  put: event => transaction('readwrite', store => store.put(event)),
  list: () => transaction('readonly', store => store.getAll()),
  remove: id => transaction('readwrite', store => store.delete(id))
});
