import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { SandboxStorage } from '@genshin-optimizer/common/database'
import { createAgent } from '@genshin-optimizer/gi/agent'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import type { Texts } from '../../seo/texts'
import { wordsOf } from './words'

const ENGLISH_NAMES = resolve(
  __dirname,
  '../../../../libs/gi/dm-localization/assets/locales/en'
)
const TEXTS = resolve(__dirname, '../../seo/texts')
const readJson = (file: string) => JSON.parse(readFileSync(file, 'utf8'))
const languages = readdirSync(TEXTS).filter((file) => file !== 'en.json')

/** What the engine says of a rotation with waits and too little Energy Recharge */
const engineSentences = (async () => {
  const agent = createAgent({
    database: new ArtCharDatabase(1, new SandboxStorage()),
    text: async (namespace) =>
      readJson(resolve(ENGLISH_NAMES, `${namespace}.json`)),
    siteUrl: 'https://stellaroptimizer.com',
  })
  const { data } = await agent.call('simulate_team', {
    members: ['Raiden', 'Bennett', 'Xingqiu', 'Xiangling'].map((character) => ({
      character,
    })),
    rotation:
      'Bennett E E -> Xingqiu Q -> Bennett N1 -> Xiangling N1 Q -> Raiden Q N1',
  })
  return (data as { warnings: string[] }).warnings
})()

describe('the calculator in other languages', () => {
  it.each(languages)('says in %s what the engine says', async (file) => {
    const texts: Texts = readJson(resolve(TEXTS, file))
    const { said } = wordsOf({
      texts: '',
      characters: [],
      weapons: {},
      words: { ...texts, ...texts.words, stats: {}, sets: {} },
    })
    const sentences = await engineSentences
    expect(sentences.join(' ')).toMatch(/ needs .*%.* waits /)
    for (const sentence of sentences) expect(said(sentence)).not.toBe(sentence)
  })
})
