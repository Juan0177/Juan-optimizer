import { noteOutOfMemory } from '@genshin-optimizer/common/util'
import { i18n, languageCodeList } from '@genshin-optimizer/gi/i18n'
import { currentRelease } from '@genshin-optimizer/gi/ui'
import type { Early } from '@genshin-optimizer/gi/usage'
import { pageName, startUsage } from '@genshin-optimizer/gi/usage'
import { isPageTranslated } from './translatedPage'
import { currentBuild } from './updateCheck'

/**
 * Counts this visit and the errors in it (libs/gi/usage), on the published sites only: the watch in
 * the page's head, which a dev server's page has not, knows where they go
 */
export function startCounting() {
  const early = (globalThis as { __GO_EARLY__?: Early }).__GO_EARLY__
  const problems = early?.take()
  if (!early?.url) return
  startUsage(
    {
      url: early.url,
      version: currentRelease.version,
      build: currentBuild,
      shown: () => {
        const language = i18n.languages?.[0]
        return languageCodeList.includes(language) ? language : 'en'
      },
      page: () => pageName(location.hash.slice(1).split('?')[0]),
      isTranslated: isPageTranslated,
      onDied: noteOutOfMemory,
    },
    problems
  )
}
