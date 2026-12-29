import { outdateJournal, savedJournal, setJournal } from './storageJournal'

describe('the journal a closed tab left', () => {
  beforeEach(() => {
    const entries = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => entries.get(key) ?? null,
      setItem: (key: string, value: string) => entries.set(key, value),
      removeItem: (key: string) => entries.delete(key),
    })
    setJournal({
      tab: 'closed',
      clear: false,
      entries: [
        ['team_1', 'older'],
        ['team_2', null],
      ],
    })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })
  const save = (tab: string, keys: string[], clear = false) =>
    outdateJournal(tab, { clear, entries: keys.map((key) => [key, 'newer']) })

  it('gives way to what another tab saves after it, entry by entry', () => {
    save('open', ['team_3'])
    expect(savedJournal()?.entries).toHaveLength(2)
    save('open', ['team_1', 'team_3'])
    expect(savedJournal()?.entries).toEqual([['team_2', null]])
    save('open', ['team_2'])
    expect(savedJournal()).toBeUndefined()
  })

  it('is over once another tab clears the data, or saves after it did', () => {
    save('open', [], true)
    expect(savedJournal()).toBeUndefined()
    setJournal({ tab: 'closed', clear: true, entries: [] })
    save('open', ['team_1'])
    expect(savedJournal()).toBeUndefined()
  })

  it('is left alone by the tab that wrote it, which keeps it up to date itself', () => {
    save('closed', ['team_1'])
    expect(savedJournal()?.entries).toHaveLength(2)
  })

  it('leaves out the longest changes where it doesn’t fit', () => {
    const { setItem } = localStorage
    vi.stubGlobal('localStorage', {
      ...localStorage,
      setItem: (key: string, value: string) => {
        if (value.length > 150_000) throw new Error('exceeded the quota')
        setItem(key, value)
      },
    })
    const long = 'x'.repeat(200_000)
    const entries: [string, string | null][] = [
      ['team_1', 'newer'],
      ['team_3', long],
      ['team_4', null],
      ['team_5', 'x'.repeat(90_000)],
    ]
    setJournal({ tab: 'open', clear: false, entries })
    expect(savedJournal()?.entries).toEqual([
      ['team_1', 'newer'],
      ['team_4', null],
      entries[3],
    ])

    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    setJournal({ tab: 'open', clear: true, entries })
    expect(savedJournal()?.clear).toBe(false)
    expect(error).toHaveBeenCalledOnce()
    error.mockRestore()
  })

  it('counts as none when it can’t be read', () => {
    localStorage.setItem('go_storage_journal', '{"entries":[["team_1"')
    expect(savedJournal()).toBeUndefined()
    localStorage.setItem('go_storage_journal', '{"entries":[["team_1",5]]}')
    expect(savedJournal()).toBeUndefined()
  })
})
