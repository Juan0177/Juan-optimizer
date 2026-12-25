import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { expect, it } from 'vitest'
import {
  extendHitlagEnd,
  isHitlag,
  lengthenedEnds,
  refKey,
  windowReader,
  windowsValue,
  windowsValueAt,
} from '../../buffWindows'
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

it("gives a buff's key by its owner and path, also past the keys it keeps", () => {
  const wrong: string[] = []
  for (const owner of ['Varka', 'Nicole'])
    for (let i = 0; i < 6000; i++) {
      const key = refKey({ owner, path: ['sheet', `${i % 5500}`] })
      if (key !== `${owner}|sheet.${i % 5500}`) wrong.push(key)
    }
  expect(wrong).toEqual([])
  expect(refKey({ owner: 'Varka', path: ['sheet'] })).toBe('Varka|sheet')
  expect(refKey({ owner: 'Varka', path: ['sheet', '1', '2'] })).toBe(
    'Varka|sheet.1.2'
  )
})

it('tells a pause from other marks and attacks', () => {
  expect(isHitlag({ path: ['_marker', 'hitlag'] })).toBe(true)
  for (const path of [
    ['_marker'],
    ['_marker', 'healed'],
    ['_marker', 'hitlag', '1'],
    ['normal', 'hitlag'],
  ])
    expect(isHitlag({ path })).toBe(false)
})

it('lengthens a hitlag window by the pauses in it, whatever order they come in', () => {
  const pauses = Array.from({ length: 60 }, (_, i) => ({
    characterKey: (i % 3 ? 'Varka' : 'Nicole') as CharacterKey,
    t: i * 2,
    animationPause: i % 4,
    enemyAnimationPause: i % 5,
  }))
  const mixed = pauses.map((_, i) => pauses[(i * 7) % pauses.length])
  const windows = (['recipient', 'enemy', undefined] as const).flatMap(
    (hitlag) =>
      [-3, 0, 11, 40, 117, 130].map(
        (start): SimBuffWindow => ({
          owner: 'team',
          path: ['team', 'stacks'],
          start,
          end: start + 20,
          value: '1',
          ...(hitlag && { hitlag }),
        })
      )
  )
  let longer = 0
  for (const list of [pauses, mixed]) {
    const endAt = lengthenedEnds(list)
    for (const window of windows)
      for (const key of ['Varka', 'Nicole'] as const) {
        const { end } = window.hitlag
          ? extendHitlagEnd(window, key, list, 0, {
              end: window.end,
              enemyPauseEnd: -1,
            })
          : window
        expect(endAt(window, key)).toBe(end)
        expect(endAt(window, key)).toBe(end)
        if (end > window.end) longer++
      }
  }
  expect(longer).toBeGreaterThan(10)
})
