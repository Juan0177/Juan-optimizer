import { SandboxStorage } from '@genshin-optimizer/common/database'
import { ArtCharDatabase } from '../ArtCharDatabase'
import type { TeamCharacter } from './TeamCharacterDataManager'

describe('TeamCharacterDataManager', () => {
  let database: ArtCharDatabase
  beforeEach(() => {
    database = new ArtCharDatabase(1, new SandboxStorage())
  })

  it('keeps bonus stats it knows with numbers, and nothing else', () => {
    const id = database.teamChars.new('HuTao')
    database.teamChars.set(id, {
      bonusStats: {
        atk_: 20,
        eleMas: '1);alert(1' as unknown as number,
        hp_: Number.NaN,
        unknown: 5,
      } as TeamCharacter['bonusStats'],
    })
    expect(database.teamChars.get(id)!.bonusStats).toEqual({ atk_: 20 })
  })

  it.each([
    ['a list', [5]],
    ['text', 'atk_'],
    ['nothing', null],
  ])('takes %s for no bonus stats', (_, bonusStats) => {
    const id = database.teamChars.new('HuTao')
    database.teamChars.set(id, { bonusStats } as unknown as TeamCharacter)
    expect(database.teamChars.get(id)!.bonusStats).toEqual({})
  })

  it('names a new loadout as no other of the character is', () => {
    const name = (id: string) => database.teamChars.get(id)!.name
    const first = database.teamChars.new('HuTao')
    const second = database.teamChars.new('HuTao')
    expect([first, second].map(name)).toEqual([
      'HuTao Loadout',
      'HuTao Loadout 2',
    ])
    database.teamChars.set(first, { name: 'HuTao Loadout 3' })
    expect(name(database.teamChars.new('HuTao'))).toBe('HuTao Loadout 4')
    expect(name(database.teamChars.new('Bennett'))).toBe('Bennett Loadout')
  })
})
