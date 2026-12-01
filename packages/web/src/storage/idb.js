/*
 * A very small IndexedDB wrapper, used by the project store.
 * No dependencies, no magic.
 */

const hasIndexedDb = () => {
  try {
    return typeof window !== 'undefined' && !!window.indexedDB
  } catch (e) {
    return false
  }
}

const openDatabase = (name, version, upgrade) => new Promise((resolve, reject) => {
  if (!hasIndexedDb()) {
    reject(new Error('IndexedDB is not available'))
    return
  }
  let request
  try {
    request = window.indexedDB.open(name, version)
  } catch (e) {
    reject(e)
    return
  }
  request.onupgradeneeded = (event) => {
    if (upgrade) upgrade(request.result, event)
  }
  request.onsuccess = () => resolve(request.result)
  request.onerror = () => reject(request.error || new Error('unable to open the database'))
  request.onblocked = () => reject(new Error('the database is blocked'))
})

const transactionDone = (transaction) => new Promise((resolve, reject) => {
  transaction.oncomplete = () => resolve()
  transaction.onerror = () => reject(transaction.error)
  transaction.onabort = () => reject(transaction.error || new Error('transaction aborted'))
})

const getAll = (db, storeName) => new Promise((resolve, reject) => {
  try {
    const transaction = db.transaction(storeName, 'readonly')
    const store = transaction.objectStore(storeName)
    const request = store.getAll()
    request.onsuccess = () => resolve(request.result || [])
    request.onerror = () => reject(request.error)
  } catch (e) {
    reject(e)
  }
})

const get = (db, storeName, key) => new Promise((resolve, reject) => {
  try {
    const transaction = db.transaction(storeName, 'readonly')
    const store = transaction.objectStore(storeName)
    const request = store.get(key)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  } catch (e) {
    reject(e)
  }
})

const put = (db, storeName, value, key) => new Promise((resolve, reject) => {
  try {
    const transaction = db.transaction(storeName, 'readwrite')
    const store = transaction.objectStore(storeName)
    if (key === undefined) store.put(value)
    else store.put(value, key)
    transactionDone(transaction).then(() => resolve(value)).catch(reject)
  } catch (e) {
    reject(e)
  }
})

const remove = (db, storeName, key) => new Promise((resolve, reject) => {
  try {
    const transaction = db.transaction(storeName, 'readwrite')
    transaction.objectStore(storeName).delete(key)
    transactionDone(transaction).then(() => resolve()).catch(reject)
  } catch (e) {
    reject(e)
  }
})

const clear = (db, storeName) => new Promise((resolve, reject) => {
  try {
    const transaction = db.transaction(storeName, 'readwrite')
    transaction.objectStore(storeName).clear()
    transactionDone(transaction).then(() => resolve()).catch(reject)
  } catch (e) {
    reject(e)
  }
})

module.exports = {
  hasIndexedDb,
  openDatabase,
  getAll,
  get,
  put,
  remove,
  clear
}
