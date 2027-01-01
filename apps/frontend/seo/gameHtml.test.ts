import { describe, expect, it } from 'vitest'
import { gameHtml, termsIn } from './gameHtml'

describe("the game's texts as HTML", () => {
  it('have a paragraph for each line, and a block for each part', () => {
    expect(
      gameHtml(
        'Performs up to 5 strikes.<br>The 5th is a big one.<br><br>After.'
      )
    ).toBe(
      '<div><p>Performs up to 5 strikes.</p><p>The 5th is a big one.</p></div>\n<div><p>After.</p></div>'
    )
  })

  it('have bold lines as titles, but not bold sentences', () => {
    expect(
      gameHtml('<strong>Charged Attack</strong><br>Consumes Stamina.')
    ).toBe('<div><h4>Charged Attack</h4><p>Consumes Stamina.</p></div>')
    expect(gameHtml('<strong>It lasts 12 s.</strong>')).toBe(
      '<div><p><strong>It lasts 12 s.</strong></p></div>'
    )
    expect(gameHtml('<strong>Hold</strong> to <strong>aim</strong>')).toBe(
      '<div><p><strong>Hold</strong> to <strong>aim</strong></p></div>'
    )
  })

  it('have lists where the game has points', () => {
    expect(
      gameHtml({ 0: 'Two ways:', 1: ['Tap', 'Hold'], 2: 'Both hit.' })
    ).toBe(
      '<div><p>Two ways:</p><ul><li>Tap</li><li>Hold</li></ul><p>Both hit.</p></div>'
    )
  })

  it('leave out what a character is quoted with, also over several lines', () => {
    expect(
      gameHtml(
        'Deals <pyro>Pyro DMG</pyro>.<br><br><i>"One line,<br>and another."</i>'
      )
    ).toBe('<div><p>Deals <b class="pyro">Pyro DMG</b>.</p></div>')
    // (the quotation marks are sometimes outside of it)
    expect(gameHtml('Heals.<br>"<i>Sleep well</i>"')).toBe(
      '<div><p>Heals.</p></div>'
    )
  })

  it('open the glossary for the terms it has, and only for these', () => {
    const term =
      '<tooltip ns=tooltips_gen baseKey18=11420001 values=[]>Nightsoul</tooltip>'
    expect(gameHtml(`In ${term} form.`)).toBe(
      '<div><p>In <button type="button" class="term" popovertarget="term-11420001">Nightsoul</button> form.</p></div>'
    )
    expect(gameHtml('In <tooltip ns=other>some</tooltip> form.')).toBe(
      '<div><p>In some form.</p></div>'
    )
    expect([...termsIn([term, { 1: [term] }])]).toEqual(['11420001'])
    expect([...termsIn(['nothing'])]).toEqual([])
  })

  it('have nothing left that the game fills in or closes twice', () => {
    expect(
      gameHtml('From {LINK#TE382}it, at 04:00 {TIMEZONE}. Done.</tooltip>')
    ).toBe('<div><p>From it, at 04:00. Done.</p></div>')
  })

  it('say "she" of the Traveler, who is a woman in the pictures', () => {
    expect(gameHtml('When {F#she}{M#he} attacks, {M#his}{F#her} ATK…')).toBe(
      '<div><p>When she attacks, her ATK…</p></div>'
    )
  })

  it('cannot add markup of their own', () => {
    expect(gameHtml('ATK > 1 & <script src=x>run</script>')).toBe(
      '<div><p>ATK &gt; 1 &amp; run</p></div>'
    )
  })
})
