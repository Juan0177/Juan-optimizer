import { likelyMain } from '@genshin-optimizer/engine/optimizers/rotation'
import { tabStartsWithoutEnergy } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { signatureWeapons } from '@genshin-optimizer/gi/consts'
import type { VersionCombo } from '@genshin-optimizer/gi/team-play'
import {
  comboIdentityKey,
  swappedRotation,
  versionCombos,
} from '@genshin-optimizer/gi/team-play'
import type { AgentInput } from '../catalog'
import type { AgentAnswer } from '../catalog/types'
import { AgentError } from '../catalog/types'
import type { AgentCall } from '../context'
import { percentGain, thousands } from '../describe'
import { equippedMember } from '../inventory'
import { playedAnswer } from '../playedAnswer'
import { withRotation } from '../rotations'
import type { StandardBuildsRun } from '../standardBuilds'
import {
  runDps,
  shortOfEnergy,
  standardBuilds,
  withStandardBuilds,
  withStandardSubstats,
} from '../standardBuilds'
import type { AskedMember, WholeTeam } from '../team'
import { askedTeam, keysOf, rotationNames, usualMember } from '../team'
import { scratchTeam } from '../teamDatabase'
import { assumptionsOf, buildsNote } from './simulateTeam'

const SECONDS = 60
/** The share of the time for quick builds of every team; the rest is for whole ones of the best */
const QUICK = 0.6
/** So many get whole builds at once: no quick ones are needed to tell which are worth it */
const FEW = 4
/** …else this many of the best */
const FINISHED = 5
const LISTED = 15

interface Compared {
  team: WholeTeam
  signature: VersionCombo['sig']
  isOriginal?: boolean
  dps: number
  /** What it does as a share of the team given, both with builds found in the same way */
  share: number
  run: StandardBuildsRun
  isQuick: boolean
}

/** Teams with other members, constellations or signature weapons, against the one they come from */
export async function compareTeammates(
  {
    candidates = [],
    keep,
    constellations = {},
    signatures = {},
    seconds = SECONDS,
    ...input
  }: AgentInput<'compare_teammates'>,
  call: AgentCall
): Promise<AgentAnswer> {
  const { names, host, report } = call
  const { gender } = host.database
  const asked = withStandardSubstats(
    askedTeam(input, names, (key) => equippedMember(host, key, names))
  )
  if (!asked.rotation) report({ progress: 0, message: 'Choosing a rotation' })
  const { team, source } = await withRotation(asked, names, {
    gender,
    isCancelled: call.isCancelled,
  })
  const members = keysOf(team)
  const written = rotationNames(team, names)
  const main = likelyMain(team.rotation, written)
  const pool = [
    ...new Set([
      ...members,
      ...candidates.map((name) => names.character(name)),
    ]),
  ]
  const inPool = (name: string) => {
    const key = names.character(name)
    if (pool.includes(key)) return key
    throw new AgentError(
      `${names.characterName(key)} is neither in the team nor one of the "candidates".`
    )
  }
  const byKey = <Value>(values: Record<string, Value>) =>
    Object.fromEntries(
      Object.entries(values).map(([name, value]) => [inPool(name), value])
    ) as Partial<Record<CharacterKey, Value>>
  const locked =
    keep?.map((name) => {
      const key = names.character(name)
      if (members.includes(key)) return key
      throw new AgentError(`${names.characterName(key)} is not in the team.`)
    }) ?? (pool.length > members.length && main ? [main] : members)
  const memberOf = (key: CharacterKey): AskedMember =>
    team.members.find(({ characterKey }) => characterKey === key) ??
    usualMember(key)
  const sig = byKey(signatures)
  const without = Object.keys(sig).find(
    (key) => !signatureWeapons[key as CharacterKey]
  ) as CharacterKey | undefined
  if (without)
    throw new AgentError(
      `${names.characterName(without)} has no signature weapon.`
    )
  const usualCons = (key: CharacterKey) => memberOf(key).constellation
  /** The refinement of the signature weapon the team given has, where that is asked about; 0: it has another */
  const signatureNow = (key: CharacterKey) => {
    const { weapon } = memberOf(key).build
    if (!sig[key] || (!weapon && team.fill?.limitedWeapons)) return undefined
    return weapon?.key === signatureWeapons[key] ? weapon!.refinement : 0
  }
  const { combos, total } = versionCombos({
    pool,
    locked,
    rootMembers: members,
    mainDps: main,
    investments: { cons: byKey(constellations), sig },
    usualCons,
    existing: new Set([
      comboIdentityKey(members, usualCons),
      comboIdentityKey(members, usualCons, signatureNow),
    ]),
  })
  if (!combos.length)
    throw new AgentError(
      'There is nothing to compare: give "candidates" who could join, or "constellations" or "signatures" to try.'
    )

  const isWithoutEnergy = (() => {
    const { database, teamId } = scratchTeam(team, names, { builds: false })
    return tabStartsWithoutEnergy(database, teamId)
  })()
  const nameOf = (characterKey: CharacterKey) =>
    rotationNames({ members: [{ characterKey }] }, names)[0]!.name
  const teamOf = ({ members: keys, swaps, cons }: VersionCombo): WholeTeam => {
    const { text, opener } = swaps.length
      ? swappedRotation(
          { text: team.rotation, opener: team.opener ?? '' },
          written,
          swaps,
          { nameOf, isWithoutEnergy }
        )
      : { text: team.rotation, opener: team.opener ?? '' }
    const { opener: _, ...rest } = team
    return {
      ...rest,
      members: keys.map((key) => ({
        ...memberOf(key),
        constellation: cons[key] ?? usualCons(key),
      })),
      rotation: text,
      ...(opener && { opener }),
    }
  }

  const start = Date.now()
  const isOver = (share = 1) =>
    call.isCancelled() || Date.now() - start > seconds * 1000 * share
  const givenDps: { quick?: number; whole?: number } = {}
  const find = async (
    one: Pick<Compared, 'team' | 'signature' | 'isOriginal'>,
    isQuick: boolean
  ): Promise<Compared | undefined> => {
    const run = await standardBuilds(one.team, names, {
      gender,
      isQuick,
      signature: one.signature,
      isCancelled: call.isCancelled,
    })
    if (!run) return undefined
    const dps = runDps(run)
    if (one.isOriginal) givenDps[isQuick ? 'quick' : 'whole'] = dps
    const given = isQuick ? givenDps.quick : givenDps.whole
    return { ...one, run, isQuick, dps, share: given ? dps / given : 1 }
  }
  const original = { team, signature: {}, isOriginal: true }
  const ways = combos.map((combo) => ({
    team: teamOf(combo),
    signature: combo.sig,
  }))
  const isFew = ways.length <= FEW
  const compared: Compared[] = []
  const done = () => compared.length
  for (const one of [original, ...ways]) {
    // (the one it is all compared with, and one other, however long that takes)
    if (done() > 1 && isOver(isFew ? 1 : QUICK)) break
    report({
      progress: 0.05 + (0.6 * done()) / (ways.length + 1),
      message: `Building ${keysOf(one.team).map(names.characterName).join(' / ')}`,
    })
    const found = await find(one, !isFew)
    if (found) compared.push(found)
  }
  const ranked = () => [...compared].sort((a, b) => b.share - a.share)
  if (!isFew)
    for (const [i, one] of [
      ...compared.filter(({ isOriginal }) => isOriginal),
      ...ranked()
        .filter(({ isOriginal }) => !isOriginal)
        .slice(0, FINISHED),
    ].entries()) {
      if (i && isOver()) break
      report({
        progress: 0.65 + (0.25 * i) / (FINISHED + 1),
        message: 'Finding the best builds of the best teams',
      })
      const whole = await find(one, false)
      if (whole) compared[compared.indexOf(one)] = whole
    }
  const teams = ranked()
  const [best] = teams
  const base = compared.find(({ isOriginal }) => isOriginal)
  if (!best || !base)
    throw new Error('No builds could be found for these teams.')

  report({ progress: 0.95, message: 'Playing the best one' })
  const shown = await playedAnswer(
    withStandardBuilds(best.team, best.run.result),
    call,
    buildsNote(input, asked)
  )
  const memberText = (
    { characterKey: key, constellation }: AskedMember,
    signature: Compared['signature']
  ) => {
    const refinement = signature[key]
    const weapon = signatureWeapons[key]
    return `${names.characterName(key)} C${constellation}${
      refinement === undefined || !weapon
        ? ''
        : refinement
          ? ` (${names.weaponName(weapon)} R${refinement})`
          : ` (without ${names.weaponName(weapon)})`
    }`
  }
  const listed = teams.slice(0, LISTED).map((one) => ({
    members: one.team.members.map((member) =>
      memberText(member, one.signature)
    ),
    ...(one.isOriginal && { isTheTeamGiven: true }),
    dps: Math.round(one.dps),
    gainPercent: Math.round(1000 * one.share - 1000) / 10,
    ...(one.isQuick && { isAtLeast: true }),
    ...(shortOfEnergy(one.run.result).length > 0 && {
      missesEnergyNeeds: true,
    }),
    rotation: one.team.rotation,
    ...(one.team.opener && { opener: one.team.opener }),
  }))
  const left = total + 1 - compared.length
  const assumptions = [
    ...assumptionsOf(
      input,
      asked,
      { team, ...(source && { rotationSource: source }) },
      names,
      host
    ),
    ...(pool.length > members.length
      ? [
          'Whoever joins plays their usual steps in place of who leaves: search_rotations may find that team a better rotation.',
        ]
      : []),
  ]
  return {
    data: {
      ...shown.data,
      teams: listed,
      ...(left > 0 && { notCompared: left }),
      assumptions,
    },
    text: [
      `${compared.length} teams compared, each with builds of its own. The best: ${listed[0]!.members.join(' / ')}, ${thousands(best.dps)} DPS${best.isOriginal ? ', the one given' : ` (${percentGain(best.dps, base.dps)} over the one given)`}.`,
      ...listed.map(
        ({ members: who, dps, gainPercent, isAtLeast, ...one }, i) =>
          `${i + 1}. ${who.join(' / ')}: ${isAtLeast ? 'at least ' : ''}${thousands(dps)} DPS${one.isTheTeamGiven ? ' (the one given)' : ` (${gainPercent > 0 ? '+' : ''}${gainPercent}%)`}${one.missesEnergyNeeds ? ', not enough Energy' : ''}`
      ),
      ...(listed.some(({ isAtLeast }) => isAtLeast)
        ? [
            '"At least": builds found quickly. Its % is against the team given with builds found the same way.',
          ]
        : []),
      ...(left > 0
        ? [
            `${left} more were not compared: give more "seconds" or fewer candidates.`,
          ]
        : []),
      '',
      shown.text(assumptions),
    ].join('\n'),
    link: shown.link,
    picture: shown.picture,
  }
}
