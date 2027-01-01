import { CacheProvider } from '@emotion/react'
import type { Theme } from '@mui/material'
import { StyledEngineProvider, ThemeProvider } from '@mui/material'
import type { ReactNode } from 'react'
import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import type * as RightToLeft from './rightToLeftStyles'

let styles: typeof RightToLeft | undefined
/** Has the styles of a right-to-left page ready, for its first paint */
export const loadRightToLeft = async () => {
  styles ??= await import('./rightToLeftStyles.js')
}

/** On a right-to-left page: the theme its left-to-right parts have */
const LeftToRightTheme = createContext<Theme | undefined>(undefined)

/** The page's styles and theme, mirrored for a language written from right to left */
export function PageDirection({
  isRightToLeft,
  theme,
  children,
}: {
  isRightToLeft: boolean
  theme: Theme
  children: ReactNode
}) {
  const [, setLoaded] = useState(!!styles)
  useEffect(() => {
    if (isRightToLeft && !styles)
      void loadRightToLeft().then(() => setLoaded(true))
  }, [isRightToLeft])
  const cache = isRightToLeft ? styles?.rightToLeftCache : undefined
  const mirrored = useMemo<Theme>(
    () => ({ ...theme, direction: 'rtl' }),
    [theme]
  )
  const page = (
    <LeftToRightTheme.Provider value={cache && theme}>
      <ThemeProvider theme={cache ? mirrored : theme}>{children}</ThemeProvider>
    </LeftToRightTheme.Provider>
  )
  return (
    // https://mui.com/guides/interoperability/#css-injection-order-2
    <StyledEngineProvider injectFirst>
      {cache ? <CacheProvider value={cache}>{page}</CacheProvider> : page}
    </StyledEngineProvider>
  )
}

/**
 * What runs from left to right in every language: time, a chart, a rotation. Other pages have
 * nothing around it.
 */
export function LeftToRight({ children }: { children: ReactNode }) {
  const theme = useContext(LeftToRightTheme)
  if (!theme || !styles) return <>{children}</>
  return (
    <LeftToRightTheme.Provider value={undefined}>
      <CacheProvider value={styles.leftToRightCache}>
        <ThemeProvider theme={theme}>
          <div dir="ltr" style={{ display: 'contents' }}>
            {children}
          </div>
        </ThemeProvider>
      </CacheProvider>
    </LeftToRightTheme.Provider>
  )
}
