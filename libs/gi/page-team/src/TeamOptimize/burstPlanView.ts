import { MAX_BUILD_ER } from '@genshin-optimizer/engine/energy'
import type {
  BurstChoice,
  BurstEvery,
  BurstPlan,
} from '@genshin-optimizer/engine/optimizers/rotation'
import {
  burstMembers,
  cleanAlternative,
} from '@genshin-optimizer/engine/optimizers/rotation'
import type {
  RotationMember,
  RotationWordStep,
} from '@genshin-optimizer/engine/sim'
import type {
  ArtifactSetKey,
  CharacterKey,
  MainStatKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import type {
  BurstBoard,
  ErShort,
  PlanBuilds,
  ReadyBuilds,
} from '@genshin-optimizer/gi/rotation-search'
import { isOther } from '@genshin-optimizer/gi/rotation-search'
import type { TFunction } from 'i18next'
import { shortfallText } from './failureText'

/** How often a Burst is used, within a sentence */
export const cadenceText = (t: TFunction, cadence: number): string => {
  switch (cadence) {
    case 0:
      return t('teamOpt.bursts.never', 'never')
    case 1:
      return t('teamOpt.bursts.every', 'every rotation')
    case 2:
      return t('teamOpt.bursts.every2nd', 'every 2nd')
    case 3:
      return t('teamOpt.bursts.every3rd', 'every 3rd')
    default:
      return t('teamOpt.bursts.everyNth', {
        defaultValue: 'every {{n}}th',
        n: cadence,
      })
  }
}

/** …over its column of the table (`isShort`: on a phone) */
export const cadenceTitle = (
  t: TFunction,
  cadence: number,
  isShort = false
): string => {
  switch (cadence) {
    case 0:
      return t('teamOpt.bursts.columnNever', 'Never')
    case 1:
      return isShort
        ? t('teamOpt.bursts.columnEveryShort', 'Every')
        : t('teamOpt.bursts.columnEvery', 'Every rotation')
    case 2:
      return isShort
        ? t('teamOpt.bursts.column2ndShort', '2nd')
        : t('teamOpt.bursts.column2nd', 'Every 2nd')
    case 3:
      return isShort
        ? t('teamOpt.bursts.column3rdShort', '3rd')
        : t('teamOpt.bursts.column3rd', 'Every 3rd')
    default:
      return isShort
        ? t('teamOpt.bursts.columnNthShort', {
            defaultValue: '{{n}}th',
            n: cadence,
          })
        : t('teamOpt.bursts.columnNth', {
            defaultValue: 'Every {{n}}th',
            n: cadence,
          })
  }
}

/** One member's Burst in a plan */
export interface PlanBurst {
  characterKey: CharacterKey
  name: string
  /** It is used every nth rotation (0: never) */
  every: number
  /** What is played in its place in the others ('': nothing) */
  instead: string
}

/** The members whose Bursts a plan changes, in the order they play (the table's) */
export const changedBursts = (
  { choices }: BurstPlan,
  names: readonly RotationMember[]
): PlanBurst[] =>
  (Object.entries(choices) as [CharacterKey, BurstChoice][]).map(
    ([characterKey, choice]) => ({
      characterKey,
      name:
        names.find((m) => m.characterKey === characterKey)?.name ??
        characterKey,
      every: choice.cadence,
      instead: insteadIn(choice, ''),
    })
  )

const insteadIn = ({ cadence, instead }: BurstChoice, written: string) =>
  cadence === 1 ? '' : cleanAlternative(instead ?? written)

/** A plan in words: "Bennett every 2nd, Furina never (N3 CA instead)" */
export const planText = (
  t: TFunction,
  plan: BurstPlan,
  names: readonly RotationMember[]
): string => {
  if (isOther(plan)) return t('teamOpt.bursts.otherRotation', 'Other rotation')
  const changes = changedBursts(plan, names)
  if (!changes.length) return t('teamOpt.search.yourRotation', 'Your rotation')
  return changes
    .map(({ name, every, instead }) =>
      instead
        ? t('teamOpt.bursts.changeInstead', {
            defaultValue: '{{name}} {{often}} ({{actions}} instead)',
            name,
            often: cadenceText(t, every),
            actions: instead,
          })
        : `${name} ${cadenceText(t, every)}`
    )
    .join(', ')
}

/** A cadence as it is said: more than one Burst a rotation is every rotation */
const wholeRotations = (every: number) =>
  every > 0 ? Math.max(1, Math.round(every)) : 0

/** Every Burst of a plan: as its builds' play counted them, else as they are set */
export function planBursts(
  plan: BurstPlan,
  { rows }: BurstBoard,
  names: readonly RotationMember[],
  builds?: PlanBuilds
): PlanBurst[] {
  const measured = builds?.shown && builds.every
  if (isOther(plan))
    return burstMembers({ text: plan.text, names, every: measured }).map(
      ({ now, ...member }) => ({ ...member, every: now })
    )
  return rows.map(({ member: { characterKey, name, now, instead } }) => {
    const choice = plan.choices[characterKey] ?? { cadence: now }
    return {
      characterKey,
      name,
      every:
        choice.cadence &&
        wholeRotations(measured?.[characterKey] ?? choice.cadence),
      instead: insteadIn(choice as BurstChoice, instead),
    }
  })
}

export const everyOf = (bursts: readonly PlanBurst[]): BurstEvery =>
  Object.fromEntries(bursts.map((b) => [b.characterKey, b.every]))

export type MainSlot = 'sands' | 'goblet' | 'circlet'
const mainSlots: readonly MainSlot[] = ['sands', 'goblet', 'circlet']

/** What a member wears in builds that were found */
export interface MemberGear {
  weapon?: { key: WeaponKey; refinement: number }
  /** Its set bonuses: 2 or 4 pieces */
  sets: Partial<Record<ArtifactSetKey, number>>
  mains: Partial<Record<MainSlot, MainStatKey>>
  /** Its own artifacts (Team optimize) */
  artifacts?: string[]
}

export function memberGear(
  database: ArtCharDatabase,
  result: ReadyBuilds['result'],
  characterKey: CharacterKey
): MemberGear | undefined {
  if (!('weapons' in result)) {
    const build = result.builds[characterKey]
    if (!build) return undefined
    const { weapon, sets, mains } = build
    return {
      weapon,
      sets,
      mains: Object.fromEntries(mainSlots.map((slot) => [slot, mains[slot]])),
    }
  }
  const own = result.builds[characterKey]
  if (!own) return undefined
  const weapon = database.weapons.get(result.weapons[characterKey])
  const artifacts = Object.values(own).filter((id): id is string => !!id)
  const worn: Partial<Record<ArtifactSetKey, number>> = {}
  for (const id of artifacts) {
    const setKey = database.arts.get(id)?.setKey
    if (setKey) worn[setKey] = (worn[setKey] ?? 0) + 1
  }
  return {
    ...(weapon && {
      weapon: { key: weapon.key, refinement: weapon.refinement },
    }),
    sets: Object.fromEntries(
      Object.entries(worn).flatMap(([k, n]) =>
        n >= 2 ? [[k, n >= 4 ? 4 : 2]] : []
      )
    ),
    mains: Object.fromEntries(
      mainSlots.flatMap((slot) => {
        const main = database.arts.get(own[slot])?.mainStatKey
        return main ? [[slot, main]] : []
      })
    ),
    artifacts,
  }
}

/** A member in a plan's builds: what it wears and needs, and what of that is new */
export interface GearRow {
  characterKey: CharacterKey
  name: string
  gear?: MemberGear
  /** The Energy Recharge it needs (%), and in the rotation as it is */
  er?: number
  erBefore?: number
  isNewWeapon: boolean
  areNewSets: boolean
  /** Main stats it has instead of others */
  mains: { slot: MainSlot; from: MainStatKey; to: MainStatKey }[]
  /** Artifacts it did not wear before */
  newArtifacts: number
}

const sameSets = (a: MemberGear['sets'], b: MemberGear['sets']) => {
  const key = (sets: MemberGear['sets']) =>
    Object.entries(sets)
      .map(([k, n]) => `${k}${n}`)
      .sort()
      .join()
  return key(a) === key(b)
}

/** Everyone's gear and needs in a plan's builds, against the rotation's as it is (`before`) */
export function gearRows(
  database: ArtCharDatabase,
  names: readonly RotationMember[],
  builds: PlanBuilds | undefined,
  before: PlanBuilds | undefined
): GearRow[] {
  if (!builds?.shown) return []
  return names.map(({ characterKey, name }) => {
    const gear = memberGear(database, builds.result, characterKey)
    const old = before?.shown
      ? memberGear(database, before.result, characterKey)
      : undefined
    const isComparable = !!gear && !!old && before !== builds
    return {
      characterKey,
      name,
      gear,
      er: builds.er?.[characterKey],
      erBefore: before?.er?.[characterKey],
      isNewWeapon:
        isComparable &&
        (gear.weapon?.key !== old.weapon?.key ||
          gear.weapon?.refinement !== old.weapon?.refinement),
      areNewSets: isComparable && !sameSets(gear.sets, old.sets),
      mains: isComparable
        ? mainSlots.flatMap((slot) => {
            const from = old.mains[slot]
            const to = gear.mains[slot]
            return from && to && from !== to ? [{ slot, from, to }] : []
          })
        : [],
      newArtifacts: isComparable
        ? (gear.artifacts ?? []).filter((id) => !old.artifacts?.includes(id))
            .length
        : 0,
    }
  })
}

/** How much more DPS builds do than others; undefined: one of them has none that counts */
export const gainOf = (
  builds: PlanBuilds | undefined,
  over: PlanBuilds | undefined
): number | undefined =>
  builds?.shown &&
  !builds.short &&
  over?.shown &&
  !over.short &&
  over.shown.dps > 0
    ? builds.shown.dps / over.shown.dps - 1
    : undefined

/** An Energy Recharge need as it is shown (%); undefined: none, or more than any build has */
export const shownEr = (er: number | undefined): number | undefined =>
  er !== undefined && er <= MAX_BUILD_ER ? Math.round(er) : undefined

/**
 * Why no builds have the Energy Recharge a plan needs: who falls short of it, or which other minimum
 * is out of reach with it
 */
export function shortReasons(
  t: TFunction,
  { short = {}, failure }: Pick<PlanBuilds, 'short' | 'failure'>,
  names: readonly RotationMember[]
): string[] {
  const below: string[] = []
  const beside: string[] = []
  for (const { characterKey, name } of names) {
    const own = short[characterKey]
    if (!own) continue
    const needs = Math.round(own.needs)
    const reached = Math.round(own.reached)
    if (own.needs > MAX_BUILD_ER)
      below.push(
        t('teamOpt.search.yoursShortNever', {
          defaultValue: '{{name}} can’t have a Burst ready in time',
          name,
        })
      )
    else if (reached < needs)
      below.push(
        t('teamOpt.search.yoursShortMember', {
          defaultValue: '{{name}} needs {{needs}}% and has {{reached}}%',
          name,
          needs,
          reached,
        })
      )
    else {
      const missed =
        failure?.type === 'requirements'
          ? failure.shortfalls[characterKey]
          : undefined
      beside.push(
        [
          t('teamOpt.bursts.shortBeside', {
            defaultValue:
              'With the {{er}}% Energy Recharge {{name}} needs, another minimum you set is out of reach',
            er: needs,
            name,
          }),
          missed?.map((own) => shortfallText(own, t)).join(', '),
        ]
          .filter(Boolean)
          .join(': ')
      )
    }
  }
  return [
    ...(below.length
      ? [
          t('teamOpt.bursts.planShort', {
            defaultValue: 'Not enough Energy Recharge: {{members}}.',
            members: below.join(', '),
          }),
        ]
      : []),
    ...beside.map((text) => `${text}.`),
  ]
}

/** The same for one line: the Energy Recharge each of them needs */
export const shortNeeds = (
  t: TFunction,
  short: ErShort,
  names: readonly RotationMember[]
): string =>
  names
    .flatMap(({ characterKey, name }) => {
      const er = shownEr(short[characterKey]?.needs)
      return er === undefined
        ? []
        : t('teamOpt.bursts.needs', {
            defaultValue: '{{name}} needs {{er}}% ER',
            name,
            er,
          })
    })
    .join(', ')

/** A rotation shown with the words another one had and it doesn't, where they were */
export interface ComparedSteps {
  steps: RotationWordStep[]
  /** Per step, which of its words are those */
  gone: boolean[][]
  /** It is not the same rotation */
  isChanged: boolean
}

/** The pairs of `a` and `b` that weigh the most together, in both their orders */
function matched<T>(
  a: readonly T[],
  b: readonly T[],
  weigh: (x: T, y: T) => number
): [number, number][] {
  const best = Array.from({ length: a.length + 1 }, () =>
    new Array<number>(b.length + 1).fill(0)
  )
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--) {
      const weight = weigh(a[i], b[j])
      best[i][j] = Math.max(
        best[i + 1][j],
        best[i][j + 1],
        weight > 0 ? weight + best[i + 1][j + 1] : 0
      )
    }
  const pairs: [number, number][] = []
  for (let i = 0, j = 0; i < a.length && j < b.length; ) {
    const weight = weigh(a[i], b[j])
    if (weight > 0 && best[i][j] === weight + best[i + 1][j + 1])
      pairs.push([i++, j++])
    else if (best[i + 1][j] >= best[i][j + 1]) i++
    else j++
  }
  return pairs
}

const sameWords = (a: readonly string[], b: readonly string[]) =>
  matched(a, b, (x, y) => (x === y ? 1 : 0))

/**
 * A rotation beside the one it was made of (`from`): what that one had in the places it kept is
 * put back in, marked (`gone`). Not a word that is still in what stands there now ("Q", "Q/N1").
 */
export function comparedSteps(
  steps: readonly RotationWordStep[],
  from: readonly RotationWordStep[]
): ComparedSteps {
  const out: ComparedSteps = { steps: [], gone: [], isChanged: false }
  const put = (step: RotationWordStep, words: [string, boolean][]) => {
    out.steps.push({ ...step, words: words.map(([word]) => word) })
    out.gone.push(words.map(([, gone]) => gone))
  }
  const wordsOf = (now: readonly string[], before: readonly string[]) => {
    const words: [string, boolean][] = []
    let [i, j] = [0, 0]
    for (const [a, b] of [
      ...sameWords(now, before),
      [now.length, before.length],
    ]) {
      const fresh = now.slice(i, a)
      if (fresh.length || b > j) out.isChanged = true
      for (const word of before.slice(j, b))
        if (!fresh.some((w) => w.includes(word))) words.push([word, true])
      words.push(...fresh.map((w): [string, boolean] => [w, false]))
      if (a < now.length) words.push([now[a], false])
      ;[i, j] = [a + 1, b + 1]
    }
    return words
  }
  let [i, j] = [0, 0]
  for (const [a, b] of [
    ...matched(steps, from, (x, y) =>
      x.characterKey === y.characterKey
        ? 1 + sameWords(x.words, y.words).length
        : 0
    ),
    [steps.length, from.length],
  ]) {
    if (a > i || b > j) out.isChanged = true
    for (const step of from.slice(j, b))
      put(
        step,
        step.words.map((w) => [w, true])
      )
    for (const step of steps.slice(i, a))
      put(
        step,
        step.words.map((w) => [w, false])
      )
    if (a < steps.length) put(steps[a], wordsOf(steps[a].words, from[b].words))
    ;[i, j] = [a + 1, b + 1]
  }
  return out
}
