import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { travelerSheet } from '../Traveler'
import anemo from '../TravelerAnemoF/anemo'

export default travelerSheet(
  'TravelerAnemoM',
  characterFormulas.TravelerAnemoM,
  anemo
)
