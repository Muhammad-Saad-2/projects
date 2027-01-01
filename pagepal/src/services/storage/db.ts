import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { DocumentRecord } from '../../types/domain'

interface PagePalDB extends DBSchema {
  documents: { key: string; value: DocumentRecord }
}

let dbPromise: Promise<IDBPDatabase<PagePalDB>> | undefined

function db() {
  dbPromise ??= openDB<PagePalDB>('pagepal_db', 1, {
    upgrade(database) {
      database.createObjectStore('documents', { keyPath: 'id' })
    },
  })
  return dbPromise
}

export async function getDocumentRecord(id: string) {
  return (await db()).get('documents', id)
}

export async function putDocumentRecord(record: DocumentRecord) {
  await (await db()).put('documents', record)
}
