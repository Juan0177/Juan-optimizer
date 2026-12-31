import type {
  CharacterFacts,
  FactsIndex,
  Gear,
  Ranking,
  TeamFacts,
} from '../../../apps/frontend/seo/facts'
import {
  factsFile,
  GEAR_FILE,
  INDEX_FILE,
  RANKING_FILE,
} from '../../../apps/frontend/seo/facts'

const KEPT_MS = 10 * 60_000

/** The numbers of the site at `url`, each file kept for a while */
export function createSite(url: string) {
  const files = new Map<string, { readAt: number; content: Promise<unknown> }>()
  async function fetchFile(file: string) {
    const response = await fetch(`${url}/${file}`)
    if (!response.ok) throw new Error(`${file}: ${response.status}`)
    return response.json()
  }
  function read<Facts>(file: string) {
    const known = files.get(file)
    if (known && Date.now() - known.readAt < KEPT_MS)
      return known.content as Promise<Facts>
    const content = fetchFile(file)
    files.set(file, { readAt: Date.now(), content })
    content.catch(() => files.delete(file))
    return content as Promise<Facts>
  }
  return {
    url,
    index: () => read<FactsIndex>(INDEX_FILE),
    ranking: () => read<Ranking>(RANKING_FILE),
    gear: () => read<Gear>(GEAR_FILE),
    team: (page: string) => read<TeamFacts>(factsFile(page)),
    character: (page: string) => read<CharacterFacts>(factsFile(page)),
  }
}
export type Site = ReturnType<typeof createSite>
