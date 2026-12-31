import { kqmMemberConstellation } from '@genshin-optimizer/engine/optimizers/kqm'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOptKqm } from '@genshin-optimizer/gi/db'
import type { ComboInvestments } from '@genshin-optimizer/gi/team-play'
import { MAX_COMBO_POOL } from '@genshin-optimizer/gi/team-play'
import { useCallback, useMemo, useState } from 'react'
import { defaultComboPart } from './kqmVersionCombos'

type ByMember<T> = Partial<Record<CharacterKey, T>>

interface Picked extends ComboInvestments {
  pool: CharacterKey[]
  /** In every team */
  locked: CharacterKey[]
  /** The steps written by hand for those added */
  parts: ByMember<string>
}

const without = <T>(record: ByMember<T>, key: CharacterKey): ByMember<T> => {
  const { [key]: _, ...rest } = record
  return rest as ByMember<T>
}

/** A value ticked, or unticked while another one is; nothing kept for the usual one alone */
function toggled<T>(
  record: ByMember<T[]>,
  key: CharacterKey,
  value: T,
  usual: T,
  order: (value: T) => number
): ByMember<T[]> {
  const now = record[key] ?? [usual]
  const next = now.includes(value)
    ? now.filter((v) => v !== value)
    : // (by `order` alone: a sort puts an undefined last, whatever it compares as)
      [...now, value]
        .map((v) => ({ v, at: order(v) }))
        .sort((a, b) => a.at - b.at)
        .map(({ v }) => v)
  if (!next.length) return record
  return next.length === 1 && next[0] === usual
    ? without(record, key)
    : { ...record, [key]: next }
}

/** The characters to combine, which are in every team, and what to compare each at */
export function useComboPool({
  rootMembers,
  rootKqm,
  mainDps,
  familyHints,
}: {
  rootMembers: readonly CharacterKey[]
  rootKqm?: TeamOptKqm
  mainDps?: CharacterKey
  /** Steps those characters have in the family's variants */
  familyHints: ByMember<string>
}) {
  const start = useCallback(
    (): Picked => ({
      pool: [...rootMembers],
      locked: mainDps && rootMembers.length >= 2 ? [mainDps] : [],
      cons: {},
      sig: {},
      parts: {},
    }),
    [rootMembers, mainDps]
  )
  const [picked, setPicked] = useState(start)
  const usualCons = useCallback(
    (k: CharacterKey) => kqmMemberConstellation(k, rootKqm),
    [rootKqm]
  )
  const maxLocked = Math.max(1, rootMembers.length - 1)
  const { pool, locked, cons, sig, parts } = picked
  /** Each added one's step: written by hand, else its usual one */
  const steps = useMemo(
    () =>
      Object.fromEntries(
        pool
          .filter((k) => !rootMembers.includes(k))
          .map((k) => [k, parts[k] ?? defaultComboPart(k, familyHints[k])])
      ) as ByMember<string>,
    [pool, rootMembers, parts, familyHints]
  )
  const investments = useMemo(
    (): ComboInvestments => ({ cons, sig }),
    [cons, sig]
  )
  return {
    pool,
    locked,
    investments,
    parts,
    steps,
    usualCons,
    canAdd: pool.length < MAX_COMBO_POOL,
    canLock: locked.length < maxLocked,
    isChanged:
      pool.length !== rootMembers.length ||
      pool.some((k) => !rootMembers.includes(k)) ||
      locked.join() !== start().locked.join() ||
      Object.keys(cons).length > 0 ||
      Object.keys(sig).length > 0,
    add: (key: CharacterKey) =>
      setPicked((now) =>
        now.pool.includes(key) || now.pool.length >= MAX_COMBO_POOL
          ? now
          : { ...now, pool: [...now.pool, key] }
      ),
    remove: (key: CharacterKey) =>
      setPicked((now) =>
        now.pool.length < 2
          ? now
          : {
              pool: now.pool.filter((k) => k !== key),
              locked: now.locked.filter((k) => k !== key),
              cons: without(now.cons, key),
              sig: without(now.sig, key),
              parts: without(now.parts, key),
            }
      ),
    toggleLock: (key: CharacterKey) =>
      setPicked((now) => ({
        ...now,
        locked: now.locked.includes(key)
          ? now.locked.filter((k) => k !== key)
          : now.locked.length < maxLocked
            ? [...now.locked, key]
            : now.locked,
      })),
    toggleCons: (key: CharacterKey, n: number) =>
      setPicked((now) => ({
        ...now,
        cons: toggled(now.cons, key, n, usualCons(key), (c) => c),
      })),
    toggleSig: (key: CharacterKey, r: number | undefined) =>
      setPicked((now) => ({
        ...now,
        sig: toggled<number | undefined>(
          now.sig,
          key,
          r,
          undefined,
          (v) => v ?? -1
        ),
      })),
    setPart: (key: CharacterKey, part: string) =>
      setPicked((now) => ({ ...now, parts: { ...now.parts, [key]: part } })),
    reset: () => setPicked(start()),
  }
}
export type ComboPool = ReturnType<typeof useComboPool>
