import { parseTiming } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allElementWithPhyKeys } from '@genshin-optimizer/gi/consts'
import type { BuildTc, Team } from '@genshin-optimizer/gi/db'
import type {
  TeamLinkMemberJson,
  TeamLinkTeamJson,
} from '@genshin-optimizer/gi/team-link'

const SUBSTAT_DIGITS = 2
const rounded = (value: number, digits: number) => Number(value.toFixed(digits))

/** A member and its build, as a team link tells them (`readTeamLink` reads them back) */
export function memberInBrief(
  character: CharacterKey,
  { character: levels, weapon, artifact, directStats }: BuildTc
): TeamLinkMemberJson {
  const { slots, substats, sets } = artifact
  // (the format has no empty slot: the least a piece can give)
  const pieces = Object.entries(slots).flatMap(
    ([slot, { rarity, level, isEmpty }]) =>
      isEmpty
        ? [[slot, { rarity: 3, level: 0 }] as const]
        : rarity !== 5 || level !== 20
          ? [[slot, { rarity, level }] as const]
          : []
  )
  return {
    character,
    ...(levels && {
      level: levels.level,
      ascension: levels.ascension,
      constellation: levels.constellation,
      talents: { ...levels.talent },
    }),
    weapon: { ...weapon },
    ...(!directStats && {
      artifacts: {
        sets: { ...sets } as Record<string, number>,
        mainStats: {
          sands: slots.sands.statKey,
          goblet: slots.goblet.statKey,
          circlet: slots.circlet.statKey,
        },
        substats: Object.fromEntries(
          Object.entries(substats.stats).flatMap(([key, value]) =>
            value ? [[key, rounded(value, SUBSTAT_DIGITS)]] : []
          )
        ),
        ...(pieces.length && {
          pieces: Object.fromEntries(pieces),
        }),
      },
    }),
  }
}

/** A written rotation, as a team link tells it */
export function rotationInBrief({
  text,
  opener,
  timing,
}: {
  text: string
  opener: string
  timing: string
}): TeamLinkTeamJson['rotation'] {
  if (!text.trim()) return undefined
  const { pingMs, swapFrames, rotations, countOpener, playerSkill } =
    parseTiming(timing)
  return {
    text,
    ...(opener.trim() && { opener }),
    ...(pingMs !== undefined
      ? { ping: pingMs }
      : swapFrames !== undefined && { swapFrames }),
    ...(rotations && { rotations }),
    ...(countOpener && { countOpener }),
    ...(playerSkill && { playerSkill }),
  }
}

/** The enemy, as a team link tells it */
export function enemyInBrief({
  enemyOverride,
  enemyHp,
  freezeImmune,
  innateAura,
}: Pick<
  Team,
  'enemyOverride' | 'enemyHp' | 'freezeImmune' | 'innateAura'
>): TeamLinkTeamJson['enemy'] {
  const { enemyLevel, enemyDefRed_, enemyDefIgn_ } = enemyOverride
  return {
    level: enemyLevel ?? 100,
    resistances: Object.fromEntries(
      allElementWithPhyKeys.map((element) => [
        element,
        enemyOverride[`${element}_enemyRes_`] ?? 10,
      ])
    ),
    ...(enemyDefRed_ && { defenseReduction: enemyDefRed_ }),
    ...(enemyDefIgn_ && { defenseIgnore: enemyDefIgn_ }),
    ...(enemyHp && { hp: enemyHp }),
    ...(freezeImmune !== undefined && { freezeImmune }),
    ...(innateAura && { innateAura }),
  }
}
