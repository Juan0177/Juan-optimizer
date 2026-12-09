import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { RotationAction } from './parse'

/** Members whose Charged Attack takes a number of beams ("CA[beams=2]"), and the most it can take */
const CHARGE_BEAMS: Partial<
  Record<CharacterKey, (constellation: number) => number>
> = { Sandrone: (constellation) => (constellation >= 1 ? 6 : 3) }

/** Members whose Charged Attack loads a number of bullets ("CA[bullets=4]"), and the most */
const CHARGE_BULLETS: Partial<Record<CharacterKey, number>> = { Chasca: 6 }

/** The Charged Attacks held for spins with a finisher (KQM's "C3F"), at most this many spins */
const CHARGE_SPINS: Partial<Record<CharacterKey, number>> = { Mavuika: 8 }

/** Members whose Charged Attack can be cancelled before it hits ("CA[cancel]") */
const CHARGE_CANCEL: Partial<Record<CharacterKey, true>> = { Arlecchino: true }

/** Members whose held Skill is held for a number of stacks ("hE[stacks=1]"), and the most */
const SKILL_STACKS: Partial<Record<CharacterKey, number>> = { Beidou: 2 }

/** Members whose Skill can recall their summon while it is out ("E[recast]") */
const SKILL_RECAST: Partial<Record<CharacterKey, true>> = { Fischl: true }

/** The most Normal Attacks one "N" plays (past its member's string, the string starts again) */
const MOST_NORMALS = 20

/** "[movement=6]" after an action (gcsim's movement param), with a Skill's or Burst's "?" after it */
const MOVEMENT_WORD = /\[\s*movement\s*=\s*([^\]]*?)\s*\](\?)?/iy

/**
 * The ways a member's kit lets its actions be written beyond the plain ones, for a rotation
 * search to try: Charged Attacks with beams (Sandrone) or bullets (Chasca), Flamestrider spins and
 * finisher (Mavuika), a cancelled Charged Attack (Arlecchino, then a dash), a held Skill's stacks
 * (Beidou). Not Fischl's E[recast]: written by the player, not tried by a search. Sandrone's beams go up to what her constellation allows (3, 6 from C1); what else
 * the member's constellations do not allow, the simulation warns about.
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
  const spins = CHARGE_SPINS[characterKey]
  counted(spins, (n) => `C${n}`)
  counted(spins, (n) => `C${n}F`)
  if (spins) out.push('CF')
  if (CHARGE_CANCEL[characterKey]) out.push('CA[cancel] D')
  counted(SKILL_STACKS[characterKey], (n) => `hE[stacks=${n}]`)
  return out
}

/** The most times one group is repeated ("4[N5CD]", "4N5CD") */
const MAX_REPEAT = 20

/**
 * A group written once with how many times, as players write it: "4[N5 CD]" (KQM's notation) or
 * "4N5CD" (the number glued to a word) is the group that many times. The number starts a word, so
 * Sandrone's "CA[beams=2]" stays as it is.
 */
export function expandRepeats(
  text: string,
  warnings: string[] = [],
  who = ''
): string {
  const repeat = (
    match: string,
    before: string,
    times: string,
    group: string
  ) => {
    const n = Number(times)
    if (n >= 1 && n <= MAX_REPEAT)
      return before + Array(n).fill(group.trim()).join(' ')
    warnings.push(
      `${who}: "${match.trim()}": 1 to ${MAX_REPEAT} times (played once)`
    )
    return before + group.trim()
  }
  // ("12[J HP[collision]]": a group's own brackets are matched, not the first "]")
  const bracketed = (s: string): string => {
    const open = /(^|\s)(\d+)\s*\[/g
    let out = ''
    let at = 0
    for (let m = open.exec(s); m; m = open.exec(s)) {
      let depth = 1
      let end = open.lastIndex
      for (; end < s.length && depth; end++)
        if (s[end] === '[') depth++
        else if (s[end] === ']') depth--
      if (depth) break
      const group = s.slice(open.lastIndex, end - 1)
      const whole = s.slice(m.index, end)
      out +=
        s.slice(at, m.index) +
        (/^\s*(?:beams\s*=|bullets\s*=|cancel\s*$|early_cancel\s*=|collision\b|weakspot\b)/i.test(
          group
        )
          ? whole
          : repeat(whole, m[1], m[2], bracketed(group)))
      at = end
      open.lastIndex = end
    }
    return out + s.slice(at)
  }
  return bracketed(text).replace(/(^|\s)(\d+)([a-z]\S*)/gi, repeat)
}

/** A Skill or Burst with an alternative after "/" ("Q?/N3", "Q/N3", "hE/N2CA"): the alternative is played when it is not ready */
export const SKILL_BURST_ALT = /^(?:(?:[ht]?e|q)(?:\[[^\]]*\])*\??|d\?)\/./i

/**
 * A Skill-with-or-without-Burst alternative ("EQ/E", "E/EQ", "QE/E", "E/QE", "hEQ/hE"):
 * both sides play the same Skill and only the Burst is optional -> "E Q?" (or "Q? E").
 */
export function optionalBurstAlt(word: string): string | undefined {
  const m =
    /^(?:([ht]?e)q\??\/\1|([ht]?e)\/\2q\??|q\??([ht]?e)\/\3|([ht]?e)\/q\??\4)$/i.exec(
      word
    )
  if (!m) return undefined
  if (m[1]) return `${m[1]} Q?`
  if (m[2]) return `${m[2]} Q?`
  if (m[3]) return `Q? ${m[3]}`
  if (m[4]) return `Q? ${m[4]}`
  return undefined
}

/** The index of the first `sep` outside brackets and parentheses (-1: none) */
function topLevelIndex(text: string, sep: string) {
  let depth = 0
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === '[' || c === '(') depth++
    else if (c === ']' || c === ')') depth--
    else if (c === sep && depth === 0) return i
  }
  return -1
}

/**
 * A ternary group, "[Q? EEE : N3 N3 N3]" or "[Q? EEE]": the group "[Q EEE]?/[N3 N3 N3]" it
 * stands for (undefined: not one, its first word is not a Skill or Burst with "?")
 */
function ternaryGroup(inner: string) {
  const colon = topLevelIndex(inner, ':')
  const then = colon < 0 ? inner : inner.slice(0, colon)
  const m = /^\s*([^\s[\]()/?]+)\?(?=\s|$)/.exec(then)
  if (!m || !/^[ht]?e$|^q$/i.test(m[1])) return undefined
  const alt = colon < 0 ? undefined : inner.slice(colon + 1).trim()
  return {
    inner: `${m[1]}${then.slice(m[0].length)}`.trim(),
    alt: alt || undefined,
  }
}

/** The index of the "]" closing the "[" at `open` (-1: none) */
function closingBracket(text: string, open: number) {
  let depth = 0
  for (let i = open; i < text.length; i++) {
    if (text[i] === '[') depth++
    else if (text[i] === ']' && --depth === 0) return i
  }
  return -1
}

/**
 * A group in a step's text, "[Q EEE]?/[N3 N3 N3]" or "[Q EEE]?" (not a repeat, "3[N3 CA]", nor a
 * parameter, "[movement=6]"): where it is, what is in it and its alternative
 */
function findGroup(text: string) {
  for (let i = text.indexOf('['); i >= 0; i = text.indexOf('[', i + 1)) {
    const before = text.slice(0, i)
    if (i > 0 && !/\s$/.test(before)) continue
    if (/(^|\s)\d+\s*$/.test(before)) continue
    const close = closingBracket(text, i)
    if (close < 0) return undefined
    const inner = text.slice(i + 1, close)
    if (/^\s*[a-z_]+\s*=/i.test(inner)) continue
    let end = close + 1
    const optional = text[end] === '?'
    if (optional) end++
    let alt: string | undefined
    if (text[end] === '/') {
      if (text[end + 1] === '[') {
        const altClose = closingBracket(text, end + 1)
        if (altClose < 0) return undefined
        alt = text.slice(end + 2, altClose)
        end = altClose + 1
      } else {
        const space = text.slice(end + 1).search(/\s/)
        const stop = space < 0 ? text.length : end + 1 + space
        alt = text.slice(end + 1, stop)
        end = stop
      }
    }
    if (!optional && alt === undefined) {
      // (a ternary, "[Q? EEE : N3]", is one; another bare "[…]" is not)
      const ternary = ternaryGroup(inner)
      if (ternary)
        return { start: i, end, ...ternary, written: text.slice(i, end) }
      continue
    }
    return { start: i, end, inner, alt, written: undefined }
  }
  return undefined
}

let groupIds = 0

/** A step's text with a group in it: the actions before, the group's, the actions after */
function parseGroup(
  text: string,
  group: NonNullable<ReturnType<typeof findGroup>>,
  warnings: string[],
  who: string,
  characterKey?: CharacterKey
): RotationAction[] {
  const parse = (part: string) =>
    parseActions(part, warnings, who, characterKey)
  const before = parse(text.slice(0, group.start))
  const after = parse(text.slice(group.end))
  const [lead, ...rest] = parse(group.inner)
  const written =
    group.written ??
    `[${group.inner.trim()}]?${group.alt === undefined ? '' : `/${group.alt.includes(' ') ? `[${group.alt.trim()}]` : group.alt}`}`
  if (!lead || (lead.kind !== 'burst' && lead.kind !== 'skill')) {
    warnings.push(
      `${who}: "${written}": a group starts with the Skill or Burst it waits for, as "[Q E E E]?" (played as written)`
    )
    return [...before, ...(lead ? [lead] : []), ...rest, ...after]
  }
  const id = ++groupIds
  const otherwise = group.alt === undefined ? undefined : parse(group.alt)
  return [
    ...before,
    {
      ...lead,
      optional: true,
      group: id,
      text: written,
      leadText: lead.text,
      ...(otherwise?.length ? { otherwise } : {}),
    },
    ...rest.map((a) => ({ ...a, inGroup: id })),
    ...after,
  ]
}

// A repeat count starts at a word boundary so "N2 (note)" keeps its Normal Attack count.
export const PARENTHESES = /(?:(?<!\S)(\d+)\s*(?:[x×]\s*)?)?\(([^)]*)\)/gi

export function parentheticalAction(
  count: string | undefined,
  inner: string,
  characterKey?: CharacterKey
) {
  if (inner.includes('(')) return undefined
  const actions = inner.trim().replace(/\s*\/\s*/g, '/')
  if (!count && !SKILL_BURST_ALT.test(actions) && !optionalBurstAlt(actions))
    return undefined
  const problems: string[] = []
  if (
    !parseActions(actions, problems, '', characterKey).length ||
    problems.length
  )
    return undefined
  return count ? `${count}[${actions}]` : actions
}

export function normalizeParentheses(
  text: string,
  characterKey?: CharacterKey
) {
  return text.includes('(')
    ? text.replace(PARENTHESES, (_, count, inner) => {
        const action = parentheticalAction(count, inner, characterKey)
        return action ? ` ${action} ` : ` ${count ?? ''} `
      })
    : text
}

/** One step's actions: "EQ", "E N1 E N4", "tE CA", "N1E", "W1.5" (seconds), "W90f" (frames) */
export function parseActions(
  text: string,
  warnings: string[],
  who: string,
  characterKey?: CharacterKey
): RotationAction[] {
  text = normalizeParentheses(text, characterKey)
  // a group played only when its first action is ready ("[Q EEE]?/[N3 N3 N3]")
  const group = findGroup(text)
  if (group) return parseGroup(text, group, warnings, who, characterKey)
  const actions: RotationAction[] = []
  // alternatives: the first one, unless it is a Skill's or Burst's ("Q?/N3" or "Q/N3": N3 when Q
  // is not ready; "EQ/E" or "E/EQ": E with an optional Q)
  const cleaned = text
    .split(/\s+/)
    .map((word) => {
      const burstAlt = optionalBurstAlt(word)
      if (burstAlt) return burstAlt
      return SKILL_BURST_ALT.test(word) ? word : word.split('/')[0]
    })
    .join(' ')
  const rangeWord = /\s*out(?![a-z])([^\s]*)/iy
  const token =
    /\s*(?:(w)\s*((?:k\s*)?[\d.]+f?|k)|(h|t)?(e)([?!])?|(q)(\?)?|(n)\s*(\d+(?:-\d+)?)|(ca|c)(\d+)?(f)?(?:\[\s*(?:((?:beams|bullets)\s*=\s*\d+)|(cancel|early_cancel\s*=\s*1)|(weakspot(?:\s*=\s*1)?))\s*\])?|([hl])?(p)(\[\s*collision(?:\s*=\s*([\d.]+))?\s*\])?|(d)(\?)?|(j))/iy
  let i = 0
  const s = expandRepeats(cleaned, warnings, who).trim()
  while (i < s.length) {
    // "entry" / "swap": swap in for the member's swap-in effects only (Danica's Entry Skill)
    const swapWord = /\s*(entry|swap)(?![a-z])/iy
    swapWord.lastIndex = i
    const sw = swapWord.exec(s)
    if (sw) {
      actions.push({ kind: 'swap', text: sw[1] })
      i = swapWord.lastIndex
      continue
    }
    rangeWord.lastIndex = i
    const range = rangeWord.exec(s)
    if (range) {
      i = rangeWord.lastIndex
      const text = range[0].trim()
      const length = /^(\d+(?:\.\d+)?|\.\d+)(f)?$/i.exec(range[1])
      const count = length ? Number(length[1]) / (length[2] ? 60 : 1) : 0
      const frames = Math.round(count * 60)
      if (characterKey !== 'YumemizukiMizuki')
        warnings.push(
          `${who}: "${text}" is only used in Mizuki's rotation (skipped)`
        )
      else if (!Number.isSafeInteger(frames) || frames < 1)
        warnings.push(
          `${who}: "${text}" needs a duration, such as OUT0.8 or OUT48f (skipped)`
        )
      else actions.push({ kind: 'wait', count, outOfRange: true, text })
      continue
    }
    token.lastIndex = i
    const m = token.exec(s)
    if (!m || m[0].length === 0) {
      // skip one unknown character (e.g. a stray "+"), say so once per step
      const bad = s.slice(i).trim().split(/\s+/)[0]
      if (bad) warnings.push(`${who}: "${bad}" is not an action (skipped)`)
      const next = s.indexOf(' ', i + 1)
      i = next < 0 ? s.length : next
      continue
    }
    i = token.lastIndex
    const raw = m[0].trim()
    const pushed = actions.length
    /** "[movement=6]" at `i`, as written and in metres (undefined: not written or unreadable) */
    const takeMovement = (written: string, question: boolean) => {
      MOVEMENT_WORD.lastIndex = i
      const mv = MOVEMENT_WORD.exec(s)
      if (!mv) return undefined
      // (a "?" after it only makes a Skill or Burst optional)
      const optional = !!mv[2] && question
      i = MOVEMENT_WORD.lastIndex - (mv[2] && !question ? 1 : 0)
      const text = mv[0].replace(/\?$/, '')
      const n = Number(mv[1])
      if (mv[1] === '' || !Number.isFinite(n) || n < 0) {
        warnings.push(
          `${who}: "${written}${text}": write the metres it moves, as [movement=6] (played without it)`
        )
        return { text: '', optional }
      }
      return { movement: n, text, optional }
    }
    /** What follows "/" up to the next space, as actions (undefined: none) */
    const takeAlternative = () => {
      const end = s.indexOf(' ', i)
      const alt = s.slice(i + 1, end < 0 ? s.length : end)
      i = end < 0 ? s.length : end
      const otherwise = parseActions(alt, warnings, who, characterKey)
      if (otherwise.length) return otherwise
      warnings.push(`${who}: "${raw}/${alt}": no action after "/" (skipped)`)
      return undefined
    }
    if (m[1]) {
      // seconds, or frames with an "f" (W1.5 = W90f); a walk ("WK") is 1 frame unless given
      const walk = /^k/i.test(m[2])
      const length = m[2].replace(/^k\s*/i, '')
      const count =
        walk && !length
          ? 1 / 60
          : /f$/i.test(length)
            ? Number(length.slice(0, -1)) / 60
            : Number(length)
      // ("W." or "W1..5" while typing: no length, not a wait; it never reaches the simulation)
      if (Number.isFinite(count) && count >= 0)
        actions.push({
          kind: 'wait',
          count,
          ...(walk && { walk: true }),
          text: raw,
        })
      else
        warnings.push(
          `${who}: "${raw}" is not a wait: write its length, as W1.5 or W90f (skipped)`
        )
    } else if (m[4] || m[6]) {
      // a hold's stacks ("hE[stacks=1]", "hE[stacks=1]?")
      const stacksWord = /\[\s*stacks\s*=\s*(\d+)\s*\](\?)?/iy
      stacksWord.lastIndex = i
      let st = m[4] && !m[5] ? stacksWord.exec(s) : null
      if (st) i = stacksWord.lastIndex
      // Fischl's recall of Oz ("E[recast]", gcsim's "E[recast=1]"), read as the stacks are
      // (its groups as the stacks' are: none, then the "?")
      const recastWord = /\[\s*recast(?:\s*=\s*1)?\s*\]()(\?)?/iy
      recastWord.lastIndex = i
      const rc = m[4] && !m[5] && !st ? recastWord.exec(s) : null
      if (rc) {
        i = recastWord.lastIndex
        st = rc
      }
      const stacksText = st ? st[0].trim() : ''
      const mv = takeMovement(
        `${raw}${stacksText}`,
        !(m[4] ? m[5] || st?.[2] : m[7])
      )
      const movement = mv?.movement
      const written = `${raw}${st ? stacksText.replace(/\?$/, '') : ''}${mv?.text ?? ''}${
        (st?.[2] || mv?.optional) && !/\?$/.test(raw) ? '?' : ''
      }`
      const hold = !!m[4] && m[3]?.toLowerCase() === 'h'
      let stacks: number | undefined
      let recast = false
      if (rc) {
        if (characterKey && SKILL_RECAST[characterKey]) recast = true
        else
          warnings.push(
            `${who}: "${written}": only Fischl's Skill recalls a summon (played as E)`
          )
      } else if (st) {
        const n = Number(st[1])
        const most = characterKey && SKILL_STACKS[characterKey]
        if (!most)
          warnings.push(
            `${who}: "${written}": only Beidou's held Skill has stacks (played without them)`
          )
        else if (!hold)
          warnings.push(
            `${who}: "${written}": stacks come from holding, write hE${st[0].replace(/\?$/, '')} (played as a tap)`
          )
        else if (n < 1 || n > most)
          warnings.push(
            `${who}: "${written}": 1 to ${most} stacks (played as hE, ${most} stacks)`
          )
        else stacks = n
      }
      // its alternative: what follows "/" up to the next space ("Q?/N3", "E?/N2CA"; without the "?"
      // too, "Q/N3": an alternative makes it optional)
      const hasAlt = s[i] === '/'
      const optional =
        !!(m[4] ? m[5] || st?.[2] : m[7]) || !!mv?.optional || hasAlt
      const otherwise = hasAlt ? takeAlternative() : undefined
      actions.push({
        ...(m[4]
          ? {
              kind: 'skill' as const,
              hold,
              ...(stacks !== undefined && { stacks }),
              ...(recast && { recast: true }),
            }
          : { kind: 'burst' as const }),
        ...(movement !== undefined && { movement }),
        text: otherwise
          ? `${written}/${otherwise.map((a) => a.text).join(' ')}`
          : written,
        ...(optional && { optional: true }),
        ...(m[5] === '!' && { assumeReset: true as const }),
        ...(otherwise && { otherwise }),
      })
    } else if (m[8]) {
      // "N3-4": the string carrying on from its 3rd hit to its 4th
      const [first, last] = m[9].split('-').map(Number)
      if (first < 1 || last < 1)
        warnings.push(`${who}: "${raw}": write how many hits, as N3 (skipped)`)
      else if (Math.max(first, last ?? first) > MOST_NORMALS)
        warnings.push(
          `${who}: "${raw}": at most N${MOST_NORMALS} in one, write a longer run as N10 N10 (skipped)`
        )
      else if (last === undefined)
        actions.push({ kind: 'normal', count: first, text: raw })
      else if (last >= first)
        actions.push({
          kind: 'normal',
          count: last - first + 1,
          from: first,
          text: raw,
        })
      else
        warnings.push(
          `${who}: "${raw}": a string runs forward, as N3-4 (hits 3 to 4) (skipped)`
        )
    } else if (m[10] && (m[11] !== undefined || m[12])) {
      // (KQM's held Charged Attack: "C3F" spins 3 times, then its finisher)
      const spins = m[11] !== undefined ? Number(m[11]) : 1
      const most = characterKey && CHARGE_SPINS[characterKey]
      if (!most) {
        warnings.push(
          `${who}: "${raw}": spins and a finisher are Mavuika's Flamestrider Charged Attack only (played as a Charged Attack)`
        )
        actions.push({ kind: 'charged', text: raw })
      } else if (spins < 1 || spins > most) {
        warnings.push(
          `${who}: "${raw}": 1 to ${most} spins (played as a Charged Attack)`
        )
        actions.push({ kind: 'charged', text: raw })
      } else
        actions.push({
          kind: 'charged',
          spins,
          ...(m[12] && { final: true }),
          text: raw,
        })
    } else if (m[10] && m[15])
      actions.push({ kind: 'charged', weakspot: true, text: raw })
    else if (m[10] && m[14]) {
      if (characterKey && CHARGE_CANCEL[characterKey])
        actions.push({ kind: 'charged', cancel: true, text: raw })
      else {
        warnings.push(
          `${who}: "${raw}": only Arlecchino's Charged Attack is cancelled early (played as a plain Charged Attack)`
        )
        actions.push({ kind: 'charged', text: raw })
      }
    } else if (m[10]) {
      const [, option, n] = /^(\w+)\s*=\s*(\d+)$/.exec(m[13] ?? '') ?? []
      const bullets = option?.toLowerCase() === 'bullets'
      const count = n !== undefined ? Number(n) : undefined
      // (the most at any constellation: the kit warns about beams its constellation can't fire)
      const most = !characterKey
        ? undefined
        : bullets
          ? CHARGE_BULLETS[characterKey]
          : CHARGE_BEAMS[characterKey]?.(6)
      const what = bullets ? 'bullets' : 'beams'
      if (count === undefined) actions.push({ kind: 'charged', text: raw })
      else if (!most) {
        warnings.push(
          `${who}: "${raw}": only ${bullets ? "Chasca's" : "Sandrone's"} Charged Attack has ${what} (played as a plain Charged Attack)`
        )
        actions.push({ kind: 'charged', text: raw })
      } else if (count < 1 || count > most) {
        warnings.push(
          `${who}: "${raw}": 1 to ${most} ${what} (played as a plain Charged Attack)`
        )
        actions.push({ kind: 'charged', text: raw })
      } else
        actions.push({
          kind: 'charged',
          ...(bullets ? { bullets: count } : { beams: count }),
          text: raw,
        })
    } else if (m[17]) {
      const collision = m[18]
        ? Math.min(1, Math.max(0, m[19] !== undefined ? Number(m[19]) : 1))
        : undefined
      actions.push({
        kind: 'plunge',
        ...(m[16] && {
          height: m[16].toLowerCase() === 'h' ? 'high' : 'low',
        }),
        ...(collision ? { collision } : {}),
        text: raw,
      })
    } else if (m[20]) {
      // "D?": only when the kit allows it (Wanderer: Descent up), "D?/CA": else a Charged Attack
      const otherwise = m[21] && s[i] === '/' ? takeAlternative() : undefined
      actions.push({
        kind: 'dash',
        text: otherwise
          ? `${raw}/${otherwise.map((a) => a.text).join(' ')}`
          : raw,
        ...(m[21] && { optional: true }),
        ...(otherwise && { otherwise }),
      })
    } else if (m[22]) actions.push({ kind: 'jump', text: raw })
    // any other action's movement ("N3[movement=4]", "D[movement=8]"); a wait other than a walk
    // has none
    const last =
      actions.length > pushed ? actions[actions.length - 1] : undefined
    if (last && last.movement === undefined && !m[4] && !m[6]) {
      const mv = takeMovement(last.text ?? raw, false)
      if (mv && last.kind === 'wait' && !last.walk)
        warnings.push(
          `${who}: "${raw}${mv.text}": a wait doesn't move, a walk does (WK) (played without it)`
        )
      else if (mv) {
        if (mv.movement !== undefined) last.movement = mv.movement
        last.text = `${last.text ?? raw}${mv.text}`
      }
    }
  }
  return actions
}
