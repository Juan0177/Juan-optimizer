import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { RotationAction } from './parse'

/** Members whose Charged Attack takes a number of beams ("CA[beams=2]"), and the most it can take */
const CHARGE_BEAMS: Partial<
  Record<CharacterKey, (constellation: number) => number>
> = { Sandrone: (constellation) => (constellation >= 1 ? 6 : 3) }

/** Members whose Charged Attack loads a number of bullets ("CA[bullets=4]"), and the most */
const CHARGE_BULLETS: Partial<Record<CharacterKey, number>> = { Chasca: 6 }

/** Members whose Charged Attack can stop after a number of Beacons ("CA[beacons=2] D"), and the most they carry */
const CHARGE_BEACONS: Partial<
  Record<CharacterKey, (constellation: number) => number>
> = { Mitya: (constellation) => (constellation >= 1 ? 5 : 4) }

/** The Charged Attacks held for spins with a finisher (KQM's "C3F"), at most this many spins */
export const MOST_SPINS = 8
const CHARGE_SPINS: Partial<Record<CharacterKey, number>> = {
  Mavuika: MOST_SPINS,
}

/** Members whose Charged Attack can be cancelled before it hits ("CA[cancel]") */
const CHARGE_CANCEL: Partial<Record<CharacterKey, true>> = { Arlecchino: true }

/** Members whose aimed shot can be fired at the ground, only its bloom hitting ("CA[ground]") */
const CHARGE_GROUND: Partial<Record<CharacterKey, true>> = { Ganyu: true }

/**
 * Members whose held Skill is held for a number of stacks ("hE[stacks=1]"), or whose tap catches
 * that many hits ("E[counter=1]"), and the most
 */
const SKILL_STACKS: Partial<Record<CharacterKey, number>> = { Beidou: 2 }

/** Members whose Skill can recall their summon while it is out ("E[recast]") */
const SKILL_RECAST: Partial<Record<CharacterKey, true>> = { Fischl: true }

/** Members whose Skill sets the order of Subtle Foresight's buffs ("E[foresight=crit,er]") */
const SKILL_FORESIGHT: Partial<Record<CharacterKey, true>> = {
  Qingping: true,
}
/** Whether the member's Skill takes "[foresight]" (the writer's hint for it) */
export const skillSetsForesight = (characterKey: CharacterKey) =>
  !!SKILL_FORESIGHT[characterKey]
/** Subtle Foresight's buffs in the game text's order: the order without "[foresight]" */
export const FORESIGHT_BUFFS = ['dmg', 'crit', 'er'] as const
const FORESIGHT_WORDS: Record<string, (typeof FORESIGHT_BUFFS)[number]> = {
  dmg: 'dmg',
  crit: 'crit',
  cr: 'crit',
  er: 'er',
}
/** "crit,er" as the whole order ("crit,er,dmg"), "average", or undefined when it isn't one */
function foresightOrder(value: string | undefined) {
  const words = (value ?? '')
    .toLowerCase()
    .split(/[\s,]+/)
    .filter(Boolean)
  if (words.length === 1 && (words[0] === 'average' || words[0] === 'avg'))
    return 'average'
  const buffs = words.map((word) => FORESIGHT_WORDS[word])
  if (
    !buffs.length ||
    buffs.some((b) => !b) ||
    new Set(buffs).size < buffs.length
  )
    return undefined
  return [...buffs, ...FORESIGHT_BUFFS.filter((b) => !buffs.includes(b))].join(
    ','
  )
}
/** Plunges that have a short form (gcsim's low_plunge[short=1]: Alhaitham's after his held Skill) */
const SHORT_PLUNGE: Partial<Record<CharacterKey, true>> = { Alhaitham: true }
/** Held Skills that have a short form (gcsim's skill[short_hold=1]: Kirara's) */
const SHORT_HOLD: Partial<Record<CharacterKey, true>> = { Kirara: true }

/** Members whose dash picks up their Skill's drops ("D[pickup=2]"), and the most out at once */
const DASH_PICKUP: Partial<Record<CharacterKey, number>> = { TravelerHydro: 4 }

/** The most Normal Attacks one "N" plays (past its member's string, the string starts again) */
export const MOST_NORMALS = 20

/** The longest one wait or Mizuki's time out of range ("W60", "OUT60"), in seconds */
export const LONGEST_WAIT = 60

/** At most this many written rotations are played as one (an action every 2nd, another every 3rd: 6) */
export const MAX_LOOPS = 6

/**
 * The ways a member's kit lets its actions be written beyond the plain ones, for a rotation
 * search to try: Charged Attacks with beams (Sandrone) or bullets (Chasca), or stopped after some
 * Beacons (Mitya, by a dash), Flamestrider spins and finisher (Mavuika), a cancelled Charged Attack (Arlecchino, then a dash), a held Skill's stacks
 * (Beidou). Not Fischl's E[recast]: written by the player, not tried by a search. Sandrone's beams
 * go up to what her constellation allows (3, 6 from C1); what else the member's constellations do
 * not allow, the simulation warns about.
 */
export function actionVariants(
  characterKey: CharacterKey,
  constellation = 0
): string[] {
  const out: string[] = []
  const counted = (most: number | undefined, word: (n: number) => string) => {
    for (let n = 1; most && n <= most; n++) out.push(word(n))
  }
  counted(CHARGE_BEAMS[characterKey]?.(constellation), (n) => `CA[beams=${n}]`)
  counted(CHARGE_BULLETS[characterKey], (n) => `CA[bullets=${n}]`)
  // (all of them is the plain one)
  const beacons = CHARGE_BEACONS[characterKey]?.(constellation)
  counted(beacons && beacons - 1, (n) => `CA[beacons=${n}] D`)
  const spins = CHARGE_SPINS[characterKey]
  counted(spins, (n) => `C${n}`)
  counted(spins, (n) => `C${n}F`)
  if (spins) out.push('CF')
  if (CHARGE_CANCEL[characterKey]) out.push('CA[cancel] D')
  counted(SKILL_STACKS[characterKey], (n) => `hE[stacks=${n}]`)
  return out
}

/** A problem with what was written: the message without its member; `skipped`: left out of play */
export interface TokenProblem {
  message: string
  skipped: boolean
}

/** One action read from a step's text: where it ends, the action (none: skipped) and problems */
export interface TokenRead {
  end: number
  action?: RotationAction
  problems: TokenProblem[]
}

const SWAP_WORD = /(entry|swap)(?![a-z])/iy
const OUT_WORD = /out(?![a-z])(?:[^\S\n]*((?:\d+(?:\.\d*)?|\.\d+)f?))?/iy
const PICKUP_WORD = /pu(?![a-z])/iy
const TOKEN =
  /(?:(w)[^\S\n]*((?:k[^\S\n]*)?[\d.]+f?|k)|([ht])?(e)|(q)|(n)[^\S\n]*(\d+(?:[-–]n?\d+)?)|(ca|c)(\d+)?(f)?|([hl])?(p)|(d)|(j))/iy
/** A setting in brackets after an action ("[movement=4]", "[recast]", "[beams = 2]") */
const SETTING =
  /^\s*(movement|stacks|recast|beams|bullets|beacons|cancel|early_cancel|weakspot|ground|collision|short|pyro|hydro|electro|cryo|[a-z_]+(?=\s*=))\s*(?:=\s*(.*?))?\s*$/i

/** Seconds of a wait written "1.5", "1.5s" or "90f" (NaN: not a length) */
const seconds = (length: string) =>
  /f$/i.test(length)
    ? Number(length.slice(0, -1)) / 60
    : Number(length.replace(/s$/i, ''))

/** A "?" with how long it waits ("?1", "?0.5s", "?30f"), or a "!" */
const MARKS = /\?(?:(?:\d+(?:\.\d*)?|\.\d+)[fs]?)?|!/gi
/** An action's text without its "?" or "!" ("Q?1[movement=4]" → "Q[movement=4]") */
export const withoutMarks = (text: string) => text.replace(MARKS, '')

const PATIENCE = /(?:\d+(?:\.\d*)?|\.\d+)[fs]?(?![\p{L}\p{N}.(])/iuy
/**
 * The end of how long a "?" waits, written right after it at `i` ("1", "30f"); `i`: nothing is
 * ("E?2[N1 CA]": the group twice)
 */
export function patienceEnd(s: string, i: number, to: number) {
  PATIENCE.lastIndex = i
  const end = PATIENCE.test(s) ? PATIENCE.lastIndex : i
  const repeats =
    s[end] === '[' && !SETTING.test(s.slice(end + 1, s.indexOf(']', end)))
  return end <= to && !repeats ? end : i
}
/** How long a "?" waits as it is written: "1", "0.5", frames where seconds don't come out even */
export const patienceText = (patience: number) => {
  const frames = Math.round(patience * 60)
  return frames % 3 ? `${frames}f` : `${+(frames / 60).toFixed(2)}`
}
/** The seconds a "?" waits, as written (`text`), at most `LONGEST_WAIT` (said by `say`); none: 0 */
export function patienceOf(
  text: string,
  written: string,
  say: (message: string) => void
) {
  const patience = text ? seconds(text) : 0
  if (patience <= LONGEST_WAIT) return Math.round(patience * 60) / 60
  say(`"${written}": at most ${LONGEST_WAIT} s (played as ?${LONGEST_WAIT})`)
  return LONGEST_WAIT
}

/**
 * The action at `i` in `s` ("E", "hE[stacks=1]?", "N3-4", "W 15f", "OUT0.8", "CA[beams=2]"), its
 * settings in brackets and its "?" or "!" in any order after it (undefined: none starts there).
 * `close` is each bracket's closing index (-1: none).
 */
export function readAction(
  s: string,
  i: number,
  to: number,
  close: Int32Array,
  characterKey: CharacterKey | undefined
): TokenRead | undefined {
  const problems: TokenProblem[] = []
  const say = (message: string, skipped = false) =>
    problems.push({ message, skipped })
  let action: RotationAction | undefined
  let end: number
  /** A word at `i`, read within `to` ("Q/W 1.5": the wait's number is in the fallback's word) */
  const word = (pattern: RegExp) => {
    pattern.lastIndex = i
    const m = pattern.exec(s)
    if (!m || pattern.lastIndex <= to) return m && { m, end: pattern.lastIndex }
    pattern.lastIndex = 0
    const within = pattern.exec(s.slice(i, to))
    return within && { m: within, end: i + pattern.lastIndex }
  }
  const swapRead = word(SWAP_WORD)
  const outRead = !swapRead && word(OUT_WORD)
  const pickupRead = !swapRead && !outRead && word(PICKUP_WORD)
  const tokenRead = !swapRead && !outRead && !pickupRead ? word(TOKEN) : null
  const swap = swapRead?.m
  const out = outRead ? outRead.m : undefined
  const m = tokenRead?.m
  if (swap && swapRead) {
    end = swapRead.end
    action = { kind: 'swap', text: swap[1] }
  } else if (out && outRead) {
    end = outRead.end
    const text = s.slice(i, end)
    let count = out[1] ? seconds(out[1]) : 0
    // (past any frame count: not a length, "OUT9999999999999999f")
    if (!Number.isSafeInteger(Math.round(count * 60))) count = 0
    else if (count > LONGEST_WAIT) {
      say(`"${text}": at most ${LONGEST_WAIT} s (played as OUT${LONGEST_WAIT})`)
      count = LONGEST_WAIT
    }
    if (characterKey !== 'YumemizukiMizuki')
      say(`"${text}" is only used in Mizuki's rotation (skipped)`, true)
    else if (!(Math.round(count * 60) >= 1))
      say(
        `"${text}" needs a duration, such as OUT0.8 or OUT48f (skipped)`,
        true
      )
    else action = { kind: 'wait', count, outOfRange: true, text }
  } else if (pickupRead) {
    end = pickupRead.end
    action = { kind: 'wait', count: 0, shard: 'any', text: s.slice(i, end) }
  } else if (m?.[0] && tokenRead) {
    end = tokenRead.end
    action = tokenAction(m, s.slice(i, end), characterKey, say)
  } else return undefined
  // its settings, "?" and "!", in any order ("hE?[stacks=1]", "E[recast]!", "Q[movement=4]?")
  let optional = false
  let reset = false
  let marks = 0
  let waits = ''
  const settings: { key: string; value: string | undefined; text: string }[] =
    []
  for (;;) {
    const c = s[end]
    if (end >= to) break
    if (c === '?') {
      optional = true
      marks++
      const until = patienceEnd(s, end + 1, to)
      waits = s.slice(end + 1, until)
      end = until - 1
    } else if (c === '!') {
      reset = true
      marks++
    } else if (c === '[' && close[end] > end && close[end] < to) {
      const text = s.slice(end, close[end] + 1)
      const setting = SETTING.exec(text.slice(1, -1))
      if (!setting) break
      settings.push({ key: setting[1].toLowerCase(), value: setting[2], text })
      end = close[end]
    } else break
    end++
  }
  const text = s.slice(i, end)
  if (!action) return { end, problems }
  action.text = text
  const kind = action.kind
  const seen = new Set<string>()
  for (const { key, text: setting } of settings) {
    // ("[cancel]" and "[early_cancel]" are one setting)
    const one = key === 'early_cancel' ? 'cancel' : key
    if (seen.has(one)) say(`"${text}": ${setting} again (the last one is used)`)
    seen.add(one)
  }
  const decides = kind === 'skill' || kind === 'burst' || kind === 'dash'
  const resets = reset && kind === 'skill'
  if (marks > 1)
    say(
      `"${text}": one "?" or "!" (played ${resets ? 'as "!"' : decides && optional ? 'as "?"' : 'without them'})`
    )
  else if (optional && !decides)
    say(
      `"${text}": only a Skill, Burst or dash is left out when not ready (played without "?")`
    )
  else if (reset && !resets)
    say(
      `"${text}": "!" is a Skill's, one a Sacrificial weapon resets (played without it)`
    )
  if (optional && decides) {
    action.optional = true
    const patience = resets ? 0 : patienceOf(waits, text, say)
    if (patience) action.patience = patience
  }
  if (resets) {
    action.optional = true
    action.assumeReset = true
  }
  for (const { key, value, text: setting } of settings)
    applySetting(action, key, value, setting, text, characterKey, say)
  if (action.ground && action.weakspot) {
    delete action.weakspot
    say(
      `"${text}": a shot at the ground hits no weak point (played without weakspot)`
    )
  }
  return { end, action, problems }
}

/** The plain action a token reads ("E", "N3-4", "C3F"; undefined: skipped, with why) */
function tokenAction(
  m: RegExpExecArray,
  raw: string,
  characterKey: CharacterKey | undefined,
  say: (message: string, skipped?: boolean) => void
): RotationAction | undefined {
  if (m[1]) {
    // seconds, or frames with an "f" (W1.5 = W90f); a walk ("WK") is 1 frame unless given
    const walk = /^k/i.test(m[2])
    const length = m[2].replace(/^k\s*/i, '')
    let count = walk && !length ? 1 / 60 : seconds(length)
    // ("W." or "W1..5" while typing: no length, not a wait; it never reaches the simulation)
    if (!Number.isSafeInteger(Math.round(count * 60)) || count < 0) {
      say(
        `"${raw}" is not a wait: write its length, as W1.5 or W90f (skipped)`,
        true
      )
      return undefined
    }
    if (count > LONGEST_WAIT) {
      say(`"${raw}": at most ${LONGEST_WAIT} s (played as W${LONGEST_WAIT})`)
      count = LONGEST_WAIT
    }
    return { kind: 'wait', count, ...(walk && { walk: true }), text: raw }
  }
  if (m[4])
    return { kind: 'skill', hold: m[3]?.toLowerCase() === 'h', text: raw }
  if (m[5]) return { kind: 'burst', text: raw }
  if (m[6]) {
    // "N3-4": the string carrying on from its 3rd hit to its 4th
    const [first, last] = m[7].split(/[-–]n?/i).map(Number)
    if (first < 1 || last < 1)
      say(`"${raw}": write how many hits, as N3 (skipped)`, true)
    else if (Math.max(first, last ?? first) > MOST_NORMALS)
      say(
        `"${raw}": at most N${MOST_NORMALS} in one, write a longer run as N10 N10 (skipped)`,
        true
      )
    else if (last === undefined)
      return { kind: 'normal', count: first, text: raw }
    else if (last >= first)
      return { kind: 'normal', count: last - first + 1, from: first, text: raw }
    else
      say(
        `"${raw}": a string runs forward, as N3-4 (hits 3 to 4) (skipped)`,
        true
      )
    return undefined
  }
  if (m[8] && (m[9] !== undefined || m[10])) {
    // (KQM's held Charged Attack: "C3F" spins 3 times, then its finisher)
    const spins = m[9] !== undefined ? Number(m[9]) : 1
    const most = characterKey && CHARGE_SPINS[characterKey]
    if (!most)
      say(
        `"${raw}": spins and a finisher are Mavuika's Flamestrider Charged Attack only (played as a Charged Attack)`
      )
    else if (spins < 1 || spins > most)
      say(`"${raw}": 1 to ${most} spins (played as a Charged Attack)`)
    else
      return {
        kind: 'charged',
        spins,
        ...(m[10] && { final: true }),
        text: raw,
      }
    return { kind: 'charged', text: raw }
  }
  if (m[8]) return { kind: 'charged', text: raw }
  if (m[12])
    return {
      kind: 'plunge',
      ...(m[11] && { height: m[11].toLowerCase() === 'h' ? 'high' : 'low' }),
      text: raw,
    }
  if (m[13]) return { kind: 'dash', text: raw }
  return { kind: 'jump', text: raw }
}

/** The longest walk back written for Suanni Man Chai, in frames: longer than Wushou Stance's 12 s */
const MOST_MAN_CHAI_DELAY = 720

/** The furthest one action moves, in metres ("[movement=100]") */
const LONGEST_MOVE = 100

/** A written whole number ("2"; not "0x2" or "2e0"), undefined: none */
const whole = (value: string | undefined) =>
  value !== undefined && /^\d+$/.test(value) ? Number(value) : undefined

/** A written decimal ("1.5", ".5"; not "1e308"), undefined: none */
const decimal = (value: string | undefined) =>
  value !== undefined && /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(value)
    ? Number(value)
    : undefined

/** A flag's "=1" / "=0" (gcsim's; none: on), undefined: neither */
const flag = (value: string | undefined) =>
  value === undefined || value === '1'
    ? true
    : value === '0'
      ? false
      : undefined

/** The field each setting writes */
const SETTING_FIELD: Partial<
  Record<
    string,
    | 'movement'
    | 'stacks'
    | 'counter'
    | 'recast'
    | 'foresight'
    | 'beams'
    | 'bullets'
    | 'beacons'
    | 'cancel'
    | 'weakspot'
    | 'ground'
    | 'collision'
    | 'pickup'
    | 'short'
    | 'manChaiDelay'
    | 'every'
  >
> = {
  movement: 'movement',
  stacks: 'stacks',
  counter: 'counter',
  recast: 'recast',
  foresight: 'foresight',
  beams: 'beams',
  bullets: 'bullets',
  beacons: 'beacons',
  cancel: 'cancel',
  early_cancel: 'cancel',
  weakspot: 'weakspot',
  ground: 'ground',
  collision: 'collision',
  pickup: 'pickup',
  pickup_droplets: 'pickup',
  short: 'short',
  man_chai_delay: 'manChaiDelay',
  every: 'every',
}

/** One "[setting]" after an action, checked against the action and its member's kit */
function applySetting(
  action: RotationAction,
  key: string,
  value: string | undefined,
  setting: string,
  text: string,
  characterKey: CharacterKey | undefined,
  say: (message: string) => void
) {
  const kind = action.kind
  const plainCharge =
    kind === 'charged' && action.spins === undefined && !action.final
  const ignored = () =>
    say(`"${text}": ${setting} is not one of its settings (played without it)`)
  // (a setting written again replaces the one before: "CA[cancel=1][cancel=0]" is not cancelled)
  const field = SETTING_FIELD[key]
  if (field) delete action[field]
  switch (key) {
    case 'every': {
      const n = whole(value)
      if (n !== undefined && n >= 1 && n <= MAX_LOOPS) {
        if (n > 1) action.every = n
      } else
        say(
          `"${text}": every 2nd to ${MAX_LOOPS}th rotation, as [every=2] (played in every rotation)`
        )
      return
    }
    case 'movement': {
      if (kind === 'swap') return ignored()
      if (kind === 'wait' && !action.walk) {
        say(
          `"${text}": a wait doesn't move, a walk does (WK) (played without it)`
        )
        return
      }
      const n = decimal(value)
      if (n === undefined)
        say(
          `"${text}": write the metres it moves, as [movement=6] (played without it)`
        )
      else if (n > LONGEST_MOVE) {
        say(
          `"${text}": at most ${LONGEST_MOVE} metres (played as [movement=${LONGEST_MOVE}])`
        )
        action.movement = LONGEST_MOVE
      } else action.movement = n
      return
    }
    case 'stacks': {
      if (kind !== 'skill') return ignored()
      const n = whole(value)
      const most = characterKey && SKILL_STACKS[characterKey]
      if (!most)
        say(
          `"${text}": only Beidou's held Skill has stacks (played without them)`
        )
      else if (!action.hold)
        say(
          `"${text}": stacks come from holding, write h${withoutMarks(text).replace(/^[ht]?/i, '')} (played as a tap)`
        )
      else if (n === undefined || n < 1 || n > most)
        say(`"${text}": 1 to ${most} stacks (played as hE, ${most} stacks)`)
      else action.stacks = n
      return
    }
    case 'counter': {
      if (kind !== 'skill') return ignored()
      const n = whole(value)
      const most = characterKey && SKILL_STACKS[characterKey]
      if (!most)
        say(`"${text}": only Beidou's Skill parries (played without it)`)
      else if (action.hold)
        say(
          `"${text}": a parry is a tap, write E[counter=${value}] (played as a full hold)`
        )
      else if (n === undefined || n > most)
        say(`"${text}": 0 to ${most} hits (played as a tap without any)`)
      else if (n) action.counter = n
      return
    }
    case 'recast': {
      const on = flag(value)
      if (kind !== 'skill' || on === undefined) return ignored()
      if (!on) return
      if (characterKey && SKILL_RECAST[characterKey]) action.recast = true
      else say(`"${text}": only Fischl's Skill recalls a summon (played as E)`)
      return
    }
    case 'foresight': {
      if (kind !== 'skill') return ignored()
      if (!characterKey || !SKILL_FORESIGHT[characterKey]) {
        say(
          `"${text}": only a Skill with an order of buffs takes [foresight] (played without it)`
        )
        return
      }
      const order = foresightOrder(value)
      if (order) action.foresight = order
      else
        say(
          `"${text}": write the buffs in order from dmg, crit and er, as [foresight=crit,er], or [foresight=average] (played without it)`
        )
      return
    }
    case 'beams':
    case 'bullets': {
      if (!plainCharge) return ignored()
      const bullets = key === 'bullets'
      const count = whole(value)
      // (the most at any constellation: the kit warns about beams its constellation can't fire)
      const most = !characterKey
        ? undefined
        : bullets
          ? CHARGE_BULLETS[characterKey]
          : CHARGE_BEAMS[characterKey]?.(6)
      if (!most)
        say(
          `"${text}": only ${bullets ? "Chasca's" : "Sandrone's"} Charged Attack has ${key} (played as a plain Charged Attack)`
        )
      else if (count === undefined || count < 1 || count > most)
        say(`"${text}": 1 to ${most} ${key} (played as a plain Charged Attack)`)
      else if (bullets) action.bullets = count
      else action.beams = count
      return
    }
    case 'beacons': {
      if (!plainCharge) return ignored()
      const n = whole(value)
      const most = characterKey && CHARGE_BEACONS[characterKey]?.(6)
      if (!most)
        say(
          `"${text}": only Mitya's Charged Attack spends Beacons (played as a plain Charged Attack)`
        )
      else if (n === undefined || n < 1 || n > most)
        say(
          `"${text}": 1 to ${most} Beacons (played as a plain Charged Attack)`
        )
      else action.beacons = n
      return
    }
    case 'cancel':
    case 'early_cancel': {
      const on = flag(value)
      if (!plainCharge || on === undefined) return ignored()
      if (!on) return
      if (characterKey && CHARGE_CANCEL[characterKey]) action.cancel = true
      else
        say(
          `"${text}": only Arlecchino's Charged Attack is cancelled early (played as a plain Charged Attack)`
        )
      return
    }
    case 'weakspot': {
      const on = flag(value)
      if (!plainCharge || on === undefined) return ignored()
      if (on) action.weakspot = true
      return
    }
    case 'ground': {
      const on = flag(value)
      if (!plainCharge || on === undefined) return ignored()
      if (!on) return
      if (characterKey && CHARGE_GROUND[characterKey]) action.ground = true
      else
        say(
          `"${text}": only Ganyu's Frostflake Arrow is shot at the ground (played as a plain Charged Attack)`
        )
      return
    }
    case 'pickup':
    case 'pickup_droplets': {
      if (kind !== 'dash') return ignored()
      const most = characterKey && DASH_PICKUP[characterKey]
      const count = whole(value)
      if (!most)
        say(
          `"${text}": only Hydro Traveler's dash picks up Sourcewater Droplets (played as D)`
        )
      else if (count === undefined || count > most)
        say(`"${text}": 0 to ${most} Droplets (played as D, none picked up)`)
      else if (count) action.pickup = count
      return
    }
    case 'collision': {
      if (kind !== 'plunge') return ignored()
      const n = value === undefined ? 1 : decimal(value)
      if (n === undefined)
        say(
          `"${text}": write the share of plunges that hit on the way down, 0 to 1, as [collision=0.5] (played without it)`
        )
      else if (n < 0 || n > 1) {
        const share = Math.min(1, Math.max(0, n))
        say(
          `"${text}": the share of plunges that hit on the way down is 0 to 1 (played as ${share})`
        )
        if (share) action.collision = share
      } else if (n) action.collision = n
      return
    }
    case 'man_chai_delay': {
      if (kind !== 'burst' && kind !== 'plunge') return ignored()
      if (characterKey !== 'Gaming') {
        say(
          `"${text}": only Gaming's Burst and E-plunge send Suanni Man Chai (played without it)`
        )
        return
      }
      const n = whole(value)
      if (!n || n > MOST_MAN_CHAI_DELAY)
        say(
          `"${text}": write the frames Man Chai takes to come back, 1 to ${MOST_MAN_CHAI_DELAY}, as [man_chai_delay=40] (played without it)`
        )
      else action.manChaiDelay = n
      return
    }
    case 'pyro':
    case 'hydro':
    case 'electro':
    case 'cryo': {
      if (!action.shard || value !== undefined) return ignored()
      action.shard = key
      return
    }
    case 'short': {
      const on = flag(value)
      if ((kind !== 'plunge' && kind !== 'skill') || on === undefined)
        return ignored()
      if (!on) return
      if (kind === 'skill') {
        if (characterKey && SHORT_HOLD[characterKey] && action.hold)
          action.short = true
        else
          say(
            `"${text}": only Kirara's held Skill has a short hold, written hE[short] (played as written)`
          )
        return
      }
      if (
        characterKey &&
        SHORT_PLUNGE[characterKey] &&
        action.height !== 'high'
      )
        action.short = true
      else
        say(
          `"${text}": only Alhaitham's low plunge after his held Skill is short (played as written)`
        )
      return
    }
    default:
      ignored()
  }
}
