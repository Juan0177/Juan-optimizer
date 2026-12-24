import type {
  ArtifactSetKey,
  CharacterKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import type {
  CharacterSheet,
  DocumentSection,
  IResonance,
} from '@genshin-optimizer/gi/sheets'
import {
  getArtSheet,
  getWeaponSheet,
  MoonsignConditionalSection,
  resonanceSheets,
} from '@genshin-optimizer/gi/sheets'
import { getCharStat } from '@genshin-optimizer/gi/stats'
import type { UIData } from '@genshin-optimizer/gi/uidata'
import { input } from '@genshin-optimizer/gi/wr'

/** A sheet's section, and what it is part of */
export interface SheetSection {
  section: DocumentSection
  /** Whether it is in use (its weapon or set equipped, its resonance active), and why not */
  inUse?: { reason: 'gear' | 'hidden'; test: (data: UIData) => boolean }
  /** A character's: the talent it is in */
  talent?: string
  /** A resonance's: which one (its sections have no name of their own) */
  resonance?: IResonance
}

export const sheetSections = (
  sections: readonly DocumentSection[],
  of: Omit<SheetSection, 'section'> = {}
): SheetSection[] => sections.map((section) => ({ section, ...of }))

export const resonanceSections = () =>
  resonanceSheets.flatMap((resonance) =>
    sheetSections(resonance.sections, {
      resonance,
      inUse: { reason: 'hidden', test: resonance.canShow },
    })
  )

export const setSections = (setKey: ArtifactSetKey) =>
  ([1, 2, 4] as const).flatMap((pieces) =>
    sheetSections(getArtSheet(setKey).setEffectDocument(pieces) ?? [], {
      inUse: {
        reason: 'gear',
        test: (data) => (data.get(input.artSet[setKey]).value ?? 0) >= pieces,
      },
    })
  )

export const weaponSections = (weaponKey: WeaponKey) =>
  sheetSections(getWeaponSheet(weaponKey).document, {
    inUse: {
      reason: 'gear',
      test: (data) => data.get(input.weapon.key).value === weaponKey,
    },
  })

export const kitSections = (
  characterKey: CharacterKey,
  sheet: CharacterSheet
) => [
  // (Nod-Krai characters raise the Moonsign itself)
  ...(getCharStat(characterKey).region === 'nodKrai'
    ? []
    : sheetSections([MoonsignConditionalSection(characterKey, sheet)], {
        talent: 'moonsign',
      })),
  ...Object.entries(sheet.talent).flatMap(([talent, entry]) =>
    sheetSections(entry?.sections ?? [], { talent })
  ),
]
