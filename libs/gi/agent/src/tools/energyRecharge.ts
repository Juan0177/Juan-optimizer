import {
  isCalcEnergyWeapon,
  isFavonius,
} from '@genshin-optimizer/engine/energy'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import { allWeaponKeys } from '@genshin-optimizer/gi/consts'
import type { TeamOptEnergyCalculator } from '@genshin-optimizer/gi/db'
import { defaultInitialWeapon } from '@genshin-optimizer/gi/db'
import { yieldToPage } from '@genshin-optimizer/gi/rotation-search'
import { getCharStat, getWeaponStat } from '@genshin-optimizer/gi/stats'
import type { AgentInput } from '../catalog'
import type { AgentAnswer } from '../catalog/types'
import { AgentError } from '../catalog/types'
import type { AgentCall } from '../context'
import { NO_AMOUNT, rotationText, rounded } from '../describe'
import { tabRotation } from '../fight'
import type { KnownTeam } from '../knownTeams'
import { knownTeamsWith } from '../knownTeams'
import type { HeldGear } from '../play'
import {
  automaticSettings,
  burstEveryOf,
  energyNeedsOf,
  heldGear,
} from '../play'
import { rotationNote, withRotation } from '../rotations'
import type { AskedMember, AskedTeam, WholeTeam } from '../team'
import { askedTeam, keysOf, rotationNames } from '../team'
import { scratchTeam } from '../teamDatabase'

type EnergyInput = AgentInput<'energy_recharge'>

/** Known teams listed for characters asked about without a team */
const LISTED = 10
/** Energy Recharge (%) another member's Favonius weapon has to save to be worth telling */
const WORTH_TELLING = 5
/** What making a Burst possible at all counts as saving */
const UNREACHABLE = 1000
/** The CRIT Rate (%) of a Favonius weapon's holder where it is not given, as the site assumes it */
const USUAL_CRIT = 50

const nobodyEquipped = (): never => {
  throw new Error('Nobody is asked for as equipped here')
}

const needOf = (needs: number) =>
  Number.isFinite(needs) ? rounded(needs, 1) : NO_AMOUNT
const NO_BURST = 'no Burst in this rotation'
const needText = (needs: number | string) =>
  typeof needs === 'number' ? `${needs}%` : needs

const favoniusOn = (holders: readonly string[]) =>
  holders.length > 1
    ? `Favonius weapons on ${holders.join(' and ')}`
    : `a Favonius weapon on ${holders[0]}`

const favoniusFor = (key: CharacterKey): WeaponKey | undefined => {
  const { weaponType } = getCharStat(key)
  return allWeaponKeys.find(
    (weapon) =>
      isFavonius(weapon) && getWeaponStat(weapon).weaponType === weaponType
  )
}

/** The calculator with these members' hits CRITting as often as they are said to */
function withCritRates(
  calculator: TeamOptEnergyCalculator,
  rates: Partial<Record<CharacterKey, number>>
): TeamOptEnergyCalculator {
  const { rotation, opening } = calculator.timeline ?? {}
  const chances: Record<string, number> = {}
  for (const trace of [rotation, opening])
    for (const { key, characterKey } of trace?.critHits ?? []) {
      const rate = rates[characterKey]
      if (rate !== undefined) chances[key] = rate / 100
    }
  return Object.keys(chances).length
    ? { ...calculator, favoniusCrit: chances }
    : calculator
}

/** On a weapon that does nothing where none is given: only a member with a build is played as asked */
function withWeapon(member: AskedMember): AskedMember {
  if (member.build.weapon) return member
  const { key, level, ascension } = defaultInitialWeapon(
    getCharStat(member.characterKey).weaponType
  )
  const weapon = { key, level, ascension, refinement: 1 as const }
  return { ...member, build: { ...member.build, weapon } }
}

/** A team's rotation played for its Energy alone: no builds are needed for that */
function playEnergy(
  team: WholeTeam,
  critRates: Partial<Record<CharacterKey, number>>,
  { names, host }: AgentCall
) {
  const { database, teamId } = scratchTeam(
    { ...team, members: team.members.map(withWeapon) },
    names
  )
  const { energyCalculator } = automaticSettings({
    database,
    teamId,
    gender: host.database.gender,
    names: rotationNames(team, names),
    text: team.rotation,
    saved: tabRotation(team),
  })
  const keys = keysOf(team)
  const calculator = withCritRates(energyCalculator, critRates)
  const held = heldGear(database, teamId)
  const bursting = keys.filter((key) => calculator.members[key]?.burstEvery)
  const needsWith = (gear: HeldGear) => {
    const { needs, members, errors } = energyNeedsOf(keys, calculator, gear)
    if (errors.length) throw new Error(errors.join(' '))
    const own = Object.fromEntries(
      bursting.map((key) => [key, needs[key] ?? 100])
    ) as typeof needs
    return { needs: own, members }
  }
  return { keys, calculator, held, needsWith, ...needsWith(held) }
}

type EnergyPlay = ReturnType<typeof playEnergy>

/** What Favonius weapons on `holders` would bring these members' needs down to */
function withFavonius(
  { held, needs, needsWith }: EnergyPlay,
  holders: readonly CharacterKey[],
  whose: readonly CharacterKey[]
) {
  const gear = {
    ...held,
    weapons: { ...held.weapons },
    refinements: { ...held.refinements },
  }
  for (const holder of holders) {
    gear.weapons[holder] = favoniusFor(holder)
    gear.refinements[holder] = 5
  }
  const { needs: then } = needsWith(gear)
  let saved = 0
  const changed = whose.flatMap((key) => {
    const after = then[key] ?? 100
    const less = (needs[key] ?? 100) - after
    if (!(less >= WORTH_TELLING)) return []
    saved += Math.min(less, UNREACHABLE)
    return [{ key, after }]
  })
  return { holders, changed, saved }
}
type FavoniusChoice = ReturnType<typeof withFavonius>

/**
 * Favonius weapons that would save these members Energy Recharge, the best first: on each one who
 * `may` hold one, and on the two that save most together
 */
function favoniusChoices(
  play: EnergyPlay,
  whose: readonly CharacterKey[],
  may: (key: CharacterKey) => boolean = () => true
) {
  const { keys, held } = play
  const best = (choices: FavoniusChoice[]) =>
    choices
      .filter(({ changed }) => changed.length)
      .sort((a, b) => b.saved - a.saved)
  const each = best(
    keys
      .filter((key) => {
        const own = held.weapons[key]
        return (
          may(key) &&
          favoniusFor(key) &&
          !isFavonius(own) &&
          !isCalcEnergyWeapon(own)
        )
      })
      .map((key) => withFavonius(play, [key], whose))
  )
  const [pair] = best(
    each.flatMap(({ holders: [one] }, i) =>
      each
        .slice(i + 1)
        .map(({ holders: [other] }) =>
          withFavonius(play, [one!, other!], whose)
        )
    )
  )
  return pair && pair.saved >= each[0]!.saved + WORTH_TELLING
    ? [pair, ...each]
    : each
}

/** What was taken for granted, so an agent can say it, or ask */
function assumptionsOf(
  { members }: EnergyInput,
  { members: asked }: AskedTeam,
  { names }: AgentCall
) {
  const nameAt = (i: number) => names.characterName(asked[i]!.characterKey)
  const without = (lacks: (i: number) => boolean) =>
    members.flatMap((_, i) => (lacks(i) ? [nameAt(i)] : []))
  const constellations = members.flatMap(({ constellation }, i) =>
    constellation === undefined
      ? [`${nameAt(i)} C${asked[i]!.constellation}`]
      : []
  )
  const bare = without((i) => !members[i]!.weapon)
  const crits = without(
    (i) =>
      isFavonius(asked[i]!.build.weapon?.key) &&
      members[i]!.critRate === undefined
  )
  return [
    ...(constellations.length
      ? [`Constellations not given: ${constellations.join(', ')}.`]
      : []),
    ...(bare.length
      ? [
          `Weapons not given, so none that gives Energy (Favonius, for one): ${bare.join(', ')}.`,
        ]
      : []),
    ...(crits.length
      ? [
          `${USUAL_CRIT}% CRIT Rate for the Favonius weapon of ${crits.join(', ')}.`,
        ]
      : []),
  ]
}

/** The Energy Recharge a team's rotation needs, and where its Energy comes from */
async function ofTeam(
  input: EnergyInput,
  asked: AskedTeam,
  critRates: Partial<Record<CharacterKey, number>>,
  call: AgentCall
): Promise<AgentAnswer> {
  const { names, host, isCancelled } = call
  if (!asked.rotation)
    call.report({ progress: 0, message: 'Choosing a rotation' })
  const { team, source } = await withRotation(asked, names, {
    gender: host.database.gender,
    isCancelled,
  })
  call.report({ progress: 0.7, message: 'Playing the rotation' })
  const play = playEnergy(team, critRates, call)
  const { keys, calculator, needs } = play
  const every = burstEveryOf(keys, calculator)
  const members = keys.map((key) => {
    const energy = play.members[key]
    const need = needs[key]
    const { own, team, favonius, enemies, resonance, bonus, gear, skills } =
      energy?.sources ?? {}
    const flat = (bonus ?? 0) + (gear ?? 0) + (skills ?? 0)
    return {
      character: names.characterName(key),
      needs: need === undefined ? NO_BURST : needOf(need),
      burstCost: energy?.burstCost,
      ...(every[key] && { burstEveryNthRotation: every[key] }),
      energyPerRotation: {
        ownParticles: rounded(own ?? 0, 1),
        teamParticles: rounded(team ?? 0, 1),
        favonius: rounded(favonius ?? 0, 1),
        enemies: rounded((enemies ?? 0) + (resonance ?? 0), 1),
        notFromParticles: rounded(flat, 1),
      },
    }
  })
  const favonius = favoniusChoices(play, keys).map(({ holders, changed }) => ({
    on: holders.map(names.characterName),
    needs: Object.fromEntries(
      changed.map(({ key, after }) => [names.characterName(key), needOf(after)])
    ),
  }))
  const seconds = rounded(calculator.rotationTime, 1)
  const assumptions = [
    ...(source ? [rotationNote(source)] : []),
    ...assumptionsOf(input, asked, call),
  ]
  return {
    data: {
      members,
      ...(favonius.length && { withFavonius: favonius }),
      rotation: team.rotation,
      ...(team.opener && { opener: team.opener }),
      rotationSeconds: seconds,
      ...(source && { rotationSource: source }),
      assumptions,
    },
    text: [
      `Energy Recharge needed for a ${seconds} s rotation:`,
      ...members.map(
        ({
          character,
          needs,
          burstCost,
          burstEveryNthRotation: nth,
          energyPerRotation: from,
        }) =>
          needs === NO_BURST
            ? `- ${character}: ${needs}`
            : !burstCost
              ? `- ${character}: ${needText(needs)} (the Burst takes no Energy)`
              : `- ${character}: ${needText(needs)} (${burstCost} Energy${nth ? ` every ${nth} rotations` : ''}; at 100% ER ${from.ownParticles} from own particles, ${from.teamParticles} the team's, ${from.enemies} enemies'${from.favonius ? `, ${from.favonius} Favonius` : ''}${from.notFromParticles ? `; ${from.notFromParticles} not from particles` : ''})`
      ),
      ...favonius.map(
        ({ on, needs }) =>
          `With ${favoniusOn(on)}: ${Object.entries(needs)
            .map(([name, need]) => `${name} ${needText(need)}`)
            .join(', ')}.`
      ),
      ...rotationText(team),
      ...(assumptions.length ? [`Assumed: ${assumptions.join(' ')}`] : []),
    ].join('\n'),
  }
}

interface KnownTeamEnergy {
  name?: string
  members: string[]
  needs: Record<string, number | string>
  withFavonius?: { on: string[]; needs: Record<string, number | string> }
  rotationSeconds: number
  rotation: string
}

/** The same for characters without a team: what each of them needs in the teams they are known in */
async function byTeam(
  input: EnergyInput,
  asked: AskedTeam,
  critRates: Partial<Record<CharacterKey, number>>,
  known: readonly KnownTeam[],
  call: AgentCall
): Promise<AgentAnswer> {
  const { names, host, report, isCancelled } = call
  const wanted = keysOf(asked)
  const listed = known.slice(0, LISTED)
  const teams: KnownTeamEnergy[] = []
  for (const [i, { name, members }] of listed.entries()) {
    report({ progress: i / listed.length, message: 'Playing their teams' })
    await yieldToPage()
    if (isCancelled()) throw new AgentError('Stopped.')
    const { team } = await withRotation(
      askedTeam(
        {
          ...input,
          members: members.map(
            (key) =>
              input.members[wanted.indexOf(key)] ?? {
                character: names.characterName(key),
              }
          ),
        },
        names,
        nobodyEquipped
      ),
      names,
      { gender: host.database.gender }
    )
    const play = playEnergy(team, critRates, call)
    const nameOf = names.characterName
    const [favonius] = favoniusChoices(
      play,
      wanted,
      (key) => !input.members[wanted.indexOf(key)]?.weapon
    )
    teams.push({
      ...(name && { name }),
      members: members.map(nameOf),
      needs: Object.fromEntries(
        wanted.map((key) => [
          nameOf(key),
          play.needs[key] === undefined ? NO_BURST : needOf(play.needs[key]),
        ])
      ),
      ...(favonius && {
        withFavonius: {
          on: favonius.holders.map(nameOf),
          needs: Object.fromEntries(
            favonius.changed.map(({ key, after }) => [
              nameOf(key),
              needOf(after),
            ])
          ),
        },
      }),
      rotationSeconds: rounded(play.calculator.rotationTime, 1),
      rotation: team.rotation,
    })
  }
  const needsText = (needs: Record<string, number | string>) =>
    wanted.length > 1
      ? Object.entries(needs)
          .map(([character, need]) => `${character} ${needText(need)}`)
          .join(', ')
      : needText(Object.values(needs)[0]!)
  const who = wanted.map(names.characterName).join(' and ')
  const assumptions = assumptionsOf(input, asked, call)
  return {
    data: {
      teams,
      ...(known.length > listed.length && { moreTeams: known.length - LISTED }),
      assumptions,
    },
    text: [
      `Energy Recharge ${who} need${wanted.length > 1 ? '' : 's'}, by team (it depends on the team and its rotation):`,
      ...teams.map(
        ({ name, members, needs, withFavonius: favonius, rotationSeconds }) =>
          `- ${name ? `${name}: ` : ''}${members.join(' / ')}, ${rotationSeconds} s: ${needsText(needs)}${favonius ? `; with ${favoniusOn(favonius.on)}: ${needsText(favonius.needs)}` : ''}`
      ),
      ...(assumptions.length ? [`Assumed: ${assumptions.join(' ')}`] : []),
      'Asked with all four members, it also says where the Energy comes from.',
    ].join('\n'),
  }
}

const TEAM = 4

/** How much Energy Recharge Bursts need: for a team, or for characters in the teams they are known in */
export async function energyRecharge(
  input: EnergyInput,
  call: AgentCall
): Promise<AgentAnswer> {
  const { names } = call
  const asked = askedTeam(input, names, nobodyEquipped)
  const critRates = Object.fromEntries(
    input.members.flatMap(({ critRate }, i) =>
      critRate === undefined ? [] : [[asked.members[i]!.characterKey, critRate]]
    )
  ) as Partial<Record<CharacterKey, number>>
  if (asked.members.length < TEAM && !asked.rotation) {
    const known = knownTeamsWith(keysOf(asked))
    if (known.length) return byTeam(input, asked, critRates, known, call)
  }
  return ofTeam(input, asked, critRates, call)
}
