import type {
  RotationAction,
  RotationCalculation,
  RotationStep,
} from '@genshin-optimizer/engine/sim'
import { kitModels, simulateRotation } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import {
  actionWords,
  isCancel,
  roughSeconds,
  wordActions,
  wordSort,
} from './rotationWordParts'

/*
 * What a member's kit can do, found out by playing it alone: each is asked for over and over, and
 * worked out once
 */

/** What a kit that goes by its team's damage or its own HP is told: none yet, and a usual Max HP */
const NO_DAMAGE: RotationCalculation = Object.assign(
  (_: CharacterKey, path: string[]) => (path[1] === 'hp' ? 20_000 : undefined),
  { damage: () => undefined }
)

const playSteps = (
  steps: RotationStep[],
  team: readonly CharacterKey[],
  options: Partial<Parameters<typeof simulateRotation>[0]> = {}
) =>
  simulateRotation({
    rotation: { steps, loopsTo: steps[0].characterKey, warnings: [] },
    members: [...team],
    elements: Object.fromEntries(team.map((k) => [k, getCharEle(k)])),
    constellations: {},
    repeats: 1,
    keep: 'all',
    recordMeters: false,
    calculate: NO_DAMAGE,
    ...options,
  })

/** Actions of one member, whose `team` plays nothing: some kits go by who is in it (Varka's) */
const alone = (
  characterKey: CharacterKey,
  actions: RotationAction[],
  team: readonly CharacterKey[] = [characterKey],
  options: Partial<Parameters<typeof simulateRotation>[0]> = {}
) => playSteps([{ characterKey, actions }], team, options)

/** Who plays a visit: a kit's cooldowns go by its constellation, some kits by who is in the team */
export interface KitPlayer {
  characterKey: CharacterKey
  constellation: number
  team: readonly CharacterKey[]
}

/** Actions of one member at its constellation */
const playedBy = (
  { characterKey, constellation, team }: KitPlayer,
  actions: RotationAction[]
) =>
  alone(characterKey, actions, team, {
    constellations: { [characterKey]: constellation },
  })

const heldSkill = new Map<CharacterKey, boolean>()

/**
 * Whether a member's kit plays a held Skill otherwise than a tap (its hits or its length): a kit
 * without a held one plays "hE" as "E", so the search does not offer it
 */
export function holdsSkill(characterKey: CharacterKey): boolean {
  let holds = heldSkill.get(characterKey)
  if (holds === undefined && kitModels[characterKey]?.heldSkill) holds = true
  if (holds === undefined) {
    const play = (action: RotationAction) => {
      const sim = alone(characterKey, [action])
      return JSON.stringify([
        sim.frames,
        sim.hits.map((h) => [h.t, h.path.join('.')]),
      ])
    }
    try {
      holds =
        play({ kind: 'skill', hold: true, text: 'hE' }) !==
        play({ kind: 'skill', text: 'E' })
    } catch {
      // (a kit that can't play its Skill alone: offered, as before)
      holds = true
    }
    heldSkill.set(characterKey, holds)
  }
  return holds
}

/** Kits whose Skill only begins with a press: a leap to the plunge it deals, a dance's first step */
const WHOLE_SKILLS: Partial<Record<CharacterKey, readonly string[]>> = {
  Gaming: ['E', 'P'],
  KaedeharaKazuha: ['E', 'P'],
  Nilou: ['E', 'E', 'E', 'E'],
  Xianyun: ['E', 'P'],
}

/** A visit's words with each Skill of its member played to its end ("E Q": Gaming's "E P Q") */
export const wholeSkills = (
  characterKey: CharacterKey,
  words: readonly string[]
): string[] =>
  words.flatMap((word) =>
    word === 'E' ? (WHOLE_SKILLS[characterKey] ?? [word]) : [word]
  )

/**
 * Whether a member's Skill attacks by itself while it stays on the field, with no other attack until
 * that ends (Mizuki's Dreamdrifter): a wait is its turn
 */
export const attacksWaiting = (characterKey: CharacterKey): boolean =>
  !!kitModels[characterKey]?.waitDuring

/** Whether a member's Skill leaps to a plunge of its own */
export const skillPlunges = (characterKey: CharacterKey): boolean =>
  wholeSkills(characterKey, ['E']).includes('P')

/** The ways a member's plunge plays: its usual one, then high, low and with a hit on the way down */
export const plungesOf = (characterKey: CharacterKey): string[] =>
  kitModels[characterKey]?.plungeHeights
    ? ['P', 'HP', 'LP', 'HP[collision]']
    : ['P']

const normalLength = new Map<CharacterKey, number>()

/**
 * The hits of a member's Normal Attack string as its kit plays it (6 when its kit can't be played
 * alone, as before): a longer "N" starts the string over, so the search offers none longer
 */
export function normalStringLength(characterKey: CharacterKey): number {
  let length = normalLength.get(characterKey)
  if (length === undefined) {
    let most = 0
    try {
      const hit: RotationAction = { kind: 'normal', count: 1, text: 'N1' }
      alone(characterKey, [hit], undefined, {
        normalStrings: (k, n) => {
          if (k === characterKey) most = Math.max(most, n)
        },
      })
    } catch {
      most = 0
    }
    length = most || 6
    normalLength.set(characterKey, length)
  }
  return length
}

const NORMAL = /^N([1-6])$/i

/** A visit's actions with its Normal Attacks in a row as the string they play ("N1 N2 E": "N3 E") */
export function oneStrings(
  words: readonly string[],
  characterKey: CharacterKey
): string[] {
  const out: string[] = []
  for (const word of actionWords(words)) {
    const hits = [out[out.length - 1] ?? '', word].map((own) =>
      Number(NORMAL.exec(own)?.[1])
    )
    if (hits[0] + hits[1] <= normalStringLength(characterKey))
      out[out.length - 1] = `N${hits[0] + hits[1]}`
    else out.push(word)
  }
  return out
}

/** A main DPS's turn lasts about this long, seconds… */
export const TURN_SECONDS = 11
/** …and one with its Skill again and again between these, with so many ways to end it at most */
const SHORTEST = 6
const LONGEST = 15
const MOST_WAYS = 8

/** A combo's words, the Skill to be tried after each: whole, or `cut` after any of its attacks */
function comboParts(combo: string, cut: boolean): string[] {
  const words = actionWords([combo])
  if (cut)
    return words.flatMap((word) => {
      const hits = /^N(\d)$/.exec(word)
      return hits ? new Array<string>(Number(hits[1])).fill('N1') : [word]
    })
  // (the Skill cancels the last attack as a dash does)
  const last = words.length - 1
  return isCancel(words[last])
    ? [words.slice(0, last).join(' '), words[last]]
    : [words.join(' ')]
}

// (bounded: a search asks the same of the same visits over and over)
const KEPT = 4096

/** What `work` makes of a member's kit, worked out once (undefined: it can't be played alone) */
function perKit<A extends readonly unknown[], T>(work: (...asked: A) => T) {
  const kept = new Map<string, T | undefined>()
  return (...asked: A): T | undefined => {
    const key = JSON.stringify(asked)
    if (!kept.has(key)) {
      if (kept.size >= KEPT) kept.clear()
      let made: T | undefined
      try {
        made = work(...asked)
      } catch {
        made = undefined
      }
      kept.set(key, made)
    }
    return kept.get(key)
  }
}

/**
 * A turn that goes on with `attacks`, the Skill tried after each: when it is ready again and what
 * is played before it (`at`, seconds), and what is played in the time a turn usually lasts
 */
function untilSkill(
  player: KitPlayer,
  turn: readonly string[],
  attacks: readonly string[]
) {
  const tried = attacks.flatMap((part) =>
    isCancel(part) ? part : [part, 'E?']
  )
  const play = playedBy(
    player,
    wordActions([...turn, ...tried], player.characterKey)
  )
  if (play.warnings.length) return undefined
  const seconds = (t: number) => (t - play.start) / 60
  const tries = play.optionalSkills ?? []
  const used = tries.findIndex((skill) => skill.played)
  // (a combo's dash has no try after it)
  const ends = [...attacks.keys()].filter((i) => !isCancel(attacks[i]))
  const inTime = play.actions.filter(
    ({ index, start }) => index !== undefined && seconds(start) < TURN_SECONDS
  )
  const usual = Math.max(0, inTime.length - turn.length)
  return {
    at: used < 0 ? LONGEST : seconds(tries[used].t),
    before: attacks.slice(0, ends[used] + 1),
    usual: [...turn, ...actionWords(attacks).slice(0, usual)],
  }
}

/** A Burst left out where its kit has only its full one ready, the one with the cooldown */
const SHORT_BURST: RotationAction = {
  kind: 'burst',
  optional: true,
  onlyShort: true,
  text: 'Q?',
}

/** Whether a member's kit has a short Burst at times: for part of its Energy, with no cooldown */
const hasShortBurst = (characterKey: CharacterKey) =>
  !!kitModels[characterKey]?.shortBurstVariant

/**
 * After which of a visit's `words` its member's short Burst is ready, the first of each time: none
 * before one the visit plays anyway
 */
export const shortBursts = perKit(
  (player: KitPlayer, words: readonly string[]): number[] => {
    const { characterKey } = player
    if (!hasShortBurst(characterKey)) return []
    const played = words.map((word) => wordActions([word], characterKey))
    const uses = played.map((actions) =>
      actions.some(({ kind }) => kind === 'burst')
        ? 'burst'
        : actions.some(({ kind }) => kind === 'skill')
          ? 'skill'
          : undefined
    )
    const actions: RotationAction[] = []
    const tried = new Map<number, number>()
    for (const [i, own] of played.entries()) {
      actions.push(...own)
      if (uses.slice(i + 1).find(Boolean) === 'burst') continue
      tried.set(actions.length, i)
      actions.push(SHORT_BURST)
    }
    return playedBy(player, actions).actions.flatMap(
      ({ index = -1 }) => tried.get(index) ?? []
    )
  }
)

/** A turn with its member's Skill after it, and the short Burst that makes ready (`shortBursts`) */
function withSkill(player: KitPlayer, turn: readonly string[]): string[] {
  const own = [...turn, ...wholeSkills(player.characterKey, ['E'])]
  return shortBursts(player, own)?.includes(own.length - 1)
    ? [...own, 'Q']
    : own
}

/** Attacks one by one, a Charged Attack with the Normal Attack before it */
function singleAttacks(attacks: readonly string[]): string[] {
  const out: string[] = []
  for (const word of attacks.flatMap((attack) => comboParts(attack, true)))
    if (wordSort(word) === 'CA' && out[out.length - 1] === 'N1')
      out[out.length - 1] = `N1 ${word}`
    else out.push(word)
  return out
}

/**
 * `attacks` after `lead` with the short Burst whenever its member's Skill can make it ready: the two
 * after any attack the Skill is ready again. Undefined: they never are, or its kit has no such Burst.
 */
export const burstsWhenReady = perKit(
  (
    player: KitPlayer,
    lead: readonly string[],
    attacks: readonly string[]
  ): string[] | undefined => {
    const { characterKey } = player
    if (!hasShortBurst(characterKey)) return undefined
    let turn = [...lead]
    let left = singleAttacks(attacks)
    let hasOne = false
    while (left.length) {
      const next = untilSkill(player, turn, left)
      if (!next) return undefined
      if (!next.before.length) break
      turn = withSkill(player, [...turn, ...actionWords(next.before)])
      hasOne ||= turn[turn.length - 1] === 'Q'
      left = left.slice(next.before.length)
      if (isCancel(left[0] ?? '')) left.shift()
    }
    return hasOne ? oneStrings([...turn, ...left], characterKey) : undefined
  }
)

/**
 * A member's turn with its Skill whenever that is ready again, as its kit plays it in its team: a
 * combo over and over after `lead`, the Skill after one or, `cut`, after any attack of one
 * ("E N4 E 2[N2 E] 2[N1 E]": a Skill its hits fill, faster with every use), with the short Burst it
 * makes ready (`shortBursts`). First as long as a turn usually is, then ended with each of its
 * Skills: some kits' uses only go round once the last one is played. Undefined: its Skill isn't
 * ready again in time.
 */
export const skillTurns = perKit(
  (
    player: KitPlayer,
    lead: string,
    combo: string,
    cut: boolean
  ): string[][] | undefined => {
    const { characterKey } = player
    const parts = comboParts(combo, cut)
    let turn = lead.split(' ')
    const ways: string[][] = []
    let usual: string[] | undefined
    for (let at = 0; ; ) {
      const copies = Math.ceil((LONGEST - at) / roughSeconds([combo])) + 1
      const attacks = Array.from({ length: copies }, () => parts).flat()
      const next = untilSkill(player, turn, attacks)
      if (!next) return undefined
      at = next.at
      if (at >= TURN_SECONDS) usual ??= oneStrings(next.usual, characterKey)
      if (at >= LONGEST || ways.length >= MOST_WAYS) break
      turn = withSkill(player, [...turn, ...actionWords(next.before)])
      if (at >= SHORTEST) ways.push(oneStrings(turn, characterKey))
    }
    const again = turn.length > lead.split(' ').length
    return again ? [...(usual ? [usual] : []), ...ways] : undefined
  }
)

/** A Skill waited for longer than this isn't ready again, frames */
const WAITED = 60

/**
 * Whether a member's Skill may be pressed a second time after it left the field, at no cooldown
 * (Mitya's core changes its state, Keqing slashes to her stiletto)
 */
export const pressesApart = perKit((characterKey: CharacterKey): boolean => {
  const other: CharacterKey = characterKey === 'Amber' ? 'Lisa' : 'Amber'
  const press = { characterKey, actions: wordActions(['E'], characterKey) }
  const away = { characterKey: other, actions: wordActions(['N1', 'W1']) }
  const {
    actions,
    skillUses = [],
    stallSpans = [],
  } = playSteps([press, away, press], [characterKey, other])
  return (
    actions.filter((a) => a.characterKey === characterKey).length === 2 &&
    skillUses.filter((use) => use.characterKey === characterKey).length === 1 &&
    stallSpans.every(({ frames }) => frames <= WAITED)
  )
})

/**
 * A visit's words without the Skills its member would have to wait for, played after `before`, what
 * it played earlier
 */
export const readySkills = perKit(
  (
    player: KitPlayer,
    before: readonly string[],
    visit: readonly string[]
  ): string[] => {
    const { characterKey } = player
    const words = [...visit]
    const isSkill = (word: string) => {
      const [first, ...more] = wordActions([word], characterKey)
      return first?.kind === 'skill' && !more.length
    }
    for (;;) {
      const { actions, stallSpans = [] } = playedBy(
        player,
        wordActions([...before, ...words], characterKey)
      )
      const starts = new Map(actions.map(({ index, start }) => [index, start]))
      const late = new Set(
        stallSpans
          .filter(({ frames }) => frames > WAITED)
          .map(({ t, frames }) => t + frames)
      )
      let at = actionWords(before).length
      const waits = words.findIndex((word) => {
        const start = starts.get(at)
        at += actionWords([word]).length
        return isSkill(word) && start !== undefined && late.has(start)
      })
      if (waits < 0) return words
      words.splice(waits, 1)
    }
  }
)
