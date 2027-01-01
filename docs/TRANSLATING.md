# Translating the site

How to bring a language up to date, and what went wrong when all fourteen were done (December 2026, v1.130.0: about 5,400 texts each). French came first and is the model. Arabic, Polish and Ukrainian, which the game does not have, followed in January 2027. A new text needs all seventeen. Each language's terms and open points: `docs/glossaries/<lng>.md`.

## Where text comes from

| Text | Where | Who writes it |
| --- | --- | --- |
| Names, talents, weapon and set effects | `libs/gi/dm-localization/assets/locales/<lng>/*_gen.json` | the game; generated, never edited |
| The site's own | `libs/gi/localization/assets/locales/<lng>/*.json` | us |
| `build`, `common`, `loadout` | `libs/common/localization/assets/locales/<lng>/*.json` | us |
| What the simulator says: warnings, notes, a rotation's timeline and frames | `libs/gi/localization/assets/locales/<lng>/simText.json` | us; the key is the English sentence of the engine, `{{0}}`, `{{1}}`… where it fills something in |
| A language's own home page, `/ja/` (what search engines and link previews show) | `apps/frontend/seo/landings.mts`; its title is `homeTitle` in `ui.json` | us |
| The pages of numbers in the language, `/ja/teams/`, `/ja/genshin-dps-ranking/`…, and the calculator on them | `apps/frontend/seo/texts/<lng>.json`: every text of `en.json`, a description at most 160 characters long | us |
| Most of Team optimize and KQM | **only in the code**: `t('teamOpt.x', 'English')` | us; the English file does not have these keys |

So comparing a language's files with the English ones misses most of what is new. Use the check, which reads the code:

```sh
node tools/scripts/i18n-check.mjs fr          # what is missing, and what is wrong
node tools/scripts/i18n-check.mjs fr --json   # the missing texts, to translate
node tools/scripts/sim-text.mjs               # every sentence of the simulator
```

A language does not have to be complete: a missing text shows in English. `apps/frontend/locales-missing.mts` handles missing files: it lists them when Vite **starts**, so restart the dev server after adding a language's first file of a name, or its texts stay English.

## Steps

1. Build the glossary first (below). Every term gets one translation, before any sentence.
2. `--json`, translate, put each text in its namespace's file, nested by the dots of its key.
3. Reread the language's **old** texts too. In French many were machine-made or outdated (wrong terms, a changed meaning), and next to new ones they stood out.
4. Run the check until it says 0 missing, then `biome check` and the tests.
5. Look at the pages in the language (below), and use them: write a rotation with the language's names, save, run Team optimize, reload, go back to English. The numbers and the saved data must be the same as in English. The check cannot see text that is too long, or English fixed in the code.

## Terms

Game terms come from the game's own text in that language, never from memory or a general translator. Find the English term in `dm-localization/assets/locales/en`, then read the same key in `<lng>`. Guesses were wrong more often than not: half of the talent names guessed for French were not the game's.

- Look at the term **in a sentence**, not only as a title: articles, gender and plural come from there (`bouboule miaou`, `la globi-bouée`).
- The same English word can be several terms: `Hold`, `Radiance`, `Phantom` depend on the character. Read that character's file.
- Stat short forms are the players' (`EM`/`ME`, `ER`/`RE`, `CR`/`TC`, `CD`/`DC`), and must match `teamOpt.short.*`.
- What the game data does not have (community words such as rolls, substat, on-field) needs a source players of that language use. Note it as unconfirmed.
- **Rotation notation is not translated**: `E`, `Q`, `CA`, `HP`/`LP` (high and low plunge), `hE[stacks=1]`, `entry`. In French, `HP` the plunge and `PV` the stat sit in the same sentence.
- Tips name the controls of their own window. Translate the labels first, then quote them exactly ("Énergie bonus", "Qui ramasse les particules").

## Languages the game does not have

Arabic, Polish and Ukrainian: players of these play in English (some in another language), so there is no official text to copy.

- **Names stay English**, as on the player's screen: characters, weapons, sets, talents, their effects, bosses, and a kit's own states. They have no `*_gen.json` of their own in `dm-localization`; `localeLoadPath.ts` and `locales-missing.mts` send those to the English files.
- **General terms are translated**: stats, elements, reactions, attack kinds, weapon kinds. These are in six game files, for these languages our own, in `libs/gi/localization/assets/locales/<lng>/`: `statKey_gen`, `weaponKey_gen`, `sheet_gen`, `reaction_gen`, `elementalResonance_gen`, `teams_gen`. The generator does not write them: a new stat or reaction needs them by hand.
- The word is the one players use, also where that is the English one. The glossaries say where each comes from and which are unconfirmed.
- No endings on English names: let the name stand alone or give it a noun of the language ("postać {{name}}").

## From right to left (Arabic)

- The page is mirrored by itself: `PageDirection` swaps left and right in every `sx` and style. An inline `style` is not swapped. Arrow icons that lead somewhere are turned in `index.css`.
- **What runs from left to right in every language goes in `<LeftToRight>`**: a timeline, a chart, a rotation, anything placed by percent or with `translateX`. Around it nothing changes on other pages.
- Texts from `t` are laid out by `layRightToLeft`: arrows point the way it is read, `+20%` keeps its sign. Text put together in the code does not go through it: use one key with placeholders, or call it.
- A list of names: the comma goes beside the name's element, not inside it (`<Fragment>`, not `<span>`), or it lands on the wrong side.
- Arrow keys: `arrowKey(event)`, so that the key moves the way it points.
- Arabic letters join. No letter spacing, no drawing a word letter by letter (`setTextDirection`, `isArabic` in the share pictures).

## Gotchas

- **A key cannot be a text and a parent.** With `t('teamOpt.kqm.share', …)` and `t('teamOpt.kqm.share.team', …)` English works (both come from the code), but no language file can hold both: 40 keys, the whole Share menu among them, stayed English. Rename one (`damageShare`). The check reports these as `key clash`.
- **Plurals follow the language.** French needs `_one`, `_other` and `_many`; Spanish and Portuguese as French; Russian, Polish and Ukrainian `_one`, `_few`, `_many`, `_other` (`_other` is the one for 2.5); Arabic all six; Chinese, Japanese and Korean only `_other`. With a form missing, that number shows in English: the check lists these as `plural`. French uses `_one` for 0 as well.
- **Languages with one form** (Chinese, Japanese, Korean, Indonesian, Vietnamese, Thai) have only `_other`; a `_one` there is never read. The site's Chinese codes are `chs` and `cht`, which browsers do not know: `Intl.*` and the plurals need `htmlLang(code)`, dates `dateLocale(code)`. Without it they follow the browser's language, and a count of 1 turned English.
- **Rewording a sentence of the simulator** changes its key in every `simText.json`: rename it there in the same change, or it turns English everywhere. The check lists the old key as unused and the new one as missing.
- **Endings on names.** Russian, Turkish, Korean and others change a word's end after a name or number that is filled in. Let the placeholder stand alone or give it a noun of its own ("персонаж {{name}}", "{{name}} adlı karakter").
- **Placeholders and tags stay as they are**: `{{count}}`, `<1>…</1>`, `<strong>`. The numbers of `<1>` are positions in the code's JSX, so moving a tag in the sentence is fine, renumbering is not. A few English texts have a broken tag themselves; the check then blames the language (`c1.shun_dmg_`, `resolveInitial_`, `page_weapon:buttonHint`: leave them).
- **`<0/>` in `<Trans>` drops the children** of the element it stands for. Give it an element that needs none (`Shown` in `BuildAlert.tsx`); a character's name vanished this way.
- **No sentence built from pieces.** `${name}: field time`, `x + ' skipped'` or stripping `/ Bonus$/` only work in English: in French "Bonus" comes first. Use one key with placeholders, and `statNameNoBonus`, `mainStatCaption`, `levelText` (`libs/gi/ui/src/util`) for stats and levels.
- **Labels that are also ids** (`energyCalcData.json`'s `label`, build names saved in the database) stay English in the data. Translate them where they are shown, as `energyOptionName` does.
- **Unreleased characters**: the released site drops keys that contain a beta character's or item's key (`…help.Pingmo`, `char_Pingmo.json`). Text naming one under any other key would leak it: key it by its name. The leak scan looks for the English and Chinese names only, not for other languages' names. So texts about unreleased bosses (`betaFightText.ts`, `bossPlaySettings.tsx`) stay English until the bosses are live; the check counts them apart.
- **Typography** is part of the language. French: `’`, « », and a no-break space before `: ; ! ?`. Do it with a script, at the end, outside `{{…}}` and tags. Numbers keep the site's format (`1,419`, `5.5 s`).
- **Length.** French is about 20–30% longer. Tight places: buttons in the Optimize gear table ("From rotation" → "Selon rotation"), chips, table heads, tabs at phone width, and the switches in Search rotations’ narrow column ("N’importe quelle rotation" → "Toutes"). When a label gets shorter, texts that quote it must follow.
- **Names in a sentence** can change the word before them: `de {{name}}` gives "de Odette" where French wants "d’Odette". Where it matters, put the name after a colon ("Verrous : {{name}}").
- Two English texts that are the same word can need two translations. Do not merge texts by their English.

## Looking at it

Set the language in Settings, or `localStorage.i18nextLng = 'fr'`, on a database with real teams. Open every window and run Team optimize and KQM: much text exists only during a run or in its results. Check at 1440 and 390 px. Things to look for: English words, text cut off in a button, `{{` or a raw key, "returned an object instead of string".

Hit names come from the character's sheet in the other languages (`hitLabel.ts`), from the engine's own label in English.

## Still English in every language

- What's new (`changelog.json`), and the pages for search engines of single teams and characters, `/faq/`, `/mcp/`, `/privacy/` and `/terms/`.
- The new Stygian Onslaught bosses' fights, until they are live (`betaFightText.ts`).
- The crash page's fallback, shown when even the translations could not load.

## Lists and layout

- `languages.json` and `stygian.json` are read by keys made at run time: `i18n-check` compares them whole. The Stygian texts come from `tools/stygian/gen_stygian.py`; Turkish needs a dump with `TextMapTR.json`.
- Longer words: a full-width `Segmented` puts the options that don't fit on a second row. Look at it at 390 px too.
