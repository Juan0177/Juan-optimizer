import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { SetNum } from '@genshin-optimizer/gi/consts'
import { allArtifactSetKeys, allWeaponKeys } from '@genshin-optimizer/gi/consts'
import { getArtSheet, getWeaponSheet } from '.'
import type { DocumentSection } from './sheet'

const CATALOG = join(
  __dirname,
  '../../../../engine/packages/formulas/src/conditionals.gen.json'
)

function nameKey(name: unknown): string {
  const n = name as { props?: { key18?: string; i18nKey?: string } }
  return (
    n?.props?.key18 ??
    n?.props?.i18nKey ??
    (typeof name === 'string' ? name : '')
  )
}

function docs(sections: DocumentSection[] | undefined) {
  return (sections ?? []).flatMap((section) => {
    if (!('states' in section)) return []
    const doc = section as {
      path?: readonly string[]
      name?: unknown
      states?: object
    }
    return [
      {
        ...(doc.path ? { path: [...doc.path] } : {}),
        name: nameKey(doc.name),
        ...(doc.states ? { states: Object.keys(doc.states) } : {}),
      },
    ]
  })
}

function buildCatalog() {
  return {
    artifacts: Object.fromEntries(
      allArtifactSetKeys.map((key) => {
        const sheet = getArtSheet(key)
        const setNums = Object.keys(sheet.setEffects).map(Number)
        return [
          key,
          {
            setNums,
            docs: Object.fromEntries(
              setNums.map((n) => [
                n,
                docs(sheet.setEffectDocument(n as SetNum)),
              ])
            ),
          },
        ]
      })
    ),
    weapons: Object.fromEntries(
      allWeaponKeys.map((key) => [key, docs(getWeaponSheet(key).document)])
    ),
  }
}

describe('engine conditional catalog', () => {
  it('matches the sheets (UPDATE_CATALOG=1 rewrites it)', () => {
    const catalog = buildCatalog()
    if (process.env['UPDATE_CATALOG'])
      writeFileSync(CATALOG, `${JSON.stringify(catalog, null, 2)}\n`)
    expect(JSON.parse(readFileSync(CATALOG, 'utf8'))).toEqual(catalog)
  })
})
