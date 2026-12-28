import { allKeyMapEntries } from '@genshin-optimizer/gi/keymap'
import { expect, it } from 'vitest'
import names from '../../../localization/assets/locales/en/keymap.json'

it('every stat has a name to show, and every name a stat', () => {
  expect(names).toEqual(Object.fromEntries(allKeyMapEntries()))
})
