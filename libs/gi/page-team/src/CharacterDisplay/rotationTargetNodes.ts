import { notEmpty } from '@genshin-optimizer/common/util'
import type { MemberRotationTarget } from '@genshin-optimizer/engine/optimizers/team'
import { teamOptArtValues } from '@genshin-optimizer/engine/optimizers/team'
import type { MainSubStatKey } from '@genshin-optimizer/gi/consts'
import { allMainSubStatKeys } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  BuildTc,
  ICachedArtifact,
  LoadoutDatum,
  TeamRotationScope,
} from '@genshin-optimizer/gi/db'
import type { NumNode, OptNode } from '@genshin-optimizer/gi/wr'
import {
  constant,
  getBuildTcArtifactData,
  infoMut,
  mapFormulas,
  optimize,
  precompute,
  prod,
  sum,
} from '@genshin-optimizer/gi/wr'

const isStat = (key: string) =>
  allMainSubStatKeys.includes(key as MainSubStatKey)

/** A build's artifact stats and set pieces, as the solvers' `dyn` reads take them */
export function buildDynValues(
  arts: readonly ICachedArtifact[],
  mainStatAssumptionLevel = 0
): Record<string, number> {
  const values: Record<string, number> = {}
  for (const art of arts)
    for (const [key, value] of Object.entries(
      teamOptArtValues(art, mainStatAssumptionLevel)
    ))
      values[key] = (values[key] ?? 0) + value
  return values
}

/** A theorycraft build's artifact stats and sets, likewise */
export function buildTcDynValues(buildTc: BuildTc): Record<string, number> {
  const { art = {}, artSet = {} } = getBuildTcArtifactData(buildTc)
  const values: Record<string, number> = {}
  for (const [key, node] of [...Object.entries(art), ...Object.entries(artSet)])
    if (node && 'operation' in node && node.operation === 'const')
      values[key] = node.value as number
  return values
}

/** The build a loadout uses (a real or theorycraft one), likewise */
export function loadoutDynValues(
  database: ArtCharDatabase,
  loadoutDatum: LoadoutDatum
): Record<string, number> {
  const buildTc =
    loadoutDatum.buildType === 'tc'
      ? database.buildTcs.get(loadoutDatum.buildTcId)
      : undefined
  return buildTc
    ? buildTcDynValues(buildTc)
    : buildDynValues(
        Object.values(database.teams.getLoadoutArtifacts(loadoutDatum)).filter(
          notEmpty
        )
      )
}

/** `nodes` (with a whole build as `dyn`) for the build of `values` */
export function valuesAt(
  nodes: OptNode[],
  values: Readonly<Record<string, number>>
): number[] {
  return precompute(nodes, {}, (r) => r.path[1], 1)([{ values }] as never)
}

/** The rotation's damage per rotation with the build of `values`: the team's and the member's */
export function figuresAt(
  target: MemberRotationTarget,
  values: Readonly<Record<string, number>>
) {
  const [team, member] = valuesAt([target.team, target.member], values)
  return { team, member }
}

/**
 * `nodes` (with a whole build's stats and sets as `dyn` reads) as functions of stats added on
 * top of `base`: each main stat and substat read is `base`'s value plus the extra, the sets are
 * `base`'s (folded), as the optimizers that add rolls to a build take them
 */
export function onTopOf(
  nodes: OptNode[],
  base: Readonly<Record<string, number>>
): OptNode[] {
  const shifted = mapFormulas(
    nodes,
    (f) => f,
    (f) => {
      if (f.operation !== 'read' || f.path[0] !== 'dyn') return f
      const value = base[f.path[1]] ?? 0
      if (!isStat(f.path[1])) return constant(value)
      return value ? sum(constant(value), f) : f
    }
  )
  return optimize(shifted, {}, ({ path: [p] }) => p !== 'dyn')
}

/** A rotation target's formula as DPS (`name` in its info, as the chart labels it) */
export function rotationDps(
  target: MemberRotationTarget,
  scope: TeamRotationScope,
  rotationTime: number,
  name: string
): NumNode {
  // (one name per scope in the info registry, overwritten: no new entry per run)
  return infoMut(prod(1 / rotationTime, target[scope]), {
    path: `teamRotation:${scope}`,
    name,
  })
}

/**
 * A rotation target's requirements, as the optimizers take stat filters (named by their stat,
 * as an unmet one is shown)
 */
export function rotationRequirements(target: MemberRotationTarget) {
  return target.constraints.map(({ value, min, path }) => ({
    value: {
      ...value,
      info: { ...value.info, path: path[path.length - 1] },
    } as NumNode,
    minimum: min,
  }))
}

/** `node` (with a whole build as `dyn`) for each of `builds`, compiled once */
export function evaluateBuilds(
  node: OptNode,
  builds: readonly (readonly ICachedArtifact[])[],
  mainStatAssumptionLevel = 0
): number[] {
  if (!builds.length) return []
  const slots = Math.max(...builds.map((arts) => arts.length), 1)
  const compute = precompute([node], {}, (r) => r.path[1], slots)
  return builds.map(
    (arts) =>
      compute(
        Array.from({ length: slots }, (_, i) => ({
          values: arts[i]
            ? teamOptArtValues(arts[i], mainStatAssumptionLevel)
            : {},
        })) as never
      )[0]
  )
}
