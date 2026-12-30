import { lazyPart } from '@genshin-optimizer/common/react-util'
import { useCounted } from '@genshin-optimizer/gi/usage'
import { Suspense, useState } from 'react'

export { ReleaseNote, ReleaseNotes, releaseDate } from './ReleaseNotes'

const ChangelogDialogContent = lazyPart(() =>
  import('./ChangelogDialogContent.js').then((m) => ({
    default: m.ChangelogDialogContent,
  }))
)

/** Every release with notes, newest first, with a link to the releases on GitHub */
export function ChangelogDialog({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  useCounted('changelog', open)
  // Keep the full changelog history (and modal machinery) off the initial bundle until opened.
  const [mounted, setMounted] = useState(open)
  if (open && !mounted) setMounted(true)
  if (!mounted) return null
  return (
    <Suspense fallback={null}>
      <ChangelogDialogContent open={open} onClose={onClose} />
    </Suspense>
  )
}
