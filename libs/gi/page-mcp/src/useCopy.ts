import { useEffect, useState } from 'react'

/** Copies a text, and says for a moment that it did */
export function useCopy(onCopy?: () => void) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return undefined
    const timer = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(timer)
  }, [copied])
  const copy = (text: string) =>
    navigator.clipboard.writeText(text).then(
      () => {
        setCopied(true)
        onCopy?.()
      },
      // (a browser may refuse: the text can be selected too)
      () => {}
    )
  return { copied, copy }
}
