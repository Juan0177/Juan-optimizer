# Team Optimize & KQM Theorycrafting — design rules

One look for both tabs. The building blocks are in `ui.tsx`; use them instead of one-off styles.
The app theme (`@genshin-optimizer/gi/theme`) already gives tonal buttons and `giCtaSx`.

## Surfaces
- Page: ink. Cards: `Panel` (panel colour, hairline border, 12 px radius, 16 px padding; 12 on phones).
- Inside a card: insets (`insetSx`: panelDark, 8 px radius) for editors, tables, timelines, lists.
- Floating or selected things (menus, toasts, the selected segment): panelRaised.
- Separate rows with hairlines, never with heavy borders or stacked cards inside cards inside cards.
- No drop shadows on cards. Shadows only on what floats (run bar, menus, toasts, popovers).

## Colour
- Gold marks exactly: the one main action on screen (`giCtaSx`, solid), a selection (`selectedSx`),
  an edited value (gold text), keyboard focus, and the rotation search (outlined: its button and its
  tile, found beside the plain ways to start). Nothing else is gold.
- Other buttons are tonal (`variant="contained"` with a colour gets the tonal theme style),
  outlined (`color="inherit"`, hairline border) or text buttons.
- Element hues (theme.palette[element].main) mark character data only.
- Status: success (gains), warning (something to fix), error (destructive). Not decorative.

## Type
- `type.section` (17/650) for page sections, `type.title` (15/650) for panels and dialogs,
  body 14, `type.label` (12.5/500, secondary) for labels and meta lines.
- Sentence case everywhere. No ALL-CAPS eyebrow labels, no letter-spaced small caps.
- Numbers: tabular (`numSx`), right-aligned in columns; headline figures `type.figure`.

## Words (the user's rule)
- Labels only. No hint paragraphs or subtitles under titles. An explanation goes in an ⓘ tooltip
  (`info` on `Panel`/`PanelHeader`, `tip` on `FieldLabel`), or in the control's tooltip.
- Buttons say what they do ("Optimize team", "Equip", "Copy as a table").
- Empty places: one muted line (`EmptyLine`), its explanation in ⓘ.
- Keep every existing i18n key and its default text unless the text itself is the confusion;
  new strings get an English default in the `t()` call (do not edit locale JSON files).

## Layout & density
- 8 px rhythm: gaps 8 / 12 / 16. Rows 36–40 px. Controls 30–36 px tall.
- Align numbers in columns; labels left, values right.
- Responsive to 360 px wide: wrap rows, stack columns, never overflow horizontally (except a
  timeline or wide table that scrolls inside its own inset).

## Motion (tactile, never in the way)
The pieces are in `motion.tsx` (CSS, the Web Animations API and requestAnimationFrame; no animation
library). Use them instead of new one-offs.
- Curves: `ease.silk` (entrances, lifts, reveals: fast start, no bounce), `ease.spring` (thumbs,
  pops, checks: a slight overshoot). Hover colour changes stay at 120 ms (`quickSx`).
- Press: buttons, pills and switches inside the page give a little (`pressSx`, scale .968;
  `quickSx` carries the transform's transition), never the header's tabs. The main action
  (`giCtaSx`) also has a light gliding across on hover.
- Hover: light, not movement. Tiles and cards show the pointer's light (`spotlightSx` +
  `trackPointer`), on a mouse only (`finePointer`): a touch must never leave a hover stuck. Nothing
  in the page header, tabs, pills, chips or rows moves on hover or press: a lift slides the element
  off a pointer resting on its edge, and it flickers in and out of hover (the team tabs did).
- Something whose content changes (an icon becoming a ring or a check) keeps its size: neighbours
  must not shift.
- Numbers that change roll to their new value (`AnimatedNumber`), from 0 when a result is fresh.
  Next to other content they keep their room while rolling (`reserve`), and figures in a progress
  line get a fixed width: a rolling number must not push its neighbours. A figure the player is
  editing against shows its change for a moment in its label's place (`useTransientDelta`).
- A note that comes and goes above content (Final builds) folds in and out (Collapse), never pops:
  everything under it would jump. Decide its state while rendering, not in an effect, or it is
  missing for one frame.
- Long work also shows in the browser tab's title (`useTitlePrefix`); a run that ended while the
  page was hidden leaves a ✓ there until it is seen (`useRunFinish`), and the bar glows once.
- Long work: `ProgressBeam` along the bar's foot (eased towards the latest figure every frame, a
  light running along it; a sweeping light when there is no figure) and `RunMembers` (the member
  being searched on a turning ring of its element's colour, the ones done checked). Frames write to
  the DOM directly (refs), never React state.
- Something worked (equipped, saved, copied): `DrawnCheck`, a check that draws itself.
- Working on something already shown (a pick being recalculated): `workingSx`, a light passing over
  it. Don't dim it: the pick must stay readable.
- Arriving content: `riseInSx` / `bloomInSx`, staggered 45–90 ms. Entrance keyframes use `backwards`
  fill, never `both`: a kept `transform: none` overrides the hover lift and the press.
- Keyframes are global by name: one name per definition (a value in a keyframe needs its own name).
- Only transform, opacity, filter and colours animate; never height, top, left, margins.
- Respect `prefers-reduced-motion` (`reducedMotion`; the theme also cuts every duration to ~0).

## Snappy
- Opening any dialog, drawer or tab must not block: heavy children render after the frame
  (Suspense + skeleton, or rows in batches); keep work out of render (useMemo on real deps).
- No layout shift when data arrives: reserve space (fixed row heights, skeletons).

## Don'ts
- No sparkles/AI decoration, no blue accents, no gradients as decoration, no ⓘ next to a CTA.
- Don't change what anything computes, stores or exports; this is a visual and interaction pass.
