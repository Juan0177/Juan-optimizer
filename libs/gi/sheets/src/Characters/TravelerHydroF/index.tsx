import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { travelerSheet } from '../Traveler'
import hydro from './hydro'

export default travelerSheet(
  'TravelerHydroF',
  characterFormulas.TravelerHydroF,
  hydro
)
