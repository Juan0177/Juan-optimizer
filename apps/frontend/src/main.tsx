import { stopAppStorage } from '@genshin-optimizer/common/database'
import { isOnlyAhead } from '@genshin-optimizer/common/react-util'
import { loadRightToLeft } from '@genshin-optimizer/common/ui'
import { isDev } from '@genshin-optimizer/common/util'
import { readSignInAnswer } from '@genshin-optimizer/gi/drive-sync'
import {
  askForLostTexts,
  i18n,
  isRightToLeft,
} from '@genshin-optimizer/gi/i18n'
import { markDecorativeImages } from '@genshin-optimizer/gi/ui' // juanlab: WCAG, icone decorative
import { reportProblem } from '@genshin-optimizer/gi/usage'
import React from 'react'
import { createRoot } from 'react-dom/client'
import App, { preloadInitialRoute } from './app/App'
import NewTab from './app/NewTab'
import StorageError from './app/StorageError'
import { openStorage } from './app/storage'
import { keepTranslatedPageWorking } from './app/translatedPage'
import { startUpdateCheck } from './app/updateCheck'
import { startCounting } from './app/usage'
import './index.css'

// After a redeploy, a cached page may request chunks that no longer exist. Reload once to pick
// up the new version instead of showing the error screen (Vite's recommended handling).
window.addEventListener('vite:preloadError', (event) => {
  // (heard before the error counts are: the page works on, and asks again once it is opened)
  if (isOnlyAhead(event.payload)) return event.stopImmediatePropagation()
  const key = 'go-preload-reload'
  if (sessionStorage.getItem(key)) return
  sessionStorage.setItem(key, '1')
  event.preventDefault()
  window.location.reload()
})
// (before anything else reads the address: this part of it is nobody else's)
readSignInAnswer()
startCounting()

// An iPhone zooms the page in on a field with text below 16px, unless the page names a largest zoom
// (pinching still goes further there; on Android it would not)
if (/iPhone|iPod/.test(navigator.userAgent))
  document
    .querySelector('meta[name="viewport"]')
    ?.setAttribute(
      'content',
      'width=device-width, initial-scale=1, maximum-scale=1'
    )
window.addEventListener('load', () =>
  setTimeout(() => sessionStorage.removeItem('go-preload-reload'), 10000)
)
// Cache the site in the browser so repeat visits are instant (see public/sw.js). Production only.
// A new deploy's worker waits until the update notice's Reload asks for it (updateCheck.ts): an
// open page is never reloaded under the user.
if ('serviceWorker' in navigator && !isDev && location.protocol === 'https:') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => undefined)
    // (its once-a-day tidy, well after the page has loaded)
    setTimeout(
      () => navigator.serviceWorker.controller?.postMessage('tidy'),
      20_000
    )
  })
  // (kept running: a stopped worker starts again for the next request as a new JavaScript engine
  // in the page's process, and one started at a big KQM run's peak crashed the tab)
  setInterval(
    () => navigator.serviceWorker.controller?.postMessage('keepalive'),
    20_000
  )
}
keepTranslatedPageWorking()
askForLostTexts(i18n)
if (!isDev) startUpdateCheck()
preloadInitialRoute()
markDecorativeImages() // juanlab
let mode: 'main' | 'newtab' = 'main'
let root = createRoot(document.getElementById('root') as HTMLElement)
// juanlab: the loading screen's next steps (its script in index.html)
const bootStep = (step: 'data' | 'start') =>
  (window as { __bootStep?: (step: string) => void }).__bootStep?.(step)
bootStep('data')
// The data are read before the app starts (the loading screen shows until then): from IndexedDB,
// moved there from localStorage the first time
const late = setTimeout(
  () => reportProblem('start', 'The data did not open in 30 seconds'),
  30_000
)
const failed = (error: unknown, isWaiting = false) => {
  reportProblem('storage', error)
  console.error(error)
  if (mode !== 'main') return
  root.render(
    <React.StrictMode>
      <StorageError error={error} isWaiting={isWaiting} />
    </React.StrictMode>
  )
}
const styled = isRightToLeft(i18n.language ?? '')
  ? loadRightToLeft().catch(() => undefined)
  : undefined
// (slow to open: the page says so, and the app still comes once they are open)
openStorage((error) => failed(error, true)).then(
  async () => {
    clearTimeout(late)
    await styled
    if (mode !== 'main') return
    bootStep('start')
    root.render(
      <React.StrictMode>
        <App />
      </React.StrictMode>
    )
  },
  (error: unknown) => {
    clearTimeout(late)
    failed(error)
  }
)

// A tab of an older build saved, or a newer build opened (see openAppStorage): this one's data are no
// longer the latest. It saves what it changed so far and nothing after; out of sight, it reloads
// once shown again, else it says so. (This build's tabs send their saves: taken in, see
// useRemoteSaves.)
function handleStorage(event: StorageEvent) {
  if (event.key !== 'GONewTabDetection') return
  if (event.newValue?.startsWith('sync:')) return
  if (mode === 'newtab') return
  mode = 'newtab'
  void stopAppStorage()
  root.unmount()
  root = createRoot(document.getElementById('root') as HTMLElement)
  if (document.visibilityState === 'hidden') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') window.location.reload()
    })
    return
  }
  root.render(
    <React.StrictMode>
      <NewTab />
    </React.StrictMode>
  )
}
window.addEventListener('storage', handleStorage)
