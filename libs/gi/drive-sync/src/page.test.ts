import { readSignInAnswer, takeSignInAnswer } from './answer'
import { deviceName } from './deviceName'

it.each([
  [
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
    0,
    'Chrome, Windows',
  ],
  [
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0',
    0,
    'Edge, Windows',
  ],
  [
    'Mozilla/5.0 (Linux; Android 16; SM-S948B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/29.0 Chrome/136.0.0.0 Mobile Safari/537.36',
    5,
    'Samsung Internet, Android',
  ],
  [
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1',
    5,
    'Safari, iPhone',
  ],
  [
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15',
    5,
    'Safari, iPad',
  ],
  [
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:145.0) Gecko/20100101 Firefox/145.0',
    0,
    'Firefox, Mac',
  ],
])('names a device by its browser and system', (userAgent, maxTouchPoints, name) =>
  expect(deviceName({ userAgent, maxTouchPoints })).toBe(name))

it('takes the answer of the sign-in out of the address, once', () => {
  const at = (hash: string) => {
    window.history.replaceState(null, '', `/${hash}`)
    readSignInAnswer()
    return [window.location.hash, takeSignInAnswer(), takeSignInAnswer()]
  }
  expect(at('#/setting?drive=abc-_1')).toEqual([
    '#/setting',
    { grant: 'abc-_1' },
    undefined,
  ])
  expect(at('#/setting?drive-error=denied')[1]).toEqual({ problem: 'denied' })
  expect(at('#/setting?drive-error=x')[1]).toEqual({ problem: 'failed' })
  expect(at('#/setting?tab=1')).toEqual([
    '#/setting?tab=1',
    undefined,
    undefined,
  ])
  expect(at('#/teams?drive=abc')[0]).toBe('#/teams?drive=abc')
})
