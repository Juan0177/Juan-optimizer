// @vitest-environment node
import { expect, it } from 'vitest'
import { feedbackForm, generatedNote } from './feedback.mts'
import { ENGLISH, otherLanguages } from './language.mts'
import { GUIDES_PATH, page } from './shell.mts'

const SITE = 'Our Site'

it.each(
  [ENGLISH, ...otherLanguages([])].map((language) => [language.code, language])
)('has the feedback form in the words of the app: %s', (_, language) => {
  const html = generatedNote(language, SITE) + feedbackForm(language)
  expect(html).toContain(SITE)
  expect(html).toContain('<a href="#feedback">')
  expect(html.includes('Send feedback')).toBe(language === ENGLISH)
  expect(html).not.toContain('undefined')
})

it('says on what is calculated that it can have mistakes', () => {
  const open = (path: string, section: string) =>
    page({
      opts: { siteUrl: 'https://site.test/', siteName: SITE, englishTexts: '' },
      ...{ path, title: '', description: '', body: '' },
      breadcrumb: [
        { name: SITE, path: '' },
        { name: '', path: section },
      ],
    })
  expect(open('hu-tao/', GUIDES_PATH)).toContain('class="generated"')
  expect(open('faq/', 'faq/')).not.toContain('class="generated"')
  expect(open('faq/', 'faq/')).toContain('id="feedback"')
})
