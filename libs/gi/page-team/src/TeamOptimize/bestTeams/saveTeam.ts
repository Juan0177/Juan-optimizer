// juanlab: find the best teams, a row saved as a new team
import { deepClone } from '@genshin-optimizer/common/util'
import { automaticEnergyCalculator } from '@genshin-optimizer/engine/energy'
import {
  kqmBuildTc,
  kqmMemberConstellation,
  kqmMemberLevel,
  kqmTalentLevel,
} from '@genshin-optimizer/engine/optimizers/kqm'
import { withScenarioBurstEvery } from '@genshin-optimizer/engine/optimizers/rotation'
import { ENLIGHTENED_CHARACTERS } from '@genshin-optimizer/engine/sim'
import { parseFrameData } from '@genshin-optimizer/engine/team'
import type {
  CharacterKey,
  GenderKey,
  TravelerKey,
} from '@genshin-optimizer/gi/consts'
import { allTravelerKeys } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  TeamEnemy,
  TeamOpt,
} from '@genshin-optimizer/gi/db'
import { nextPaint } from '@genshin-optimizer/gi/solver'
import type { i18n } from 'i18next'
import { uniqueName } from '../../buildNames'
import type { GameMode } from '../../Enemy/gameMode'
import { applySavedRotationAsync } from '../rotationReplay'
import {
  frameDataKey,
  readStored,
  rotationIdOf,
  setWrittenRotation,
  writeStored,
} from '../rotationStore'
import {
  addMember,
  buildTcOf,
  candidateSettings,
  tabTeamOpt,
  teamOrder,
  wearFree,
} from './candidateTeam'
import { characterName } from './characterName'
import { freePieces } from './freeBuilds'
import { DataChanged } from './keptResult'
import type { MemberSource } from './memberSource'
import { memberConstellation, teamSources } from './memberSource'
import { markAdded } from './ownedCharacters'
import { ADDED_KEY, readAddedBySave, writeAddedBySave } from './prefs'
import { savedLoadout } from './savedLoadout'
import { autoTcName } from './savedTc'
import type { BestTeamRow, RowSource } from './searchRows'
import { skippedLines } from './uncharged'

export interface SaveOptions {
  /** The team's; with a number after it when another team has it */
  name: string
  i18n: i18n
  gender: GenderKey
  /** '': no open team */
  openTeamId: string
  /** The search was opened from KQM Theorycrafting: its enemy, switches and extra buffs */
  kqm: boolean
  /** The enemy it was run against, over the open tab's */
  enemy?: TeamEnemy
  /** The game mode it was run for, over the open tab's */
  gameMode?: GameMode
  /** Weapons (ids) its TC members were not dealt */
  taken?: ReadonlySet<string>
  /** What else its description says, after that it was made automatically */
  note?: string
}

type EnergySettings = Pick<TeamOpt, 'energySource' | 'energyCalculator'>

/**
 * Automatic ER as the row was played: what the run measured, with the open tab's fight settings
 * (`candidateSettings`). (Without it the team would show every Burst every rotation until its page has
 * worked it out.) The Bursts left out for want of Energy stay so. `everyBurst`: held at one every rotation, as a tab without Automatic ER plays it
 */
function measuredEnergy(
  { result, seconds, skipped }: BestTeamRow,
  order: CharacterKey[],
  { onField, kqm }: TeamOpt,
  everyBurst: boolean
): EnergySettings {
  if (!result.played?.energy)
    return { energySource: undefined, energyCalculator: undefined }
  const energyCalculator = automaticEnergyCalculator(
    order,
    kqm?.energyCalculator,
    seconds,
    onField ?? order[0]!,
    kqm?.constellations,
    result.played.energy
  )
  return {
    energySource: 'calculator',
    energyCalculator: everyBurst
      ? withScenarioBurstEvery(
          energyCalculator,
          Object.fromEntries(order.map((k) => [k, 1]))
        )
      : skipped
        ? withScenarioBurstEvery(energyCalculator, skipped.every)
        : energyCalculator,
  }
}

/**
 * A new team of the row's members: the real ones on the build and with the switches they had in
 * it, the TC ones on a new TC build, its rotation played on both tabs, against its enemy. A
 * character not in the database is added, as every team's are; the others are not changed. Nothing
 * is left behind when it cannot be made (it throws). Returns the team's id.
 */
export async function saveBestTeam(
  database: ArtCharDatabase,
  row: BestTeamRow,
  options: SaveOptions
): Promise<string> {
  return (await saveRow(database, row, options)).teamId
}

/** A row saved as a team (`saveBestTeam`) */
export interface SavedRow {
  teamId: string
  /**
   * Takes back all that was made for it, but a character it added that was changed since: that one is
   * the user's from then on, with the weapon it wears. Never throws
   */
  undo: () => void
}

/** `saveBestTeam`, to be taken back should another save made with it fail */
export async function saveRow(
  database: ArtCharDatabase,
  row: BestTeamRow,
  {
    name: wanted,
    i18n,
    gender,
    openTeamId,
    kqm,
    enemy,
    gameMode,
    taken,
    note,
  }: SaveOptions
): Promise<SavedRow> {
  const { result, standard } = row
  // (its TC members at the constellations it was played at, maybe chosen for the search)
  const sources = teamSources(
    database,
    row.members,
    openTeamId,
    result.constellations,
    row.mode
  )
  const wasFree = row.members.filter((k) => sources?.[k]?.kind === 'free')
  // (those built of the free pieces: of the same, if they still are)
  const pieces = freePieces(database, wasFree)
  const there = new Set([...pieces.arts, ...pieces.weapons].map((p) => p.id))
  for (const k of wasFree) {
    const gear = row.gear[k]
    if (
      gear &&
      [gear.weaponId, ...gear.artifactIds].every((id) => there.has(id))
    )
      sources![k] = { kind: 'own', from: 'free', ...gear }
  }
  // (a Traveler not owned, once a save has added it, wears the gear of the one who is: it stays the
  // row's TC build)
  for (const k of row.members)
    if (
      sources &&
      row.sources[k]?.kind === 'tc' &&
      sharesTravelerGear(database, k, sources[k]!)
    )
      sources[k] = {
        kind: 'tc',
        owned: false,
        constellation:
          result.constellations[k] ?? memberConstellation(database, k),
      }
  const playedOn = (k: CharacterKey, now: MemberSource, then: RowSource) =>
    now.kind !== 'own'
      ? now.kind === 'tc' && then.kind === 'tc'
      : then.kind === 'own' &&
        now.from === then.from &&
        row.gear[k]?.weaponId === now.weaponId &&
        row.gear[k]?.buildTcId === now.buildTcId &&
        row.gear[k]?.artifactIds.join() === now.artifactIds.join()
  if (
    !sources ||
    row.members.some((k) => !playedOn(k, sources[k]!, row.sources[k]!))
  )
    throw new DataChanged('The builds of the team have changed.')
  const tab = { snapshot: database, work: database, openTeamId, kqmTab: kqm }
  const { isOpen, order, onField } = teamOrder(tab, row.members)
  const written = isOpen && row.rotation.kind === 'written'
  const settings = candidateSettings(
    { ...tab, standard, enemy, gameMode, taken, weapons: row.weapons },
    sources,
    onField,
    written
  )
  const saved = settings.kqm!
  // (the open tab's own for its written rotation, on both tabs: they play it. The KQM tab takes
  // Automatic ER only: the targets typed for manual are the open team's)
  const openTab = tabTeamOpt(database, openTeamId, kqm)
  const { energySource, energyCalculator } = (kqm ? openTab.kqm : openTab) ?? {}
  const openEnergy: EnergySettings | undefined = written
    ? deepClone({ energySource, energyCalculator })
    : undefined
  const automatic = energySource === 'calculator'
  const measured = measuredEnergy(row, order, settings, written && !automatic)
  const name = uniqueName(
    database.teams.values.map((t) => t.name),
    wanted
  )

  const added = row.members.filter((k) => !database.chars.get(k))
  const description = [
    i18n.t('juanlab:bestTeams.autoTeam'),
    ...(added.length
      ? [
          i18n.t('juanlab:bestTeams.autoAdded', {
            count: added.length,
            names: added
              .map((k) => characterName(i18n.t, k, gender))
              .join(', '),
          }),
        ]
      : []),
    ...skippedLines(i18n.t, row, (k) => characterName(i18n.t, k, gender)).map(
      (line) => `${line}.`
    ),
    ...(note ? [note] : []),
  ].join(' ')
  const madeSince = newSince(database)
  const frameData = readStored(database, frameDataKey)
  const marks = readStored(database, ADDED_KEY)
  let made: Made | undefined
  let changed: (() => CharacterKey[]) | undefined
  const undo = () => {
    const kept = changed?.() ?? []
    takeBack(database, made ?? madeSince(), kept)
    attempt(() => putBackFrameData(database, frameData))
    attempt(() => putBackMarks(database, marks, added, kept))
  }
  try {
    const loadoutData = order.map((k) => {
      const source = row.sources[k]!
      const member = addMember(
        tab,
        k,
        sources[k]!,
        source.kind === 'own'
          ? savedLoadout(database, k, openTeamId, buildTcOf(sources[k]))
              ?.teamChar
          : undefined
      )
      const { teamCharId } = member
      if (added.includes(k)) {
        // (for the reader: the text is theirs to change)
        const description = i18n.t('juanlab:bestTeams.autoLoadout')
        database.teamChars.set(teamCharId, { description })
      }
      if (source.kind === 'own') {
        const gear = row.gear[k]
        if (source.from === 'free' && gear)
          wearFree(database, member, k, gear, name)
        return member
      }

      const constellation =
        result.constellations[k] ?? kqmMemberConstellation(k, saved)
      // (a new character at the constellation it was played at. Another search still takes it as one
      // not owned, `isOwned`; but a Traveler added next to another one wears that one's gear, and
      // with a weapon and five artifacts is a real build from then on)
      if (added.includes(k)) database.chars.set(k, { constellation })
      const build = result.builds[k]
      if (!build) throw new Error(`${k} has no build.`)
      const buildTcId = database.buildTcs.new({
        ...kqmBuildTc(k, build, {
          level: kqmMemberLevel(k, saved),
          constellation,
          talent: kqmTalentLevel(saved),
          name: autoTcName(name, source.rolls),
        }),
        srcTeamCharId: teamCharId,
      })
      if (!buildTcId) throw new Error(`${k}'s build could not be saved.`)
      // (KQM's own switches, which a TC member is played with in place of its loadout's)
      const switches = deepClone(saved.passives?.[k] ?? {})
      if (ENLIGHTENED_CHARACTERS.includes(k))
        switches[k] = { lockEnlightened: 'on', ...switches[k] }
      database.teamChars.set(teamCharId, (teamChar) => {
        const own = deepClone(teamChar.conditional) as typeof switches
        for (const [item, values] of Object.entries(switches))
          own[item] = { ...own[item], ...values }
        teamChar.conditional = own as typeof teamChar.conditional
      })
      return { ...member, buildType: 'tc' as const, buildTcId }
    })
    const teamId = database.teams.new({
      ...deepClone(saved.enemy!),
      name,
      description,
      loadoutData,
      conditional: deepClone(saved.teamConditional!),
      teamOpt: {
        ...deepClone(settings),
        energyRotation: undefined,
        ...(openEnergy ?? measured),
        kqm: {
          ...deepClone(saved),
          ...((automatic && openEnergy) || measured),
        },
      },
      lastEdit: Date.now(),
    })
    if (!teamId) throw new Error('The team could not be made.')
    for (const buildTcId of loadoutData.map((d) => d.buildTcId))
      if (buildTcId) database.buildTcs.set(buildTcId, { srcTeamId: teamId })
    for (const { buildId } of loadoutData)
      if (madeSince().builds.includes(buildId))
        database.builds.set(buildId, { srcTeamId: teamId })
    // (all in one go up to here: what appears from now on is not of this save)
    made = madeSince()
    changed = changedSince(database, made)

    for (const kqm of [false, true]) {
      setWrittenRotation(database, rotationIdOf(teamId, kqm), {
        text: row.rotation.text,
        opener: row.rotation.opener,
        timing: row.timing,
      })
      await nextPaint()
      if (
        !(await applySavedRotationAsync(database, teamId, {
          kqm,
          i18n,
          gender,
        }))
      )
        throw new Error('The rotation could not be played.')
    }
    markAdded(database, added)
    return { teamId, undo }
  } catch (e) {
    undo()
    throw e
  }
}

/** Whether a Traveler's real build is the gear it wears with another one of the database */
const sharesTravelerGear = (
  database: ArtCharDatabase,
  characterKey: CharacterKey,
  source: MemberSource
) =>
  source.kind === 'own' &&
  source.from === 'equipped' &&
  allTravelerKeys.includes(characterKey as TravelerKey) &&
  allTravelerKeys.some((k) => k !== characterKey && !!database.chars.get(k))

/** A step of an undo: when it throws, the others are still made and the error that led here stays */
export function attempt(step: () => void): void {
  try {
    step()
  } catch (e) {
    console.error(e)
  }
}

/** The ids of what a save made */
interface Made {
  teams: string[]
  builds: string[]
  buildTcs: string[]
  teamChars: string[]
  optConfigs: string[]
  chars: CharacterKey[]
  weapons: string[]
}

/** Gives, when asked, the ids of all that was made since */
function newSince(database: ArtCharDatabase): () => Made {
  const newIn = <K extends string>(manager: {
    readonly keys: readonly K[]
  }) => {
    const before = new Set(manager.keys)
    return () => manager.keys.filter((id) => !before.has(id))
  }
  const teams = newIn(database.teams)
  const builds = newIn(database.builds)
  const buildTcs = newIn(database.buildTcs)
  const teamChars = newIn(database.teamChars)
  const optConfigs = newIn(database.optConfigs)
  const chars = newIn(database.chars)
  const weapons = newIn(database.weapons)
  return () => ({
    teams: teams(),
    builds: builds(),
    buildTcs: buildTcs(),
    teamChars: teamChars(),
    optConfigs: optConfigs(),
    chars: chars(),
    weapons: weapons(),
  })
}

/**
 * Gives, when asked, the characters made that were changed since: levels, constellation or talents,
 * its gear (but for a Traveler who wears another's), a loadout or a build the save did not make
 */
function changedSince(
  database: ArtCharDatabase,
  made: Made
): () => CharacterKey[] {
  const { chars, weapons, builds, buildTcs, teamChars } = database
  const ownGear = new Set(
    made.chars.filter((k) =>
      made.weapons.includes(chars.get(k)?.equippedWeapon ?? '')
    )
  )
  const stateOf = (k: CharacterKey) => {
    const char = chars.get(k)
    if (!char) return undefined
    const { equippedWeapon, equippedArtifacts, ...levels } = char
    return JSON.stringify([
      levels,
      ownGear.has(k) && [equippedArtifacts, weapons.get(equippedWeapon)],
      builds.entries.flatMap(([id, b]) =>
        b.characterKey === k && !made.builds.includes(id) ? id : []
      ),
      buildTcs.entries.flatMap(([id, b]) =>
        b.characterKey === k && !made.buildTcs.includes(id) ? id : []
      ),
      teamChars.entries.flatMap(([id, c]) =>
        c.key === k && !made.teamChars.includes(id) ? id : []
      ),
    ])
  }
  const before = new Map(made.chars.map((k) => [k, stateOf(k)]))
  return () =>
    made.chars.filter((k) => {
      const now = stateOf(k)
      return now !== undefined && now !== before.get(k)
    })
}

/** Removes what was made, and only that, but for the characters `kept`. Never throws */
function takeBack(
  database: ArtCharDatabase,
  made: Made,
  kept: readonly CharacterKey[]
): void {
  // each before those that what is in it hangs on. (A character's loadouts go with it; a weapon still
  // worn stays, `WeaponDataManager.remove`: a character's kept, not one's just removed)
  const removals = [
    ...made.teams.map((id) => () => database.teams.remove(id)),
    ...made.builds.map((id) => () => database.builds.remove(id)),
    ...made.buildTcs.map((id) => () => database.buildTcs.remove(id)),
    ...made.teamChars.map((id) => () => database.teamChars.remove(id)),
    ...made.optConfigs.map((id) => () => database.optConfigs.remove(id)),
    ...made.chars.flatMap((k) =>
      kept.includes(k) ? [] : [() => database.chars.remove(k)]
    ),
    ...made.weapons.map((id) => () => database.weapons.remove(id)),
  ]
  // (twice: one that follows the database may throw halfway through a removal. What is gone already
  // is passed over)
  for (let i = 0; i < 2; i++) for (const remove of removals) attempt(remove)
}

/**
 * The frame data edits as they were stored: a rotation played writes them again, in its own words
 * (none: `{}`), which would count as another data for the results shown (`dataStamp`)
 */
function putBackFrameData(database: ArtCharDatabase, before: string | null) {
  const now = readStored(database, frameDataKey)
  const edits = (raw: string | null) => JSON.stringify(parseFrameData(raw))
  if (now !== before && edits(now) === edits(before))
    writeStored(database, frameDataKey, before)
}

/**
 * The marks as they were stored, word for word, when they say the same but for the characters this
 * save added; else only theirs go. A character `kept` is the user's: it has none
 */
function putBackMarks(
  database: ArtCharDatabase,
  before: string | null,
  added: readonly CharacterKey[],
  kept: readonly CharacterKey[]
) {
  const { dbIndex, chars } = database
  const marks = readAddedBySave(dbIndex)
  const gone = added.filter(
    (k) => marks[k] && (kept.includes(k) || !chars.get(k))
  )
  if (gone.length) {
    for (const k of gone) delete marks[k]
    writeAddedBySave(dbIndex, marks)
  }
  const now = readStored(database, ADDED_KEY)
  const ofSave = new Set<string>(added.map((k) => `${dbIndex} ${k}`))
  const others = (raw: string | null) =>
    marksIn(raw)
      .filter(([of]) => !ofSave.has(of))
      .sort()
      .join('|')
  const isStale = marksIn(before).some(([of]) =>
    kept.some((k) => of === `${dbIndex} ${k}`)
  )
  if (now !== before && !isStale && others(now) === others(before))
    writeStored(database, ADDED_KEY, before)
}

/** The marks of a stored text: the slot and the character, and what is kept of it. Unreadable: none */
function marksIn(raw: string | null): [of: string, mark: string][] {
  try {
    const slots = Object.entries(JSON.parse(raw ?? '{}') ?? {})
    return slots.flatMap(([slot, marks]) =>
      Object.entries(marks ?? {}).map(([k, mark]): [string, string] => [
        `${slot} ${k}`,
        JSON.stringify(mark),
      ])
    )
  } catch {
    return []
  }
}
