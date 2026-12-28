import { translateSimText } from '@genshin-optimizer/gi/i18n'

const texts = {
  'Waited {{0}} s before swapping from {{1}} to {{2}}.':
    'Attente de {{0}} s avant de passer de {{1}} à {{2}}.',
  '{{0}}: no entry action on this swap-in: {{1}}.':
    "{{0}} : pas d'action d'entrée : {{1}}.",
  'her Anchor was not out': "son ancre n'était pas là",
  '{{0}} (read up to here)': "{{0}} (lu jusqu'ici)",
  '"{{{0}}…}": one "|" in a block': '« {{{0}}…} » : un seul « | » par bloc',
  '{{0}}: {{1}}': 'mauvais {{0}} {{1}}',
  'Danica: {{0}} is not implemented.': 'Danica : {{0}} manque.',
}
const read = (message: string) =>
  translateSimText(message, texts, (word) =>
    word === 'KamisatoAyaka' ? 'Kamisato Ayaka' : word
  )

describe('translateSimText', () => {
  it('fills in what the engine filled in, characters by their names', () =>
    expect(
      read('Waited 1.5 s before swapping from KamisatoAyaka to Danica.')
    ).toBe('Attente de 1.5 s avant de passer de Kamisato Ayaka à Danica.'))
  it('translates a sentence inside another', () =>
    expect(
      read('Danica: no entry action on this swap-in: her Anchor was not out.')
    ).toBe("Danica : pas d'action d'entrée : son ancre n'était pas là."))
  it('takes the more exact of two sentences that fit', () =>
    expect(read('Danica: CA is not implemented.')).toBe('Danica : CA manque.'))
  it('reads the brackets of a block as written', () =>
    expect(read('"{Xiangling Q?…}": one "|" in a block')).toBe(
      '« {Xiangling Q?…} » : un seul « | » par bloc'
    ))
  it('leaves a sentence with no translation, and everything without texts', () => {
    expect(read('No such note')).toBe('No such note')
    expect(translateSimText('her Anchor was not out', undefined)).toBe(
      'her Anchor was not out'
    )
  })
})
