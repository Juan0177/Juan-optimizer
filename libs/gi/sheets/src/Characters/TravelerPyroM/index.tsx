import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { travelerSheet } from '../Traveler'
import pyro from '../TravelerPyroF/pyro'

export default travelerSheet(
  'TravelerPyroM',
  characterFormulas.TravelerPyroM,
  pyro
)
