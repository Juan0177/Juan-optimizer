import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { GcsimExpr } from './gcsimScript'
import {
  blockBars,
  blockHeaderEnd,
  blockInside,
  MAX_BLOCK_DEPTH,
  type ReadStep,
  readBlock,
} from './rotationBlocks'
import { memberHead, nameStarts } from './rotationMembers'
import { closings, shownText, stepSyntax } from './rotationSyntax'
import type { TokenProblem } from './rotationTokens'

/**
 * A rotation written the way players write them:
 *   "bina EQ -> illuga EQ -> linnea E -> Zibai E N1 E N4 E N4 Q E N2 E -> bina"
 * Steps are separated by `->` (also `→`, `>`, `,`, `;`, `，`, `；` or a new line); each starts with who acts
 * (a member's name, a nickname, or the start of either) and lists that member's actions, with or
 * without spaces between them:
 *   E / tE  Elemental Skill, tapped          hE   Elemental Skill, held
 *   Q       Elemental Burst                  N1–N6  a Normal Attack string of that many hits
 *   N3-4    the string carrying on: its 3rd to 4th hits (after an action that keeps the string)
 *   CA / C  Charged Attack                   P    Plunging Attack
 *   HP / LP  a high or low plunge (P: the kit's usual one); HP[collision] adds the hit on the way
 *                down (HP[collision=0.5]: on half of them, as gcsim's collision=rand()>0.5)
 *   CA[beams=2]  Sandrone's charge released after 2 condensed beams (3 by default; up to 6 from C1)
 *   CA[bullets=4]  Chasca's Shadowhunt fired after loading 4 bullets (6 by default)
 *   CA[beacons=2] D  Mitya's Gradient Detonation cut short by a dash or jump once 2 Gradient Beacons
 *                are spent (all by default); let go into anything else, his finishing strike spends
 *                one more
 *   CA[weakspot]  an aimed shot that hits a weak point (Prototype Crescent's passive)
 *   N3[movement=4]  after any action: the metres the active member moves with it, each normal attack
 *                of a string counted (gcsim's movement param; only Iansan's Scale uses it)
 *   CA[ground]  Ganyu's Frostflake Arrow shot at the ground by the opponent: the arrow misses and
 *                only its bloom hits (the arrow's Cryo leaves the aura alone)
 *   CA[cancel]  Arlecchino's Charged Attack cancelled early: she absorbs the Blood-Debt Directive
 *                and the attack never hits (gcsim's charge[early_cancel=1], also accepted)
 *   E[recast]  Fischl's Skill recalling Oz to her side while he is out, the Burst's Oz too (gcsim's
 *                skill[recast=1], also accepted); a plain E summons a new Oz once he has left
 *   E[counter=1]  Beidou's tap catches 1 hit (2: its maximum bonus; the enemy has to attack)
 *   E[foresight=crit,er]  Qingping's Subtle Foresight buffs granted in that order from this Skill
 *                on (the rest after them; DMG, CRIT Rate, ER by default), [foresight=average] a third
 *                of a stack of each per White Stone
 *   C3 / C3F / CF  Mavuika's Flamestrider Charged Attack held for 3 spins (1 by default), then
 *                its finisher waited for (F): KQM's "C3FD C3FD CF"
 *   D       dash                             J    jump
 *   D[pickup=2]  Hydro Traveler's dash picking up 2 Sourcewater Droplets (none by default; gcsim's
 *                dash[pickup_droplets=2], also accepted)
 *   4[N5 CD] / 4N5CD / 4(N5 CD)  a group written once with how many times (1 to 20)
 *   W1.5    wait 1.5 s (W90f: 90 frames; Mualani in her blessing walks on Sharky meanwhile)
 *   OUT0.8  Mizuki stays outside Dreamdrifter cloud range for 0.8 s (OUT48f: 48 frames)
 *   WK / WK11f  walk (gcsim's walk: 1 frame by default; Tartaglia's next Skill is his walking one)
 *   PU / PU[pyro]  pick up a Crystallize shard now (gcsim's pick_up_crystallize): with one in the
 *                rotation, shards are picked up only where it says (else by a dash, and Archaic
 *                Petra's wearer dashes to one before it leaves the field)
 *   Q[every=2]  only in every 2nd rotation (2 to 6), any action; in the others it is left out, or its
 *                fallback plays ("Q[every=2]/N3"); "?" as well: then only when ready too
 *   E? / Q?  only when ready (left out, not waited for, when it is not: "Sucrose N1 E? D")
 *   [Q EEE]?/[N3 N3 N3]  a group played only when its first Skill or Burst is ready, the
 *                alternative instead of all of it ("[Q EEE]?" alone: left out)
 *   [Q? EEE : N3 N3 N3]  the same group as a ternary (the "?" on its first Skill or Burst; no
 *                ": …": left out when not ready)
 *   D? / D?/CA  a dash only when the kit allows it (Wanderer: Descent up), else left out or the
 *                alternative
 *   {Xiangling Q? -> Bennett E | Bennett N1}  a block of whole steps, any members: decided as it
 *                starts (before any swap) by its first "?" Skill or Burst, wherever it is
 *                ("{Fischl N1 E? | Fischl N2 Q}"); the steps after "|" play when it is not ready
 *                (gcsim's "if .xiangling.burst.ready { … } else { … }")
 *   {if .airborne: Xiao HP | Xiao N1}  a block decided by a gcsim condition, read in the fight as it
 *                starts (fields the simulation can't read count as 0, said)
 *   {while .kinich.nightsoul.state: Kinich N1}  its steps again while the condition holds
 *   entry / swap  swap in and straight out again (a name alone mid-rotation is the same): her
 *                swap-in effects only, e.g. Danica's Entry Skill once Will to Cleanse is full
 * A trailing step with no actions ("-> bina") marks the swap back to that member: where the
 * rotation loops. "(Q/N3C)" and "(Q / N2 CA)" are a Burst with a fallback; other parenthetical
 * notes are ignored, separators in them too. "/" gives the Skill or Burst before it the word after
 * it as its fallback ("E?/N2CA"; "Q/[N2 CA]" for several words).
 */

export type RotationActionKind =
  | 'skill'
  | 'burst'
  | 'normal'
  | 'charged'
  | 'plunge'
  | 'dash'
  | 'jump'
  | 'wait'
  /** Swap in and do nothing else ("Danica" alone, or "Danica entry"): her swap-in effects only */
  | 'swap'

export interface RotationAction {
  kind: RotationActionKind
  /** Skill: tapped or held */
  hold?: boolean
  /** Skill: the stacks a hold is held for (Beidou's Polaris, "hE[stacks=1]"; the kit's most when absent) */
  stacks?: number
  /** Skill: the hits a tap parries (Beidou's Tidecaller, "E[counter=1]", gcsim's counter) */
  counter?: number
  /** Skill: Fischl's recall of the Oz out ("E[recast]"), not a new summon */
  recast?: boolean
  /** Skill: Qingping's Subtle Foresight order ("E[foresight=crit,er]": "crit,er,dmg"), or "average" */
  foresight?: string
  /** Normal: how many hits of the string (N4 = 4); wait: seconds */
  count?: number
  /**
   * Normal: the hit of the string it starts at ("N3-4": the 3rd, to the 4th), when the string
   * carries on (absent: where the string is, the 1st after anything but a Normal Attack)
   */
  from?: number
  /** Wait: a walk ("WK", gcsim's walk), not idle time */
  walk?: boolean
  /** Wait: Mizuki moves beyond Dreamdrifter cloud range for this duration (OUT0.8). */
  outOfRange?: true
  /**
   * "PU": the member on the field picks up a Crystallize shard (any, or of this element: "PU[pyro]"),
   * gcsim's pick_up_crystallize; with one in the rotation, shards are picked up only there
   */
  shard?: 'any' | 'pyro' | 'hydro' | 'electro' | 'cryo'
  /** Used only when ready ("E?", "Q?"): left out, not waited for, when it is not */
  optional?: boolean
  /**
   * An optional action waits this long for it to be ready, seconds ("Q?1", "Q?30f"), and is left out
   * at once when its cooldown is longer
   */
  patience?: number
  /** Only in every Nth rotation ("Q[every=2]") */
  every?: number
  /** Left out in this copy of the rotation, its `every` not come round (`everyNthBursts`) */
  offTurn?: true
  /** "E!": an optional Skill that a Sacrificial weapon's reset is assumed to make ready */
  assumeReset?: true
  /** An optional action's alternative ("Q?/N3", "E?/N2 CA"): played instead when it is not ready */
  otherwise?: RotationAction[]
  /**
   * The first action of a group, "[Q EEE]?/[N3 N3 N3]": the group's id. The rest of the group plays
   * only when this one does; its alternative (`otherwise`) is played instead of all of it.
   */
  group?: number
  /** The rest of a group ("E E E" in "[Q EEE]?"): played only when the group's first action is */
  inGroup?: number
  /** A group's first action as written alone ("Q" in "[Q EEE]?"): its label when the group plays */
  leadText?: string
  /**
   * The blocks it is in ("{Xiangling Q? -> Bennett E | Bennett N1}"), outermost first: played
   * only when each block took this branch ("then": its gate was ready, "else": it was not)
   */
  blocks?: RotationBlockRef[]
  /** The block whose gate it is (its id): the "?" Skill or Burst whose readiness decides it */
  blockLead?: number
  /** The metres the active member moves with it, per normal attack of a string ("N3[movement=4]") */
  movement?: number
  /** Charged: Sandrone's condensed beams before she releases it ("CA[beams=2]") */
  beams?: number
  /** Charged: Chasca's Shadowhunt bullets loaded before she fires ("CA[bullets=4]") */
  bullets?: number
  /** Charged: the Gradient Beacons Mitya spends before he stops ("CA[beacons=2]") */
  beacons?: number
  /** Charged: Mavuika's Flamestrider spins held ("C3": 3) */
  spins?: number
  /** Charged: Mavuika's Flamestrider finisher, waited for ("C3F", "CF") */
  final?: boolean
  /** Charged: Arlecchino's cancelled before it hits ("CA[cancel]"): only its directive absorption */
  cancel?: boolean
  /** Charged: an aimed shot at a weak point ("CA[weakspot]", gcsim's aim[weakspot=1]) */
  weakspot?: boolean
  /** Charged: Ganyu's Frostflake Arrow shot at the ground ("CA[ground]"): only its bloom hits */
  ground?: boolean
  /** Dash: the Sourcewater Droplets Hydro Traveler picks up ("D[pickup=2]"; none when absent) */
  pickup?: number
  /** Plunge: high or low ("HP", "LP"; a plain "P" is the kit's usual one) */
  height?: 'high' | 'low'
  /** Plunge: its collision hit on the way down, the share of plunges that get one ("HP[collision]": 1) */
  collision?: number
  /**
   * Gaming's Burst or E-plunge: the frames Suanni Man Chai takes to come back to him
   * ("Q[man_chai_delay=40]", gcsim's man_chai_delay; 100 after the Burst and 92 after a plunge when absent)
   */
  manChaiDelay?: number
  /**
   * Its short form ("[short]"): Alhaitham's low plunge after his held Skill, 20 frames short
   * (gcsim's low_plunge[short=1]); Kirara's short hold, one parcel then the kick (skill[short_hold=1])
   */
  short?: true
  /** As written (for messages) */
  text: string
  /** Charged: where it is written in `plainRotationText`, when asked for (`parseRotation`) */
  at?: number
  /**
   * A Burst every Nth rotation, in a copy without it (KQM's ER calculator): played only when it is
   * the member's short Burst (Varesa's Volcano Kablam, Flins' Thunderous Symphony)
   */
  onlyShort?: boolean
}

export interface RotationBlockRef {
  id: number
  branch: 'then' | 'else'
  /** "{if .airborne: …}": a gcsim condition decides it (not a "?" Skill or Burst), as written */
  cond?: GcsimExpr
  condText?: string
  /** "{while …: …}": played again while its condition holds */
  loop?: true
}

export interface RotationStep {
  characterKey: CharacterKey
  actions: RotationAction[]
}

export interface ParsedRotation {
  steps: RotationStep[]
  /**
   * The first rotation, written apart: played in place of the rotation's first copy. Counted when
   * rotations are counted from the start; otherwise a setup played before the loops, not counted
   */
  opener?: RotationStep[]
  /** The rotation loops back to this member (a trailing step without actions) */
  loopsTo?: CharacterKey
  /**
   * Optional full Bursts omitted by `everyNthBursts` when a burst-only step is dropped from a
   * copy (per `loops`-sized pass): counted by `energyFromRotation` so it knows they were already
   * thinned out.
   */
  omittedOptionalBursts?: Partial<Record<CharacterKey, number>>
  /** `everyNthBursts`' copies of the written rotation, in order (for a play that counts each) */
  copies?: RotationCopy[]
  warnings: string[]
  /** Those of `warnings` that leave something written out of play (the others: how it is read) */
  skipped?: string[]
}

/** One of `everyNthBursts`' copies of the written rotation */
export interface RotationCopy {
  /** Its first action's place in the played rotation's actions */
  start: number
  /** The optional full Bursts left out of it with their burst-only steps */
  omittedOptionalBursts?: Partial<Record<CharacterKey, number>>
}

export interface RotationMember {
  characterKey: CharacterKey
  /** The member's displayed name (any language), for matching */
  name: string
}

/**
 * An action as its play shows it: a group's first action as itself ("Q?" in "[Q EEE]?", "E!" in
 * "[E! N1]?"), one with an alternative ("Q/N3") as what was played ("Q")
 */
export const playedText = (action: RotationAction) =>
  action.leadText !== undefined
    ? /[?!]/.test(action.leadText)
      ? action.leadText
      : `${action.leadText}?`
    : action.otherwise?.length
      ? action.text
          .slice(0, action.text.indexOf('/'))
          .replace(/\?[\d.]*[fs]?$/i, '')
      : action.text

/**
 * Between steps: `->`, `-->`, `→`, `=>`, `⇒`, `>`, `–`, `—`, ` - `, `,`, `;` (or their full-width
 * forms) or a new line; not inside brackets or parentheses ("(wait, then swap)")
 */
export const SEPARATOR =
  /-+>|=+>|[→⇒⟶]|>|(?<!\d)[–—](?!\d)|(?<=\s)-(?=\s)|,|;|，|；|\n/

const INVISIBLE = /[\u200B-\u200D\u2060\uFEFF]/

/**
 * The text as read: full-width letters, digits and signs as plain ones ("Ｅ", "２", "（"), the
 * ideographic space as a space, invisible characters left out ("E\u200B?" is "E?")
 */
export const plainRotationText = (text: string) =>
  text
    .replace(/[\uFF01-\uFF5E]/g, (c) =>
      String.fromCharCode(c.charCodeAt(0) - 0xfee0)
    )
    .replace(/\u3000/g, ' ')
    .replace(new RegExp(INVISIBLE.source, 'g'), '')

/** Where each character of `plainRotationText(text)` is in `text`, and its end (none: the same) */
export function plainPlaces(text: string) {
  if (!INVISIBLE.test(text)) return undefined
  const places: number[] = []
  for (let i = 0; i < text.length; i++)
    if (!INVISIBLE.test(text[i])) places.push(i)
  places.push(text.length)
  return places
}

interface TextRange {
  from: number
  to: number
}

/** A written step: where it is, and its member, name and actions (`head`; none: it names none) */
export interface WrittenPart extends TextRange {
  /** Where its notes before the name end ("(setup) Ben E Q": at "Ben"; none: no such notes) */
  notesTo?: number
  head?: {
    characterKey: CharacterKey
    name: string
    /** Its name's words */
    words: TextRange[]
    /** Where its actions start */
    restFrom: number
  }
}

/** Where the notes at `from` ("(setup) ", "(a) (b) ") end, before `to` (none: `from`) */
function notesEnd(s: string, close: Int32Array, from: number, to: number) {
  let at = from
  while (s[at] === '(' && close[at] > at && close[at] < to) {
    at = close[at] + 1
    while (at < to && /\s/.test(s[at])) at++
  }
  return at
}

/** The rotation's steps and separators as `plainRotationText(text)` (`s`) has them */
export function writtenParts(
  text: string,
  members: readonly RotationMember[]
): {
  s: string
  parts: WrittenPart[]
  separators: TextRange[]
  /** Each of `s`'s characters' place in `text` (none: the same) */
  places?: number[]
} {
  const s = plainRotationText(text)
  const close = closings(s)
  // (how many closed brackets or parentheses each place is in)
  const inside = new Int32Array(s.length + 1)
  for (let i = 0; i < s.length; i++)
    if ((s[i] === '(' || s[i] === '[' || s[i] === '{') && close[i] > i) {
      inside[i + 1]++
      inside[close[i]]--
    }
  for (let i = 1; i <= s.length; i++) inside[i] += inside[i - 1]
  const separators = [...s.matchAll(new RegExp(SEPARATOR.source, 'g'))]
    .filter((m) => !inside[m.index ?? 0])
    .map((m) => ({ from: m.index ?? 0, to: (m.index ?? 0) + m[0].length }))
  const parts: WrittenPart[] = []
  let at = 0
  for (const separator of [...separators, { from: s.length, to: s.length }]) {
    const words = [...s.slice(at, separator.from).matchAll(/\S+/g)].map(
      (m) => ({
        word: m[0],
        from: at + (m.index ?? 0),
        to: at + (m.index ?? 0) + m[0].length,
      })
    )
    // (notes before the first name are its step's: "(setup) Columbina E Q" is one step)
    const first = words.length
      ? notesEnd(s, close, words[0].from, words[words.length - 1].to)
      : 0
    const lead = words.filter((w) => w.to <= first).length
    const starts = words.length
      ? [
          0,
          ...nameStarts(
            words.slice(lead).map((w) => ({
              word: w.from < first ? s.slice(first, w.to) : w.word,
              inside: inside[w.from] > 0,
            })),
            members
          ).map((start) => start + lead),
        ]
      : []
    starts.forEach((start, k) => {
      const own = words.slice(start, starts[k + 1] ?? words.length)
      const last = own[own.length - 1]
      // (notes before the name are no part of it: "(setup) Ben E Q", "(setup)Ben E")
      const notesTo = notesEnd(s, close, own[0].from, last.to)
      const named = [...s.slice(notesTo, last.to).matchAll(/\S+/g)].map(
        (m) => ({
          word: m[0],
          from: notesTo + (m.index ?? 0),
          to: notesTo + (m.index ?? 0) + m[0].length,
        })
      )
      const head = memberHead(
        named.map((w) => w.word),
        members
      )
      parts.push({
        from: own[0].from,
        to: last.to,
        ...(notesTo > own[0].from && { notesTo }),
        ...(head && {
          head: {
            characterKey: head.characterKey,
            name: named
              .slice(0, head.length)
              .map((w) => w.word)
              .join(' '),
            words: named.slice(0, head.length),
            restFrom: named[head.length]?.from ?? last.to,
          },
        }),
      })
    })
    at = separator.to
  }
  return { s, parts, separators, places: plainPlaces(text) }
}

/** Each written step read: its member, actions and problems (`broken`: words but none played) */
function readParts(
  text: string,
  members: readonly RotationMember[],
  ids = { next: 0 },
  at?: number
) {
  const { s, parts } = writtenParts(text, members)
  const read = parts.map((part) => {
    const block = blockInside(s.slice(part.notesTo ?? part.from, part.to))
    if (block)
      return {
        part,
        text: s.slice(part.from, part.to),
        block,
        head: undefined,
        rest: '',
        syntax: { actions: [] as RotationAction[], nodes: [], problems: [] },
        notesOnly: false,
        misplaced: undefined,
      }
    const head = part.head
    const rest = head
      ? s.slice(head.restFrom, part.to)
      : s.slice(part.from, part.to)
    const syntax = stepSyntax(
      rest,
      head?.characterKey,
      head ? ids : undefined,
      head && at !== undefined ? at + head.restFrom : undefined
    )
    const before =
      head && part.notesTo !== undefined
        ? s.slice(part.from, part.notesTo).trim()
        : ''
    return {
      part,
      text: s.slice(part.from, part.to),
      block: undefined,
      head,
      rest,
      syntax,
      notesOnly: syntax.nodes.every((n) => n.type === 'note'),
      // (actions written before the member's name, "(Q/N2) Ben E": left out, said)
      misplaced:
        before && !stepSyntax(before).nodes.every((n) => n.type === 'note')
          ? before
          : undefined,
    }
  })
  // (the loop back: the last step naming a member, when it has no actions)
  let last = read.length - 1
  while (last >= 0 && !read[last].head) last--
  return read.map((r, index) => ({
    ...r,
    loopBack: index === last && !r.syntax.actions.length && r.notesOnly,
    broken: !r.syntax.actions.length && !r.notesOnly,
  }))
}

/** `placed`: with where each Charged Attack is written (`RotationAction.at`), for a fix to the text */
export function parseRotation(
  text: string,
  members: readonly RotationMember[],
  placed = false
): ParsedRotation {
  const problems: TokenProblem[] = []
  const { steps, loopsTo } = readSteps(
    text,
    members,
    { next: 0 },
    problems,
    placed ? 0 : undefined
  )
  const skipped = problems.filter((p) => p.skipped).map((p) => p.message)
  return {
    steps: steps.map((r) => r.step),
    loopsTo,
    warnings: problems.map((p) => p.message),
    ...(skipped.length && { skipped }),
  }
}

/**
 * The text's steps, each with its actions as written (`ids`: the rotation's group and block ids so
 * far; `at`: where the text starts, when each Charged Attack's place is asked for; `inner`: a
 * block's part, with no loop back)
 */
function readSteps(
  text: string,
  members: readonly RotationMember[],
  ids: { next: number },
  problems: TokenProblem[],
  at?: number,
  inner = false,
  depth = 0
): { steps: ReadStep[]; loopsTo?: CharacterKey } {
  const steps: ReadStep[] = []
  // steps naming no member: said once, with every name that was not found
  const unknown: string[] = []
  let loopsTo: CharacterKey | undefined
  const skip = (message: string) => problems.push({ message, skipped: true })
  for (const {
    block,
    head,
    part: written,
    text: part,
    rest,
    syntax,
    loopBack,
    broken,
    notesOnly,
    misplaced,
  } of readParts(text, members, ids, at)) {
    // (a block, "{A Q? -> B E | B N1}", even where its first word reads as a name)
    if (block && 'inside' in block) {
      if (depth >= MAX_BLOCK_DEPTH) {
        skip('blocks nested too deeply (skipped)')
        continue
      }
      steps.push(
        ...readBlock(
          block.inside,
          (t, from) =>
            readSteps(
              t,
              members,
              ids,
              problems,
              at === undefined
                ? undefined
                : at + (written.notesTo ?? written.from) + block.from + from,
              true,
              depth + 1
            ).steps,
          ids,
          skip
        )
      )
      continue
    }
    if (block) {
      skip(`"${part.trim().slice(0, 24)}…": no "}" closes the block (skipped)`)
      continue
    }
    if (!head) {
      // (a note on its own, "(setup)", is no step; else the name after the notes is said)
      if (!notesOnly)
        unknown.push(
          part
            .slice((written.notesTo ?? written.from) - written.from)
            .split(/\s+/, 1)[0]
        )
      continue
    }
    const { characterKey, name } = head
    const { actions } = syntax
    if (misplaced)
      skip(
        `${name}: "${misplaced}" is before the name: a step's actions go after it (left out)`
      )
    if (/[{}]/.test(rest))
      skip(
        `${name}: a block "{…}" is a step of its own, written between "->" ("A E -> {B Q? | B N1} -> C E")`
      )
    for (const { message, skipped } of syntax.problems)
      problems.push({ message: `${name}: ${message}`, skipped })
    if (loopBack && !inner) {
      loopsTo = characterKey
      continue
    }
    // (its actions all left out: no step, not a swap in for nothing)
    if (broken) continue
    const shown = actions.length ? shownText(rest, syntax.nodes) : 'swap'
    // a name alone mid-rotation: swap in and out (Danica's Entry Skill once Will to Cleanse is full)
    if (!actions.length) actions.push({ kind: 'swap', text: 'swap' })
    steps.push({ step: { characterKey, actions }, text: shown })
  }
  if (unknown.length) {
    const names = [...new Set(unknown)].map((n) => `"${n}"`).join(', ')
    problems.unshift({
      message:
        unknown.length === 1
          ? `${names}: no team member with that name (step skipped)`
          : `${names}: no team member with that name (${unknown.length} steps skipped)`,
      skipped: true,
    })
  }
  return { steps, loopsTo }
}

/**
 * Each of `parseRotation`'s steps as written, without its member and notes ("E 2[N4E] [Q? N1 E :
 * N4 E]"; "swap" for a name alone mid-rotation), in its order: what a readout shows
 */
export function writtenStepTexts(
  text: string,
  members: readonly RotationMember[]
): string[] {
  return readSteps(text, members, { next: 0 }, []).steps.map((r) => r.text)
}

/** A written step's member and the rest of its text, named as `parseRotation` reads it */
export function stepHead(part: string, members: readonly RotationMember[]) {
  const { s, parts } = writtenParts(part, members)
  const head = parts[0]?.head
  if (!head) return undefined
  return {
    characterKey: head.characterKey,
    name: head.name,
    rest: s.slice(head.restFrom).trim(),
  }
}

/** The rotation's steps as written, each with its member's name */
export const writtenSteps = (
  text: string,
  members: readonly RotationMember[]
) => {
  const { s, parts } = writtenParts(text, members)
  return parts.map((p) => s.slice(p.from, p.to))
}

/** Split a block's inside into header prefix ("if …:") and branch texts */
export function splitBlockText(inside: string) {
  const headEnd = blockHeaderEnd(inside) ?? 0
  const prefix = inside.slice(0, headEnd)
  const body = inside.slice(headEnd)
  const bars = blockBars(body)
  const parts: string[] = []
  let at = 0
  for (const b of bars) {
    parts.push(body.slice(at, b))
    at = b + 1
  }
  parts.push(body.slice(at))
  return { prefix, parts }
}

/** A member's steps in a rotation, as written without its name ("E Q"), inside blocks too */
export function memberSteps(
  text: string,
  members: readonly RotationMember[],
  characterKey: CharacterKey,
  depth = 0
): string[] {
  if (depth >= MAX_BLOCK_DEPTH) return []
  const { s, parts } = writtenParts(text, members)
  return parts.flatMap(({ head, from, notesTo, to }) => {
    const block = blockInside(s.slice(notesTo ?? from, to))
    if (block && 'inside' in block)
      return splitBlockText(block.inside).parts.flatMap((p) =>
        memberSteps(p, members, characterKey, depth + 1)
      )
    const rest = head && s.slice(head.restFrom, to).trim()
    return head?.characterKey === characterKey && rest ? [rest] : []
  })
}

/**
 * The rotation with members swapped (`members`: the team's before): a step of each one swapped out
 * becomes its replacement's `part`, under the replacement's `name` (its first step with actions, or
 * with `longest` the one with the most: a main DPS's field time; a name alone, where it is, when it
 * has no other); its other steps are left out, and a loop back to it loops back to the rotation's
 * first member. A replacement for a member without a step plays its part last. Without a `part` (an
 * opener's setup), the member's steps are only left out. The other steps stay as written.
 */
export function swapRotationMembers(
  text: string,
  members: readonly RotationMember[],
  swaps: readonly {
    from: CharacterKey
    name: string
    part?: string
    longest?: boolean
  }[]
): string {
  const placed = new Set<CharacterKey>()
  const rewrite = (src: string, top: boolean, depth: number): string => {
    if (depth >= MAX_BLOCK_DEPTH) return src
    const read = readParts(src, members)
    const at = new Map<CharacterKey, number>()
    for (const swap of swaps) {
      if (swap.part === undefined || placed.has(swap.from)) continue
      read.forEach((r, i) => {
        if (r.head?.characterKey !== swap.from || r.loopBack || r.broken) return
        const best = at.get(swap.from)
        const size = r.syntax.actions.length
        const bestSize =
          best === undefined ? 0 : read[best].syntax.actions.length
        if (
          best === undefined ||
          (!bestSize && size) ||
          (swap.longest && size > bestSize)
        )
          at.set(swap.from, i)
      })
    }
    const out: { text: string; name?: string }[] = []
    let loop: string | undefined
    let loopSwapped = false
    read.forEach((r, index) => {
      if (r.block && 'inside' in r.block) {
        const { prefix, parts } = splitBlockText(r.block.inside)
        const mapped = parts.map((p) => rewrite(p, false, depth + 1))
        // (a branch left with no steps keeps its place: the others stay the branches they were)
        const body = mapped.some(Boolean) ? mapped.join(' | ').trim() : ''
        if (body)
          out.push({
            text: `{${prefix ? `${prefix.trimEnd()} ` : ''}${body}}`,
          })
        return
      }
      const swap = r.head && swaps.find((s) => s.from === r.head!.characterKey)
      if (top && r.loopBack) {
        if (swap) loopSwapped = true
        else loop = r.text
        return
      }
      if (!swap) {
        out.push({ text: r.text, name: r.head?.name })
        return
      }
      if (at.get(swap.from) === index) {
        placed.add(swap.from)
        out.push({ text: `${swap.name} ${swap.part}`.trim(), name: swap.name })
      }
    })
    if (top) {
      for (const swap of swaps)
        if (swap.part !== undefined && !placed.has(swap.from) && src.trim())
          out.push({
            text: `${swap.name} ${swap.part}`.trim(),
            name: swap.name,
          })
      if (loopSwapped) loop = out.find((o) => o.name)?.name
    }
    return [...out.map((o) => o.text), ...(loop ? [loop] : [])].join(' -> ')
  }
  return rewrite(text, true, 0)
}
