import type { KqmResult } from '@genshin-optimizer/engine/optimizers/kqm'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  TeamOpt,
  TeamOptEnergyCalculator,
  TeamOptKqm,
} from '@genshin-optimizer/gi/db'
import { defaultTeamOptKqm } from '@genshin-optimizer/gi/db'
import { handSetCadences } from '@genshin-optimizer/gi/rotation-search'
import type { i18n } from 'i18next'
import { describe, expect, it, vi } from 'vitest'
import {
  kqmEnergyRotationKey,
  kqmEnergyUpdate,
  kqmRotationEnergyOf,
} from './kqmEnergy'
import { startVersionRun } from './kqmVersionRun'
import { createVersion, pushVersionSettings, syncVersion } from './kqmVersions'
import { applySavedRotation } from './rotationReplay'
import {
  kqmRotationId,
  savedPlayedRotationKey,
  setWrittenRotation,
  writtenRotationOf,
} from './rotationStore'
import { replayTeam, withMemoryLocalStorage } from './tests/replayTeam'
import { kqmRunCurrent, kqmSetupKey, kqmSummaryFresh } from './useKqmRun'
import { kqmRunTeamOpt, sortedJson } from './useTeamOpt'

// Run all with the builds search left out: every member a build, the rotation played as given
vi.mock('@genshin-optimizer/engine/optimizers/kqm', async (original) => ({
  ...(await original<object>()),
  backgroundKqmReplay: () => undefined,
  runTeamKqm: async ({
    database,
    teamId,
    teamOpt,
  }: {
    database: ArtCharDatabase
    teamId: string
    teamOpt: TeamOpt
  }) => {
    const { teamOptMembers } = await import('@genshin-optimizer/engine/team')
    const keys = teamOptMembers(database, teamId).map((m) => m.characterKey)
    return {
      builds: Object.fromEntries(
        keys.map((k) => [
          k,
          {
            weapon: { key: 'FavoniusSword', refinement: 5 },
            sets: { NoblesseOblige: 4 },
            standard: 'kqms',
          },
        ])
      ),
      optimized: keys,
      after: {
        total: 1000,
        members: Object.fromEntries(keys.map((k) => [k, 500])),
      },
      energyRecharge: {},
      played: { attacks: teamOpt.attacks, rotationTime: 10 },
      tiers: 4,
    } as unknown as KqmResult
  },
}))

const MEMBERS: CharacterKey[] = ['Sucrose', 'Bennett']
const TEXT = 'Sucrose E -> Bennett E N1 -> Sucrose'
const names = {
  i18n: {
    t: (key: string) => key.split(':').pop() ?? key,
  } as unknown as i18n,
  gender: 'F' as const,
}

withMemoryLocalStorage()

/** What the KQM tab writes once it shows the team: its Automatic ER for the rotation as it is */
function tabEnergySync(database: ArtCharDatabase, teamId: string) {
  const team = database.teams.get(teamId)!
  const teamOpt = kqmRunTeamOpt(team.teamOpt)
  const members = teamOptMembers(database, teamId)
  const written = kqmEnergyRotationKey(
    savedPlayedRotationKey(database, kqmRotationId(teamId)),
    teamOpt,
    team
  )
  const worked = kqmRotationEnergyOf(
    database,
    names.gender,
    names.i18n,
    teamId,
    teamOpt,
    members,
    undefined,
    handSetCadences(teamOpt.kqm?.energyCalculator)
  )
  const update = kqmEnergyUpdate({
    members,
    teamOpt,
    written,
    ready: !!worked.energy,
    rotationEnergy: worked.energy,
    playedTime: worked.rotationTime,
  })
  if (update)
    database.teams.set(teamId, (t) => {
      t.teamOpt = { ...t.teamOpt!, kqm: { ...t.teamOpt!.kqm!, ...update.kqm } }
    })
}

/**
 * A browser audit: after Run all in the variants drawer (the original's game mode Stygian, so its
 * fight starts without Energy), the drawer said "All run with these settings" while the original's
 * result said "Setup changed" and its Share stayed disabled, also after a reload
 */
describe('a KQM run’s freshness: the variants list and the team’s page decide alike', () => {
  it('after Run all both say current, and one setting changed makes both say stale', async () => {
    const { database, teamId: rootId } = replayTeam(MEMBERS, TEXT)
    database.chars.set('Xiangling', {
      key: 'Xiangling',
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation: 0,
    })
    database.teams.set(rootId, (team) => {
      team.fightSettings = { fullEnergy: false }
      team.teamOpt = {
        ...team.teamOpt!,
        kqm: { ...defaultTeamOptKqm, energySource: 'calculator' },
      }
    })
    database.teams.setRotationField(kqmRotationId(rootId), 'Text', TEXT)
    applySavedRotation(database, rootId, { kqm: true, ...names })
    const versionId = createVersion(
      database,
      rootId,
      [{ from: 'Bennett', to: 'Xiangling' }],
      names
    )
    expect(versionId).toBeTruthy()
    const family = [rootId, versionId]
    for (const id of family)
      await startVersionRun(database, names.gender, names.i18n, id)
    // (a result is saved once the page could show it)
    await new Promise((resolve) => setTimeout(resolve, 0))

    // (the run as the page reads it after a reload; its brief as the list reads it)
    const decisions = (id: string) => [
      kqmSummaryFresh(database, id),
      kqmRunCurrent(
        database,
        id,
        database.teamKqmResults.getRun(id)!.run as unknown as Parameters<
          typeof kqmRunCurrent
        >[2]
      ),
    ]
    for (const id of family) {
      const saved = sortedJson(database.teams.get(id)!.teamOpt)
      tabEnergySync(database, id)
      expect(decisions(id)).toEqual([true, true])
      expect(sortedJson(database.teams.get(id)!.teamOpt)).toBe(saved)
    }

    // (runs from when there was a quick search and a full one, and the order of the members counted)
    const earlierRun = (id: string, setupKey: string) => ({
      ...(database.teamKqmResults.getRun(id)!.run as unknown as Parameters<
        typeof kqmRunCurrent
      >[2]),
      setupKey,
    })
    const earlierKeys = Object.fromEntries(
      family.map((id) => [
        id,
        [{}, { fullSearch: true }].map((once) =>
          kqmSetupKey(database, id, undefined, once)
        ),
      ])
    )
    for (const id of family)
      for (const key of earlierKeys[id]) {
        expect(key).not.toBe(kqmSetupKey(database, id))
        expect(kqmRunCurrent(database, id, earlierRun(id, key))).toBe(true)
      }

    // the members in other places: the same team
    for (const first of ['Bennett', 'Sucrose']) {
      database.teams.moveMembers(rootId, [1, 0, 2, 3])
      expect(teamOptMembers(database, rootId)[0].characterKey).toBe(first)
      expect(decisions(rootId)).toEqual([true, true])
    }

    // the original's enemy (its KQM tab has none of its own): only its result goes out of date
    database.teams.set(rootId, (team) => {
      team.enemyOverride = { ...team.enemyOverride, enemyLevel: 90 }
    })
    expect(decisions(rootId)).toEqual([false, false])
    expect(decisions(versionId)).toEqual([true, true])
    for (const key of earlierKeys[rootId])
      expect(kqmRunCurrent(database, rootId, earlierRun(rootId, key))).toBe(
        false
      )
    database.teams.set(rootId, (team) => {
      team.enemyOverride = { ...team.enemyOverride, enemyLevel: 100 }
    })
    expect(decisions(rootId)).toEqual([true, true])

    // the levels of the original's members (absent: all at 90), and of ones only its version has
    const setLevels = (levels?: TeamOptKqm['levels']) =>
      database.teams.set(rootId, (team) => {
        const { levels: _, ...kqm } = team.teamOpt!.kqm!
        team.teamOpt = {
          ...team.teamOpt!,
          kqm: levels ? { ...kqm, levels } : kqm,
        }
      })
    for (const [levels, root, version] of [
      [{ Bennett: 95 }, false, true],
      [{ Xiangling: 100 }, true, false],
      [{ Sucrose: 95 }, false, false],
      [{ Furina: 100 }, true, true],
      [{}, true, true],
    ] as const) {
      const said = JSON.stringify(levels)
      setLevels(levels)
      // (its version as the list has it, then once it has taken the original's settings)
      expect(decisions(rootId), said).toEqual([root, root])
      expect(decisions(versionId), said).toEqual([version, version])
      syncVersion(database, versionId, names)
      expect(decisions(versionId), said).toEqual([version, version])
      setLevels()
      syncVersion(database, versionId, names)
      for (const id of family) expect(decisions(id), said).toEqual([true, true])
    }

    // an ER target typed in Manual ER: the run reads it
    database.teams.set(rootId, (team) => {
      team.teamOpt = {
        ...team.teamOpt!,
        kqm: {
          ...team.teamOpt!.kqm!,
          energySource: 'manual',
          energyRecharge: { Bennett: 180 },
        },
      }
    })
    expect(decisions(rootId)).toEqual([false, false])

    // a setting the family shares, changed on the original: its version's too
    database.teams.set(rootId, (team) => {
      team.teamOpt = {
        ...team.teamOpt!,
        kqm: { ...team.teamOpt!.kqm!, talents: 9 },
      }
    })
    expect(decisions(versionId)).toEqual([false, false])
    syncVersion(database, versionId, names)
    expect(decisions(versionId)).toEqual([false, false])
  })

  // (a rotation played saves a timing with no settings, where there was none before)
  it('versions run before their original had a rotation stay current once it plays one', async () => {
    const { database, teamId: rootId } = replayTeam(MEMBERS, TEXT)
    database.chars.set('Xiangling', {
      key: 'Xiangling',
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation: 0,
    })
    database.teams.set(rootId, (team) => {
      team.teamOpt = {
        ...team.teamOpt!,
        kqm: { ...defaultTeamOptKqm, energySource: 'calculator', attacks: {} },
      }
    })
    const versionId = createVersion(
      database,
      rootId,
      [{ from: 'Bennett', to: 'Xiangling' }],
      names
    )
    const play = (id: string, text: string) => {
      setWrittenRotation(database, kqmRotationId(id), { text, opener: '' })
      applySavedRotation(database, id, { kqm: true, ...names })
    }
    play(versionId, 'Sucrose E -> Xiangling E N1 -> Sucrose')
    const timingOf = (id: string) =>
      writtenRotationOf(database, kqmRotationId(id)).timing
    expect(timingOf(rootId)).toBe('')
    expect(timingOf(versionId)).not.toBe('')
    await startVersionRun(database, names.gender, names.i18n, versionId)
    await new Promise((resolve) => setTimeout(resolve, 0))
    const run = database.teamKqmResults.getRun(versionId)!
      .run as unknown as Parameters<typeof kqmRunCurrent>[2]
    const isCurrent = (setupKey = run.setupKey) => [
      kqmSummaryFresh(database, versionId),
      kqmRunCurrent(database, versionId, { ...run, setupKey }),
    ]
    expect(isCurrent()).toEqual([true, true])

    // (its page opened: nothing of its is the original's to take)
    expect(syncVersion(database, versionId, names)).toBe(false)
    expect(pushVersionSettings(database, versionId, names)).toBe(false)
    expect(isCurrent()).toEqual([true, true])

    play(rootId, TEXT)
    expect(timingOf(rootId)).not.toBe('')
    expect(isCurrent()).toEqual([true, true])
    expect(syncVersion(database, versionId, names)).toBe(false)

    // (and one since, once the original has none again)
    const since = kqmSetupKey(database, versionId)
    expect(since).not.toBe(run.setupKey)
    database.teams.setRotationField(kqmRotationId(rootId), 'Timing', null)
    expect(isCurrent()).toEqual([true, true])
    expect(isCurrent(since)).toEqual([true, true])

    database.teams.setRotationField(
      kqmRotationId(rootId),
      'Timing',
      '{"edits":{},"rotations":4}'
    )
    expect(isCurrent()).toEqual([false, false])
    expect(isCurrent(since)).toEqual([false, false])
    expect(syncVersion(database, versionId, names)).toBe(true)
  })

  // (the page plays the rotation in a worker, whose copy of the team has no Team optimize attacks:
  // the weapon effects that are on by rule differ, and with them the keys of its CRIT contexts)
  it('stays current once the page shows a team that ran from the list', async () => {
    const { database, teamId } = replayTeam(MEMBERS, TEXT)
    database.teams.set(teamId, (team) => {
      team.teamOpt = {
        ...team.teamOpt!,
        kqm: { ...defaultTeamOptKqm, energySource: 'calculator' },
      }
    })
    for (const kqm of [false, true]) {
      database.teams.setRotationField(
        kqm ? kqmRotationId(teamId) : teamId,
        'Text',
        TEXT
      )
      applySavedRotation(database, teamId, { kqm, ...names })
    }
    await startVersionRun(database, names.gender, names.i18n, teamId)
    await new Promise((resolve) => setTimeout(resolve, 0))
    const calculator = () =>
      database.teams.get(teamId)!.teamOpt!.kqm!.energyCalculator!
    const critKeys = (from: TeamOptEnergyCalculator) =>
      from.timeline!.rotation!.events.map((e) => 'crit' in e && e.crit)
    const saved = calculator()

    const { attacks } = database.teams.get(teamId)!.teamOpt!
    const setAttacks = (next: TeamOpt['attacks']) =>
      database.teams.set(teamId, (team) => {
        team.teamOpt = { ...team.teamOpt!, attacks: next }
      })
    setAttacks({})
    const { energy } = kqmRotationEnergyOf(
      database,
      names.gender,
      names.i18n,
      teamId,
      kqmRunTeamOpt(database.teams.get(teamId)!.teamOpt),
      teamOptMembers(database, teamId)
    )
    expect(critKeys({ ...saved, timeline: energy!.timeline })).not.toEqual(
      critKeys(saved)
    )
    tabEnergySync(database, teamId)
    setAttacks(attacks)
    expect(calculator()).toEqual(saved)
    expect(kqmSummaryFresh(database, teamId)).toBe(true)
  })
})
