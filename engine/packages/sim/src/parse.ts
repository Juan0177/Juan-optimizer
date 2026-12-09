import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { expandRepeats, parseActions } from './parseActions'
import { memberHead, splitOnNames } from './rotationMembers'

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
 *   CA[weakspot]  an aimed shot that hits a weak point (Prototype Crescent's passive)
 *   N3[movement=4]  after any action: the metres the active member moves with it, each normal attack
 *                of a string counted (gcsim's movement param; only Iansan's Scale uses it)
 *   CA[cancel]  Arlecchino's Charged Attack cancelled early: she absorbs the Blood-Debt Directive
 *                and the attack never hits (gcsim's charge[early_cancel=1], also accepted)
 *   E[recast]  Fischl's Skill recalling Oz to her side while he is out, the Burst's Oz too (gcsim's
 *                skill[recast=1], also accepted); a plain E summons a new Oz once he has left
 *   C3 / C3F / CF  Mavuika's Flamestrider Charged Attack held for 3 spins (1 by default), then
 *                its finisher waited for (F): KQM's "C3FD C3FD CF"
 *   D       dash                             J    jump
 *   4[N5 CD] / 4N5CD / 4(N5 CD)  a group written once with how many times (1 to 20)
 *   W1.5    wait 1.5 s (W90f: 90 frames; Mualani in her blessing walks on Sharky meanwhile)
 *   OUT0.8  Mizuki stays outside Dreamdrifter cloud range for 0.8 s (OUT48f: 48 frames)
 *   WK / WK11f  walk (gcsim's walk: 1 frame by default; Tartaglia's next Skill is his walking one)
 *   E? / Q?  only when ready (left out, not waited for, when it is not: "Sucrose N1 E? D")
 *   [Q EEE]?/[N3 N3 N3]  a group played only when its first Skill or Burst is ready, the
 *                alternative instead of all of it ("[Q EEE]?" alone: left out)
 *   [Q? EEE : N3 N3 N3]  the same group as a ternary (the "?" on its first Skill or Burst; no
 *                ": …": left out when not ready)
 *   D? / D?/CA  a dash only when the kit allows it (Wanderer: Descent up), else left out or the
 *                alternative
 *   entry / swap  swap in and straight out again (a name alone mid-rotation is the same): her
 *                swap-in effects only, e.g. Danica's Entry Skill once Will to Cleanse is full
 * A trailing step with no actions ("-> bina") marks the swap back to that member: where the
 * rotation loops. "(Q/N3C)" is a Burst with a fallback; other parenthetical notes are ignored.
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
  /** Skill: Fischl's recall of the Oz out ("E[recast]"), not a new summon */
  recast?: boolean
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
  /** Used only when ready ("E?", "Q?"): left out, not waited for, when it is not */
  optional?: boolean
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
  /** The metres the active member moves with it, per normal attack of a string ("N3[movement=4]") */
  movement?: number
  /** Charged: Sandrone's condensed beams before she releases it ("CA[beams=2]") */
  beams?: number
  /** Charged: Chasca's Shadowhunt bullets loaded before she fires ("CA[bullets=4]") */
  bullets?: number
  /** Charged: Mavuika's Flamestrider spins held ("C3": 3) */
  spins?: number
  /** Charged: Mavuika's Flamestrider finisher, waited for ("C3F", "CF") */
  final?: boolean
  /** Charged: Arlecchino's cancelled before it hits ("CA[cancel]"): only its directive absorption */
  cancel?: boolean
  /** Charged: an aimed shot at a weak point ("CA[weakspot]", gcsim's aim[weakspot=1]) */
  weakspot?: boolean
  /** Plunge: high or low ("HP", "LP"; a plain "P" is the kit's usual one) */
  height?: 'high' | 'low'
  /** Plunge: its collision hit on the way down, the share of plunges that get one ("HP[collision]": 1) */
  collision?: number
  /** As written (for messages) */
  text: string
  /**
   * A Burst every Nth rotation, in a copy without it (KQM's ER calculator): played only when it is
   * the member's short Burst (Varesa's Volcanic Kablam, Flins' Thunderous Symphony)
   */
  onlyShort?: boolean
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

/** Between steps: `->`, `→`, `=>`, `>`, `–`, `—`, ` - `, `,`, `;` (or their full-width forms) or a new line */
export const SEPARATOR =
  /->|→|=>|>|(?<!\d)[–—](?!\d)|(?<=\s)-(?=\s)|,|;|，|；|\n/

export function parseRotation(
  text: string,
  members: readonly RotationMember[]
): ParsedRotation {
  const warnings: string[] = []
  const steps: RotationStep[] = []
  // steps naming no member: said once, with every name that was not found
  const unknown: string[] = []
  let loopsTo: CharacterKey | undefined
  const parts = writtenSteps(text, members)
  parts.forEach((part, index) => {
    const head = stepHead(part, members)
    if (!head) {
      unknown.push(part.split(/\s+/, 1)[0])
      return
    }
    const { characterKey, name, rest } = head
    const actions = parseActions(rest, warnings, name, characterKey)
    // (gcsim's charge[early_cancel=1]: only a dash or jump cancels it)
    actions.forEach((action, i) => {
      const next = actions[i + 1]?.kind
      if (!action.cancel || next === 'dash' || next === 'jump') return
      warnings.push(
        `${name}: "${action.text}": a dash or jump cancels it, as "CA[cancel] D" (played as a plain Charged Attack)`
      )
      delete action.cancel
    })
    if (!actions.length) {
      if (index === parts.length - 1) {
        loopsTo = characterKey
        return
      }
      // a name alone mid-rotation: swap in and out (Danica's Entry Skill once Will to Cleanse is full)
      actions.push({ kind: 'swap', text: 'swap' })
    }
    steps.push({ characterKey, actions })
  })
  if (unknown.length) {
    const names = [...new Set(unknown)].map((n) => `"${n}"`).join(', ')
    warnings.unshift(
      unknown.length === 1
        ? `${names}: no team member with that name (step skipped)`
        : `${names}: no team member with that name (${unknown.length} steps skipped)`
    )
  }
  return { steps, loopsTo, warnings }
}

/** A written step's member and the rest of its text, named as `parseRotation` reads it */
export function stepHead(part: string, members: readonly RotationMember[]) {
  const words = part.split(/\s+/)
  const head = memberHead(words, members)
  if (!head) return undefined
  return {
    characterKey: head.characterKey,
    name: words.slice(0, head.length).join(' '),
    rest: words.slice(head.length).join(' '),
  }
}

export const writtenSteps = (
  text: string,
  members: readonly RotationMember[]
) =>
  text
    .split(SEPARATOR)
    .map((p) => p.trim())
    .filter(Boolean)
    .flatMap((p) => splitOnNames(p, members))

/** A member's steps in a rotation, as written without its name ("E Q") */
export function memberSteps(
  text: string,
  members: readonly RotationMember[],
  characterKey: CharacterKey
): string[] {
  return writtenSteps(text, members).flatMap((part) => {
    const head = stepHead(part, members)
    return head?.characterKey === characterKey && head.rest ? [head.rest] : []
  })
}

/**
 * The rotation with members swapped (`members`: the team's before): a step of each one swapped out
 * becomes its replacement's `part`, under the replacement's `name` (its first step, or with
 * `longest` its longest: a main DPS's field time); its other steps are left out, and a loop back to
 * it loops back to the rotation's first member. A replacement for a member without a step plays
 * its part last. Without a `part` (an opener's setup), the member's steps are only left out. The
 * other steps stay as written.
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
  const parts = writtenSteps(text, members)
  const heads = parts.map((part) => stepHead(part, members))
  const size = (rest: string) =>
    expandRepeats(rest).split(/\s+/).filter(Boolean).length
  // (the step each replacement plays its part at)
  const at = new Map<CharacterKey, number>()
  for (const swap of swaps) {
    if (swap.part === undefined) continue
    heads.forEach((head, i) => {
      if (head?.characterKey !== swap.from || !head.rest) return
      const best = at.get(swap.from)
      if (
        best === undefined ||
        (swap.longest && size(head.rest) > size(heads[best]!.rest))
      )
        at.set(swap.from, i)
    })
  }
  const out: { text: string; name: string }[] = []
  let loop: string | undefined
  let loopSwapped = false
  parts.forEach((part, index) => {
    const head = heads[index]
    const swap = head && swaps.find((s) => s.from === head.characterKey)
    if (head && !head.rest && index === parts.length - 1) {
      if (swap) loopSwapped = true
      else loop = part
      return
    }
    if (!swap) {
      out.push({ text: part, name: head?.name ?? part })
      return
    }
    if (at.get(swap.from) === index)
      out.push({ text: `${swap.name} ${swap.part}`.trim(), name: swap.name })
  })
  for (const swap of swaps)
    if (swap.part !== undefined && !at.has(swap.from) && text.trim())
      out.push({ text: `${swap.name} ${swap.part}`.trim(), name: swap.name })
  if (loopSwapped && out.length) loop = out[0].name
  return [...out.map((o) => o.text), ...(loop ? [loop] : [])].join(' -> ')
}
