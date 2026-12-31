// juanlab: what the pictures of the searches for teams share: a member with its gear, the characters considered, the filters
import { kqmExcludedWeapons } from '@genshin-optimizer/engine/optimizers/kqm'
import { artifactDefIcon, weaponAsset } from '@genshin-optimizer/gi/assets'
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import { allWeaponTypeKeys } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { defaultTeamOptKqm } from '@genshin-optimizer/gi/db'
import { kqmCardFace } from '@genshin-optimizer/gi/share-picture'
import type {
  TeamsCardConsidered,
  TeamsCardMember,
} from '@genshin-optimizer/gi/ui'
import { compareChartArt } from '@genshin-optimizer/gi/ui'
import type { TFunction } from 'i18next'
import { characterName } from './characterName'
import type { Gear } from './memberGear'
import { memberGear } from './memberGear'
import type { ChosenConstellations, SourceMode } from './memberSource'
import { isMine } from './memberSource'
import type { BestTeamRow } from './searchRows'
import type { WeaponSettings } from './weaponSettings'
import {
  weaponSettingsKey,
  weaponsOfType,
  withWeaponSettings,
} from './weaponSettings'

/** A row's members with their gear; `changed`: the real builds' is not known any more */
export function cardMembers({
  t,
  database,
  gender,
  openTeamId,
  row,
  changed,
}: {
  /** juanlab, charNames_gen */
  t: TFunction
  database: ArtCharDatabase
  gender: GenderKey
  openTeamId: string
  row: BestTeamRow
  changed: boolean
}): { members: TeamsCardMember[]; keys: string[] } {
  const gears = new Map<CharacterKey, Gear | undefined>(
    row.members.map((k) => [
      k,
      changed && row.sources[k]?.kind === 'own'
        ? undefined
        : memberGear(database, row, k, openTeamId),
    ])
  )
  return {
    members: row.members.map((k) => {
      const source = row.sources[k]
      const gear = gears.get(k)
      return {
        ...kqmCardFace(k, gender),
        ...compareChartArt(k, gender),
        name: characterName(t, k, gender),
        constellation: row.result.constellations[k],
        own: source?.kind === 'own',
        build:
          source?.kind === 'tc'
            ? t('bestTeams.tcOf', {
                rolls: Math.round(source.rolls),
                asked: Math.round(source.asked),
              })
            : t(
                source?.from === 'tc'
                  ? 'bestTeams.savedTc'
                  : source?.from === 'free'
                    ? 'bestTeams.made'
                    : 'bestTeams.ownBuild'
              ),
        weapon: gear && {
          icon: weaponAsset(gear.weapon.key, true),
          refinement: gear.weapon.refinement,
        },
        sets: (gear?.sets ?? []).map(([key, n]) => ({
          icon: artifactDefIcon(key),
          pieces: n >= 4 ? 4 : 2,
        })),
      }
    }),
    // (whose release says whether the picture is of unreleased content)
    keys: [...gears.values()].flatMap((gear) =>
      gear ? [gear.weapon.key, ...gear.sets.map(([key]) => key)] : []
    ),
  }
}

/** The elements in the game's order */
const ELEMENTS = ['pyro', 'hydro', 'anemo', 'electro', 'dendro', 'cryo', 'geo']

/** Every character the teams could be made of, by element */
export const cardConsidered = (
  characters: readonly CharacterKey[],
  {
    gender,
    rows,
    playedAt,
    constellations = {},
    locked = [],
  }: {
    gender: GenderKey
    rows: readonly BestTeamRow[]
    playedAt: Partial<Record<CharacterKey, number>>
    constellations?: ChosenConstellations
    locked?: readonly CharacterKey[]
  }
): TeamsCardConsidered[] => {
  const inTeams = new Set(rows.flatMap((r) => r.members))
  return characters
    .map((k) => ({
      ...kqmCardFace(k, gender),
      constellation: playedAt[k] ?? 0,
      chosen: constellations[k] !== undefined,
      locked: locked.includes(k),
      shown: inTeams.has(k),
    }))
    .sort((a, b) => ELEMENTS.indexOf(a.element) - ELEMENTS.indexOf(b.element))
}

type Filter = { label: string; value: string }

/** Which builds the teams are made of, and which weapons a new TC one may have */
export function modeFilters(
  t: TFunction,
  mode: SourceMode = 'mixed',
  weapons?: WeaponSettings
): Filter[] {
  const label = t('bestTeams.mode.label')
  if (isMine(mode))
    return [
      { label, value: t('bestTeams.mode.mine') },
      {
        label: t('bestTeams.mode.unbuilt'),
        value: t(mode === 'fill' ? 'bestTeams.made' : 'bestTeams.card.leftOut'),
      },
    ]
  const kqm = withWeaponSettings(defaultTeamOptKqm, weapons ?? {})
  const off = kqmExcludedWeapons(kqm)
  const on = allWeaponTypeKeys
    .flatMap((type) => weaponsOfType(type, kqm))
    .filter((w) => !off.has(w.key)).length
  return [
    { label, value: t(`bestTeams.mode.${mode}`) },
    {
      label: t('bestTeams.weapons.label'),
      value:
        weaponSettingsKey(weapons) === weaponSettingsKey()
          ? t('bestTeams.card.default')
          : t('bestTeams.weapons.on', { n: on }),
    },
  ]
}

export function constellationFilter(
  t: TFunction,
  considered: readonly TeamsCardConsidered[]
): Filter {
  const n = considered.filter((c) => c.chosen).length
  return {
    label: t('bestTeams.card.constellations'),
    value: n
      ? t('bestTeams.card.chosenCount', { n })
      : t('bestTeams.card.default'),
  }
}
