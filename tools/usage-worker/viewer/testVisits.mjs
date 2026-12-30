// Visits, their places and errors for the tests, as the Worker's parse.ts gives them
export const visit = (more = {}) => ({
  ...{ id: 'v', n: 1, version: '1.131.0', build: 'b1', source: '' },
  ...{ lang: 'en', shown: 'en', isTranslated: false, device: 'desktop' },
  ...{ hadData: true, firsts: ['day'], steps: [], seconds: 40 },
  pages: { home: [1, 10] },
  uses: { 'er-calculator': 2 },
  runs: { kqm: { started: 1, done: 1, seconds: [12.5] } },
  ...more,
})

export const where = (more = {}) => ({
  ...{ day: '2026-12-28', site: 'released', country: 'IN' },
  minute: Date.parse('2026-12-28T10:00:00Z') / 60_000,
  ...{ browser: 'Chrome 159', os: 'Windows', device: 'desktop' },
  ...more,
})

export const problem = (more = {}) => ({
  ...{ id: 'p', kind: 'logged', message: 'TypeError: x is undefined' },
  ...{ stack: '', components: '', times: 1, page: 'home' },
  ...{ running: [], trail: ['0 home'] },
  ...more,
})
