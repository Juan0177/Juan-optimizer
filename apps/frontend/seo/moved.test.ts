// @vitest-environment node
import type { Character } from './characters.mts'
import type { Language } from './language.mts'
import { movedFiles } from './moved.mts'
import type { Options } from './shell.mts'

const characters = [
  { key: 'YumemizukiMizuki', name: 'Yumemizuki Mizuki' },
] as Character[]
const languages = ['', 'de/'].map((folder) => ({
  folder,
  texts: { shell: { builds: 'Guides' } },
})) as Language[]
const filesOf = (siteUrl: string) =>
  new Map(
    movedFiles(
      {
        siteUrl,
        publicSiteUrl: 'https://stellaroptimizer.com/',
        siteName: 'Stellar Optimizer',
      } as Options,
      characters,
      languages
    )
  )

describe('pages that were at another address', () => {
  it('are sent on by the released site', () => {
    const lines = filesOf('https://stellaroptimizer.com/')
      .get('_redirects')!
      .split('\n')
    expect(lines).toContain('/optimizers/ /guides/ 301')
    expect(lines).toContain('/optimizers /guides/ 301')
    expect(lines).toContain('/de/optimizers/ /de/guides/ 301')
    expect(lines).toContain(
      '/yumemizuki-mizuki-optimizer/ /yumemizuki-mizuki/ 301'
    )
  })

  it('are pages that lead on where only files are served', () => {
    const files = filesOf('https://gi-beta73.github.io/')
    expect(files.get('optimizers/index.html')).toContain('url=../guides/"')
    expect(files.get('de/optimizers/index.html')).toContain(
      'url=../../de/guides/"'
    )
    expect(files.get('yumemizuki-mizuki-optimizer/index.html')).toContain(
      'url=../yumemizuki-mizuki/"'
    )
  })
})
