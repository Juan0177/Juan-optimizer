// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { openErrors } from './errors.js'

const server = vi.hoisted(() => ({ errors: [], draw: () => {} }))
vi.mock('./data.js', () => {
  const source = {
    follow(draw) {
      server.draw = () => draw({ errors: server.errors, visits: 100 })
      server.draw()
      return () => {}
    },
  }
  return {
    errorsOf: () => source,
    markError: (_, key, status) => {
      server.errors = server.errors.map((x) =>
        x.key === key ? { ...x, status } : x
      )
      server.draw()
    },
  }
})

const error = (key, status, visits) => ({
  ...{ key, status, visits, times: visits, message: `message ${key}` },
  ...{ kind: 'error', kindName: 'Error', versions: ['2.0.0'] },
  ...{ first: '2026-12-31', last: '2026-12-31', days: [visits] },
  sites: [{ name: 'beta', visits }],
  ...{ pages: [], browsers: [], systems: [], devices: [], running: [] },
  ...{ messages: [], places: [], cases: [], components: [] },
})
const all = (what) => [...document.querySelectorAll(what)]
const list = () =>
  all('.list h2, .list .row').map((x) =>
    x.matches('h2') ? x.textContent : x.dataset.key
  )
const tab = (name) =>
  all('.tabs-at button').find((x) => x.textContent.startsWith(name))
const press = (key) =>
  document.body.dispatchEvent(
    new KeyboardEvent('keydown', { key, bubbles: true })
  )
const statusOf = (key) => server.errors.find((x) => x.key === key).status

describe('closing an error', () => {
  let close = () => {}
  beforeEach(async () => {
    close()
    history.replaceState(null, '', '/errors')
    document.body.innerHTML = '<main></main><div id="toast"></div>'
    Element.prototype.scrollIntoView = () => {}
    server.errors = [
      error('a', 'seen', 5),
      error('b', 'seen', 4),
      error('c', 'unexplained', 9),
      error('d', 'notbug', 2),
      error('e', 'done', 1),
      error('f', 'cantfix', 8),
      error('g', 'notbug', 3),
    ]
    close = openErrors(document.querySelector('main'))
    await Promise.resolve()
  })

  it.each([
    ['d', 'done', 'Fixed'],
    ['n', 'notbug', 'Closed'],
    ['x', 'cantfix', 'Closed'],
    ['u', 'unexplained', 'Closed'],
  ])('%s makes it %s, in the tab "%s"', (key, status, name) => {
    const before = Number(tab(name).textContent.replace(/\D/g, ''))
    press(key)
    expect([statusOf('a'), list()]).toEqual([status, ['Still open1', 'b']])
    expect(tab(name).textContent).toBe(`${name}${before + 1}`)
  })

  it('without a fix, it is listed with its reason, and can be opened again', () => {
    tab('Closed').click()
    expect(list()).toEqual([
      ...['Not a bug2', 'g', 'd'],
      ...['Can’t fix1', 'f'],
      ...['No cause found1', 'c'],
    ])
    expect(all('.pane-title .chip').map((x) => x.textContent)).toEqual([
      'Not a bug',
    ])
    press('o')
    expect(statusOf('g')).toBe('seen')
  })
})
