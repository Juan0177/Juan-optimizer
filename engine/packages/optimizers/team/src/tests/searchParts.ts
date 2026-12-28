import { createEasings } from '../easings'
import { createLookSearch } from '../lookSearch'
import { createPieceRanks } from '../pieceRanks'
import { createLooks } from '../teamLooks'
import { createTeamOffers } from '../teamOffers'
import { createStands } from '../teamStand'
import { createWearers } from '../wearers'
import type { SmallTeam } from './smallTeam'

/** What the search for a team is made of, for a small one */
export function searchParts({
  choices,
  whole,
}: Pick<SmallTeam, 'choices' | 'whole'>) {
  const wearers = createWearers(whole)
  const ranks = createPieceRanks(wearers)
  const looks = createLooks(ranks, () => whole.columns.size)
  const search = createLookSearch(ranks, looks)
  const easings = createEasings(wearers, ranks, looks, search)
  const offers = createTeamOffers(whole, choices, wearers, ranks, looks, search)
  const stands = createStands(whole, wearers, looks, search, easings)
  return { wearers, ranks, looks, easings, offers, ...stands }
}
