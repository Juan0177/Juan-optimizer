/** A rotation to read and as text to copy, and what the signs in it are (`reads`) */
import { rotationView, type View } from './parts.mts'
import { code } from './shell.mts'
import type { Team } from './teams.mts'
import { esc } from './words'

export function written(
  view: View,
  members: readonly string[],
  { rotation, opener }: Pick<Team, 'rotation' | 'opener'>,
  reads = ''
) {
  const both = (text: string) =>
    `${rotationView(view, members, text)}\n${code(text)}`
  return `${
    opener
      ? `<dl class="played"><dt>Once, to start</dt><dd>${both(opener)}</dd>
<dt>Then every round</dt><dd>${both(rotation)}</dd></dl>`
      : both(rotation)
  }${reads && `\n<p class="note">${esc(reads)}</p>`}`
}
