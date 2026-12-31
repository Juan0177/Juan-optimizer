// @vitest-environment jsdom
import { DEFAULT_SHARE_STYLE, readShareStyle, saveShareStyle } from './style'

describe('the saved look of the share pictures', () => {
  beforeEach(() => localStorage.clear())

  it('is the sheet on paper before anything is picked', () => {
    expect(readShareStyle()).toEqual(DEFAULT_SHARE_STYLE)
  })

  it('is read back as it was saved', () => {
    const style = {
      team: 'lineup',
      versions: 'ranking',
      colors: 'forest',
      name: false,
    } as const
    saveShareStyle(style)
    expect(readShareStyle()).toEqual(style)
  })

  it('starts from the theme picked before layouts and colors were apart', () => {
    localStorage.setItem('share_sheet_theme', 'lantern')
    expect(readShareStyle()).toEqual({
      team: 'lineup',
      versions: 'lineup',
      colors: 'lantern',
      name: true,
    })
    saveShareStyle({
      team: 'rows',
      versions: 'cards',
      colors: 'snow',
      name: true,
    })
    expect(localStorage.getItem('share_sheet_theme')).toBeNull()
    expect(readShareStyle().team).toBe('rows')
  })

  it('has the team’s name unless it was turned off', () => {
    const look = { team: 'rows', versions: 'sheet', colors: 'snow' }
    localStorage.setItem('share_style', JSON.stringify(look))
    expect(readShareStyle().name).toBe(true)
    localStorage.setItem(
      'share_style',
      JSON.stringify({ ...look, name: false })
    )
    expect(readShareStyle()).toEqual({ ...look, name: false })
  })

  it('leaves out what it does not know', () => {
    localStorage.setItem(
      'share_style',
      JSON.stringify({ team: 'gone', versions: 'sheet', colors: 7 })
    )
    expect(readShareStyle()).toEqual({
      ...DEFAULT_SHARE_STYLE,
      versions: 'sheet',
    })
    localStorage.setItem('share_style', 'not json')
    expect(readShareStyle()).toEqual(DEFAULT_SHARE_STYLE)
  })
})
