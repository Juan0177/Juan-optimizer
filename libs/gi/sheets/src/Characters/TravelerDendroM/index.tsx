import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { travelerSheet } from '../Traveler'
import dendro from '../TravelerDendroF/dendro'

export default travelerSheet(
  'TravelerDendroM',
  characterFormulas.TravelerDendroM,
  dendro
)
