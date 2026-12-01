import type {
  ArtifactSetKey,
  CharacterKey,
  SetNum,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import catalog from './conditionals.gen.json'

export type ConditionalDoc = {
  readonly path?: readonly string[]
  readonly name: string
  readonly states?: readonly string[]
}
export type SetConditionals = {
  readonly setNums: readonly number[]
  readonly docs: Readonly<Partial<Record<SetNum, readonly ConditionalDoc[]>>>
}
export type ConditionalCatalog = {
  readonly artifacts: Readonly<Record<ArtifactSetKey, SetConditionals>>
  readonly weapons: Readonly<Record<WeaponKey, readonly ConditionalDoc[]>>
}
export type IConditionalValues = Partial<
  Record<CharacterKey | ArtifactSetKey | WeaponKey, { [key: string]: string }>
>

export const conditionalCatalog = catalog as ConditionalCatalog
