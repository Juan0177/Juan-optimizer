// juanlab: find the best teams, a row saved as a new team
import { deepClone } from '@genshin-optimizer/common/util'
import { automaticEnergyCalculator } from '@genshin-optimizer/engine/energy'
import {
  kqmMemberConstellation,
  kqmTalentLevel,
} from '@genshin-optimizer/engine/optimizers/kqm'
import { withScenarioBurstEvery } from '@genshin-optimizer/engine/optimizers/rotation'
import { ENLIGHTENED_CHARACTERS } from '@genshin-optimizer/engine/sim'
import type {
  CharacterKey,
  GenderKey,
  TravelerKey,
} from '@genshin-optimizer/gi/consts'
import { allTravelerKeys } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase, TeamOpt } from '@genshin-optimizer/gi/db'
import { nextPaint } from '@genshin-optimizer/gi/solver'
import type { i18n } from 'i18next'
import { uniqueName } from '../../buildNames'
import { kqmBuildTc } from '../kqmBuildTc'
import { applySavedRotationAsync } from '../rotationReplay'
import { rotationIdOf, setWrittenRotation } from '../rotationStore'
import {
  addMember,
  candidateSettings,
  tabTeamOpt,
  teamOrder,
} from './candidateTeam'
import { characterName } from './characterName'
import { DataChanged } from './keptResult'
import type { MemberSource } from './memberSource'
import { memberConstellation, teamSources } from './memberSource'
import { markAdded } from './ownedCharacters'
import { savedLoadout } from './savedLoadout'
import type { BestTeamRow, RowSource } from './searchRows'

export interface SaveOptions {
  /** The team's; with a number after it when another team has it */
  name: string
  i18n: i18n
  gender: GenderKey
  openTeamId: string
  /** The search was opened from KQM Theorycrafting: its enemy, switches and extra buffs */
  kqm: boolean
}

type EnergySettings = Pick<TeamOpt, 'energySource' | 'energyCalculator'>

/**
 * Automatic ER as the row was played: what the run measured, with the open tab's fight settings
 * (`candidateSettings`). (Without it the team would show every Burst every rotation until its page has
 * worked it out.) `everyBurst`: held at one every rotation, as a tab without Automatic ER plays it
 */
function measuredEnergy(
  { result, seconds }: BestTeamRow,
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
  { name: wanted, i18n, gender, openTeamId, kqm }: SaveOptions
): Promise<string> {
  const { result, standard } = row
  // (its TC members at the constellations it was played at, maybe chosen for the search)
  const sources = teamSources(
    database,
    row.members,
    openTeamId,
    result.constellations
  )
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
    now.kind === 'tc'
      ? then.kind === 'tc'
      : then.kind === 'own' &&
        now.from === then.from &&
        row.gear[k]?.weaponId === now.weaponId &&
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
    { ...tab, standard },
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
  ].join(' ')
  const undo: (() => void)[] = []
  try {
    const loadoutData = order.map((k) => {
      const source = row.sources[k]!
      const member = addMember(
        tab,
        k,
        source,
        source.kind === 'own'
          ? savedLoadout(database, k, openTeamId)?.teamChar
          : undefined
      )
      const { teamCharId } = member
      undo.push(() => database.teamChars.remove(teamCharId))
      if (added.includes(k)) {
        undo.push(() => removeCharacter(database, k))
        // (for the reader: the text is theirs to change)
        const description = i18n.t('juanlab:bestTeams.autoLoadout')
        database.teamChars.set(teamCharId, { description })
      }
      if (source.kind === 'own') return member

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
          constellation,
          talent: kqmTalentLevel(saved),
          name: `${name} (TC ${source.rolls})`,
        }),
        srcTeamCharId: teamCharId,
      })
      if (!buildTcId) throw new Error(`${k}'s build could not be saved.`)
      undo.push(() => database.buildTcs.remove(buildTcId))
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
    undo.push(() => database.teams.remove(teamId))
    for (const buildTcId of loadoutData.map((d) => d.buildTcId))
      if (buildTcId) database.buildTcs.set(buildTcId, { srcTeamId: teamId })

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
    return teamId
  } catch (e) {
    for (const step of undo.reverse()) step()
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

/** Takes back a character just added, with the weapon it was given */
function removeCharacter(
  database: ArtCharDatabase,
  characterKey: CharacterKey
) {
  const weapon = database.chars.get(characterKey)?.equippedWeapon
  database.chars.remove(characterKey)
  if (weapon) database.weapons.remove(weapon)
}
