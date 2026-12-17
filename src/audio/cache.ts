import type { Analysis } from '../model'
export async function cache(key: string, value?: Analysis): Promise<Analysis | undefined> {
    if (!key) return
    return new Promise((resolve) => {
        const db = indexedDB.open('sonolumen', 1)
        db.onupgradeneeded = () => db.result.createObjectStore('scores')
        db.onerror = db.onblocked = () => resolve(undefined)
        db.onsuccess = () => {
            const tx = db.result.transaction('scores', value ? 'readwrite' : 'readonly')
            const store = tx.objectStore('scores')
            if (value) {
                store.put(value, key)
                const keys = store.getAllKeys()
                keys.onsuccess = () => {
                    if (keys.result.length > 8) store.delete(keys.result.find((k) => k !== key)!)
                }
            } else {
                const get = store.get(key)
                get.onsuccess = () => resolve(get.result)
            }
            tx.oncomplete = tx.onabort = () => {
                db.result.close()
                resolve(undefined)
            }
        }
    }).catch(() => undefined) as Promise<Analysis | undefined>
}
