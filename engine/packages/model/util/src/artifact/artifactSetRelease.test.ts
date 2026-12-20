import {
  allArtifactSetKeys,
  allArtifactSetKeysByRelease,
} from '@genshin-optimizer/gi/consts'
import { artifactSortConfigs } from './artifactSortUtil'

describe('artifact sets in release order', () => {
  it('lists every set once, the launch sets first and the newest last', () => {
    expect([...allArtifactSetKeysByRelease].sort()).toEqual(
      [...allArtifactSetKeys].sort()
    )
    expect(allArtifactSetKeysByRelease[0]).toBe('ResolutionOfSojourner')
    const index = (key: string) =>
      allArtifactSetKeysByRelease.indexOf(key as never)
    expect(index('GladiatorsFinale')).toBeLessThan(index('EmblemOfSeveredFate'))
    expect(index('EmblemOfSeveredFate')).toBeLessThan(index('ObsidianCodex'))
  })

  it('sorts artifacts by their set’s release ("Set release")', () => {
    const release = artifactSortConfigs(new Set())['artsetrelease']
    const art = (setKey: string) => ({ setKey }) as never
    expect(release(art('ObsidianCodex')) as number).toBeGreaterThan(
      release(art('GladiatorsFinale')) as number
    )
  })
})
