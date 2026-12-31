import { artifactDefIcon, weaponAsset } from '@genshin-optimizer/gi/assets'
import type { ArtifactSetKey, GenderKey } from '@genshin-optimizer/gi/consts'
import {
  firstPlayed,
  rotationTurns,
} from '@genshin-optimizer/gi/rotation-search'
import {
  cardRotations,
  joinNotes,
  kqmCardFace,
} from '@genshin-optimizer/gi/share-picture'
import type { AgentPicture } from './catalog/types'
import type { TeamOutcome } from './describe'
import { thousands } from './describe'
import { enemyOnPicture, fightNotes } from './fight'
import type { AgentNames } from './names'
import type { WholeTeam } from './team'
import { rotationNames } from './team'

const LABELS = {
  team: 'Team',
  member: 'Member',
  weapon: 'Weapon',
  sets: 'Artifacts',
  damage: 'Damage',
  share: 'Share',
  field: 'Field',
  er: 'ER',
  total: 'Total',
  dpr: 'DPR',
  dps: 'DPS',
  enemy: 'Enemy',
  notes: 'Notes',
  siteName: '',
}
const MAX_LEVEL = 90

/** What the site's picture of a team shows, for a team played here */
export function pictureOf(
  team: WholeTeam,
  outcome: TeamOutcome,
  names: AgentNames,
  gender: GenderKey,
  /** Where the builds are from: "KQM-standard builds" */
  builds?: string
): AgentPicture {
  const members = rotationNames(team, names)
  const first = firstPlayed(team.rotation, team.opener ?? '', members)
  return {
    dps: outcome.dps,
    card: {
      name: '',
      members: team.members.map(
        ({ characterKey, constellation, level, build }, i) => {
          const {
            sharePercent,
            fieldSeconds,
            energyRecharge,
            damagePerRotation,
          } = outcome.members[i]!
          const { weapon, sets = {} } = build
          return {
            ...kqmCardFace(characterKey, gender),
            name: names.characterName(characterKey),
            constellation,
            ...(level < MAX_LEVEL && { level: `Lv. ${level}` }),
            weapon: weapon
              ? {
                  name: names.weaponName(weapon.key),
                  refinement: weapon.refinement,
                  icon: weaponAsset(weapon.key),
                }
              : { name: '–', refinement: 1 },
            sets: (Object.entries(sets) as [ArtifactSetKey, number][])
              .filter(([, count]) => count >= 2)
              .map(([key]) => ({
                name: names.setName(key),
                icon: artifactDefIcon(key),
              })),
            damage: thousands(damagePerRotation),
            share: sharePercent / 100,
            field: `${fieldSeconds.toFixed(1)}s`,
            er:
              energyRecharge.has === undefined
                ? '–'
                : `${Math.round(energyRecharge.has)}%`,
          }
        }
      ),
      total: thousands(outcome.damagePerRotation),
      dps: thousands(outcome.dps),
      seconds: `${outcome.rotationSeconds.toFixed(1)}s rotation`,
      rotations: cardRotations(
        {
          turns: rotationTurns(team.rotation),
          ...(first && {
            opener: {
              label: first.isSetup ? 'Setup' : 'First rotation',
              turns: rotationTurns(first.text),
            },
          }),
        },
        members,
        'Rotation'
      ),
      enemy: enemyOnPicture(team, names),
      notes: joinNotes([builds, ...fightNotes(team)]),
      labels: LABELS,
    },
  }
}
