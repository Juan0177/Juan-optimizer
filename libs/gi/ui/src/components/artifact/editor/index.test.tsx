// @vitest-environment jsdom
import { SandboxStorage } from '@genshin-optimizer/common/database'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { DatabaseContext } from '@genshin-optimizer/gi/db-ui'
import { theme } from '@genshin-optimizer/gi/theme'
import { ThemeProvider } from '@mui/material'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createInstance } from 'i18next'
import { Suspense } from 'react'
import { I18nextProvider } from 'react-i18next'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import names from '../../../../../dm-localization/assets/locales/en/artifactNames_gen.json'
import stats from '../../../../../dm-localization/assets/locales/en/statKey_gen.json'
import artifactTexts from '../../../../../localization/assets/locales/en/artifact.json'
import ui from '../../../../../localization/assets/locales/en/ui.json'
import { ArtifactEditor } from '.'

const i18n = createInstance()
beforeAll(async () => {
  await i18n.init({
    lng: 'en',
    resources: {
      en: {
        artifact: artifactTexts,
        artifactNames_gen: names,
        statKey_gen: stats,
        ui,
      },
    },
  })
})

afterEach(cleanup)

describe('editing an artifact of the inventory', () => {
  const setup = async () => {
    const database = new ArtCharDatabase(1, new SandboxStorage({}))
    database.chars.getWithInitWeapon('HuTao')
    const id = database.arts.new({
      setKey: 'GladiatorsFinale',
      rarity: 5,
      level: 0,
      slotKey: 'plume',
      mainStatKey: 'atk',
      location: 'HuTao',
      lock: true,
      substats: [
        { key: 'critRate_', value: 3.9, initialValue: 3.9 },
        { key: 'critDMG_', value: 7.8, initialValue: 7.8 },
        { key: 'hp_', value: 5.8, initialValue: 5.8 },
        { key: 'def_', value: 7.3, initialValue: 7.3 },
      ],
    })
    render(
      <ThemeProvider theme={theme}>
        <I18nextProvider i18n={i18n}>
          <DatabaseContext.Provider
            value={{ databases: [database], database, setDatabase: () => {} }}
          >
            <Suspense>
              <ArtifactEditor artifactIdToEdit={id} cancelEdit={() => {}} />
            </Suspense>
          </DatabaseContext.Provider>
        </I18nextProvider>
      </ThemeProvider>
    )
    await screen.findByRole('dialog')
    return { artifact: () => database.arts.get(id)! }
  }
  const setBox = () => screen.getByRole('combobox', { name: 'Artifact set' })
  const save = () =>
    fireEvent.click(screen.getByRole('button', { name: 'Save artifact' }))

  it('gives it another set, and leaves the rest as it is', async () => {
    const { artifact } = await setup()
    const before = artifact()
    // (the text is deleted to look for another set)
    fireEvent.change(setBox(), { target: { value: '' } })
    fireEvent.change(setBox(), { target: { value: 'crimson' } })
    fireEvent.click(screen.getByRole('option', { name: /Crimson Witch/ }))
    save()
    expect(artifact()).toEqual({ ...before, setKey: 'CrimsonWitchOfFlames' })
  })

  it('keeps its set when none is picked', async () => {
    const { artifact } = await setup()
    const before = artifact()
    fireEvent.change(setBox(), { target: { value: '' } })
    fireEvent.blur(setBox())
    save()
    expect(artifact()).toEqual(before)
  })
})
