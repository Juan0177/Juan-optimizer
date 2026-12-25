import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharStat } from '@genshin-optimizer/gi/stats'
import { Cooldowns, type LaterSpend } from './cooldowns'
import { sacrificialPassive } from './sacrificial'
import { CUTTING_SET, type WornGear } from './wornGear'

/** Picks one of several outcomes by their chances (they sum to 1): its index */
export type PickOutcome = (
  chances: readonly number[],
  asked: PickedReset
) => number

/** Whose resets a pick is of, and when: its frame and written rotation (-1: the opener) */
export interface PickedReset {
  member: string
  rotation: number
  t: number
}

export const likeliest = (chances: readonly number[]) =>
  chances.indexOf(Math.max(...chances))

/** One way a member's resets may have fallen: its chance, its cooldowns and its weapon's own */
interface Fall {
  chance: number
  cooldowns: Cooldowns
  /** The same without the set's cuts for who wears it, with them for who doesn't (none yet: alike) */
  uncut?: Cooldowns
  weaponReady: number
  /** The play's own: no reset, by a member that holds no such weapon */
  own: boolean
}

/**
 * The members' cooldowns. Whether a Sacrificial weapon reset its wielder's Skill stays open: every
 * way it may have fallen is kept with its chance, and one is picked only once the play asks for a
 * cooldown they answer differently (`noticed`). So a reset that changes nothing never splits the
 * play. A member that holds none is followed as if it did: a play that notices nothing there is
 * the play with one too. So are Thundering Fury's cuts, for its wearers and for the others.
 */
export class TeamCooldowns {
  private byMember = new Map<string, Fall[]>()
  private settled = new Set<string>()
  /** The members whose play goes by whether it wears the cutting set */
  private cutsNoted = new Set<string>()

  constructor(
    private capacity: (key: string) => number,
    private pick: (chances: readonly number[], member: string) => number,
    private gear: WornGear
  ) {}

  private falls(member: string) {
    let falls = this.byMember.get(member)
    if (!falls) {
      const cooldowns = new Cooldowns(this.capacity)
      falls = [{ chance: 1, cooldowns, weaponReady: 0, own: true }]
      this.byMember.set(member, falls)
    }
    return falls
  }

  private ask<T>(member: string, read: (fall: Fall) => T): T {
    const answer = this.settle(member, read)
    const falls = this.falls(member)
    const own = falls.find((fall) => fall.own)
    if (
      (own ? [own] : falls).some(
        (fall) =>
          fall.uncut && read({ ...fall, cooldowns: fall.uncut }) !== answer
      )
    ) {
      this.gear.wearsSet(member as CharacterKey, CUTTING_SET)
      this.cutsNoted.add(member)
      for (const fall of falls) delete fall.uncut
    }
    return answer
  }

  /** The play's answer: ways its resets fell that answer otherwise are none of its own from here */
  private settle<T>(member: string, read: (fall: Fall) => T): T {
    const falls = this.falls(member)
    if (falls.length === 1) return read(falls[0])
    const byAnswer = new Map<T, Fall[]>()
    for (const fall of falls) {
      const own = read(fall)
      const same = byAnswer.get(own)
      if (same) same.push(fall)
      else byAnswer.set(own, [fall])
    }
    const answers = [...byAnswer]
    if (answers.length === 1) return answers[0][0]
    this.gear.noticeResets(member as CharacterKey)
    for (const [answer, same] of answers) {
      const own = same.find((fall) => fall.own)
      if (!own) continue
      this.settled.add(member)
      this.byMember.set(member, [own])
      return answer
    }
    const chances = answers.map(([, same]) =>
      same.reduce((sum, { chance }) => sum + chance, 0)
    )
    const picked = this.pick(chances, member)
    const [answer, left] = answers[picked]
    this.byMember.set(
      member,
      left.map((fall) => ({ ...fall, chance: fall.chance / chances[picked] }))
    )
    return answer
  }

  private each(key: string, act: (cooldowns: Cooldowns) => void) {
    for (const { cooldowns, uncut } of this.falls(memberOf(key))) {
      act(cooldowns)
      if (uncut) act(uncut)
    }
  }

  readyAt(key: string, now: number) {
    return this.ask(memberOf(key), (f) => f.cooldowns.readyAt(key, now))
  }

  readyAhead(key: string, now: number) {
    return this.ask(memberOf(key), (f) => f.cooldowns.readyAhead(key, now))
  }

  spend(key: string, now: number, duration: number) {
    this.each(key, (c) => c.spend(key, now, duration))
  }

  spendLater(spend: LaterSpend) {
    this.each(spend.key, (c) => c.spendLater(spend))
  }

  start(spend: LaterSpend, duration: number) {
    this.each(spend.key, (c) => c.start(spend, duration))
  }

  set(key: string, now: number, duration: number) {
    this.each(key, (c) => c.set(key, now, duration))
  }

  restart(key: string, now: number, duration: number) {
    this.each(key, (c) => c.restart(key, now, duration))
  }

  reduce(key: string, now: number, frames: number) {
    this.each(key, (c) => c.reduce(key, now, frames))
  }

  /** The cutting set's cut, for a member whether it wears it or not */
  cutBySet(key: string, now: number, frames: number) {
    const member = memberOf(key)
    const worn = this.gear.peek(member as CharacterKey, `${CUTTING_SET}#4`)
    const noted = this.cutsNoted.has(member)
    if (noted && !worn) return
    for (const fall of this.falls(member)) {
      if (!noted) fall.uncut ??= fall.cooldowns.copy()
      const cut = worn ? fall.cooldowns : fall.uncut
      cut?.reduce(key, now, frames)
    }
  }

  reset(key: string, now: number, count?: number) {
    this.each(key, (c) => c.reset(key, now, count))
  }

  /** Whether the member's weapon can reset its Skill at `clock`: its own cooldown is over */
  weaponReady(member: string, clock: number) {
    return this.ask(member, (f) => clock >= f.weaponReady)
  }

  /**
   * The weapon resets the Skill (`reset`) by its chance, once its own cooldown is over. `supposed`:
   * the member holds none, and the play stays the one where it never does.
   */
  mayReset(
    member: string,
    now: number,
    clock: number,
    chanceNow: () => number,
    weaponCooldown: number,
    supposed: boolean,
    reset: (cooldowns: Cooldowns) => void
  ) {
    if (this.settled.has(member)) return
    const next = new Map<string, Fall>()
    const add = (fall: Fall) => {
      const ready = fall.weaponReady > clock ? fall.weaponReady : 0
      const id = `${ready} ${fall.cooldowns.leftAt(now)} ${fall.uncut?.leftAt(now)}`
      const same = next.get(id)
      if (same) {
        same.chance += fall.chance
        same.own ||= fall.own
      } else next.set(id, fall)
    }
    for (const fall of this.falls(member)) {
      const chance = clock >= fall.weaponReady ? chanceNow() : 0
      if (chance > 0) {
        const cooldowns = fall.cooldowns.copy()
        reset(cooldowns)
        const uncut = fall.uncut?.copy()
        if (uncut) reset(uncut)
        add({
          chance: fall.chance * chance,
          cooldowns,
          uncut,
          weaponReady: clock + weaponCooldown,
          own: false,
        })
      }
      if (chance < 1)
        add({
          ...fall,
          chance: fall.chance * (1 - chance),
          own: supposed && fall.own,
        })
    }
    this.byMember.set(member, [...next.values()])
  }
}

const memberOf = (key: string) => key.slice(0, key.indexOf('.'))

/**
 * The Sacrificial weapons' Composed: their wielders' Skill hits may reset the Skill. The other
 * members that could hold one are followed as if they did, at R5: whatever a lower refinement can
 * reset, it can.
 */
export function createSkillResets({
  cooldowns,
  gear,
  linkedCooldowns,
  members,
  random,
}: {
  cooldowns: TeamCooldowns
  gear: WornGear
  linkedCooldowns: (k: CharacterKey, key: string, t: number) => string[]
  members: readonly CharacterKey[]
  /** Each hit's own draw, decided at once; none: left open (`TeamCooldowns`) */
  random?: () => number
}) {
  const passives = new Map(
    members.flatMap((k) => {
      const refinement = gear.sacrificial(k)
      if (!refinement && getCharStat(k).weaponType === 'polearm') return []
      const passive = sacrificialPassive(refinement ?? 5)
      return [[k, { ...passive, supposed: !refinement }] as const]
    })
  )
  const resetAt = (k: CharacterKey, t: number) => {
    const keys = linkedCooldowns(k, 'skill', t).map((key) => `${k}.${key}`)
    // (a Skill's cooldown that has not started yet: it never does)
    return (own: Cooldowns) => {
      if (!own.cancelLater()) for (const key of keys) own.reset(key, t)
    }
  }
  return {
    /** A Skill hit of `k`'s, `k` on the field: at `t`, `clock` on `k`'s own clock */
    onHit(k: CharacterKey, t: number, clock: number) {
      const passive = passives.get(k)
      if (!passive) return
      const { chance, cooldown, supposed } = passive
      cooldowns.mayReset(
        k,
        t,
        clock,
        random && !supposed ? () => (random() < chance ? 1 : 0) : () => chance,
        cooldown,
        supposed,
        resetAt(k, t)
      )
    },
    /** Whether `assume` would reset `k`'s Skill now (nothing changed) */
    canAssume(k: CharacterKey, clock: number) {
      gear.noticeResets(k)
      return !!gear.sacrificial(k) && cooldowns.weaponReady(k, clock)
    },
    /** "E!": `k`'s weapon resets its Skill now, as a hit would: whether it did, or why not */
    assume(
      k: CharacterKey,
      t: number,
      clock: number
    ): 'reset' | 'none' | 'cooldown' {
      gear.noticeResets(k)
      const passive = passives.get(k)
      if (!passive || passive.supposed) return 'none'
      if (!cooldowns.weaponReady(k, clock)) return 'cooldown'
      cooldowns.mayReset(
        k,
        t,
        clock,
        () => 1,
        passive.cooldown,
        false,
        resetAt(k, t)
      )
      return 'reset'
    },
  }
}

export type SkillResets = ReturnType<typeof createSkillResets>
