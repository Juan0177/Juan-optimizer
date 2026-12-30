import { fetchAhead } from '@genshin-optimizer/common/react-util'
import { isDev } from '@genshin-optimizer/common/util'
import { reportProblem } from '@genshin-optimizer/gi/usage'
import type { ErrorInfo, ReactNode } from 'react'
// biome-ignore lint/style/noRestrictedImports: fetched ahead below, and it has a plain screen instead
import { Component, lazy, Suspense } from 'react'

const loadFallback = () => import('./ErrorFallback.js')
// (its chunk may not load: offline, or gone after a deploy; the plain screen then shows instead)
const ErrorFallback = lazy(() =>
  loadFallback().then(
    (m) => ({ default: m.ErrorFallback }),
    () => ({ default: PlainFallback })
  )
)

/** The crash screen without its chunk: the message and a reload */
function PlainFallback({ error }: { error: Error; componentStack?: string }) {
  // juanlab: in italiano, salvo chi ha scelto un'altra lingua (come la schermata di caricamento)
  let lang = 'it'
  try {
    lang = localStorage.getItem('i18nextLng') || 'it'
  } catch {
    // senza localStorage resta l'italiano
  }
  const it = lang.startsWith('it')
  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'grid',
        placeItems: 'center',
        padding: 24,
        background: '#08080a',
        color: '#ece5d8',
        fontFamily: 'system-ui, sans-serif',
      }}
    >
      <div style={{ maxWidth: 480 }}>
        <p style={{ margin: '0 0 12px', fontWeight: 600 }}>
          {`${it ? 'Qualcosa è andato storto' : 'Something went wrong'}: ${error.message}`}
        </p>
        <button type="button" onClick={() => document.location.reload()}>
          {it ? 'Ricarica' : 'Reload'}
        </button>
      </div>
    </div>
  )
}

interface Props {
  children?: ReactNode
}

interface State {
  error?: Error
  /** Where in the component tree it happened (minified names with bundle positions in production) */
  componentStack?: string
}

/**
 * Keeps the crash UI and its translations (`page_error`) off the startup path: nothing loads or
 * suspends unless the tree actually throws.
 */
export default class ErrorBoundary extends Component<Props, State> {
  public override state: State = {
    error: undefined,
  }

  public static getDerivedStateFromError(error: Error): State {
    // Update state so the next render will show the fallback UI.
    if (isDev) return { error: undefined }
    return { error }
  }

  // (fetched once the page is idle, so a crash later finds its screen cached)
  public override componentDidMount() {
    const load = () => void fetchAhead(loadFallback).catch(() => undefined)
    if (typeof requestIdleCallback === 'function')
      requestIdleCallback(load, { timeout: 10_000 })
    else setTimeout(load, 5000)
  }

  public override componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    reportProblem('crash', error, errorInfo.componentStack ?? undefined)
    console.error('Uncaught error:', error, errorInfo)
    // in the report: the components it happened in (the error's own stack is only React's internals
    // for errors React throws, e.g. #185 "Maximum update depth exceeded")
    if (errorInfo.componentStack)
      this.setState({
        componentStack: errorInfo.componentStack
          .trim()
          .split('\n')
          .slice(0, 40)
          .join('\n'),
      })
  }

  public override render() {
    if (this.state.error) {
      const error = this.state.error
      return (
        <Suspense fallback={<PlainFallback error={error} />}>
          <ErrorFallback
            error={error}
            componentStack={this.state.componentStack}
          />
        </Suspense>
      )
    }

    return this.props.children
  }
}
