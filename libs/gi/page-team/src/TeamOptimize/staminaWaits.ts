import type { TFunction } from 'i18next'

/** Why a rotation waits for Stamina, and what shortens the wait */
export const staminaWaitsText = (t: TFunction) =>
  t(
    'teamOpt.staminaWaits',
    'The party has 240 Stamina, and it recovers 25 a second from 1.5 s after it was last used. A Charged Attack or dash that needs more than is left waits for it, which lowers DPS. Use fewer of them, cancel with a jump (J) instead of a dash, or let someone who uses none play in between.'
  )
