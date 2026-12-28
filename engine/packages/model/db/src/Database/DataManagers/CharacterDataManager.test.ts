import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { ICharacter, IGOOD } from '@genshin-optimizer/gi/good'
import { ArtCharDatabase } from '../ArtCharDatabase'
import type { IGO } from '../exim'
import { initialCharacter } from './CharacterDataManager'

it('counts each character of a file as what became of it', () => {
  const database = new ArtCharDatabase(1, new SandboxStorage())
  const [albedo, amber, bennett, fischl] = (
    ['Albedo', 'Amber', 'Bennett', 'Fischl'] as const
  ).map(initialCharacter)
  for (const character of [albedo, amber, bennett])
    database.chars.set(character.key, character)

  for (const source of ['Genshin Optimizer', 'Scanner']) {
    const { characters } = database.clone().importGOOD(
      {
        format: 'GOOD',
        version: 3,
        source,
        characters: [albedo, { ...amber, constellation: 2 }, fischl],
      } as unknown as IGOOD & IGO,
      true,
      true,
      false
    )
    const keys = (list: readonly ICharacter[]) => list.map(({ key }) => key)
    expect(keys(characters.unchanged)).toEqual(['Albedo'])
    expect(keys(characters.changed)).toEqual(['Amber'])
    expect(keys(characters.new)).toEqual(['Fischl'])
    expect(keys(characters.kept)).toEqual(['Bennett'])
  }
})
