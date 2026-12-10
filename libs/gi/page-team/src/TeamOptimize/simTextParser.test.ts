import { parseRotation } from '@genshin-optimizer/engine/sim'
import type { TFunction } from 'i18next'
import { describe, expect, it } from 'vitest'
import { simText } from './simText'

/** Un `t` che restituisce il testo inglese con i valori: deve ridare il messaggio del parser */
const english = ((
  _key: string,
  opts: { defaultValue: string; [k: string]: unknown }
) => {
  let out = opts.defaultValue
  for (const [k, v] of Object.entries(opts))
    if (k !== 'defaultValue') out = out.replaceAll(`{{${k}}}`, String(v))
  return out
}) as unknown as TFunction

/** Un `t` che restituisce solo la chiave: dice se il messaggio è stato riconosciuto */
const key = ((k: string) => k) as unknown as TFunction

const names = (['Bennett', 'Xiangling', 'Fischl'] as const).map(
  (characterKey) => ({ characterKey, name: characterKey })
)

// Rotazioni scritte male: ognuna dà almeno un avviso del parser di Stellar
const WRONG = [
  'Bennett Q? /',
  'Bennett /N2',
  'Bennett (nota',
  'Bennett [Q N1',
  `Bennett ${'['.repeat(40)}Q${']'.repeat(40)}`,
  'Bennett [E Q? : N2]',
  'Bennett W90',
  'Bennett N2?',
  'Bennett N1!',
  'Bennett Q?!',
  'Bennett ?',
  'Bennett 25[N1]',
  'Bennett [N1 Q]?',
  'Bennett [Q? N1 : N2]/N3',
  'Bennett EN1Q/EN2',
  'Bennett 2[]',
  'Bennett WK[movement=500]',
  'Bennett N1?!',
  'Bennett Q/Q',
  'Bennett E E/tE N1',
]

describe('simText e il parser della rotazione', () => {
  it('riconosce gli avvisi del parser e il testo inglese ridà il messaggio', () => {
    const seen: string[] = []
    for (const text of WRONG) {
      const { warnings } = parseRotation(text, names)
      expect(warnings.length, text).toBeGreaterThan(0)
      for (const w of warnings) {
        seen.push(w)
        expect(simText(key, w), w).toMatch(/^page_team:teamOpt\.sim\./)
        expect(simText(english, w)).toBe(w)
      }
    }
    expect(seen.length).toBeGreaterThanOrEqual(WRONG.length)
  })
  it('riconosce "CA[cancel]" senza scatto o salto dopo (Arlecchino)', () => {
    const { warnings } = parseRotation('Arlecchino CA[cancel]', [
      { characterKey: 'Arlecchino', name: 'Arlecchino' },
    ])
    expect(warnings).toHaveLength(1)
    expect(simText(key, warnings[0])).toBe(
      'page_team:teamOpt.sim.cancelNeedsDash'
    )
    expect(simText(english, warnings[0])).toBe(warnings[0])
  })
})
