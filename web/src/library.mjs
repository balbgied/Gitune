let database

function open() {
  if (!database) database = new Promise((resolve, reject) => {
    const request = indexedDB.open('gitune', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('audio', { keyPath: 'id' })
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  return database
}

async function operation(mode, run) {
  const db = await open()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('audio', mode)
    const request = run(transaction.objectStore('audio'))
    transaction.oncomplete = () => resolve(request.result)
    transaction.onabort = () => reject(transaction.error)
  })
}

export const listAudio = () => operation('readonly', store => store.getAll())
export const saveAudio = item => operation('readwrite', store => store.put(item))
export const removeAudio = id => operation('readwrite', store => store.delete(id))

export function setting(key, fallback) {
  try { return JSON.parse(localStorage.getItem('gitune.' + key)) ?? fallback }
  catch { return fallback }
}

export function setSetting(key, value) {
  try { localStorage.setItem('gitune.' + key, JSON.stringify(value)) } catch {}
}
