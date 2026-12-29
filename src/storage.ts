import { Store, blankStore } from './domain'
import { recoverMissingPay } from './import/wage'

const dbName = 'kongdang-local-v1'
let db: IDBDatabase | undefined
async function openStore() {
  if (db) return db
  return new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(dbName, 1)
    req.onupgradeneeded = () => {
      req.result.createObjectStore('data')
    }
    req.onerror = () => reject(req.error)
    req.onsuccess = () => {
      db = req.result
      resolve(db)
    }
  })
}
export async function loadState(): Promise<Store> {
  const db = await openStore()
  return new Promise((resolve, reject) => {
    const r = db.transaction('data').objectStore('data').get('personal')
    r.onsuccess = () => {
      const stored = r.result as Store | undefined
      if (stored && stored.version !== 1) reject(new Error('本地记录版本较新，请更新应用后再试'))
      else resolve(stored ? recoverMissingPay(stored) : blankStore())
    }
    r.onerror = () => reject(r.error)
  })
}
export async function persist(store: Store) {
  const db = await openStore()
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction('data', 'readwrite')
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error)
    tx.onerror = () => reject(tx.error)
    tx.objectStore('data').put(store, 'personal')
  })
}
