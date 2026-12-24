import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { expect, it } from 'vitest'
import { windowReader, windowsValue, windowsValueAt } from '../../buffWindows'
import type { SimBuffWindow, SimHit } from '../../types'

it('matches a scan at snapshot frames, ties, stack caps and recipient hitlag boundaries', () => {
  const base: SimBuffWindow = {
    owner: 'team',
    path: ['team', 'stacks'],
    start: 4,
    end: 12,
    value: '1',
  }
  const windows: SimBuffWindow[] = [
    { ...base, recipient: 'Varka', start: 5, end: 6, value: '2' },
    { ...base, end: 6, hitlag: 'recipient' },
    { ...base, start: 0, end: 30, max: 2 },
    base,
    { ...base, start: 5, end: 7, value: '3' },
  ]
  const end = (w: SimBuffWindow, key: CharacterKey) =>
    w.end + (w.hitlag === 'recipient' && key === 'Varka' ? 4 : 0)
  for (const list of [
    windows,
    [windows[1]],
    windows.slice(1, 4),
    [base, windows[2]],
  ]) {
    const read = windowReader(base.path, list, end)
    for (const t of [
      0, 4, 5, 5, 6, 7, 9, 10, 11, 12, 29, 30, 9, 4, 3, -1, 0, 6, 5, 20,
    ])
      for (const key of ['Varka', 'Nicole'] as const) {
        const active = list.filter(
          (w) =>
            w.start <= t &&
            t < end(w, key) &&
            (!w.recipient || w.recipient === key)
        )
        const at = { t, characterKey: key }
        const value = windowsValue(base.path, active)
        expect(read(at as SimHit)).toBe(value)
        expect(windowsValueAt(base.path, list, end, at)).toBe(value)
      }
  }
})
