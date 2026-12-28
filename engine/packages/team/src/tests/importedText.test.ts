import { SandboxStorage } from '@genshin-optimizer/common/database'
import { crawlObject, layeredAssignment } from '@genshin-optimizer/common/util'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import {
  ArtCharDatabase,
  initCharTC,
  initCustomMultiTarget,
  initCustomTarget,
} from '@genshin-optimizer/gi/db'
import type { OptNode } from '@genshin-optimizer/gi/wr'
import { forEachNodes } from '@genshin-optimizer/gi/wr'
import { describe, expect, it } from 'vitest'
import { getTeamDataWith } from '../data'

type Exported = ReturnType<ArtCharDatabase['exportGOOD']>

const TEXT = '0),(globalThis.textRan=true),(0'

function exported(): Exported {
  const database = new ArtCharDatabase(1, new SandboxStorage())
  for (const key of ['HuTao', 'Bennett'] as const)
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation: 2,
    })
  database.weapons.new({
    key: 'StaffOfHoma',
    level: 90,
    ascension: 6,
    refinement: 1,
    location: 'HuTao',
    lock: false,
  })
  database.arts.new({
    setKey: 'CrimsonWitchOfFlames',
    slotKey: 'flower',
    level: 20,
    rarity: 5,
    mainStatKey: 'hp',
    location: 'HuTao',
    lock: false,
    substats: [
      { key: 'critRate_', value: 10.5 },
      { key: 'critDMG_', value: 21 },
      { key: 'atk_', value: 5.8 },
      { key: 'eleMas', value: 23 },
    ],
  })
  database.weapons.ensureEquipments()
  const [hutao, bennett] = (['HuTao', 'Bennett'] as const).map((key) =>
    database.teamChars.new(key)
  )
  const bonusStats = { atk_: 20, eleMas: 100 }
  database.teamChars.set(hutao, {
    bonusStats,
    customMultiTargets: [
      {
        ...initCustomMultiTarget(1),
        targets: [{ ...initCustomTarget(['charged', 'dmg']), bonusStats }],
      },
    ],
  })
  const buildTc = initCharTC('Bennett', 'SacrificialSword')
  buildTc.artifact.sets = { NoblesseOblige: 4 }
  buildTc.artifact.substats.stats = {
    ...buildTc.artifact.substats.stats,
    enerRech_: 30,
  }
  database.teams.new({
    loadoutData: [
      { teamCharId: hutao, buildType: 'equipped' },
      {
        teamCharId: bennett,
        buildType: 'tc',
        buildTcId: database.buildTcs.new(buildTc),
      },
    ] as LoadoutDatum[],
    enemyOverride: { enemyLevel: 100, pyro_enemyRes_: 10, enemyDefRed_: 30 },
  })
  return JSON.parse(JSON.stringify(database.exportGOOD()))
}

/** One path to each kind of number of an export: of a list, its first entry with one */
function numberFields(good: Exported) {
  const fields = new Map<string, string[]>()
  crawlObject(
    good,
    [],
    (value) => typeof value === 'number',
    (_: number, path: string[]) => {
      const kind = path.map((key) => (/^\d+$/.test(key) ? '#' : key)).join('.')
      if (!fields.has(kind)) fields.set(kind, path)
    }
  )
  return fields
}

function constantsOf(good: Exported) {
  const database = new ArtCharDatabase(1, new SandboxStorage())
  database.importGOOD(good, false, false, false)
  const nodes: OptNode[] = []
  for (const teamId of database.teams.keys)
    crawlObject(
      getTeamDataWith(database, teamId, {}),
      [],
      (x) => !!(x as Partial<OptNode> | undefined)?.operation,
      (node: OptNode) => nodes.push(node)
    )
  const constants = new Set<unknown>()
  forEachNodes(
    nodes,
    (node) => {
      if (node.operation === 'const') constants.add(node.value)
    },
    () => {}
  )
  return constants
}

describe('text where an imported file should have a number', () => {
  it('never gets into the formulas, whichever field has it', () => {
    const good = exported()
    expect([...constantsOf(good)]).toEqual(
      expect.arrayContaining([0.2, 100, 0.1, 0.3])
    )
    const fields = numberFields(good)
    expect([...fields.keys()]).toEqual(
      expect.arrayContaining([
        'characters.#.talent.auto',
        'weapons.#.refinement',
        'artifacts.#.substats.#.value',
        'teamchars.#.bonusStats.atk_',
        'teamchars.#.customMultiTargets.#.targets.#.bonusStats.atk_',
        'buildTcs.#.artifact.substats.stats.enerRech_',
        'teams.#.enemyOverride.enemyLevel',
      ])
    )
    const got = [...fields].flatMap(([kind, path]) => {
      const crafted = structuredClone(good)
      layeredAssignment(crafted, path, TEXT)
      return constantsOf(crafted).has(TEXT) ? [kind] : []
    })
    expect(got).toEqual([])
  })
})
