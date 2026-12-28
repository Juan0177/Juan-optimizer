import { useEffect, useMemo, useState } from 'react'

/**
 * What `read` gives, kept up to date with `follow` (its identity says what is read): drawn again in
 * the lane it was saved in, as `useTeam`, so a save in a transition leaves the page free (an
 * external store's read would block it until all of it is drawn)
 */
export function useFollowed<T>(
  follow: (onChange: () => void) => () => void,
  read: () => T
): T {
  // biome-ignore lint/correctness/useExhaustiveDependencies: `follow` changes with what is read
  const first = useMemo(read, [follow])
  const [changed, setChanged] = useState<{ follow: unknown; value: T }>()
  // biome-ignore lint/correctness/useExhaustiveDependencies: as above
  useEffect(() => {
    let last = changed?.follow === follow ? changed.value : first
    const look = () => {
      const value = read()
      if (Object.is(last, value)) return
      last = value
      setChanged({ follow, value })
    }
    // (saved between the render and now)
    look()
    return follow(look)
  }, [follow])
  return changed?.follow === follow ? changed.value : first
}
