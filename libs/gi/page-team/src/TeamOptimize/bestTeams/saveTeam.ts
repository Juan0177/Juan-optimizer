// juanlab: find the best teams, a row saved as a new team
import { deepClone } from '@genshin-optimizer/common/util'
import { automaticEnergyCalculator } from '@genshin-optimizer/engine/energy'
import {
  kqmMemberConstellation,
  kqmTalentLevel,
} from '@genshin-optimizer/engine/optimizers/kqm'
import { ENLIGHTENED_CHARACTERS } from '@genshin-optimizer/engine/sim'
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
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
import { teamSources } from './memberSource'
import { savedLoadout } from './savedLoadout'
import type { BestTeamRow } from './searchRows'

export interface SaveOptions {
  /** The team's; with a number after it when another team has it */
  name: string
  i18n: i18n
  gender: GenderKey
  openTeamId: string
  /** The search was opened from KQM Theorycrafting: its enemy, switches and extra buffs */
  kqm: boolean
}

/**
 * Automatic ER for Team optimize as the row was played: the open tab's own for its written rotation,
 * else what the run measured. (Without it the team would show every Burst every rotation until its
 * page has worked it out.)
 */
function energySettings(
  { rotation, result, seconds }: BestTeamRow,
  tab: TeamOpt,
  kqm: boolean,
  isOpen: boolean,
  order: CharacterKey[],
  teamOpt: TeamOpt
): Pick<TeamOpt, 'energySource' | 'energyCalculator'> {
  if (isOpen && rotation.kind === 'written') {
    const { energySource, energyCalculator } = (kqm ? tab.kqm : tab) ?? {}
    return deepClone({ energySource, energyCalculator })
  }
  if (!result.played?.energy) return {}
  return {
    energySource: 'calculator',
    energyCalculator: automaticEnergyCalculator(
      order,
      undefined,
      seconds,
      teamOpt.onField ?? order[0]!,
      teamOpt.kqm?.constellations,
      result.played.energy
    ),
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
  const sources = teamSources(database, row.members, openTeamId)
  if (
    !sources ||
    row.members.some((k) => sources[k]?.kind !== row.sources[k]?.kind)
  )
    throw new Error('The builds of the team have changed.')
  const tab = { snapshot: database, work: database, openTeamId, kqmTab: kqm }
  const { isOpen, order, onField } = teamOrder(tab, row.members)
  const settings = candidateSettings({ ...tab, standard }, sources, onField)
  const saved = settings.kqm!
  const name = uniqueName(
    database.teams.values.map((t) => t.name),
    wanted
  )

  const undo: (() => void)[] = []
  try {
    const loadoutData = order.map((k) => {
      const source = row.sources[k]!
      const added = !database.chars.get(k)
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
      if (added) undo.push(() => removeCharacter(database, k))
      if (source.kind === 'own') return member

      const constellation =
        result.constellations[k] ?? kqmMemberConstellation(k, saved)
      // (a new character at the constellation it was played at: another search then finds the same)
      if (added) database.chars.set(k, { constellation })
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
      loadoutData,
      conditional: deepClone(saved.teamConditional!),
      teamOpt: {
        ...deepClone(settings),
        energyRotation: undefined,
        ...energySettings(
          row,
          tabTeamOpt(database, openTeamId, kqm),
          kqm,
          isOpen,
          order,
          settings
        ),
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
    return teamId
  } catch (e) {
    for (const step of undo.reverse()) step()
    throw e
  }
}

/** Takes back a character just added, with the weapon it was given */
function removeCharacter(
  database: ArtCharDatabase,
  characterKey: CharacterKey
) {
  const weapon = database.chars.get(characterKey)?.equippedWeapon
  database.chars.remove(characterKey)
  if (weapon) database.weapons.remove(weapon)
}
