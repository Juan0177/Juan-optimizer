import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { travelerSheet } from '../Traveler'
import geo from '../TravelerGeoF/geo'

export default travelerSheet(
  'TravelerGeoM',
  characterFormulas.TravelerGeoM,
  geo
)
