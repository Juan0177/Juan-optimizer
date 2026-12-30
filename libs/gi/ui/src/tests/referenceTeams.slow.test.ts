import { writeFileSync } from 'node:fs'
import { SandboxStorage } from '@genshin-optimizer/common/database'
import {
  kqmConstellation,
  runInvestmentJob,
} from '@genshin-optimizer/engine/optimizers/kqm'
import { evaluateTeamRotation } from '@genshin-optimizer/engine/optimizers/team'
import { HEXEREI_CHARACTERS } from '@genshin-optimizer/engine/sim'
import {
  simTeamOf,
  simulateWritten,
  teamOptMembers,
  writtenSeconds,
  writtenWaits,
} from '@genshin-optimizer/engine/team'
import type {
  ArtifactSetKey,
  CharacterKey,
  RefinementKey,
  SubstatKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import {
  allArtifactSetKeys,
  allCharacterKeys,
  allElementWithPhyKeys,
  allRefinementKeys,
  allSubstatKeys,
  allWeaponKeys,
  artSlotMainKeys,
} from '@genshin-optimizer/gi/consts'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { KQM_SUBSTAT_ROLLS, kqmRollCaps } from '@genshin-optimizer/gi/solver'
import { getCharStat, getWeaponStat } from '@genshin-optimizer/gi/stats'
import type {
  TeamLinkBuild,
  TeamLinkMember,
} from '@genshin-optimizer/gi/team-link'
import { createTeamFromLink } from '@genshin-optimizer/gi/team-link'
import { beforeAll, describe, expect, it } from 'vitest'
import data from './fixtures/reference-teams/teams.json'

interface Build {
  character: CharacterKey
  weapon: [WeaponKey, RefinementKey]
  sets: Partial<Record<ArtifactSetKey, 2 | 4>>
  mains: TeamLinkBuild['mainStats']
  rolls: Partial<Record<SubstatKey, number>>
  constellation?: number
}
interface Team {
  id: string
  name: string
  archetype: string
  members: string[]
  rotation: string
  opener?: string
  sources: [label: string, url: string][]
  status?: 'adapted' | 'estimated' | 'provisional'
  notes?: string
  guideSeconds?: number
  published?: { dps: number; source: number; assumptions: string }
  reaction: string
  cycles?: number
  replay?: { dps: number; seconds: number; checkDps: boolean }
  native?: { dps: number; seconds: number }
}
const fixture = data as unknown as {
  assumptions: typeof data.assumptions
  builds: Record<string, Build>
  teams: Team[]
}
const {
  level,
  talent,
  enemyLevel,
  enemyResistance,
  swapFrames,
  maxCooldownWaitSeconds,
} = fixture.assumptions
const db = new ArtCharDatabase(1, new SandboxStorage({}))
const timing = { edits: {}, swapFrames }

function buildMember(b: Build): TeamLinkMember {
  const substats = Object.fromEntries(
    allSubstatKeys.map((key) => [
      key,
      (2 + (b.rolls[key] ?? 0)) *
        KQM_SUBSTAT_ROLLS[key] *
        (key.endsWith('_') ? 100 : 1),
    ])
  ) as TeamLinkBuild['substats']
  return {
    characterKey: b.character,
    level,
    ascension: 6,
    constellation: b.constellation ?? kqmConstellation(b.character),
    talent: { auto: talent, skill: talent, burst: talent },
    build: {
      weapon: {
        key: b.weapon[0],
        refinement: b.weapon[1],
        level,
        ascension: 6,
      },
      sets: b.sets,
      mainStats: b.mains,
      substats,
      pieces: {
        flower: { rarity: 5, level: 20 },
        plume: { rarity: 5, level: 20 },
        sands: { rarity: 5, level: 20 },
        goblet: { rarity: 5, level: 20 },
        circlet: { rarity: 5, level: 20 },
      },
    },
  }
}

function replay(team: Team) {
  const builds = team.members.map((id) => buildMember(fixture.builds[id]))
  const keys = builds.map((b) => b.characterKey)
  for (const {
    characterKey,
    level,
    ascension,
    constellation,
    talent,
  } of builds)
    db.chars.set(characterKey, {
      key: characterKey,
      level,
      ascension,
      constellation,
      talent,
    })
  const source = team.sources[0]
  const teamId = createTeamFromLink(
    db,
    {
      name: team.name,
      url: source[1],
      description: team.archetype,
      members: builds,
      enemy: {
        enemyOverride: {
          ...Object.fromEntries(
            allElementWithPhyKeys.map((element) => [
              `${element}_enemyRes_`,
              enemyResistance,
            ])
          ),
          enemyLevel,
        },
      },
    },
    { buildName: 'Reference build', source: { name: source[0] } }
  )
  if (!teamId) throw new Error(`Could not create ${team.id}`)
  const members = teamOptMembers(db, teamId)
  for (const member of members) {
    if (!HEXEREI_CHARACTERS.includes(member.characterKey)) continue
    db.teamChars.set(member.teamCharId, (teamChar) => {
      teamChar.conditional[member.characterKey] = { lockHomework: 'on' }
    })
  }
  const opener = team.opener ?? ''
  const played = simulateWritten({
    database: db,
    teamId,
    gender: 'F',
    team: simTeamOf(members, db),
    names: keys.map((characterKey) => ({ characterKey, name: characterKey })),
    members,
    text: team.rotation,
    opener,
    timing,
    frameData: {},
    openerWarning: (warning) => warning,
  })
  if (!played?.sim || !played.attacks)
    throw new Error(`Rotation did not play for ${team.id}`)
  const sim = played.counted?.sim ?? played.sim
  const duration = writtenSeconds(played)!
  const gameplayCycles = (played.counted?.rotations ?? 1) * (team.cycles ?? 1)
  const seconds = duration / (team.cycles ?? 1)
  const cooldownSeconds =
    Object.entries(sim.stalls ?? {}).reduce(
      (total, [label, frames]) =>
        label.startsWith('swap ') ? total : total + frames,
      0
    ) /
    60 /
    gameplayCycles
  const damage = evaluateTeamRotation(db, teamId, 'F', {
    arts: {},
    attacks: played.attacks,
    onField: keys[0],
  })
  const report = {
    dps: (damage?.total ?? 0) / duration,
    seconds,
    gameplayCycles,
    cooldownSeconds,
    parseWarnings: played.rotation.warnings,
    warnings: sim.warnings,
    unsupported: sim.unsupported,
    waits: writtenWaits(played),
    cooldownStalls: (sim.stallSpans ?? [])
      .filter(({ label }) => !label.startsWith('swap '))
      .map(({ label, t, frames }) => ({
        label,
        seconds: frames / 60,
        start: (t - sim.start) / 60,
      })),
    // The action that follows each wait helps identify a legal place for a recast.
    actions: sim.actions.map(
      ({ characterKey, text, start, frames, frameKey }) => ({
        characterKey,
        text,
        start: (start - sim.start) / 60,
        seconds: frames / 60,
        frameKey,
      })
    ),
    members: damage?.members,
    carry: damage?.members[keys[0]],
    carryBurstReactions: sim.hits
      .filter((hit) => hit.characterKey === keys[0] && hit.path[0] === 'burst')
      .map((hit) => hit.reaction ?? null),
    carryHits: [
      ...new Set(
        sim.hits
          .filter((hit) => hit.characterKey === keys[0])
          .map((hit) => hit.path.join('.'))
      ),
    ],
    reactions: [
      ...new Set(
        sim.hits.flatMap((hit) =>
          hit.reaction
            ? [hit.reaction]
            : hit.path[0] === '_reaction'
              ? [hit.path[1]]
              : []
        )
      ),
    ],
    notes: sim.notes,
  }
  const description = [
    team.archetype,
    team.status && `Review status ${team.status}`,
    team.replay &&
      `Fixed-build replay ${team.replay.dps.toLocaleString('en-US')} DPS over ${team.replay.seconds}s per cycle. Burst energy assumed.`,
    team.published &&
      `${team.sources[team.published.source][0]} reports ${team.published.dps.toLocaleString('en-US')} DPS. ${team.published.assumptions}`,
    team.native &&
      `Same-build KQM simulator ${team.native.dps.toLocaleString('en-US')} DPS over ${team.native.seconds}s per cycle.`,
    team.notes,
    ...team.sources.map(([label, url]) => `${label} · ${url}`),
  ]
    .filter(Boolean)
    .join('\n\n')
  const doc = {
    Text: team.rotation,
    ...(opener && { Opener: opener }),
    Timing: JSON.stringify(timing),
  }
  db.teams.set(teamId, (savedTeam) => {
    savedTeam.description = description
    savedTeam.lastEdit = 0
    savedTeam.rotationDocuments = { inventory: doc, kqm: doc }
    if (team.status !== 'provisional' && savedTeam.teamOpt) {
      savedTeam.teamOpt.attacks = played.attacks
      savedTeam.teamOpt.rotationTime = duration
    }
  })
  return { teamId, report, keys }
}

describe('reference team database', () => {
  it('has unique fixture IDs and valid fixed builds', () => {
    expect(data.version).toBe(1)
    expect(new Set(fixture.teams.map((team) => team.name)).size).toBe(
      fixture.teams.length
    )
    expect(new Set(fixture.teams.map((team) => team.id)).size).toBe(
      fixture.teams.length
    )
    for (const [id, b] of Object.entries(fixture.builds)) {
      expect(allCharacterKeys, id).toContain(b.character)
      expect(allWeaponKeys, id).toContain(b.weapon[0])
      expect(allRefinementKeys, id).toContain(b.weapon[1])
      expect(getWeaponStat(b.weapon[0]).weaponType, id).toBe(
        getCharStat(b.character).weaponType
      )
      for (const key of Object.keys(b.sets)) {
        expect(allArtifactSetKeys, id).toContain(key)
      }
      expect(
        Object.values(b.sets).reduce((sum, n) => sum + n, 0),
        id
      ).toBe(4)
      for (const slot of ['sands', 'goblet', 'circlet'] as const) {
        expect(artSlotMainKeys[slot], id).toContain(b.mains[slot])
      }
      const caps = kqmRollCaps(b.mains)
      for (const [stat, rolls] of Object.entries(b.rolls)) {
        expect(rolls, `${id} ${stat}`).toBeLessThanOrEqual(
          caps[stat as SubstatKey]
        )
      }
      expect(
        Object.values(b.rolls).reduce((sum, n) => sum + n, 0),
        id
      ).toBe(20)
    }
  })

  let replays: Record<string, ReturnType<typeof replay>>
  beforeAll(() => {
    db.dbMeta.set({ name: data.name })
    replays = Object.fromEntries(
      fixture.teams.map((team) => [team.id, replay(team)])
    )
    const path = process.env['REFERENCE_TEAMS_REPORT']
    if (path)
      writeFileSync(
        path,
        `${JSON.stringify(
          Object.fromEntries(
            Object.entries(replays).map(([id, { report }]) => [id, report])
          ),
          null,
          2
        )}\n`
      )
  }, 120_000)

  it('stores reference constellations on the characters and both team builds', () => {
    const expected = {
      Diona: 6,
      Mona: 2,
      Qiqi: 2,
      YumemizukiMizuki: 2,
      YaeMiko: 1,
      Nilou: 1,
      Shenhe: 1,
      Sandrone: 0,
    } as const
    const cases = new Map(Object.entries<number>(expected))
    for (const [key, constellation] of Object.entries(expected))
      expect(db.chars.get(key as CharacterKey)?.constellation, key).toBe(
        constellation
      )
    for (const { teamId } of Object.values(replays)) {
      for (const { characterKey, loadoutDatum } of teamOptMembers(db, teamId)) {
        const constellation = cases.get(characterKey)
        if (constellation === undefined) continue
        expect(
          db.buildTcs.get(loadoutDatum.buildTcId)?.character?.constellation,
          characterKey
        ).toBe(constellation)
        expect(
          db.teams.get(teamId)?.teamOpt?.kqm?.constellations?.[characterKey],
          characterKey
        ).toBe(constellation)
      }
    }
  })

  it.each(fixture.teams)('$id replays on its fixed builds', (team) => {
    const { teamId, report, keys } = replays[team.id]
    expect(new Set(keys).size).toBe(4)
    expect(team.sources.length).toBeGreaterThan(0)
    for (const [, url] of team.sources)
      expect(new URL(url).protocol).toBe('https:')
    if (team.published)
      expect(team.sources[team.published.source]).toBeDefined()
    const members = teamOptMembers(db, teamId)
    expect(members.map((m) => m.characterKey)).toEqual(keys)
    expect(members.every((m) => m.isTc)).toBe(true)
    expect(report.parseWarnings).toEqual([])
    expect(report.unsupported).toEqual([])
    expect(report.warnings).toEqual([])
    expect(
      report.cooldownSeconds,
      'average cooldown wait per cycle'
    ).toBeLessThanOrEqual(maxCooldownWaitSeconds)
    for (const stall of report.cooldownStalls)
      expect(stall.seconds, stall.label).toBeLessThanOrEqual(
        maxCooldownWaitSeconds
      )
    if (team.id === 'mavuika_melt')
      expect(report.carryBurstReactions).toEqual(
        Array.from({ length: report.gameplayCycles }, () => 'melt')
      )
    if (team.archetype === 'Lunar Charged') {
      const symphonies = report.actions.filter(
        ({ characterKey, frameKey }) =>
          characterKey === 'Flins' && frameKey === 'burst@symphony'
      )
      expect(symphonies).toHaveLength(report.gameplayCycles * 2)
    }
    expect(report.reactions).toContain(team.reaction)
    expect(Number.isFinite(report.dps) && report.dps > 0).toBe(true)
    expect(report.carry).toBeGreaterThan(0)
    if (team.replay) {
      expect(Math.abs(report.seconds - team.replay.seconds)).toBeLessThan(0.5)
      if (team.replay.checkDps)
        expect(Math.abs(report.dps / team.replay.dps - 1)).toBeLessThan(0.05)
    }
    if (team.status === 'provisional') expect(team.replay).toBeUndefined()
    if (team.native) {
      const tolerance = data.nativeReference.comparisonTolerance
      expect(Math.abs(report.dps / team.native.dps - 1)).toBeLessThan(tolerance)
      expect(Math.abs(report.seconds / team.native.seconds - 1)).toBeLessThan(
        tolerance
      )
    }
  })

  it('replays Ineffa R1 so the shield buffs Flins and the whole Lunar-Charged team', async () => {
    const team = fixture.teams.find(({ id }) => id === 'flins_aino')!
    const { teamId, keys } = replays[team.id]
    const teamOpt = db.teams.get(teamId)!.teamOpt!
    const result = await runInvestmentJob(db, {
      mode: 'inventory',
      teamId,
      gender: 'F',
      teamOpt,
      result: { builds: {} },
      cons: {},
      signatures: { Ineffa: 1 },
      rotation: {
        names: keys.map((characterKey) => ({
          characterKey,
          name: characterKey,
        })),
        text: team.rotation,
        opener: team.opener ?? '',
        timing,
        frameData: {},
      },
    })
    expect(result!.team / result!.seconds!).toBeGreaterThan(
      team.replay!.dps * 1.1
    )
    // Flins should gain damage from Ineffa’s weapon swap too.
    expect(result!.members.Flins!).toBeGreaterThan(
      replays[team.id].report.members!.Flins! * 1.05
    )
  })

  it('preserves the builds and written rotations through a GOOD backup', () => {
    const good = db.exportGOOD()
    const restored = new ArtCharDatabase(2, new SandboxStorage({}))
    restored.importGOOD(structuredClone(good), false, false, false)
    const teams = restored.teams.entries
    expect(restored.dbMeta.get().name).toBe(data.name)
    expect(teams.length).toBe(fixture.teams.length)
    for (const [id, team] of teams) {
      const expected = fixture.teams.find((entry) => entry.name === team.name)
      if (!expected) throw new Error(`Unknown exported team ${team.name}`)
      const { teamId } = replays[expected.id]
      const original = db.teams.get(teamId)!
      expect(team.rotationDocuments, team.name).toEqual(
        original.rotationDocuments
      )
      expect(team.rotationDocuments?.inventory?.Text).toBe(expected.rotation)
      expect(team.rotationDocuments?.kqm?.Text).toBe(expected.rotation)
      expect(team.teamOpt?.attacks, team.name).toEqual(
        original.teamOpt?.attacks
      )
      expect(team.teamOpt?.rotationTime, team.name).toBe(
        original.teamOpt?.rotationTime
      )
      const buildData = (database: ArtCharDatabase, teamId: string) =>
        teamOptMembers(database, teamId).map((member) => {
          const build = database.buildTcs.get(member.loadoutDatum.buildTcId)
          expect(build, `${team.name} ${member.characterKey}`).toBeDefined()
          return [build?.character, build?.weapon, build?.artifact]
        })
      expect(buildData(restored, id)).toEqual(buildData(db, teamId))
    }
    const path = process.env['REFERENCE_TEAMS_GOOD']
    if (path) writeFileSync(path, `${JSON.stringify(good)}\n`)
  })
})
