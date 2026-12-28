import type {
  BareGear,
  MemberSubstats,
} from '@genshin-optimizer/engine/optimizers/team'
import {
  memberBareGear,
  previewSubstats,
} from '@genshin-optimizer/engine/optimizers/team'
import {
  followAssumedRotation,
  hasTeamAttacks,
  pagesRotation,
  teamOptMembers,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase, TeamOpt } from '@genshin-optimizer/gi/db'
import { teamRotationScope } from '@genshin-optimizer/gi/db'
import { useDatabase } from '@genshin-optimizer/gi/db-ui'
import { createContext, startTransition, useCallback, useContext } from 'react'
import { useFollowed } from '../TeamOptimize/useFollowed'
import {
  damageInputsKey,
  inventoryRequirementsKey,
} from '../TeamOptimize/useTeamOpt'

/** The stats that count for a member; null: none more than another */
type Useful = MemberSubstats | null

/** After the last change (ms): the team's DPS, asked for sooner, comes first */
const SETTLE = 350
/** For something else to look at in a team that is known already */
const SOON = 40
/** Members' gear, their own and others (saved builds, a result's), kept worked out */
const KEPT = 200

/**
 * The substats that count for a team's members, worked out in the writer's worker for those someone
 * looks at, again after a change that can move them. What was known stays until then.
 */
class UsefulStats {
  /** What each reader's id has, until it is worked out anew */
  private readonly shown = new Map<string, Useful>()
  /** What was found for a member with some gear, while the rest of the team stays as it is */
  private readonly found = new Map<string, Useful>()
  private inputs = ''
  private readonly wanted = new Map<
    string,
    {
      characterKey: CharacterKey
      gear: BareGear | undefined
      readers: Set<() => void>
    }
  >()
  private timer: ReturnType<typeof setTimeout> | undefined
  private stop: (() => void) | undefined
  /** The latest round of work: an older one gives way */
  private round = 0

  constructor(
    private readonly database: ArtCharDatabase,
    private readonly teamId: string
  ) {}

  get(id: string, characterKey: CharacterKey): Useful | undefined {
    const useful = this.shown.get(id)
    if (useful !== undefined) return useful
    return ratable(this.database, this.teamId, characterKey) ? undefined : null
  }

  read(
    id: string,
    characterKey: CharacterKey,
    gear: BareGear | undefined,
    onChange: () => void
  ) {
    let want = this.wanted.get(id)
    if (!want) {
      want = { characterKey, gear, readers: new Set() }
      this.wanted.set(id, want)
      this.later(this.inputs ? SOON : SETTLE)
    }
    const { readers } = want
    readers.add(onChange)
    this.stop ??= this.follow()
    return () => {
      readers.delete(onChange)
      if (!readers.size) this.wanted.delete(id)
      if (this.wanted.size) return
      this.stop?.()
      this.stop = undefined
      clearTimeout(this.timer)
      this.round++
    }
  }

  private follow() {
    const { arts, weapons, builds, buildTcs, chars, teamChars, optConfigs } =
      this.database
    const off = [
      ...[arts, weapons, builds, buildTcs, chars, teamChars, optConfigs].map(
        (manager) => manager.followAny(() => this.later(SETTLE))
      ),
      this.database.teams.follow(this.teamId, () => this.later(SETTLE)),
      followAssumedRotation(this.database, this.teamId, () =>
        this.later(SETTLE)
      ),
    ]
    return () => {
      for (const f of off) f()
    }
  }

  private later(ms: number) {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.work(), ms)
  }

  private async work() {
    const { database, teamId } = this
    const round = ++this.round
    const inputs = inputsOf(database, teamId)
    if (inputs !== this.inputs) this.found.clear()
    this.inputs = inputs
    const members = teamOptMembers(database, teamId)
    for (const [id, { characterKey, gear, readers }] of [...this.wanted]) {
      const member = members.find((m) => m.characterKey === characterKey)
      // (gone, or scrolled past meanwhile)
      if (!member || !readers.size) continue
      const worn = gear ?? memberBareGear(database, member)
      const key = gearId(characterKey, worn)
      let useful = ratable(database, teamId, characterKey)
        ? this.found.get(key)
        : null
      if (useful === undefined) {
        const found = await previewSubstats(
          database,
          teamId,
          database.gender,
          characterKey,
          worn,
          () => round !== this.round
        ).catch(() => undefined)
        if (round !== this.round) return
        useful = found ?? null
        this.keep(this.found, key, useful)
      }
      // (the same stats again: nothing drawn anew)
      if (JSON.stringify(this.shown.get(id)) === JSON.stringify(useful))
        continue
      this.keep(this.shown, id, useful)
      // (it comes on its own, a member at a time: a page being drawn meanwhile isn't begun again)
      startTransition(() => {
        for (const onChange of [...readers]) onChange()
      })
    }
  }

  private keep(kept: Map<string, Useful>, id: string, useful: Useful) {
    kept.delete(id)
    kept.set(id, useful)
    if (kept.size <= KEPT) return
    for (const old of kept.keys())
      if (!this.wanted.has(old)) {
        kept.delete(old)
        return
      }
  }
}

/**
 * Whether a member has something its stats can count for: a target, or its team a rotation (its
 * own, or the one assumed for it)
 */
function ratable(
  database: ArtCharDatabase,
  teamId: string,
  characterKey: CharacterKey
) {
  if (hasTeamAttacks(pagesRotation(database, teamId))) return true
  return !!database.teams.get(teamId)?.loadoutData.some((datum) => {
    const member = database.teamChars.get(datum?.teamCharId)
    const target =
      member?.key === characterKey &&
      database.optConfigs.get(member.optConfigId)?.optimizationTarget
    return target && !teamRotationScope(target)
  })
}

const attacksKeys = new WeakMap<TeamOpt['attacks'], string>()
/** What decides which stats count, but for the member's gear */
function inputsOf(database: ArtCharDatabase, teamId: string) {
  const teamOpt = database.teams.get(teamId)?.teamOpt
  const played = pagesRotation(database, teamId)?.attacks
  let attacks = played && attacksKeys.get(played)
  if (played && attacks === undefined) {
    attacks = JSON.stringify(played)
    attacksKeys.set(played, attacks)
  }
  return JSON.stringify([
    database.gender,
    attacks,
    teamOpt && [
      teamOpt.onField,
      teamOpt.bonusStats,
      teamOpt.extraBuffsOff,
      teamOpt.energySource,
      teamOpt.energyCalculator,
      teamOpt.weaponEnergy,
    ],
    teamOptMembers(database, teamId).map(({ teamChar }) => {
      const target = database.optConfigs.get(
        teamChar.optConfigId
      )?.optimizationTarget
      return [
        target ?? null,
        target?.[0] === 'custom' &&
          teamChar.customMultiTargets[+target[1]]?.targets,
      ]
    }),
    inventoryRequirementsKey(database, teamId),
    damageInputsKey(database, teamId),
  ])
}

/** A member with some gear, as text: the same for the same */
const gearId = (
  characterKey: CharacterKey,
  { weapon, sets, mains }: BareGear
) =>
  JSON.stringify([
    characterKey,
    weapon && [weapon.key, weapon.refinement, weapon.level, weapon.ascension],
    Object.entries(sets)
      .filter(([, n]) => n)
      .sort(),
    mains.map(({ key, rarity, level }) => [key, rarity, level]).sort(),
  ])

const stores = new WeakMap<ArtCharDatabase, Map<string, UsefulStats>>()
function storeOf(database: ArtCharDatabase, teamId: string) {
  let teams = stores.get(database)
  if (!teams) stores.set(database, (teams = new Map()))
  let store = teams.get(teamId)
  if (!store) teams.set(teamId, (store = new UsefulStats(database, teamId)))
  return store
}

/** A rotation is being played for the team shown, which has none: `useAssumedRotation` */
export const AssumingRotation = createContext(false)

/**
 * The substats that count for a member with the gear it has, or with `gear`. Undefined until they
 * are known (or never, without `wanted`), null without a rotation or a target to count them for.
 */
export function useUsefulStats(
  teamId: string,
  characterKey: CharacterKey,
  gear?: BareGear,
  wanted = true
): MemberSubstats | null | undefined {
  const store = storeOf(useDatabase(), teamId)
  const id = gear ? gearId(characterKey, gear) : characterKey
  // biome-ignore lint/correctness/useExhaustiveDependencies: `id` says what `gear` holds
  const read = useCallback(
    (onChange: () => void) =>
      wanted ? store.read(id, characterKey, gear, onChange) : () => {},
    [store, id, wanted]
  )
  const useful = useFollowed(read, () => store.get(id, characterKey))
  // (its own target's give way to the team's damage once that rotation is played)
  const assuming = useContext(AssumingRotation)
  return assuming && (!useful || useful.by === 'target') ? undefined : useful
}
