/**
 * The elements' hues as the game shows them (its element symbols), for the share pictures: their
 * members' faces, bars and cells
 */
export const GAME_ELEMENT: Record<string, string> = {
  pyro: '#ef7938',
  hydro: '#4cc2f1',
  cryo: '#9fd6e3',
  electro: '#af8ec1',
  anemo: '#74c2a8',
  geo: '#fab632',
  dendro: '#a5c83b',
  physical: '#a8aab3',
}
export const elementHue = (m: { element: string; elementColor: string }) =>
  GAME_ELEMENT[m.element] ?? m.elementColor
