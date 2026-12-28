import { useEffect } from 'react'
import type { UseName } from './names'
import { countUse } from './visit'

/** Counts a part of the site as used when what calls this shows, and each time it opens */
export function useCounted(name: UseName, isOpen = true) {
  useEffect(() => {
    if (isOpen) countUse(name)
  }, [name, isOpen])
}
