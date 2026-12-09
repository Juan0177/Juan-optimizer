import { describe, expect, it } from 'vitest'
import { type BuildKind, type BuildOption, filterOptions } from './buildOptions'

const label: Record<BuildKind, string> = {
  equipped: 'Equipped',
  saved: 'Saved',
  directStats: 'Direct stats',
  tc: 'Theorycraft',
  import: 'Imported',
  kqm: 'KQM',
}
const kindLabel = (kind: BuildKind) => label[kind]

const option = (kind: BuildKind, name: string): BuildOption => ({
  key: `${kind}:${name}`,
  kind,
  datum: { buildType: kind === 'saved' ? 'real' : 'tc' },
  name,
  description: '',
  sets: [],
  pieces: 0,
  active: false,
  own: false,
  otherTeams: 0,
  conflicts: [],
})

const options = [
  option('saved', 'Raid build'),
  option('tc', 'From KodieCalcs'),
  option('directStats', 'Vesna stats'),
  option('import', 'Shared team'),
  option('kqm', 'KQM Vesna'),
]
const names = (query: string) =>
  filterOptions(options, query, kindLabel).map((o) => o.name)

describe('filterOptions', () => {
  it('finds every theorycraft build by “Theorycraft”, whatever its kind', () => {
    expect(names('theorycraft')).toEqual([
      'From KodieCalcs',
      'Vesna stats',
      'Shared team',
      'KQM Vesna',
    ])
  })
  it('finds a theorycraft build by its own kind word too', () => {
    expect(names('direct')).toEqual(['Vesna stats'])
    expect(names('imported')).toEqual(['Shared team'])
  })
  it('matches every word, ignoring case and accents', () => {
    expect(names('VESNA théorycraft')).toEqual(['Vesna stats', 'KQM Vesna'])
    expect(names('raid saved')).toEqual(['Raid build'])
  })
  it('keeps every option for an empty search', () => {
    expect(names('  ')).toHaveLength(options.length)
  })
})
