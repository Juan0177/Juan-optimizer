import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { travelerSheet } from '../Traveler'
import cryo from '../TravelerCryoF/cryo'

export default travelerSheet(
  'TravelerCryoM',
  characterFormulas.TravelerCryoM,
  cryo
)
