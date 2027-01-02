import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import { getCharEle, getCharStat } from '@genshin-optimizer/gi/stats'
import { chargeFollows } from './chargedAttacks'
import { waitLoop } from './gcsimPatience'
import { playedForGcsim } from './gcsimPlay'
import { shardDue } from './gcsimShards'
import { kitModels } from './kits'
import { DEFAULT_MOVEMENT } from './kits/Iansan'
import {
  parseRotation,
  type RotationAction,
  type RotationBlockRef,
  type RotationMember,
  type RotationStep,
} from './parse'
import { patienceFrames } from './simulationTypes'

export interface GcsimExport {
  /** gcsim's action lines: who starts, the first rotation, then the rotation in a loop */
  script: string
  /** What gcsim can't say the way the rotation does, played as near as it can */
  notes: string[]
}

/** The name gcsim knows a character by: its key in lower case; a Traveler as Aether or Lumine */
export function gcsimCharacterName(key: CharacterKey, gender: GenderKey = 'F') {
  return key.startsWith('Traveler')
    ? `${gender === 'M' ? 'aether' : 'lumine'}${key.slice('Traveler'.length).toLowerCase()}`
    : key.toLowerCase()
}

/** Beidou's held Skill without [stacks=1], in gcsim's `counter` */
const BEIDOU_STACKS = 2

/** Kirara's hold is her whole roll here; gcsim's `hold` is its length in frames */
const KIRARA_ROLL = 600

type Stmt =
  | { kind: 'act'; who: CharacterKey; parts: string[] }
  | { kind: 'line'; text: string }
  | { kind: 'if'; cond: string; body: Stmt[]; otherwise: Stmt[] }
  | { kind: 'while'; cond: string; body: Stmt[] }
  | { kind: 'for'; head: string; body: Stmt[] }

type Item = { characterKey: CharacterKey; action: RotationAction }

/** Whose Skill lets them charge from idle until they attack (`chargesFreely`) */
const CHARGE_AFTER_SKILL = new Set<CharacterKey>(['Iansan', 'Valeriy'])

/**
 * gcsim takes a `charge` only right after an `attack` for most sword and polearm users
 * (`chargeFollows`); the rotation may be written without one
 */
const chargeNeedsAttack = (key: CharacterKey) => {
  const kit = kitModels[key]
  return !!kit && chargeFollows(kit) !== 'nothing'
}

const PICK_UP = 'pick_up_crystallize("any");'
const SHARD_THERE = '.gadgets.crystallizeshard.all'
/** The longest wait for a shard about to land, frames: until it has, not until a dash reaches it */
const SHARD_WAIT = 63
/** Whether an action is a "PU", or has one as its fallback */
const picksShard = (a: RotationAction): boolean =>
  !!a.shard || !!a.otherwise?.some(picksShard)

const frames = (seconds: number) => Math.max(1, Math.round(seconds * 60))
const params = (list: [string, number | undefined][]) => {
  const set = list.filter(([, v]) => v !== undefined)
  return set.length ? `[${set.map(([k, v]) => `${k}=${v}`).join(',')}]` : ''
}

/**
 * A rotation (and its first rotation, `opener`) in gcsim's action syntax, the way gcsim's import
 * reads it back: `active` for who starts, the first rotation, then the rotation in `while 1 { … }`.
 * "E?"/"Q?" become `if .name.skill.ready { … } else { … }` (the fallback after "/"), groups and
 * blocks the same; waits `wait(frames)`. Without a "PU" in it, whoever wears Archaic Petra
 * (`petra`) picks up Crystallize shards as the simulator has it (crystallizeShards.ts): on its own
 * dashes, and with one more before the next member comes in while a shard is there.
 */
export function rotationToGcsim({
  text,
  opener = '',
  members,
  petra = [],
  constellations = {},
  gender,
}: {
  text: string
  opener?: string
  members: readonly RotationMember[]
  petra?: readonly CharacterKey[]
  constellations?: Partial<Record<CharacterKey, number>>
  gender?: GenderKey
}): GcsimExport {
  const notes: string[] = []
  const noted = new Set<string>()
  const note = (s: string) => {
    if (noted.has(s)) return
    noted.add(s)
    notes.push(s)
  }
  const nameOf = (key: CharacterKey) => gcsimCharacterName(key, gender)
  const shownName = (key: CharacterKey) =>
    members.find((m) => m.characterKey === key)?.name ?? key
  const rotation = parseRotation(text, members)
  const first = opener.trim() ? parseRotation(opener, members) : undefined
  const picksByHand = [...(first?.steps ?? []), ...rotation.steps].some((s) =>
    s.actions.some(picksShard)
  )
  const fetchers = picksByHand ? [] : petra
  /** Any dash picks up a shard, whose shield starts the Geo resonance */
  const geoTeam =
    !picksByHand &&
    members.length === 4 &&
    members.filter((m) => getCharEle(m.characterKey) === 'geo').length >= 2

  const { shardAfter, forms, skips } = playedForGcsim(
    { ...rotation, ...(first && { opener: first.steps }) },
    members.map((m) => m.characterKey),
    fetchers,
    constellations
  )
  /** Mavuika's Skill on cooldown in her blessing: gcsim waits for the cooldown without `recast` */
  const switches = (a: RotationAction) =>
    forms.get(a) === 'recastBike' || forms.get(a) === 'recastRing'
  /** Fischl's Skill with Oz out: the same */
  const recalls = (a: RotationAction) => forms.get(a) === 'recast'
  /** Her Scale counts how far the others move, which gcsim takes only as written */
  const scaled = [...(first?.steps ?? []), ...rotation.steps].some(
    (s) =>
      s.characterKey === 'Iansan' &&
      s.actions.some((a) =>
        [a, ...(a.otherwise ?? [])].some((b) => b.kind === 'burst')
      )
  )

  /** One action as gcsim's verb and settings ("attack:4", "skill[hold=1]"); wait: a line (`after` it) */
  const actionOf = (
    key: CharacterKey,
    a: RotationAction
  ): { part: string; after?: string } | { line: string } | undefined => {
    const who = shownName(key)
    const moved: [string, number | undefined][] = [
      [
        'movement',
        a.movement ??
          (scaled && key !== 'Iansan' ? DEFAULT_MOVEMENT : undefined),
      ],
    ]
    switch (a.kind) {
      case 'normal': {
        const count = a.count ?? 1
        const hits = a.from && a.from > 1 ? count - a.from + 1 : count
        if (hits < 1) return undefined
        return { part: `attack${params(moved)}${hits > 1 ? `:${hits}` : ''}` }
      }
      case 'skill': {
        const unseal = doomOf.get(a)
        if (unseal !== undefined)
          return { part: `skill${params([['unseal', unseal], ...moved])}` }
        if (a.foresight)
          note(
            `${who}: ${a.text}: gcsim has no Subtle Foresight order (a plain Skill)`
          )
        if (a.assumeReset)
          note(`${who}: ${a.text}: played as a Skill used when ready`)
        if (crushTap.has(a)) return { part: `skill${params(moved)}, skill` }
        if (key === 'Beidou' && a.hold)
          note(
            `${who}: ${a.text}: gcsim has its stacks, not the time it is held`
          )
        return {
          part: `skill${params([
            [
              'hold',
              a.hold && a.stacks === undefined && !a.short && key !== 'Beidou'
                ? key === 'Kirara'
                  ? KIRARA_ROLL
                  : 1
                : undefined,
            ],
            [
              'counter',
              a.counter ??
                a.stacks ??
                (key === 'Beidou' && a.hold ? BEIDOU_STACKS : undefined),
            ],
            ['short_hold', a.short ? 1 : undefined],
            ['recast', a.recast || switches(a) || recalls(a) ? 1 : undefined],
            ...moved,
          ])}`,
        }
      }
      case 'burst':
        if (a.onlyShort) note(`${who}: ${a.text}: played as a full Burst`)
        return {
          part: `burst${params([
            ['man_chai_delay', a.manChaiDelay],
            ['prestack', stacked.has(a) ? 1 : undefined],
            ...moved,
          ])}`,
        }
      case 'charged': {
        if (a.ground)
          note(
            `${who}: ${a.text}: gcsim has no ground shot (a plain aimed shot)`
          )
        // (Tartaglia's melee stance: a real Charged Attack)
        if (
          getCharStat(key).weaponType === 'bow' &&
          (key !== 'Tartaglia' || forms.get(a) !== 'melee')
        )
          return {
            part: `aim${params([
              ['bullets', a.bullets],
              ['weakspot', a.weakspot ? 1 : undefined],
              ...moved,
            ])}`,
          }
        if (key === 'Mavuika' && (a.spins || a.final)) {
          const spins = a.spins ?? 1
          // (KQM's C3F: held 6 frames more, so its finisher comes as soon as it can)
          const held = (spinsBefore.get(a) ?? 0) + spins === 3
          return {
            part: [
              ...(moved[0][1] === undefined
                ? [`charge${spins > 1 ? `:${spins}` : ''}`]
                : [
                    `charge${params(moved)}`,
                    ...(spins > 1
                      ? [`charge${spins > 2 ? `:${spins - 1}` : ''}`]
                      : []),
                  ]),
              ...(a.final
                ? [...(held ? ['charge[hold=6]'] : []), 'charge[final=1]']
                : []),
            ].join(', '),
          }
        }
        if (a.beacons)
          note(
            `${who}: ${a.text}: gcsim spends all Gradient Beacons (a plain Charged Attack)`
          )
        return {
          part: `charge${params([
            ['beams', a.beams],
            ['early_cancel', a.cancel ? 1 : undefined],
            ...moved,
          ])}`,
        }
      }
      case 'plunge': {
        if (!a.height) note(`${who}: ${a.text}: written as a high plunge`)
        return {
          part: `${a.height === 'low' ? 'low' : 'high'}_plunge${params([
            // (every plunge of hers has it here)
            ['collision', a.collision ?? (key === 'Varesa' ? 1 : undefined)],
            ['short', a.short ? 1 : undefined],
            ['man_chai_delay', a.manChaiDelay],
            ...moved,
          ])}`,
        }
      }
      case 'dash':
        return {
          part: `dash${params([
            ['pickup_droplets', a.pickup],
            ['charge_cancel', earlyDash.has(a) ? 1 : undefined],
            ...moved,
          ])}`,
        }
      case 'jump':
        return { part: `jump${params(moved)}` }
      case 'swap':
        return { part: 'swap' }
      case 'wait': {
        if (a.shard) return { line: `pick_up_crystallize("${a.shard}");` }
        const f = frames(a.count ?? 0)
        const tries = skips.get(a)
        if (tries) {
          note(`${who}: ${a.text}: gcsim delays her clouds, kqmsim doesn't`)
          // (her walk takes 1 frame)
          return {
            part: `walk[skip_ticks=${tries}]`,
            after: f > 1 ? `wait(${f - 1});` : undefined,
          }
        }
        return a.walk || surfs.has(a)
          ? {
              part: `walk${params([
                ['f', f],
                ['movement', a.movement],
              ])}`,
            }
          : { line: `wait(${f});` }
      }
    }
  }

  /**
   * Anastasya's Palestar Edict: Doom, the Skill she taps after her Burst on a visit that began
   * with her held Skill (Honor): kqmsim plays it as `skill[unseal=N]`, N the party place of the
   * member it unseals (a plain skill is her first Skill again, on its cooldown). Dooms unseal the
   * others in party order, up to the three of them.
   */
  const doomOf = new Map<RotationAction, number>()
  const unsealed = members
    .map((m, i) => ({ key: m.characterKey, place: i + 1 }))
    .filter((m) => m.key !== 'Anastasya')
  for (const step of [...(first?.steps ?? []), ...rotation.steps]) {
    if (step.characterKey !== 'Anastasya') continue
    let honor = false
    let burst = false
    let dooms = 0
    for (const a of step.actions) {
      if (a.kind === 'skill' && a.hold && !burst) honor = true
      else if (a.kind === 'burst' && honor) burst = true
      else if (
        a.kind === 'skill' &&
        !a.hold &&
        burst &&
        dooms < unsealed.length
      )
        doomOf.set(a, unsealed[dooms++].place)
    }
  }
  /**
   * Mavuika on her Flamestrider: the spins before a Charged Attack that goes on with them, and the
   * dashes cut short by the next one (`charge_cancel`), after a spin's first hit or its finisher
   */
  const spinsBefore = new Map<RotationAction, number>()
  const earlyDash = new Set<RotationAction>()
  for (const step of [...(first?.steps ?? []), ...rotation.steps]) {
    if (step.characterKey !== 'Mavuika') continue
    let spins = 0
    let riding = false
    step.actions.forEach((a, i) => {
      if (a.kind === 'skill')
        riding = switches(a) ? forms.get(a) === 'recastBike' : !!a.hold
      if (a.kind === 'burst' || a.spins || a.final) riding = true
      if (a.kind === 'charged') {
        spinsBefore.set(a, spins)
        spins = a.final ? 0 : spins + (a.spins ?? 1)
        return
      }
      const before = step.actions[i - 1]
      if (
        a.kind === 'dash' &&
        riding &&
        before?.kind === 'charged' &&
        (before.final || spins === 1) &&
        step.actions[i + 1]?.kind === 'charged'
      )
        earlyDash.add(a)
      spins = 0
    })
  }
  /** The last of Linnea's four Es for her Million Ton Crush: gcsim waits for a fifth */
  const crushTap = new Set<RotationAction>()
  for (const step of [...(first?.steps ?? []), ...rotation.steps]) {
    if (step.characterKey !== 'Linnea') continue
    let taps = 0
    step.actions.forEach((a, i) => {
      taps = a.kind === 'skill' ? taps + 1 : 0
      if (taps === 4 && step.actions[i + 1]?.kind !== 'skill') crushTap.add(a)
    })
  }
  /** Mualani's waits while she surfs, which gcsim has as a walk: Wave Momentum comes in no `wait` */
  const surfs = new Set<RotationAction>()
  for (const step of [...(first?.steps ?? []), ...rotation.steps]) {
    if (step.characterKey !== 'Mualani') continue
    let surfing = false
    for (const a of step.actions) {
      if (a.kind === 'skill') surfing = !surfing
      if (a.kind === 'wait' && surfing && !a.shard) surfs.add(a)
    }
  }
  /** Itto's Bursts out of an attack: the stack an N1 leaves him, which gcsim gives if asked only */
  const stacked = new Set<RotationAction>()
  for (const step of [...(first?.steps ?? []), ...rotation.steps]) {
    if (step.characterKey !== 'AratakiItto') continue
    step.actions.forEach((a, i) => {
      if (a.kind === 'burst' && step.actions[i - 1]?.kind === 'normal')
        stacked.add(a)
    })
  }
  /** Each member's latest action written */
  const latest = new Map<CharacterKey, RotationAction>()
  /** An action played for certain (its "?" dropped inside its if), its Doom kept */
  const plain = (a: RotationAction): RotationAction => {
    const copy = { ...a, optional: false, every: undefined }
    if (shardAfter.has(a)) shardAfter.add(copy)
    if (surfs.has(a)) surfs.add(copy)
    if (stacked.has(a)) stacked.add(copy)
    const form = forms.get(a)
    // (asked whether her Skill is ready, gcsim means the one off cooldown, not the switch)
    if (form !== undefined && !(a.optional && switches(a)))
      forms.set(copy, form)
    const unseal = doomOf.get(a)
    if (unseal !== undefined) doomOf.set(copy, unseal)
    return copy
  }

  const flat = (steps: readonly RotationStep[]): Item[] =>
    steps.flatMap((s) =>
      s.actions.map((action) => ({ characterKey: s.characterKey, action }))
    )
  const abilityOf = (key: CharacterKey, a: RotationAction) =>
    `.${nameOf(key)}.${a.kind === 'burst' ? 'burst' : 'skill'}`
  const ready = (key: CharacterKey, a: RotationAction) =>
    recalls(a)
      ? `(${abilityOf(key, a)}.ready || .${nameOf(key)}.oz)`
      : `${abilityOf(key, a)}.ready`

  /** The counters of the loop's "[every=2]" actions: 0 in the rotations those come round in */
  const counters = new Map<string, { n: number; from: number }>()
  let inLoop = true
  /** Whether this action comes round in the rotation gcsim is in (undefined: in every one) */
  const comesRound = (
    key: CharacterKey,
    { every: n, kind }: RotationAction
  ) => {
    if (!n || !inLoop) return undefined
    const from = first?.steps.some(
      (s) => s.characterKey === key && s.actions.some((a) => a.kind === kind)
    )
      ? 1
      : 0
    const name = `every_${n}${from ? '_later' : ''}`
    counters.set(name, { n, from })
    return `${name} == 0`
  }
  /** When an action is played: in its rotations, and if it is optional once ready */
  const playedWhen = (key: CharacterKey, a: RotationAction) =>
    [comesRound(key, a), a.optional && ready(key, a)]
      .filter(Boolean)
      .join(' && ')

  /** "Q?1": waits for it as long as it may, unless its cooldown is longer */
  const waitFor = (out: Stmt[], key: CharacterKey, a: RotationAction) => {
    const most = patienceFrames(a)
    if (!most) return
    const wait: Stmt = {
      kind: 'for',
      head: waitLoop(abilityOf(key, a), most),
      body: [{ kind: 'line', text: 'wait(1);' }],
    }
    const cond = comesRound(key, a)
    out.push(cond ? { kind: 'if', cond, body: [wait], otherwise: [] } : wait)
  }

  /** Members of `CHARGE_AFTER_SKILL` after their Skill, with no attack since */
  const freed = new Set<CharacterKey>()

  /** Where each block's branch starts: the list around it and how much of it comes before */
  const around = new Map<Stmt[], { list: Stmt[]; end: number }>()
  const branch = (out: Stmt[]): Stmt[] => {
    const list: Stmt[] = []
    around.set(list, { list: out, end: out.length })
    return list
  }
  /** Whether this member is on the field for certain after what a list has */
  const onField = (
    list: Stmt[],
    key: CharacterKey,
    end = list.length
  ): boolean => {
    for (let i = end - 1; i >= 0; i--) {
      const s = list[i]
      if (s.kind !== 'line') return s.kind === 'act' && s.who === key
    }
    const outer = around.get(list)
    return !!outer && onField(outer.list, key, outer.end)
  }

  /** Whether this member may be on the field after what a list has (a branch may not have run) */
  const mayBeOnField = (
    list: Stmt[],
    key: CharacterKey,
    end = list.length
  ): boolean => {
    for (let i = end - 1; i >= 0; i--) {
      const s = list[i]
      if (s.kind === 'act') return s.who === key
      if (s.kind === 'line') continue
      if (mayBeOnField(s.body, key, s.body.length)) return true
      if (s.kind === 'if' && s.otherwise.some((o) => o.kind === 'act'))
        return mayBeOnField(s.otherwise, key)
    }
    const outer = around.get(list)
    return !!outer && mayBeOnField(outer.list, key, outer.end)
  }
  /** Before `next` comes in: a dash to a shard by the Archaic Petra wearer on the field */
  const fetchShard = (out: Stmt[], next: CharacterKey) => {
    for (const who of fetchers) {
      if (who === next || !mayBeOnField(out, who)) continue
      const name = nameOf(who)
      const due = [
        ...(onField(out, who) ? [] : [`.${name}.onfield`]),
        shardDue(name),
      ].join(' && ')
      const last = latest.get(who)
      if (last && shardAfter.has(last))
        out.push({
          kind: 'for',
          head: `let i = 0; i < ${SHARD_WAIT} && ${due} && !${SHARD_THERE}; i = i + 1`,
          body: [{ kind: 'line', text: 'wait(1);' }],
        })
      out.push({
        kind: 'if',
        cond: `${SHARD_THERE} && ${due}`,
        body: [
          { kind: 'act', who, parts: ['dash'] },
          { kind: 'line', text: PICK_UP },
        ],
        otherwise: [],
      })
    }
  }

  /** Plain actions into `out`, one line per member while it stays on the field */
  const put = (out: Stmt[], key: CharacterKey, a: RotationAction) => {
    const cond = comesRound(key, a)
    if (cond) {
      const body = branch(out)
      put(body, key, plain(a))
      out.push({ kind: 'if', cond, body, otherwise: [] })
      return
    }
    const got = actionOf(key, a)
    if (!got) return
    fetchShard(out, key)
    latest.set(key, a)
    if ('line' in got) {
      // (a wait or a pickup that opens a member's turn: they swap in first)
      if (!onField(out, key))
        out.push({ kind: 'act', who: key, parts: ['swap'] })
      out.push({ kind: 'line', text: got.line })
      return
    }
    const last = out[out.length - 1]
    const own = last?.kind === 'act' && last.who === key ? last : undefined
    const parts = [got.part]
    if (
      got.part.startsWith('charge') &&
      chargeNeedsAttack(key) &&
      !freed.has(key) &&
      !own?.parts[own.parts.length - 1]?.startsWith('attack')
    ) {
      note(
        `${shownName(key)}: ${a.text}: gcsim needs a Normal Attack right before it, so one is added`
      )
      parts.unshift('attack')
    }
    if (a.kind === 'skill' && CHARGE_AFTER_SKILL.has(key)) freed.add(key)
    else if (a.kind === 'normal' || a.kind === 'charged') freed.delete(key)
    if (own) own.parts.push(...parts)
    else out.push({ kind: 'act', who: key, parts })
    if (got.after) out.push({ kind: 'line', text: got.after })
    if (a.kind !== 'dash') return
    if (fetchers.includes(key)) out.push({ kind: 'line', text: PICK_UP })
    else if (geoTeam)
      out.push({
        kind: 'if',
        cond: SHARD_THERE,
        body: [{ kind: 'line', text: PICK_UP }],
        otherwise: [],
      })
  }
  const putAll = (out: Stmt[], key: CharacterKey, list: RotationAction[]) => {
    for (const a of list) put(out, key, a)
  }

  const build = (items: Item[]): Stmt[] => {
    const root: Stmt[] = []
    // (the blocks open now, outermost first, each with the list its branch writes into)
    const open: { ref: RotationBlockRef; stmt: Stmt; into: Stmt[] }[] = []
    const gateOf = (id: number) => items.find((i) => i.action.blockLead === id)
    const here = () => (open.length ? open[open.length - 1].into : root)
    for (let i = 0; i < items.length; i++) {
      const { characterKey: key, action: a } = items[i]
      const path = a.blocks ?? []
      // (close what this action is not in, then open what it is)
      let keep = 0
      while (
        keep < open.length &&
        keep < path.length &&
        open[keep].ref.id === path[keep].id
      )
        keep++
      while (open.length > keep) open.pop()
      for (let d = 0; d < path.length; d++) {
        const ref = path[d]
        const top = open[d]
        if (top && top.ref.id === ref.id) {
          if (top.ref.branch !== ref.branch && top.stmt.kind === 'if') {
            top.ref = ref
            top.into = top.stmt.otherwise
          }
          continue
        }
        const gate = ref.condText ? undefined : gateOf(ref.id)
        const cond =
          ref.condText ??
          (gate ? playedWhen(gate.characterKey, gate.action) : '1')
        const parent = d ? open[d - 1].into : root
        if (gate) waitFor(parent, gate.characterKey, gate.action)
        const stmt: Stmt = ref.loop
          ? { kind: 'while', cond, body: branch(parent) }
          : {
              kind: 'if',
              cond,
              body: branch(parent),
              otherwise: branch(parent),
            }
        parent.push(stmt)
        open.push({
          ref,
          stmt,
          into:
            stmt.kind === 'while'
              ? stmt.body
              : ref.branch === 'then'
                ? stmt.body
                : stmt.otherwise,
        })
      }
      const out = here()
      // (a block's gate is ready inside its own block)
      if (a.blockLead !== undefined) {
        put(out, key, plain(a))
        continue
      }
      if (a.optional) waitFor(out, key, a)
      if (a.group !== undefined) {
        const rest: Item[] = []
        while (items[i + 1]?.action.inGroup === a.group) rest.push(items[++i])
        const body = branch(out)
        put(body, key, plain(a))
        for (const r of rest) put(body, r.characterKey, r.action)
        if (!a.optional) out.push(...body)
        else {
          const otherwise = branch(out)
          putAll(otherwise, key, a.otherwise ?? [])
          out.push({ kind: 'if', cond: playedWhen(key, a), body, otherwise })
        }
        continue
      }
      if (a.optional) {
        const body = branch(out)
        put(body, key, plain(a))
        const otherwise = branch(out)
        putAll(otherwise, key, a.otherwise ?? [])
        out.push({ kind: 'if', cond: playedWhen(key, a), body, otherwise })
        continue
      }
      put(out, key, a)
    }
    return root
  }

  const write = (list: Stmt[], depth: number): string[] => {
    const pad = '  '.repeat(depth)
    return list.flatMap((s): string[] => {
      switch (s.kind) {
        case 'act':
          return [`${pad}${nameOf(s.who)} ${s.parts.join(', ')};`]
        case 'line':
          return [`${pad}${s.text}`]
        case 'for':
          return [
            `${pad}for ${s.head} {`,
            ...write(s.body, depth + 1),
            `${pad}}`,
          ]
        case 'while':
          return [
            `${pad}while ${s.cond} {`,
            ...write(s.body, depth + 1),
            `${pad}}`,
          ]
        case 'if':
          return [
            `${pad}if ${s.cond} {`,
            ...write(s.body, depth + 1),
            ...(s.otherwise.length
              ? [`${pad}} else {`, ...write(s.otherwise, depth + 1)]
              : []),
            `${pad}}`,
          ]
      }
    })
  }

  const loop = build(flat(rotation.steps))
  // (the swap back to the member the rotation loops to: not one on the field, or starting it)
  const starts = rotation.steps[0]?.characterKey
  const ends = [...rotation.steps]
    .reverse()
    .find((s) => s.actions.length)?.characterKey
  if (
    rotation.loopsTo &&
    rotation.loopsTo !== starts &&
    rotation.loopsTo !== ends
  ) {
    fetchShard(loop, rotation.loopsTo)
    loop.push({ kind: 'act', who: rotation.loopsTo, parts: ['swap'] })
  } else if (starts) fetchShard(loop, starts)
  for (const [name, { n }] of counters)
    loop.push(
      { kind: 'line', text: `${name} = ${name} + 1;` },
      {
        kind: 'if',
        cond: `${name} == ${n}`,
        body: [{ kind: 'line', text: `${name} = 0;` }],
        otherwise: [],
      }
    )
  inLoop = false
  const before = first ? build(flat(first.steps)) : []
  if (starts) fetchShard(before, starts)
  const active = first?.steps[0]?.characterKey ?? starts
  if (!active) return { script: '', notes }
  const lines = [
    `active ${nameOf(active)};`,
    ...[...counters].map(([name, { from }]) => `let ${name} = ${from};`),
    ...write(before, 0),
    'while 1 {',
    ...write(loop, 1),
    '}',
  ]
  return { script: lines.join('\n'), notes }
}
