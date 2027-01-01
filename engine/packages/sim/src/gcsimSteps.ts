import { outOfRangeWords } from './gcsimClouds'
import type { RotationMember } from './parse'
import { MOST_NORMALS, MOST_SPINS } from './rotationTokens'

/**
 * gcsim's rotation as the writer's words: what a script played (actions, waits, ready checks with
 * their branches), then steps (one per member's run), then the text.
 */

/** A place the conversion reads differently, by line */
export type Note = (line: number | undefined, text: string) => void

export type Item =
  | { kind: 'act'; member: RotationMember; tokens: string[] }
  | { kind: 'wait'; token: string }
  | {
      kind: 'check'
      member: RotationMember
      action: 'Q' | 'E'
      ready: Item[]
      otherwise: Item[]
      /** How long it is waited for, as written after "?" ("1", "20f") */
      patience?: string
      line: number
    }
  /** A condition on the fight ("{if .airborne: …}", "{while …: …}"), as gcsim text */
  | {
      kind: 'cond'
      text: string
      loop?: true
      ready: Item[]
      otherwise: Item[]
      line: number
    }

const NORMAL = /^N(\d+)$/
const WAIT = /^W(\d+)f$/
const isSkill = (token: string) => /^[th]?E(\[|$)/.test(token)

/** Mavuika's `charge[hold=6]`: her spin held on without another hit, a new one if none goes on */
export const HELD_SPIN = 'C+'

/**
 * A word after others: Normal Attacks one string (N1 N2 is N3), waits one wait (W1f W3f is W4f), the
 * spins before Mavuika's finisher with it (CA CA CF is C2F: her `charge[final=1]` adds none)
 */
function pushWord(words: string[], word: string) {
  const last = words.at(-1)
  if (word === HELD_SPIN) {
    if (last !== 'CA') words.push('CA')
    return
  }
  if (word === 'CF') {
    let spins = 0
    for (; spins < MOST_SPINS && words.at(-1) === 'CA'; spins++) words.pop()
    words.push(spins > 1 ? `C${spins}F` : 'CF')
    return
  }
  for (const [form, most, make] of [
    [NORMAL, MOST_NORMALS, (n: number) => `N${n}`],
    [WAIT, Number.POSITIVE_INFINITY, (n: number) => `W${n}f`],
  ] as const) {
    const a = last && form.exec(last)
    const b = form.exec(word)
    if (a && b && +a[1] + +b[1] <= most) {
      words[words.length - 1] = make(+a[1] + +b[1])
      return
    }
  }
  words.push(word)
}

type Step =
  | { member: RotationMember; words: string[] }
  /** A block of steps, "{Xiangling Q? -> Bennett E | Bennett N1}" */
  | { block: string; member?: undefined }

/** Items as steps: one per member's run, their words in order (Normal Attacks joined: N1 N2 is N3) */
export const toSteps = (
  items: Item[],
  note: Note,
  waitBy?: RotationMember
): Step[] =>
  memberSteps(items, note, waitBy).map((step) =>
    'words' in step && step.member.characterKey === 'YumemizukiMizuki'
      ? {
          ...step,
          words: outOfRangeWords(step.words, () =>
            note(
              undefined,
              `${step.member.name}: walk[skip_ticks]: the wait after it is too short to delay her clouds as much`
            )
          ),
        }
      : step
  )

function memberSteps(
  items: Item[],
  note: Note,
  /** Who waits that no one else does ("{while …: Kinich W1f}"): the member on the field */
  waitBy?: RotationMember
): Step[] {
  const steps: Step[] = []
  let waits: string[] = []
  let lastMember: RotationMember | undefined
  const flushWaits = (fallback?: RotationMember) => {
    if (!waits.length) return
    const step = steps.at(-1)
    if (step && 'words' in step) {
      for (const w of waits) pushWord(step.words, w)
      waits = []
    } else if (fallback) {
      steps.push({ member: fallback, words: waits })
      lastMember = fallback
      waits = []
    }
  }
  const firstMember = (list: readonly Item[]): RotationMember | undefined => {
    for (const it of list) {
      if (it.kind === 'act' || it.kind === 'check') return it.member
      if (it.kind === 'cond') {
        const m = firstMember(it.ready) ?? firstMember(it.otherwise)
        if (m) return m
      }
    }
    return undefined
  }
  const add = (member: RotationMember, words: string[], joinNormals = true) => {
    let step = steps.at(-1)
    if (!step || !('words' in step) || step.member !== member) {
      step = { member, words: [...waits] }
      waits = []
      steps.push(step)
    }
    lastMember = member
    for (const word of words) {
      if (joinNormals) pushWord(step.words, word)
      else step.words.push(word)
      joinNormals = true
    }
  }
  // (an inner check's steps: a block as it is)
  const addStep = (step: Step) => {
    if ('words' in step) add(step.member, step.words, false)
    else steps.push(step)
  }
  const nextMember = (from: number) => {
    for (let i = from; i < items.length; i++) {
      const item = items[i]
      // (a condition's block: who acts after it is not known before it plays)
      if (item.kind === 'cond') return undefined
      if (item.kind !== 'wait') return item.member
    }
    return undefined
  }
  // (an action whose first word a check before it took: "[Q? : N1 Q]")
  const taken = new Set<number>()
  items.forEach((item, i) => {
    if (item.kind === 'wait') {
      const step = steps.at(-1)
      if (step && 'words' in step) pushWord(step.words, item.token)
      else waits.push(item.token)
      return
    }
    if (item.kind === 'act') {
      if (item.tokens[0] === 'swap') {
        // (a swap to someone who acts next is their step, what comes before they act with it: a
        // wait, a shard picked up; a swap on its own is an entry)
        if (steps.at(-1)?.member === item.member) return
        if (nextMember(i + 1) !== item.member) add(item.member, ['swap'])
        else if (items[i + 1].kind === 'wait') add(item.member, [])
        return
      }
      add(item.member, taken.has(i) ? item.tokens.slice(1) : item.tokens)
      return
    }
    if (item.kind === 'cond') {
      const by = lastMember ?? waitBy
      flushWaits(by ?? firstMember([item]) ?? firstMember(items.slice(i + 1)))
      const then = textOf(toSteps(item.ready, note, by), false)
      const otherwise = textOf(toSteps(item.otherwise, note, by), false)
      if (then || otherwise)
        steps.push({
          block: `{${item.loop ? 'while' : 'if'} ${item.text}: ${then}${otherwise ? ` | ${otherwise}` : ''}}`,
        })
      return
    }
    const group = checkWord(item)
    if (group) {
      add(item.member, [group], false)
      return
    }
    const played = (list: Item[]) =>
      list.flatMap((it) =>
        it.kind === 'act'
          ? it.tokens
              .filter((t) => !/\?[\d.]*f?$/.test(t))
              .map((t) => `${it.member.characterKey} ${t}`)
          : it.kind === 'wait'
            ? [it.token]
            : ['check']
      )
    const hasBlocks = (list: Item[]) =>
      list.some((it) => it.kind === 'check' || it.kind === 'cond')
    // nothing while ready, then that Skill or Burst ("if !.x.burst.ready { x attack; } x burst;"):
    // exactly "[Q? : N1 Q]"
    const next = items[i + 1]
    const lead = next?.kind === 'act' ? next.tokens[0] : undefined
    if (
      !played(item.ready).length &&
      played(item.otherwise).length &&
      ownedBy(item.member, item.otherwise) &&
      next?.kind === 'act' &&
      next.member === item.member &&
      lead &&
      (item.action === 'Q' ? lead === 'Q' : isSkill(lead))
    ) {
      const otherwise = joined(wordsOf(item.otherwise))
      add(item.member, [`[${lead}? : ${otherwise.join(' ')} ${lead}]`], false)
      taken.add(i + 1)
      return
    }
    const by = lastMember ?? waitBy
    const waitOwner = () =>
      by ?? firstMember([item]) ?? firstMember(items.slice(i + 1))
    // nothing while ready ("if !.x.burst.ready { x attack; }"): a block on the check, read as it
    // plays
    if (!played(item.ready).length) {
      if (played(item.otherwise).length) {
        flushWaits(waitOwner())
        const otherwise = textOf(toSteps(item.otherwise, note, by), false)
        if (otherwise)
          steps.push({
            block: `{if !${readyField(item)}: ${otherwise}}`,
          })
      }
      return
    }
    // a check whose branch others play too: the branch, its Skill or Burst only when ready
    let marked = false
    const ready = item.ready.map((it) => {
      if (marked || it.kind !== 'act' || it.member !== item.member) return it
      const at = it.tokens.findIndex((t) =>
        item.action === 'Q' ? t === 'Q' : isSkill(t)
      )
      if (at < 0) return it
      marked = true
      return {
        ...it,
        tokens: it.tokens.map((t, k) => (k === at ? `${t}${mark(item)}` : t)),
      }
    })
    // (exact when "else" is the branch without that Skill or Burst, with no nested blocks to collide)
    const exact =
      marked &&
      !hasBlocks(ready) &&
      !hasBlocks(item.otherwise) &&
      played(ready).join(',') === played(item.otherwise).join(',')
    // else a block of steps, decided by that Skill or Burst ("{Xiangling Q? -> Bennett E | Bennett
    // N1}"): exact when it is played in the branch with no other "?" before it
    if (!exact && marked && gateFirst(ready)) {
      flushWaits(waitOwner())
      const then = textOf(toSteps(ready, note, by), false)
      const otherwise = textOf(toSteps(item.otherwise, note, by), false)
      if (then || otherwise)
        steps.push({ block: `{${then}${otherwise ? ` | ${otherwise}` : ''}}` })
      return
    }
    // (no gate to mark: a block on the check itself, its branches as written)
    if (!exact) {
      flushWaits(waitOwner())
      const then = textOf(toSteps(item.ready, note, by), false)
      const otherwise = textOf(toSteps(item.otherwise, note, by), false)
      if (then || otherwise)
        steps.push({
          block: `{if ${readyField(item)}: ${then}${otherwise ? ` | ${otherwise}` : ''}}`,
        })
      return
    }
    for (const step of memberSteps(ready, note, by)) addStep(step)
  })
  if (waits.length && (lastMember ?? waitBy))
    steps.push({ member: (lastMember ?? waitBy)!, words: waits })
  return steps
}

/** A check's gcsim field, as the simulation reads it (".bennett.burst.ready") */
const readyField = (item: Extract<Item, { kind: 'check' }>) =>
  `.${item.member.characterKey.toLowerCase()}.${item.action === 'Q' ? 'burst' : 'skill'}.ready`

/** A check's "?", with how long it waits */
const mark = (item: Extract<Item, { kind: 'check' }>) =>
  `?${item.patience ?? ''}`

/** Whether the marked Skill or Burst ("Q?") is the first "?" these play: a block's gate */
function gateFirst(items: Item[]) {
  for (const it of items) {
    if (it.kind === 'check') return false
    if (it.kind !== 'act') continue
    const at = it.tokens.findIndex((t) => t.includes('?'))
    if (at >= 0) return /^[th]?[EQ](\[[^\]]*\])?\?[\d.]*f?$/.test(it.tokens[at])
  }
  return false
}

/** Whether only this member plays these (and waits) */
const ownedBy = (member: RotationMember, items: Item[]) =>
  items.every(
    (it) => it.kind === 'wait' || (it.kind === 'act' && it.member === member)
  )

/** The words these play, a swap left out */
const wordsOf = (items: Item[]) =>
  items
    .flatMap((it) =>
      it.kind === 'act' ? it.tokens : it.kind === 'wait' ? [it.token] : []
    )
    .filter((w) => w !== 'swap')

const joined = (list: string[]) => {
  const out: string[] = []
  for (const word of list) pushWord(out, word)
  return out
}

/** A ready check as one word, when only its member plays it: "Q?", "Q?/N1", "[Q? E : E E]" */
function checkWord(item: Extract<Item, { kind: 'check' }>): string | undefined {
  if (
    !ownedBy(item.member, item.ready) ||
    !ownedBy(item.member, item.otherwise)
  )
    return undefined
  const ready = joined(wordsOf(item.ready))
  const otherwise = joined(wordsOf(item.otherwise))
  const lead = ready[0]
  if (!lead || !(item.action === 'Q' ? lead === 'Q' : isSkill(lead)))
    return undefined
  const rest = ready.slice(1)
  if (!rest.length && !otherwise.length) return `${lead}${mark(item)}`
  if (!rest.length && otherwise.length === 1 && !/^W/.test(otherwise[0]))
    return `${lead}${mark(item)}/${otherwise[0]}`
  return `[${lead}${mark(item)}${rest.length ? ` ${rest.join(' ')}` : ''}${
    otherwise.length ? ` : ${otherwise.join(' ')}` : ''
  }]`
}

export function textOf(steps: Step[], loop: boolean) {
  const used = steps.filter((s) => !('words' in s) || s.words.length)
  if (!used.length) return ''
  const parts = used.map((s) =>
    'words' in s ? `${s.member.name} ${s.words.join(' ')}` : s.block
  )
  // (where the rotation loops: back to its first member)
  const first = used[0].member
  if (loop && first && used.length > 1 && used.at(-1)!.member !== first)
    parts.push(first.name)
  return parts.join(' -> ')
}
