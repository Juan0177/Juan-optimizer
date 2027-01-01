/**
 * Runs in the pages with a search field (`finder` in parts.mts): of the rows with `data-also`, only
 * those with every word typed are shown, and no section that has none of them.
 */
const field = document.querySelector('.find')
const input = field.querySelector('input')
const nobody = document.querySelector('.nobody')
const plain = (text) =>
  text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
/** Each on its own: `textContent` has a cell's last word and the next one's first as one */
const textsIn = (row) => {
  const texts = []
  const nodes = document.createTreeWalker(row, NodeFilter.SHOW_TEXT)
  while (nodes.nextNode()) texts.push(nodes.currentNode.data)
  return texts
}
const rows = [...document.querySelectorAll('[data-also]')].map((row) => ({
  row,
  group: row.closest('[data-group]'),
  text: plain(
    [
      '',
      row.dataset.also,
      ...textsIn(row),
      ...[...row.querySelectorAll('img[alt]')].map(({ alt }) => alt),
    ].join(' ')
  ),
}))
const isLatin = (word) => /^[a-z0-9]+$/.test(word)

function show() {
  const words = plain(input.value).split(' ').filter(Boolean)
  const found = new Set()
  for (const { row, group, text } of rows) {
    const isFound = words.every((word) =>
      text.includes(isLatin(word) ? ` ${word}` : word)
    )
    row.hidden = !isFound
    if (isFound) found.add(group)
  }
  for (const group of new Set(rows.map((each) => each.group)))
    if (group) group.hidden = !found.has(group)
  nobody.hidden = found.size > 0
}
input.addEventListener('input', show)
field.hidden = false
if (input.value) show()
