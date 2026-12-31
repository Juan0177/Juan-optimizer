import type {
  InvestmentPath,
  InvestmentState,
} from '@genshin-optimizer/engine/optimizers/kqm'
import {
  comparisonScorer,
  FREE_FIVE_STARS,
  investmentScope,
  investmentWeapon,
  kqmAutomaticCalculator,
  kqmInvestmentConcurrency,
  planInvestments,
  startInvestment,
} from '@genshin-optimizer/engine/optimizers/kqm'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import { getCharStat } from '@genshin-optimizer/gi/stats'
import type { AgentInput } from '../catalog'
import type { AgentAnswer } from '../catalog/types'
import { AgentError } from '../catalog/types'
import { STAGES } from '../completeTeam'
import type { AgentCall } from '../context'
import { rotationText, thousands } from '../describe'
import { tabRotation } from '../fight'
import { equippedMember } from '../inventory'
import { withRotation } from '../rotations'
import { standardBuilds } from '../standardBuilds'
import type { AskedTeam } from '../team'
import { askedTeam, keysOf, rotationNames, teamInputOf } from '../team'
import { assumptionsOf } from './simulateTeam'

const PULLS = 2
/** Ways listed for each number of pulls */
const LISTED = 6

/** (each way gets builds of its own: a player's own pieces have no part in them) */
const withStandardSubstats = (team: AskedTeam): AskedTeam => ({
  ...team,
  members: team.members.map((member) => {
    const {
      substats: _,
      pieces: _pieces,
      stats: _stats,
      ...build
    } = member.build
    return { ...member, build }
  }),
})

export async function rankUpgrades(
  {
    pulls = PULLS,
    pullFor,
    fourStars = false,
    weapons = true,
    pullWeapons = {},
    ...input
  }: AgentInput<'rank_upgrades'>,
  { names, host, report, isCancelled }: AgentCall
): Promise<AgentAnswer> {
  const asked = withStandardSubstats(
    askedTeam(input, names, (key) => equippedMember(host, key, names))
  )
  const keys = keysOf(asked)
  const inTeam = (name: string) => {
    const key = names.character(name)
    if (keys.includes(key)) return key
    throw new AgentError(`${names.characterName(key)} is not in the team.`)
  }
  const chosen: Partial<Record<CharacterKey, WeaponKey>> = Object.fromEntries(
    Object.entries(pullWeapons).map(([name, weapon]) => {
      const key = inTeam(name)
      return [key, names.weapon(weapon, key)]
    })
  )
  const isPulled = (key: CharacterKey) =>
    !FREE_FIVE_STARS.has(key) && (getCharStat(key).rarity === 5 || fourStars)
  const included = new Set(pullFor ? pullFor.map(inTeam) : keys)

  const options = { gender: host.database.gender, isCancelled }
  if (!asked.rotation) report({ progress: 0, message: 'Choosing a rotation' })
  const { team, source } = await withRotation(asked, names, options)
  const base = await standardBuilds(team, names, {
    ...options,
    onStep: ({ stage, progress }) =>
      report({ progress: 0.05 + 0.25 * progress, message: STAGES[stage] }),
  })
  if (!base) throw new Error('No builds could be found for this team.')
  const { result, database, teamId, teamOpt } = base
  const seconds = result.played?.rotationTime ?? teamOpt.rotationTime ?? 20
  const baseDps = result.after.total / seconds
  const baseCons = keys.map((key) => result.constellations[key] ?? 0)
  const weaponOf = (key: CharacterKey) => investmentWeapon(key, chosen)
  const baseSig = keys.map((key) => {
    const weapon = result.builds[key]?.weapon
    return weapon && weapon.key === weaponOf(key) ? weapon.refinement : 0
  })
  const scope = investmentScope({
    keys,
    baseCons,
    baseSig,
    sigAvailable: keys.map(
      (key, i) =>
        !!weaponOf(key) && (isPulled(key) || !!chosen[key]) && baseSig[i]! < 5
    ),
    included,
    withSig: weapons,
    with4: fourStars,
  })
  if (!scope.totalRoom)
    throw new AgentError(
      'There is nothing to pull for: each has all constellations and weapon copies counted. "fourStars": true counts those of 4★ members too.'
    )

  const unmetMembers = keys.filter((key) => {
    const energy = result.energyRecharge[key]
    return (
      !!result.after.unmet[key]?.length ||
      (!!energy && energy.value + 1e-6 < energy.minimum)
    )
  })
  const run = startInvestment(
    database,
    teamId,
    options.gender,
    {
      ...teamOpt,
      rotationTime: seconds,
      kqm: {
        ...teamOpt.kqm!,
        // (what the run worked out for itself: the page has it saved)
        energyCalculator: kqmAutomaticCalculator(
          teamOptMembers(database, teamId),
          teamOpt,
          result.played?.energy,
          result.played?.energyRotationTime ?? seconds
        ),
      },
    },
    {
      names: rotationNames(team, names),
      text: team.rotation,
      ...tabRotation(team),
    },
    result,
    'kqm',
    chosen
  )
  try {
    const { evaluate, onSingle } = comparisonScorer({
      run,
      keys,
      baseCons,
      baseSig,
      baseSeconds: seconds,
      cache: new Map(),
      kqm: true,
      resolve: () => ({ isAuto: false }),
      autoLabel: () => '',
      inherit: () => {},
    })
    const plan = await planInvestments({
      baseCons,
      maxCons: scope.maxCons,
      baseSig,
      maxSig: scope.maxSig,
      baseDps,
      baseSeconds: seconds,
      basePoint: {
        team: result.after.total,
        unmet: unmetMembers.length > 0,
        ...(unmetMembers.length && { unmetMembers }),
        members: result.after.members,
        seconds,
        builds: result.builds,
      },
      maxBudget: pulls,
      topK: LISTED,
      concurrency: kqmInvestmentConcurrency(),
      evaluate,
      onSingle,
      isCancelled,
      onProgress: ({ done, total, cost, maxBudget, phase }) =>
        report({
          progress: 0.3 + 0.65 * (done / total),
          message:
            phase === 'paths'
              ? `Comparing ways to spend ${cost} of ${maxBudget} pulls`
              : 'Trying each constellation and weapon',
        }),
    })
    if (!plan) throw new Error('The comparison ended without a result.')

    const namesOf = ({ cons, sig }: InvestmentState) =>
      keys.flatMap((key, i) => [
        ...(cons[i]! > baseCons[i]!
          ? [`${names.characterName(key)} C${cons[i]}`]
          : []),
        ...(sig[i]! > baseSig[i]!
          ? [
              `${names.weaponName(weaponOf(key)!)} R${sig[i]} (${names.characterName(key)})`,
            ]
          : []),
      ])
    const wayOf = (path: InvestmentPath) => ({
      pull: namesOf(path),
      dps: Math.round(path.dps),
      gainPercent: Math.round(1000 * path.gainPct) / 10,
      ...(path.newlyUnmet && { missesEnergyNeeds: true }),
    })
    const byPulls = Object.entries(plan.byBudget).map(([count, paths]) => ({
      pulls: Number(count),
      best: paths.map(wayOf),
    }))
    const now = keys.map((key, i) => ({
      character: names.characterName(key),
      constellation: baseCons[i],
      weapon: names.weaponName(result.builds[key]!.weapon.key),
      refinement: result.builds[key]!.weapon.refinement,
    }))
    const assumptions = [
      ...assumptionsOf(
        input,
        asked,
        { team, ...(source && { rotationSource: source }) },
        names,
        host
      ),
      'Every way plays the same rotation: a constellation that asks for another one may add more.',
    ]
    return {
      data: {
        dps: Math.round(baseDps),
        now,
        byPulls,
        team: teamInputOf(team, names),
        assumptions,
      },
      text: [
        `${thousands(baseDps)} DPS now: ${now.map(({ character, constellation, weapon, refinement }) => `${character} C${constellation} (${weapon} R${refinement})`).join(', ')}.`,
        ...byPulls.flatMap(({ pulls: count, best }) => [
          `Best with ${count} ${count === 1 ? 'pull' : 'pulls'}:`,
          ...best.map(
            ({ pull, dps, gainPercent, missesEnergyNeeds }, i) =>
              `${i + 1}. ${pull.join(' + ')}: ${thousands(dps)} DPS (${gainPercent >= 0 ? '+' : ''}${gainPercent}%)${missesEnergyNeeds ? ', not enough Energy' : ''}`
          ),
        ]),
        ...rotationText(team),
        ...assumptions.map((one) => `Assumed: ${one}`),
      ].join('\n'),
    }
  } finally {
    run.close()
  }
}
