import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { travelerSheet } from '../Traveler'
import electro from '../TravelerElectroF/electro'

export default travelerSheet(
  'TravelerElectroM',
  characterFormulas.TravelerElectroM,
  electro
)
