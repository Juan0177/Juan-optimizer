import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { IGOOD } from '@genshin-optimizer/gi/good'
import { describe, expect, it } from 'vitest'
import { ArtCharDatabase } from '../ArtCharDatabase'
import type { IGO } from '../exim'

describe('the upload options last used on a database', () => {
  it('are kept with it, those not at their default only', () => {
    const storage = new SandboxStorage()
    const database = new ArtCharDatabase(1, storage)
    expect(database.dbMeta.get().importOptions).toBeUndefined()
    database.dbMeta.set({
      importOptions: { keepEquipped: true, keepGear: true },
    })
    database.dbMeta.set({ name: 'Mine' })
    expect(new ArtCharDatabase(1, storage).dbMeta.get()).toMatchObject({
      name: 'Mine',
      importOptions: { keepEquipped: true, keepGear: true },
    })
    database.dbMeta.set({ importOptions: undefined })
    expect(database.dbMeta.get().importOptions).toBeUndefined()
  })

  it.each([
    [null, undefined],
    ['all', undefined],
    [[], undefined],
    [{}, undefined],
    [{ keepEquipped: false, deleteChars: 'yes' }, undefined],
    [
      { ignoreDups: true, deleteChars: true, more: true },
      { ignoreDups: true, deleteChars: true },
    ],
  ])('saved as %j read as %j', (saved, read) => {
    const database = new ArtCharDatabase(1, new SandboxStorage())
    expect(database.dbMeta.set({ importOptions: saved as never })).toBe(true)
    expect(database.dbMeta.get().importOptions).toEqual(read)
  })

  it('are not those of another database’s export', () => {
    const other = new ArtCharDatabase(2, new SandboxStorage())
    other.dbMeta.set({ name: 'Other', importOptions: { deleteChars: true } })
    const database = new ArtCharDatabase(1, new SandboxStorage())
    const file = other.exportGOOD() as IGOOD & IGO
    database.importGOOD(structuredClone(file), true, true, false)
    expect(database.dbMeta.get().name).toBe('Other')
    expect(database.dbMeta.get().importOptions).toBeUndefined()
    database.dbMeta.set({ importOptions: { keepEquipped: true } })
    database.importGOOD(structuredClone(file), true, true, false)
    expect(database.dbMeta.get().importOptions).toEqual({ keepEquipped: true })
  })
})
