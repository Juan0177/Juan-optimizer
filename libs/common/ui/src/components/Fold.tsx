import type { CollapseProps } from '@mui/material'
// biome-ignore lint/style/noRestrictedImports: the one place that wraps it
import { Collapse } from '@mui/material'
import type { ReactNode } from 'react'
import { Suspense } from 'react'

/**
 * `Collapse` for content that may still be loading (its texts, a lazy part): it waits inside.
 * Waiting above the `Collapse` would remount it, and one that unmounts its content then loops into
 * "Maximum update depth exceeded".
 */
export function Fold({
  loading = null,
  timeout = 180,
  children,
  ...props
}: CollapseProps & { loading?: ReactNode }) {
  return (
    <Collapse timeout={timeout} {...props}>
      <Suspense fallback={loading}>{children}</Suspense>
    </Collapse>
  )
}
