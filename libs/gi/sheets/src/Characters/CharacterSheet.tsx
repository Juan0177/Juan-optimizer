import type { Data } from '@genshin-optimizer/gi/wr'
import type { TalentSheet, TalentSheetElementKey } from './ICharacterSheet'
export class CharacterSheet {
  readonly sheet: TalentSheet
  readonly data: Data
  constructor(charSheet: TalentSheet, data: Data) {
    // (a talent a build leaves out, e.g. the 7.4 Enlightenment passive on the released-only build,
    // is no key at all: the talents are walked as a list)
    this.sheet = Object.fromEntries(
      Object.entries(charSheet).filter(([, talent]) => talent !== undefined)
    ) as TalentSheet
    this.data = data
  }
  get talent() {
    return this.sheet
  }
  getTalentOfKey = (talentKey: TalentSheetElementKey) => this.talent[talentKey]
}
