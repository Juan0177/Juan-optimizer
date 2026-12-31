import { clamp } from '@genshin-optimizer/common/util'
import { kqmRunner } from '@genshin-optimizer/engine/optimizers/kqm'
import type {
  BurstChoice,
  BurstChoices,
  BurstPlan,
  RotationScore,
} from '@genshin-optimizer/engine/optimizers/rotation'
import {
  rewriteBursts,
  rotationSearchPool,
} from '@genshin-optimizer/engine/optimizers/rotation'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type {
  PlanBuilds,
  PlayedWith,
  ReadyPlan,
} from '@genshin-optimizer/gi/rotation-search'
import {
  bestStandIns,
  burstBoards,
  burstEntry,
  compareBursts,
  isReady,
  isReadyPlan,
  kqmBuilds,
  newBurstStore,
  planBuilds,
  withBurstEvery,
  yieldToPage,
} from '@genshin-optimizer/gi/rotation-search'
import type { AgentInput } from '../catalog'
import { MOST_SEARCH_SECONDS } from '../catalog/inputs'
import type { AgentAnswer } from '../catalog/types'
import { AgentError } from '../catalog/types'
import type { AgentCall } from '../context'
import { percentGain, thousands } from '../describe'
import { tabRotation } from '../fight'
import { equippedMember } from '../inventory'
import { playedAnswer } from '../playedAnswer'
import { withRotation } from '../rotations'
import {
  standardTeam,
  withStandardBuilds,
  withStandardSubstats,
} from '../standardBuilds'
import { askedTeam, keysOf, rotationNames } from '../team'
import { assumptionsOf, buildsNote } from './simulateTeam'

/** From when the rotation as it is has its builds */
const SECONDS = 30
/** So many ways are compared first however busy the computer is, in up to twice the time */
const LEAST = 4
/** The share of the time that goes into comparing; the rest is for whole builds */
const COMPARING = 0.65
/** Quick builds do up to this share less than whole ones… */
const NEAR = 0.05
/** …so this many of the ways that near get whole ones */
const FINISHED = 2
/** Ways listed */
const LISTED = 10

const often = (cadence: number) =>
  ['never', 'every rotation', 'every 2nd rotation', 'every 3rd rotation'][
    cadence
  ] ?? `every ${cadence}th rotation`

/** A comparison of how often each member of a team uses their Burst */
export async function compareBurstUse(
  { seconds = SECONDS, who, ...input }: AgentInput<'compare_bursts'>,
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
  const { database, teamId, teamOpt } = standardTeam(team, names)
  const members = rotationNames(team, names)
  const saved = tabRotation(team)
  const opener = { text: saved.opener }
  const text = team.rotation

  const store = newBurstStore()
  const boards = burstBoards({
    text,
    names: members,
    opener,
    edits: saved.timing.edits,
    set: {},
  })
  const boardNow = () => boards.boardOf(store.get())
  const known = () => boards.knownOf(store.get()).filter(isReadyPlan)
  const users = boardNow().rows.map(({ member }) => member.characterKey)
  if (!users.length)
    throw new AgentError(`Nobody uses their Burst in "${text}".`)
  const only = who?.map((name) => names.character(name))
  const without = only?.find((key) => !users.includes(key))
  if (without)
    throw new AgentError(
      `${names.characterName(without)} uses no Burst in "${text}".`
    )
  const isAsked = ({ choices }: BurstPlan) =>
    !only ||
    Object.keys(choices).every((key) => only.includes(key as CharacterKey))
  let last:
    | { of: unknown; plans: BurstPlan[]; several: BurstPlan[] }
    | undefined
  /** The ways to compare, the rotation as it is first; the same lists as long as the board is */
  const waysNow = () => {
    const board = boardNow()
    if (last?.of !== board)
      last = {
        of: board,
        plans: board.plans.filter(isAsked),
        several: [...board.combinations()].filter(isAsked),
      }
    return last
  }

  let began: number | undefined
  /** Seconds since the rotation as it is had its builds, as a share of those there are */
  const spent = () =>
    began === undefined ? 0 : (Date.now() - began) / 1000 / seconds
  const isOver = (share = 1) =>
    call.isCancelled() || spent() > (store.get().built.size > LEAST ? share : 2)
  // (plays and build searches take turns: each has the whole computer meanwhile)
  const runner = kqmRunner(database)
  const pool = rotationSearchPool(database)
  let player: ReturnType<typeof pool.player> | undefined
  let playedWith: PlayedWith['source'] | undefined
  const play = async (
    plans: readonly BurstPlan[],
    { source: from }: PlayedWith
  ) => {
    pool.limit()
    if (playedWith !== from) {
      player?.release()
      player = pool.player(from.setup)
      playedWith = from
    }
    const own = player!
    const scores: (RotationScore | undefined)[] = await Promise.all(
      plans.map((plan) =>
        own.play({
          text: plan.text,
          opener,
          burstEvery: plan.burstEvery,
          edits: plan.edits ?? {},
          likely: true,
        })
      )
    )
    pool.limit(0)
    return scores
  }
  const keep = (plan: BurstPlan, builds: PlanBuilds) => {
    began ??= Date.now()
    store.keep('', boards.keyOf(plan), burstEntry(boardNow(), plan, builds))
    const [best] = known()
    report({
      progress: clamp(0.2 + 0.7 * spent(), 0, 0.9),
      message: `${store.get().built.size} ways compared${best ? `, the best so far: ${thousands(best.builds.shown.dps)} DPS` : ''}`,
    })
  }
  const find = (
    plan: BurstPlan,
    options: Parameters<ReturnType<typeof kqmBuilds>>[1]
  ) =>
    kqmBuilds({
      database,
      gender,
      teamId,
      names: members,
      teamOpt: withBurstEvery('kqm', teamOpt, keysOf(team), plan.burstEvery),
      saved: {
        ...saved,
        timing: { ...saved.timing, edits: plan.edits ?? {} },
      },
      attackStates: () => undefined,
      runner,
    })({ text: plan.text, opener }, options)
  /** The ways with whole builds: the others' may do a little more */
  const whole = new Set([''])
  /** Whole builds for the ways that may be the best, where the first ones were quick */
  const finish = async () => {
    const asWritten = known().find(({ plan }) => !plan.key)
    const least = (asWritten?.builds.shown.dps ?? 0) * (1 - NEAR)
    const near = known()
      .filter(({ plan, builds }) => plan.key && builds.shown.dps > least)
      .slice(0, FINISHED)
    for (const { plan, builds: quick } of near) {
      if (isOver()) return
      const builds = await planBuilds(() =>
        find(plan, {
          isCancelled: () => isOver(),
          from: quick.source,
          way: 'rest',
        })
      )
      if (!builds || !isReady(builds)) continue
      whole.add(plan.key)
      if (builds.shown.dps > quick.shown.dps) keep(plan, builds)
    }
  }
  try {
    await compareBursts({
      plans: () => waysNow().plans,
      combinations: (of) =>
        of
          ? [...boardNow().combinations(of)].filter(isAsked)
          : waysNow().several,
      built: (plan) => boards.builtOf(store.get(), plan),
      keep,
      find: (plan, options) =>
        find(plan, { ...options, ...(options.from && { way: 'quick' }) }),
      play,
      settle: async (playSome) => {
        const instead = await bestStandIns(text, members, boardNow(), playSome)
        store.set({ settled: { text, instead } })
      },
      takesTurns: true,
      pause: yieldToPage,
      isCancelled: () => isOver(COMPARING),
    })
    await finish()
  } finally {
    player?.release()
    pool.release()
    runner.release()
  }

  const ways = known()
  const [top] = ways
  if (!top)
    throw new AgentError(
      'No way to use these Bursts was found that their Energy allows. Leave their weapons or artifacts out to have them chosen.'
    )
  const changesOf = (plan: BurstPlan) =>
    (Object.entries(plan.choices) as [CharacterKey, BurstChoice][]).map(
      ([key, { cadence, instead }]) => ({
        character: names.characterName(key),
        burst: often(cadence),
        ...(cadence !== 1 && instead && { instead }),
      })
    )
  /** (an agent has no calculator to set how often a Burst comes on: the text says it) */
  const textOf = ({ plan }: ReadyPlan) =>
    rewriteBursts(
      text,
      members,
      Object.fromEntries(
        Object.entries(plan.choices).map(([key, choice]) => [
          key,
          { ...choice, isSaid: true },
        ])
      ) as BurstChoices
    )
  report({ progress: 0.95, message: 'Playing the best one' })
  const best = {
    ...withStandardBuilds(team, top.builds.result as never),
    rotation: textOf(top),
  }
  const shown = await playedAnswer(best, call, buildsNote(input, asked))
  const asIs = ways.find(({ plan }) => !plan.key)
  const listed = ways.slice(0, LISTED).map((way) => ({
    changes: changesOf(way.plan),
    dps: Math.round(way.builds.shown.dps),
    ...(!whole.has(way.plan.key) && { isAtLeast: true }),
    rotation: textOf(way),
    ...(way.builds.er && {
      needsEnergyRecharge: Object.fromEntries(
        Object.entries(way.builds.er).map(([key, value]) => [
          names.characterName(key as CharacterKey),
          Math.round(value * 10) / 10,
        ])
      ),
    }),
  }))
  const builtOf = (plan: BurstPlan) => boards.builtOf(store.get(), plan)
  const noBuilds = waysNow()
    .plans.filter((plan) => builtOf(plan)?.short)
    .map(changesOf)
  const notReached = waysNow()
    .plans.filter((plan) => !builtOf(plan))
    .map(changesOf)
  const said = (changes: ReturnType<typeof changesOf>) =>
    changes.length
      ? changes
          .map(
            ({ character, burst, instead }) =>
              `${character} ${burst}${instead ? ` (${instead} instead)` : ''}`
          )
          .join(', ')
      : 'as written'
  const assumptions = assumptionsOf(
    input,
    asked,
    { team, ...(source && { rotationSource: source }) },
    names,
    host
  )
  const first = asIs?.builds.shown.dps
  return {
    data: {
      ...shown.data,
      ways: listed,
      ...(noBuilds.length && { notEnoughEnergy: noBuilds }),
      ...(notReached.length && { notCompared: notReached }),
      assumptions,
    },
    text: [
      `Best use of Bursts: ${said(changesOf(top.plan))}, ${thousands(shown.outcome.dps)} DPS${first && top !== asIs ? `, against ${thousands(first)} as written (${percentGain(shown.outcome.dps, first)})` : ''}.`,
      ...listed.map(
        ({ changes, dps, isAtLeast }, i) =>
          `${i + 1}. ${said(changes)}: ${isAtLeast ? 'at least ' : ''}${thousands(dps)} DPS`
      ),
      ...(noBuilds.length
        ? [
            `Not enough Energy with any builds: ${noBuilds.map(said).join('; ')}.`,
          ]
        : []),
      ...(notReached.length
        ? [
            `Not compared in ${seconds} s: ${notReached.map(said).join('; ')}; and more combinations. "seconds": ${Math.min(MOST_SEARCH_SECONDS, seconds * 3)} goes further.`,
          ]
        : []),
      shown.text(assumptions),
    ].join('\n'),
    link: shown.link,
    picture: shown.picture,
  }
}
