import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { travelerSheet } from '../Traveler'
import hydro from '../TravelerHydroF/hydro'

export default travelerSheet(
  'TravelerHydroM',
  characterFormulas.TravelerHydroM,
  hydro
)
