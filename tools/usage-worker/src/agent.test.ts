import { describe, expect, it } from 'vitest'
import { isMachine, readAgent } from './agent'

const WEBKIT = 'AppleWebKit/605.1.15 (KHTML, like Gecko)'
const BLINK = 'AppleWebKit/537.36 (KHTML, like Gecko)'

describe('what a browser says it is', () => {
  it.each([
    [
      `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${BLINK} Chrome/159.0.0.0 Safari/537.36`,
      { browser: 'Chrome 159', os: 'macOS', device: 'desktop' },
    ],
    [
      `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${BLINK} Chrome/159.0.0.0 Safari/537.36 Edg/159.0.0.0`,
      { browser: 'Edge 159', os: 'Windows', device: 'desktop' },
    ],
    [
      `Mozilla/5.0 (Linux; Android 10; K) ${BLINK} Chrome/159.0.0.0 Mobile Safari/537.36`,
      { browser: 'Chrome 159', os: 'Android', device: 'phone' },
    ],
    [
      `Mozilla/5.0 (Linux; Android 10; K) ${BLINK} Chrome/159.0.0.0 Safari/537.36`,
      { browser: 'Chrome 159', os: 'Android', device: 'tablet' },
    ],
    [
      `Mozilla/5.0 (Linux; Android 16; SM-S948B; wv) ${BLINK} Version/4.0 Chrome/159.0.0.0 Mobile Safari/537.36`,
      { browser: 'In an app 159', os: 'Android', device: 'phone' },
    ],
    [
      `Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) ${WEBKIT} Version/26.1 Mobile/15E148 Safari/604.1`,
      { browser: 'Safari 26', os: 'iOS', device: 'phone' },
    ],
    [
      `Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) ${WEBKIT} CriOS/159.0.1 Mobile/15E148 Safari/604.1`,
      { browser: 'Chrome 159', os: 'iOS', device: 'phone' },
    ],
    [
      `Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) ${WEBKIT} Mobile/15E148`,
      { browser: 'In an app 19', os: 'iOS', device: 'phone' },
    ],
    [
      'Mozilla/5.0 (X11; Linux x86_64; rv:148.0) Gecko/20100101 Firefox/148.0',
      { browser: 'Firefox 148', os: 'Linux', device: 'desktop' },
    ],
    [
      'Mozilla/5.0 (Android 15; Mobile; rv:148.0) Gecko/148.0 Firefox/148.0',
      { browser: 'Firefox 148', os: 'Android', device: 'phone' },
    ],
    [
      'Mozilla/5.0 (Something else)',
      { browser: 'Other', os: 'Other', device: 'desktop' },
    ],
  ])('%s', (agent, found) => {
    expect(isMachine(agent)).toBe(false)
    expect(readAgent(agent)).toEqual(found)
  })

  it('an iPad says it is a Mac: the page knows better', () => {
    const agent = `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${WEBKIT} Version/26.1 Safari/605.1.15`
    expect(readAgent(agent, 'tablet')).toEqual({
      browser: 'Safari 26',
      os: 'iPadOS',
      device: 'tablet',
    })
    expect(readAgent(agent, 'desktop').os).toBe('macOS')
  })

  it.each([
    'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    `Mozilla/5.0 (X11; Linux x86_64) ${BLINK} HeadlessChrome/159.0.0.0 Safari/537.36`,
    'curl/8.7.1',
    'node',
    '',
  ])('a machine: %s', (agent) => expect(isMachine(agent)).toBe(true))
})
