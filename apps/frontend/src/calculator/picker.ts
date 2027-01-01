import { charactersWith } from '../../seo/characterNames'
import { icon } from '../../seo/markup'
import type { PageCharacter } from '../../seo/pageData'
import { drawn, el } from './dom'
import type { Words } from './words'

/** The drawings of their icons are in the page (seo/calculator.mts) */
const ELEMENTS = [
  'pyro',
  'hydro',
  'anemo',
  'electro',
  'dendro',
  'cryo',
  'geo',
] as const

interface Choice {
  /** Those in the team already: they cannot be picked again */
  taken: () => readonly PageCharacter[]
  /** Said above the portraits, e.g. "2 of 4" */
  title: () => string
  /** True: nobody else to pick */
  onPick: (character: PageCharacter) => boolean
}

/** The dialog the team's characters are picked in */
export function createPicker(
  characters: readonly PageCharacter[],
  { live, elements: elementNames }: Words,
  addressOf: (path: string) => string
) {
  let choice: Choice | undefined
  let element: string | undefined

  const search = el('input', {
    type: 'search',
    placeholder: live.search,
    autocomplete: 'off',
    'aria-label': live.searchCharacters,
  })
  const title = el('h2')
  const faces = el('ul', { className: 'faces' })
  const nobody = el('p', { className: 'note' }, live.nobody)
  const elements = ELEMENTS.map((name) =>
    el(
      'button',
      {
        type: 'button',
        className: `element ${name}`,
        'aria-pressed': 'false',
        onclick: () => {
          element = element === name ? undefined : name
          show()
        },
      },
      drawn(icon(name)),
      elementNames[name]
    )
  )
  const buttons = new Map(
    characters.map((character) => [
      character,
      el(
        'button',
        {
          type: 'button',
          className: 'face',
          onclick: () => {
            if (choice?.onPick(character)) dialog.close()
            else {
              search.value = ''
              show()
            }
          },
        },
        el('img', {
          className: `tile g${character.rarity}`,
          src: addressOf(character.icon),
          alt: '',
          width: 84,
          height: 84,
          loading: 'lazy',
        }),
        el('span', {}, character.own ?? character.name)
      ),
    ])
  )
  const dialog = el(
    'dialog',
    { className: 'picker', 'aria-label': live.characters },
    el(
      'div',
      { className: 'picker-head' },
      el(
        'div',
        { className: 'row' },
        title,
        el(
          'button',
          {
            type: 'button',
            className: 'cta quiet',
            onclick: () => dialog.close(),
          },
          live.done
        )
      ),
      search,
      el('div', { className: 'elements' }, ...elements)
    ),
    nobody,
    faces
  )

  function show() {
    if (!choice) return
    title.textContent = choice.title()
    const taken = choice.taken()
    const shown = charactersWith(search.value, characters).filter(
      (character) => !element || character.element === element
    )
    elements.forEach((button, i) => {
      button.setAttribute('aria-pressed', String(ELEMENTS[i] === element))
    })
    faces.replaceChildren(
      ...shown.map((character) => {
        const button = buttons.get(character)!
        button.disabled = taken.includes(character)
        return el('li', {}, button)
      })
    )
    nobody.hidden = shown.length > 0
  }

  search.oninput = show
  search.onkeydown = (event) => {
    if (event.key !== 'Enter') return
    event.preventDefault()
    faces.querySelector<HTMLButtonElement>('button:not(:disabled)')?.click()
  }
  dialog.onclick = ({ target }) => {
    // (its own area is all covered: this is the page behind it)
    if (target === dialog) dialog.close()
  }
  document.body.append(dialog)

  return {
    open(next: Choice) {
      choice = next
      element = undefined
      search.value = ''
      show()
      dialog.showModal()
      faces.scrollTop = 0
      // (a phone's keyboard would cover the portraits)
      if (matchMedia('(pointer: fine)').matches) search.focus()
    },
  }
}
