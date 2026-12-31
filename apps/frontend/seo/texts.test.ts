import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fill } from './texts'
import english from './texts/en.json'

type Tree = { [key: string]: string | Tree }

const TEXTS = resolve(__dirname, 'texts')
const languages: [string, Tree][] = readdirSync(TEXTS)
  .map((file) => file.replace('.json', ''))
  .filter((code) => code !== 'en')
  .map((code) => [
    code,
    JSON.parse(readFileSync(resolve(TEXTS, `${code}.json`), 'utf8')),
  ])

/** Every text by its keys. A plural is one text: each language has its own forms */
function textsOf(tree: Tree, path = ''): [string, string[]][] {
  return Object.entries(tree).flatMap(([key, value]) => {
    const at = path ? `${path} > ${key}` : key
    if (typeof value === 'string') return [[at, [value]]]
    return 'other' in value
      ? [[at, Object.values(value) as string[]]]
      : textsOf(value, at)
  })
}
/** Its values and tags: "{{count}} teams" → "{{count}}" */
const marks = (text: string) =>
  [...text.matchAll(/{{\w+}}|<\/?\w+>/g)].map(String).sort().join(' ')
const marksOf = (forms: string[]) => [...new Set(forms.map(marks))]

describe('the texts of the pages in other languages', () => {
  it.each(languages)('%s: all of them, with their values', (_, texts) => {
    const own = new Map(textsOf(texts))
    for (const [at, forms] of textsOf(english)) {
      expect(own.has(at), at).toBe(true)
      expect(marksOf(own.get(at)!), at).toEqual(marksOf(forms))
    }
    expect(own.size).toBe(textsOf(english).length)
  })

  it.each(
    languages
  )('%s: descriptions that a search shows whole', (_, texts) => {
    for (const [at, [text]] of textsOf(texts))
      if (at.endsWith('description'))
        expect(
          fill(text!, { game: '7.3', count: 192 }).length,
          at
        ).toBeLessThanOrEqual(160)
  })
})
