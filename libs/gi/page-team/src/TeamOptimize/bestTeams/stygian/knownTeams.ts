// juanlab: three teams for Stygian Onslaught, the candidate teams known: all that any list asked for has given
import type {
  CharacterKey,
  LocationCharacterKey,
} from '@genshin-optimizer/gi/consts'
import { charKeyToLocCharKey } from '@genshin-optimizer/gi/consts'
import type { Candidate } from '../teamRunner'
import type { Waiting } from './nextTeam'
import { teamId } from './sharing'

/** One of these per team (id), whatever the lists it is in: the runner sets a candidate up once */
export interface KnownTeam extends Waiting {
  candidate: Candidate
}

/**
 * `choose`: the most promising teams of a main with companions of the pool, the best first; for a
 * boss (its index) only some teams can beat, those. `beats`: whether a team can beat each boss
 */
export function createKnownTeams(
  choose: (
    main: CharacterKey,
    pool: CharacterKey[],
    limit: number,
    boss?: number
  ) => Promise<readonly Candidate[]>,
  companions: readonly CharacterKey[],
  beats?: (members: readonly CharacterKey[]) => boolean[]
) {
  const known = new Map<string, KnownTeam>()
  const lists = new Map<string, { limit: number; teams: KnownTeam[] }>()
  const add = (candidate: Candidate): KnownTeam => {
    const { members, score } = candidate
    const main = members[0]!
    const id = teamId(main, members)
    const old = known.get(id)
    if (old) return old
    const characters = members.map(charKeyToLocCharKey)
    const team = {
      id,
      main,
      characters,
      score,
      candidate,
      beats: beats?.(members),
    }
    known.set(id, team)
    return team
  }
  return {
    get: (id: string) => known.get(id),
    all: () => [...known.values()],
    /**
     * The best `limit` teams of the main without some characters, `boss`: of those that can beat it;
     * asked for once, then kept
     */
    async list(
      main: CharacterKey,
      without: readonly LocationCharacterKey[],
      limit: number,
      boss?: number
    ): Promise<KnownTeam[]> {
      const key = [boss ?? '', main, ...without].join('|')
      const kept = lists.get(key)
      if (kept && kept.limit >= limit) return kept.teams.slice(0, limit)
      const pool = companions.filter(
        (k) => k !== main && !without.includes(charKeyToLocCharKey(k))
      )
      const teams = (await choose(main, pool, limit, boss)).map(add)
      lists.set(key, { limit, teams })
      return teams
    },
  }
}
