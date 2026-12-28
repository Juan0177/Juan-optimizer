import { useCallback, useState } from 'react'

/**
 * State that belongs to `subject` (a result shown): another one has `initial` again, in the same
 * draw (an effect that puts it back would draw the page twice)
 */
export function useStateOf<T>(
  subject: unknown,
  initial: T
): [T, (value: T) => void] {
  const [state, setState] = useState({ subject, value: initial, isSet: false })
  const set = useCallback(
    (value: T) => setState({ subject, value, isSet: true }),
    [subject]
  )
  return [
    state.isSet && Object.is(state.subject, subject) ? state.value : initial,
    set,
  ]
}
