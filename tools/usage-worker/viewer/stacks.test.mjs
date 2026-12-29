import { expect, it, vi } from 'vitest'
import { stackReader } from './stacks.mjs'

const SOURCE = `import { x } from './x'
export function outer() {
  return () => {
    x()
  }
}`
/** Of `app-Ab12Cd34.js`: column 10 is line 4 of ours, 20 is react's, 30 the errors' own notes */
const map = {
  version: 3,
  names: [],
  sources: [
    '../../../libs/a/src/a.ts',
    '../../../../stellar-optimizer/node_modules/react-dom/libs/react-dom.js',
    '/Users/someone/site/libs/gi/usage/src/problems.ts',
  ],
  mappings: 'AAAA,UAGI,UCHA,UCAA',
}
const readMap = (script) => (script === 'app-Ab12Cd34.js' ? map : undefined)

it('reads places back to the source, with what they are in and their line', () => {
  const readFile = vi.fn((name) =>
    name === 'v1.131.0:libs/a/src/a.ts' ? SOURCE : undefined
  )
  const read = stackReader({ readMap, readFile })
  const stack = [
    'at logged (app-Ab12Cd34.js:1:31)',
    'at Xe (app-Ab12Cd34.js:1:11)',
    'qe@app-Ab12Cd34.js:1:21',
    'at content.js:2:7',
    'at App',
  ].join('\n')
  expect(read(stack, '1.131.0')).toEqual([
    {
      raw: 'at Xe (app-Ab12Cd34.js:1:11)',
      script: 'app-Ab12Cd34.js',
      isOurs: true,
      file: 'libs/a/src/a.ts',
      line: 4,
      within: 'outer',
      code: 'x()',
      around: [
        [1, "import { x } from './x'"],
        [2, 'export function outer() {'],
        [3, '  return () => {'],
        [4, '    x()'],
        [5, '  }'],
        [6, '}'],
      ],
    },
    {
      raw: 'qe@app-Ab12Cd34.js:1:21',
      script: 'app-Ab12Cd34.js',
      isOurs: false,
      file: 'react-dom/libs/react-dom.js',
      line: 1,
    },
    { raw: 'at content.js:2:7', script: 'content.js' },
    { raw: 'at App', script: undefined },
  ])
  expect(readFile).toHaveBeenCalledTimes(1)
  expect(read('', '1.131.0')).toEqual([])
})

it('tells the file and line of a release it has not the text of', () => {
  const read = stackReader({ readMap, readFile: () => undefined })
  const [place] = read('at Xe (app-Ab12Cd34.js:1:11)', '1.0.0')
  expect(place).toMatchObject({ file: 'libs/a/src/a.ts', line: 4 })
  expect(place.code).toBeUndefined()
})
