import { expect, it } from 'vitest'
import { betaSentences } from '../../vite-plugin-released.mjs'

it('leaves out the simulator’s sentences of beta content', () => {
  const beta = {
    characters: ['Pingmo'],
    weapons: [],
    artifactSets: [],
    pageSlugs: [],
    leakNames: ['Radiant Yang'],
    otherNames: ['Enlightened'],
  }
  const sources = [
    { file: 'sim/src/kits/Pingmo.ts', text: "'Lake steps' `Both ` ` s`" },
    {
      file: 'sim/src/kits/Xiao.ts',
      text: "'Both {{0}} s' `Both ` ` s` 'Dash'",
    },
  ]
  expect(
    betaSentences(
      [
        'Dash',
        'Lake steps',
        'Both {{0}} s',
        'Pingmo: waits',
        'Xiao (Enlightened): HP',
        'Radiant Yang',
      ],
      beta,
      sources
    )
  ).toEqual([
    'Lake steps',
    'Pingmo: waits',
    'Xiao (Enlightened): HP',
    'Radiant Yang',
  ])
})
