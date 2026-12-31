import { SandboxStorage } from '@genshin-optimizer/common/database'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { getBuildTcArtifactData } from '@genshin-optimizer/gi/wr'
import { describe, expect, it } from 'vitest'
import { kqmArtData } from '../kqmArtifacts'
import { kqmBuildTc, sameTcGear } from '../kqmBuildTc'
import type { KqmBuild } from '../kqmTypes'

type Node = { value?: number }
const values = (data: { art?: Record<string, Node> }) =>
  Object.fromEntries(
    Object.entries(data.art ?? {})
      .map(([key, node]) => [key, node.value ?? 0] as const)
      .filter(([, value]) => Math.abs(value) > 1e-12)
  )

function expectSameArtifacts(build: KqmBuild) {
  const tc = kqmBuildTc('RaidenShogun', build, {
    level: 90,
    constellation: 2,
    talent: 10,
    name: 'KQM',
  })
  const fromTc = values(getBuildTcArtifactData(tc) as never)
  const fromKqm = values(kqmArtData(build) as never)
  expect(Object.keys(fromKqm).length).toBeGreaterThan(5)
  expect(Object.keys(fromTc).sort()).toEqual(Object.keys(fromKqm).sort())
  for (const [key, value] of Object.entries(fromKqm))
    expect([key, fromTc[key]]).toEqual([key, expect.closeTo(value, 9)])
}

describe('a KQM build as a TC build', () => {
  it('has the artifacts KQM counted: a 5★ set with its rolls', () => {
    expectSameArtifacts({
      weapon: { key: 'EngulfingLightning', refinement: 1 },
      sets: { EmblemOfSeveredFate: 4 },
      mains: {
        sands: 'enerRech_',
        goblet: 'electro_dmg_',
        circlet: 'critRate_',
      },
      rolls: { critRate_: 6, critDMG_: 10, enerRech_: 3, atk_: 1 },
    })
  })

  it('has the artifacts KQM counted: a 4★ set (its pieces +16) and the 5★ off-piece', () => {
    expectSameArtifacts({
      weapon: { key: 'TheCatch', refinement: 5 },
      sets: { TheExile: 4 },
      mains: {
        sands: 'enerRech_',
        goblet: 'atk_',
        circlet: 'critDMG_',
        off: 'goblet',
      },
      rolls: { critRate_: 8, critDMG_: 4, enerRech_: 6 },
    })
  })

  it('has the artifacts KQM counted: two pieces of a 4★ set (the flower and plume) beside a 5★ one', () => {
    expectSameArtifacts({
      weapon: { key: 'TheCatch', refinement: 5 },
      sets: { TheExile: 2, NoblesseOblige: 2 },
      mains: {
        sands: 'enerRech_',
        goblet: 'atk_',
        circlet: 'critDMG_',
        off: 'goblet',
      },
      rolls: { critRate_: 8, critDMG_: 4, enerRech_: 4 },
    })
  })

  it.each([
    'sands',
    'goblet',
    'circlet',
  ] as const)('has a 5★ %s as the off-piece of a 4★ set, the rest 4★ at +16', (off) => {
    const { slots } = kqmBuildTc(
      'Sucrose',
      {
        weapon: { key: 'SacrificialFragments', refinement: 5 },
        sets: { Instructor: 4 },
        mains: { sands: 'eleMas', goblet: 'eleMas', circlet: 'eleMas', off },
        rolls: { eleMas: 6 },
      },
      { level: 90, constellation: 6, talent: 9, name: 'KQM' }
    ).artifact
    for (const [slotKey, { rarity, level }] of Object.entries(slots))
      expect([slotKey, rarity, level]).toEqual(
        slotKey === off ? [slotKey, 5, 20] : [slotKey, 4, 16]
      )
  })

  it('plays at the run’s level with the result’s constellation and KQM’s talents, marked as KQM’s', () => {
    const tc = kqmBuildTc(
      'RaidenShogun',
      {
        weapon: { key: 'TheCatch', refinement: 5 },
        sets: { EmblemOfSeveredFate: 4 },
        mains: { sands: 'enerRech_', goblet: 'atk_', circlet: 'critRate_' },
        rolls: { critDMG_: 12 },
      },
      { level: 95, constellation: 3, talent: 9, name: 'KQM · Team' }
    )
    expect(tc).toMatchObject({
      name: 'KQM · Team',
      origin: 'kqm',
      character: {
        level: 95,
        ascension: 6,
        constellation: 3,
        talent: { auto: 9, skill: 9, burst: 9 },
      },
      weapon: { key: 'TheCatch', refinement: 5 },
      optimization: { distributedSubstats: 0 },
    })
  })

  it('is known as saved once the database has it (validated), and not after a change', () => {
    const database = new ArtCharDatabase(1, new SandboxStorage({}))
    const build: KqmBuild = {
      weapon: { key: 'TheCatch', refinement: 5 },
      sets: { TheExile: 4 },
      mains: { sands: 'enerRech_', goblet: 'atk_', circlet: 'critRate_' },
      rolls: { critRate_: 7.5, critDMG_: 9.25, enerRech_: 3 },
    }
    const made = kqmBuildTc('RaidenShogun', build, {
      level: 90,
      constellation: 2,
      talent: 10,
      name: 'KQM',
    })
    const saved = database.buildTcs.get(database.buildTcs.new(made))!
    expect(sameTcGear(saved, made)).toBe(true)
    const other = kqmBuildTc(
      'RaidenShogun',
      { ...build, rolls: { ...build.rolls, critDMG_: 10 } },
      { level: 90, constellation: 2, talent: 10, name: 'KQM' }
    )
    expect(sameTcGear(saved, other)).toBe(false)
    // (the same gear at another level is another build)
    const raised = kqmBuildTc('RaidenShogun', build, {
      level: 95,
      constellation: 2,
      talent: 10,
      name: 'KQM',
    })
    expect(sameTcGear(saved, raised)).toBe(false)
  })
})
