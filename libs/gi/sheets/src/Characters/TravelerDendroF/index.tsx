import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { travelerSheet } from '../Traveler'
import dendro from './dendro'

export default travelerSheet(
  'TravelerDendroF',
  characterFormulas.TravelerDendroF,
  dendro
)
