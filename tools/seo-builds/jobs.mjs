/**
 * What the numbers of the guides are made of, each with nothing but the tools AI agents get (`call`,
 * agent.mjs) and what it is asked: worker.mjs does them, on any computer.
 */
import { each, lackingEnergy } from './agent.mjs'
import { upgradesOf } from './constellations.mjs'

/** What each percent of Energy Recharge a team lacks costs a rotation, a share of its DPS */
const LACKING_COSTS = 0.002
/** (what the ranking gives at most: all there are) */
const RANKED = 200

const named = (members) => members.map((character) => ({ character }))

/** The rotation that does the most for a team: one of those given, or one a search finds from it */
async function bestRotation(
  call,
  { members, mainDps, fight, rotations, seconds }
) {
  const play = async (rotation) => {
    const answer = await call('simulate_team', {
      members: named(members),
      ...rotation,
      fight,
    })
    const { dps, team } = answer
    const lacks = lackingEnergy(answer)
    return {
      dps,
      lacks,
      worth: dps * (1 - LACKING_COSTS * lacks),
      seconds: answer.rotationSeconds,
      rotation: team.rotation,
      ...(team.opener && { opener: team.opener }),
    }
  }
  const played = await each(rotations, play)
  const [best] = [...played].sort((a, b) => b.worth - a.worth)
  if (!seconds) return { ...best, played }
  const { rotation, opener } = best
  const found = await call('search_rotations', {
    members: named(members),
    mainDps,
    seconds,
    rotation,
    ...(opener && { opener }),
    fight,
  })
  played.push(await play({ rotation: found.rotation, opener: found.opener }))
  const last = played.at(-1)
  return { ...(last.worth > best.worth ? last : best), played }
}

/** All that a team's page says of it in a fight, with this rotation. `guide`: the one of a guide */
async function teamNumbers(call, { members, rotation, guide, fight }) {
  const asked = { members: named(members), fight }
  const { name, team, ...played } = await call('simulate_team', {
    ...asked,
    ...rotation,
  })
  const { link } = await call('open_team', { team: name, onlyLink: true })
  const inGuide = guide && (await call('simulate_team', { ...asked, ...guide }))
  const ranks = await each(team.members, ({ character }) =>
    call('rank_builds', { ...team, rankFor: character, top: RANKED })
  )
  return {
    dps: played.dps,
    rotationSeconds: played.rotationSeconds,
    damagePerRotation: played.damagePerRotation,
    rotation: team.rotation,
    ...(team.opener && { opener: team.opener }),
    ...(guide && { guideDps: inGuide.dps }),
    notes: played.warnings ?? [],
    members: team.members.map(
      ({ character, constellation, weapon, artifacts }, i) => {
        const { dps, sharePercent, energyRecharge, statsOnCharacterScreen } =
          played.members[i]
        const { substats, ...worn } = artifacts
        const { weapons, artifactSets } = ranks[i]
        return {
          character,
          constellation,
          dps,
          sharePercent,
          energyRecharge,
          weapon,
          ...worn,
          stats: statsOnCharacterScreen,
          setsWith: artifactSets[0]?.weapon,
          all: {
            weapons: weapons.map(({ mainStats, teamDps, ...weapon }, i) => ({
              rank: i + 1,
              ...weapon,
            })),
            sets: artifactSets.map(
              ({ sets, mainStats, percentOfBest, missesEnergyNeeds }) => ({
                sets,
                mainStats,
                percentOfBest,
                ...(missesEnergyNeeds && { missesEnergyNeeds }),
              })
            ),
          },
        }
      }
    ),
    link,
  }
}

export const JOBS = {
  rotation: bestRotation,
  team: teamNumbers,
  constellations: upgradesOf,
}
