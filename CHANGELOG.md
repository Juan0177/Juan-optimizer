# Changelog

Every release of [Stellar Optimizer](https://gi-beta73.github.io/). The app shows the same notes
(home page, and the version in the footer). Generated from
`libs/gi/ui/src/changelog/changelog.json` by `tools/site/release.mjs`: edit that file, not this one.

## [v2.22.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.22.0) (2027-01-02)

### New

- **Guides.** Every team's DPS in the Spiral Abyss and in Stygian Onslaught, for a pro, a normal and a casual player. Choose above the numbers: rankings, builds, rotations and Energy Recharge change with it, and a team opens in the app as you chose it.
- **Guides.** 106 more teams.
- **Guides.** A Feedback button on every page, to report a mistake or send an idea.

### Improved

- **Guides.** DPS counts a fight's first 6 rotations, and about 200 teams have a better rotation.
- **DPS calculator.** “Open in Stellar Optimizer” opens a copy of the team in KQM Theorycrafting, with the same DPS and the weapons you chose, instead of asking you to import it.

### Fixed

- **Rotation timing.** Attacks right after a dash or a Skill take as long as in the game for one more character, and a Burst's bubble on a frozen enemy pops as the freeze ends.
- **Export to gcsim.** Some Skills and attacks on the way down play there as they do here.
- **Team optimize.** Minimum stats count the bonuses a character gets from the story.

## [v2.21.2](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.21.2) (2027-01-02)

### Fixed

- **Search rotations.** When you have written a rotation, the search keeps its order: supports that act before the main DPS stay before them. Before, it could list the same loop with the supports at the end as a better one, although its first round was weaker.

## [v2.21.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.21.1) (2027-01-02)

### Fixed

- **Arrows with charges.** A Constellation that makes a set number of arrows stronger counted one too many when the last charge fell on an attack with two arrows. It counts each arrow now.
- **Weapons.** The Max HP one weapon always gives was missing from its wearer's stats. All weapons with such a fixed stat were checked: it was the only one.

## [v2.21.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.21.0) (2027-01-02)

### Improved

- **Rotation search.** The button to start and stop a search stays at the top while you scroll, on phones too. The rotation window keeps its search button in view as well.
- **KQM Theorycrafting** is no longer in beta.

## [v2.20.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.20.0) (2027-01-02)

### Improved

- **Damage per character.** A reaction that several characters share (Lunar-Crystallize, Lunar-Charged, Stellar Swirl) counts for each of them by how much their stats add to it, no longer only for the one who triggers it. Team DPS is the same, and saved results show it too.
- **Attacks of a rotation.** The number of hits is the one the timeline shows. When hits have a chance to come twice, that is written below it.

### Fixed

- **Shields that lower enemy RES.** The effect ends on time in long rotations. The DPS of some teams is slightly lower.

## [v2.19.3](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.19.3) (2027-01-02)

### Fixed

- The site opens in browsers that give their language in an unusual form, instead of showing an error on every page.

## [v2.19.2](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.19.2) (2027-01-02)

### Fixed

- **Team optimize.** In Extra buffs, the Remove tip shows on its button only, no longer on the empty space beside it.

## [v2.19.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.19.1) (2027-01-02)

### Fixed

- **Rotation timeline.** While Energy is shown and a Burst waits for it, the DPS of a marked part and the DPS so far count only the hits that land there. Before, the wait had damage it doesn't deal.

## [v2.19.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.19.0) (2027-01-02)

### Improved

- **Guides.** "Open this team in the optimizer" opens the team with its builds and DPS in KQM Theorycrafting, where you can change everything and run it again. "Optimize" on a character's page starts a new team with them in it.
- **Guides.** All teams are calculated again, and each page shows the same DPS as KQM Theorycrafting.

### Fixed

- **KQM Theorycrafting.** Team DPS is more exact for teams with follow-up attacks at the end of a rotation, and for an artifact set that counts healing.
- **Buffs for the active character.** They no longer go missing from attacks that land after a swap.
- **Rotation search.** The builds and DPS listed for a rotation are the ones you get once you use it.

## [v2.18.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.18.1) (2027-01-02)

### Fixed

- **AI agents.** The artifact search keeps to the minimum stats it is asked for, and says which ones a player's artifacts can't reach.

## [v2.18.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.18.0) (2027-01-01)

### Improved

- **Guides.** 231 more teams, and a better team for about half of the characters. The list of all teams starts with the strongest 30.

### Fixed

- **Energy Recharge.** Some particles were counted more often than the game gives them, so the Energy Recharge needed was too low in a few teams.

## [v2.17.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.17.1) (2027-01-01)

### Fixed

- **AI agents.** The tools also work in apps that run them with restricted rights, and the artifact search says when a player's artifacts can't make up the sets it is limited to.

## [v2.17.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.17.0) (2027-01-01)

### Improved

- **Guides.** 56 more teams, most of them with Stellar Swirl and Stellar-Conduct. Every character's page shows their best team of each kind, and links to all teams with them.

### Fixed

- **Energy Recharge.** Energy from a constellation was counted twice in some teams, so the Energy Recharge they need was too low.

## [v2.16.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.16.0) (2027-01-01)

### New

- **Guides.** A new tab opens guides for every character: their best teams, weapons and artifacts by DPS, and their talents. Every character card has a button that opens its guide.
- **DPS and support.** The guide of a character who can play both shows each role by itself, with its own teams, builds and rotation.

### Improved

- **Guides.** All weapons and artifact sets ranked, the same tooltips as in the app, 33 more teams, and filters to find a character.

## [v2.15.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.15.0) (2027-01-01)

### New

- **Talents on every character's page.** What each talent and constellation does, with its numbers at every level: stellaroptimizer.com/guides.
- **7.4 beta: teams for Pingmo, Qingping and everyone the beta changes.** Their pages have the best teams, weapons and artifacts, the Energy Recharge they need, and what constellations add.

### Improved

- **Character, team and ranking pages.** A new design with portraits and clearer tables, and every team's rotation as text you can copy.

### Fixed

- **AI agents.** Some talents' numbers stood beside the wrong name.

## [v2.14.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.14.0) (2027-01-01)

### New

- **Three more languages.** The site is now in Arabic, Polish and Ukrainian, with Arabic laid out from right to left. Names of characters, weapons and artifact sets stay in English, as in the game. Pick your language in Settings.

## [v2.13.8](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.13.8) (2027-01-01)

### Fixed

- **Rotations.** Some attack timings now match frame-by-frame recordings of the game, so the rotation length and DPS of a few teams change. The ready-made rotations of these teams are updated too.

## [v2.13.6](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.13.6) (2027-01-01)

### Fixed

- **Share pictures.** Copying one in Safari no longer shows an error after it worked. If a picture couldn't be made, you can try again.

## [v2.13.5](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.13.5) (2027-01-01)

### Fixed

- **Search rotations.** For characters who attack by themselves during their Skill, it no longer suggests jumps, dashes or attacks that only wait for the Skill to end. Waits in a row are written as one.
- **gcsim.** Time spent out of range ("OUT0.8") is exported in a way gcsim accepts, and it is kept when you import a config that has it.

## [v2.13.4](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.13.4) (2027-01-01)

### Fixed

- **Search rotations.** It works again after you replace a team's main DPS.

## [v2.13.3](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.13.3) (2027-01-01)

### Improved

- **7.4 beta: Qingping.** Her Burst, Normal Attacks and Charged Attacks now take as long as in recordings from the game, so the rotation length and DPS of her teams change.

## [v2.13.2](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.13.2) (2027-01-01)

### Improved

- **Stygian Onslaught: Primo Geovishap.** Its fight now has two Geovishaps, each followed by a Primordial Shower, so the time to defeat it and the fight timeline change. When they come is still an estimate. DPS and builds stay the same.

## [v2.13.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.13.1) (2027-01-01)

### Improved

- **Enemy level.** Changing the game mode sets the enemy's level: 110 for Stygian Onslaught, 100 for the Spiral Abyss. You can still change it by hand, and a Stygian boss you picked keeps the level of its difficulty.

## [v2.13.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.13.0) (2027-01-01)

### New

- **Search rotations: Bursts.** Choose who uses their Burst every rotation and who every other one. The rotations it finds keep to that.
- **Export team: team variants.** An exported team takes its team variants along, and importing it brings them back.

### Improved

- **Auto-rank.** Turning it on also ranks the equipment of the result on screen, not only the next one's.
- **Share pictures.** The note for Stygian Onslaught says what the mode changes.
- **AI agents.** A rotation search can be told how often each member uses their Burst.

### Fixed

- **Bursts used when ready ("Q?").** With Automatic ER they are used as often as the Energy Recharge is worked out for: no more long waits, Bursts that are never used, or Bursts for free. The ER and DPS of such teams change: optimize again for builds that fit.
- **Rotations.** Two artifact sets' bonuses and one Skill's timing follow the game more closely, so the DPS of some teams changes slightly.

## [v2.12.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.12.1) (2027-01-01)

### Fixed

- **What raises team damage.** Better artifacts no longer show as a loss for teams with a Favonius weapon.

## [v2.12.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.12.0) (2026-12-31)

### Improved

- **What raises team damage.** Hover over a cell, or hold it on a phone, to see your team's DPS now and with that change.

### Fixed

- **Team optimize.** Runs no longer end with "A minimum is out of reach" when a build meets the minimums, or when the best one is less than 1% short of Automatic ER.
- **ChatGPT, Claude and other chats.** A first rotation that differs from the ones after it can be given on its own, and counts once.

## [v2.11.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.11.1) (2026-12-31)

### Fixed

- **Energy Recharge with Sacrificial weapons.** Automatic ER is worked out for the rotation as it is played, with the weapon's Skill resets, so Bursts have their Energy in time. Teams get their new ER when you open them: optimize again for builds that reach it.

## [v2.11.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.11.0) (2026-12-31)

### Improved

- **Player skill: Normal and Casual.** Button timings are closer to real play, so the length and DPS of many rotations change, mostly at Casual. A Skill held a little too long is late only when letting go sets it off. Pro is unchanged.

### Fixed

- **Player skill: Normal and Casual.** Attack strings end when their stance does, and a Skill that won’t be ready soon is skipped instead of waited for.

## [v2.10.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.10.0) (2026-12-31)

### New

- **KQM tab: compare all weapons.** The Weapons share picture can compare every weapon, not only the run's, and you choose how many weapons or artifact sets it shows.

### Improved

- **KQM tab: one investment comparison.** Share → Investments is now the same comparison as the one on the page, with the same pulls, options and results. For constellations only, turn off 5★ weapon refinements in its Options.

### Fixed

- **Rotations.** Some attack timings and one artifact set's bonus follow the game more closely, so the DPS of some teams changes slightly.

## [v2.9.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.9.0) (2026-12-31)

### New

- **AI agents: compare teammates.** Ask who fits best in your team, or how it does with other constellations or signature weapons. Each team gets builds of its own.
- **AI agents: what to raise next.** How much one more substat roll, talent level or character level of each member adds to your team's DPS.
- **AI agents: every attack.** What each attack hits for, every hit in order, and the DPS with some of them changed.
- **AI agents: gcsim.** Get a team as a gcsim config, or have a config or a link to a sim played here.

### Improved

- **AI agents: fights and gear.** Answers say how long an enemy with HP lasts, builds can be found for levels 95 and 100, and artifacts you name are left out.

## [v2.8.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.8.0) (2026-12-31)

### New

- **AI agents: any fight.** Ask for a team's DPS, builds or a better rotation in Stygian Onslaught, against one of its bosses, or against an enemy with other resistances.
- **AI agents: what to pull next.** Constellations and signature weapons ranked by how much DPS they add to your team.
- **AI agents: share pictures.** Ask for a picture of a team, or of several compared, in any of the site's layouts and colors.

### Improved

- **AI agents: more settings.** Rotation searches of any length that change only the parts you name, better or worse artifacts, weapons to leave out, and limits on the sets, main stats and levels of your own artifacts.

### Fixed

- **AI agents: 4★ artifact sets.** A team calculated again keeps the 5★ piece worn beside a 4★ set: its DPS was told slightly too low.

## [v2.7.3](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.7.3) (2026-12-31)

### Fixed

- **A rotation search lists the closest rotations too.** When none of the rotations beats yours, the closest ones are listed all the same, with how far behind each is, and can be used. Before, the list was empty.

## [v2.7.2](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.7.2) (2026-12-31)

### Fixed

- **Rotation search.** When you pick another main DPS after a search, it says whose rotations are still listed, so you know to search again.

## [v2.7.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.7.1) (2026-12-31)

### Fixed

- **Phones and tablets.** When your device goes to sleep while the site or the Google Drive sync opens your data, it goes on as the device wakes instead of reporting a problem.

## [v2.7.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.7.0) (2026-12-31)

### New

- **DPS calculator.** A page of its own gives any four characters' team DPS, builds and rotation: stellaroptimizer.com/genshin-dps-calculator.
- **Energy Recharge calculator.** Pick a team and see how much everyone needs, beside the usual need of every character: stellaroptimizer.com/genshin-energy-recharge.
- **Team DPS.** 192 teams compared, each with its rotation, builds and best weapons, in every language: stellaroptimizer.com/teams.
- **MCP.** Add Stellar Optimizer to Claude on the web with one click, and to Gemini, Grok or Perplexity with an address. Known teams are played with the rotation that suits the main DPS's constellation and weapon.

### Improved

- **Team optimize.** "Main stats at +20" is now "Count as leveled". Its result shows which artifacts to level, the DPS once they are, and the DPS as they are now.

### Fixed

- **Energy Recharge.** A Skill used while another charge of it is left counts its particles for every character: some teams were told to have far too much.
- **Rotation search.** Finds rotations for some teams for which it said that there are none.
- **Team DPS.** A team's own DPS always counts its artifacts at the levels they have, also with "Count as leveled" on.

## [v2.6.2](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.6.2) (2026-12-31)

### Fixed

- **Rotation search.** Searches in two tabs at the same time share your browser's memory instead of using it up.

## [v2.6.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.6.1) (2026-12-31)

### Fixed

- **Google Drive sync.** The sync starts by itself a little later when the browser can't open its data as the page loads.
- **AI agents.** Undoing what an agent did keeps what you changed on your characters since.

## [v2.6.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.6.0) (2026-12-31)

### New

- **Rotations.** Write any action for every Nth rotation: Q[every=2] plays the Burst in every 2nd one, up to every 6th. The damage, Energy Recharge and gcsim export follow it.
- **Team optimize.** "Main stats at +20" counts artifacts below +20 with the main stat they will have, to see what is worth leveling. Allow lower artifact levels in "Optimize gear" to see it.
- **KQM Theorycrafting.** Choose level 95 or 100 for each member. Builds, damage, shared pictures and exports use it.
- **Team pictures.** Share a picture of the builds a team has now, without running anything first: the picture button beside the team's DPS.

### Improved

- **Swirl.** Skills that Swirl the Pyro on a teammate's summon now deal that damage in rotations.
- **Team optimize.** Each set of builds is tried with the rotation those artifact sets make, so some teams find better builds.

### Fixed

- **Damage.** Normal Attacks after a stance has ended count as ordinary ones, so some rotations show a little less damage. Attack values, cooldowns and timers of several characters are corrected too.
- **Energy Recharge.** A Burst that takes the place of another action, as in E/Q, counts as often as it plays.
- **gcsim export.** More rotations run in gcsim as written.

## [v2.5.2](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.5.2) (2026-12-31)

### Fixed

- **Teams page.** Group by on-field DPS puts a team under the member who plays longest. A support who only waited on the field for a cooldown no longer counts as the on-field DPS.

## [v2.5.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.5.1) (2026-12-31)

### Fixed

- **Rotation search.** When your browser runs out of memory, a search goes on with less of it instead of stopping, and the next ones start that way.

## [v2.5.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.5.0) (2026-12-31)

_Your AI agent can calculate with Stellar Optimizer._

### New

- **MCP.** Add Stellar Optimizer to ChatGPT, Claude or another AI agent, and ask it for a team's DPS, the best weapons and artifacts, or a better rotation. See MCP in the menu.

## [v2.4.2](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.4.2) (2026-12-31)

### Fixed

- **Team links.** A shared team opens with its result, on the builds its sharer was looking at.
- **Team links.** Importing from Enka.Network while a shared team is open adds to your own characters.
- **Energy Recharge.** A Favonius weapon on a theorycraft build counts for the whole team.

## [v2.4.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.4.0) (2026-12-31)

### New

- **Share link.** Every team has a short link to share. Whoever opens it can look at the team, change it and run everything on it without importing it, and share their version as a new link. "Add to my teams" keeps it.

### Fixed

- **Export team.** An artifact slot that is empty stays empty in the exported team.
- **Rotation search.** KQM builds that miss the Energy Recharge a rotation needs by less than one roll count as enough.

## [v2.3.2](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.3.2) (2026-12-30)

### Fixed

- **Saving.** When Safari loses the connection to its database, your changes go on being saved without reloading the page.

## [v2.3.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.3.1) (2026-12-30)

### Fixed

- **Artifacts.** What you enter for an artifact stays when something else changes meanwhile, for example in another tab.

## [v2.3.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.3.0) (2026-12-30)

### New

- **Google Drive sync.** The last results of your teams' Team optimize and KQM runs are on all your devices too.

### Improved

- **Results.** Saved results take far less space and memory.

### Fixed

- **Results.** What a run finds is always kept, also where another tab or device saves something meanwhile.

## [v2.2.3](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.2.3) (2026-12-30)

### Improved

- **Many teams.** The app takes a good deal less memory where teams have names or notes in letters such as Korean, Japanese, Chinese or Russian.

## [v2.2.2](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.2.2) (2026-12-30)

### Fixed

- **KQM Theorycrafting.** A build with four pieces of a 4★ set shows its 5★ off-piece as a plain artifact, no longer as a fifth piece of that set.
- **KQM Theorycrafting.** A saved build with two pieces of a 4★ set counts them as 4★ artifacts, like the build it was saved from.

## [v2.2.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.2.1) (2026-12-30)

### Improved

- **Google Drive sync.** What you change on one device shows up on your other open devices within seconds.
- **Google Drive sync.** Where a device and your Google Drive have several different databases, one window asks about all of them at once.

### Fixed

- **Google Drive sync.** Rotations always come along with their teams, also where the team is open on another device.
- **Google Drive sync.** Databases with very many teams sync too.

## [v2.2.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.2.0) (2026-12-30)

_See what a rotation deals while you write it._

### New

- **DPS while you write.** Write rotation shows the team's DPS for the rotation as it is written, and how it compares with the saved one: in all, for each character and in length. On the KQM tab it counts the KQM builds shown.
- **Wait a moment, then skip.** "Q?1" waits up to 1 second for a Burst and leaves it out if it is still not ready, and "E?30f" does the same for a Skill with 30 frames. It works with fallbacks and groups too: "Q?1/N3", "[Q N1]?1". "Q?" and "E?" skip at once, as before.
- **Cut a Charged Attack short.** Where a held Charged Attack spends Beacons, "CA[beacons=2] D" dashes out after two of them and keeps the rest.

## [v2.1.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.1.0) (2026-12-30)

_Your databases on all your devices, kept the same through your own Google Drive._

### New

- **Google Drive sync.** Connect your Google Drive in Settings, and what you change on one device shows up on your others: characters, weapons, artifacts, teams and builds, in all your databases. Changes made on two devices at the same time are put together.
- **Your choice, and a way back.** Where a device already has other data, you are asked which to keep, or keep both. What gives way stays in your Drive for 30 days, beside a version for each day of the last two weeks, and you can go back to any of them. The site only sees its own hidden folder there, none of your files.
- **Up to ten databases.** Settings has room for ten instead of four.

### Improved

- **Settings.** The page answers faster with large databases.

## [v2.0.40](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.0.40) (2026-12-30)

### Improved

- **Many teams.** With many teams saved, the app opens faster and takes less memory.

## [v2.0.39](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.0.39) (2026-12-30)

### Improved

- **Search rotations.** Your settings are remembered: game mode, Energy at the start, rotations counted, player skill, longest rotation and time limit start at what you chose last, for every team and after a reload. A team where you chose something yourself keeps that.

### Fixed

- **Search rotations.** On the KQM tab, a finished search no longer says that the tab's settings changed when they did not.

## [v2.0.38](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.0.38) (2026-12-30)

### Fixed

- **Artifact editor.** Giving an artifact another set keeps its slot, stats, lock and wearer.

## [v2.0.36](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.0.36) (2026-12-30)

### Fixed

- **Rotation search.** It now also tries the special Charged Attacks of supports, such as the Traveler's, and lists the rotations that gain from them.
- **Rotation search.** On a computer that runs out of memory, a search goes on with less at once instead of leaving out a rotation.

## [v2.0.35](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.0.35) (2026-12-30)

### Fixed

- **Stats and damage.** A character's page no longer lists hits and healing of constellations and passives the character does not have, nor rows without a proper name.
- **Tabs left open.** A tab that stayed open for long no longer loads anew by itself when you open something in it for the first time.

## [v2.0.34](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.0.34) (2026-12-30)

### Fixed

- **Old tabs.** A tab your browser brings back after some days opens the site again instead of staying on the loading screen.
- **Slow computers.** The site no longer says that your data could not be opened while it is still opening them.

## [v2.0.33](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.0.33) (2026-12-30)

### Fixed

- **Search rotations.** All rotations listed get their setup where one helps, also when many of them need one. A search may take up to 4 seconds longer to finish for that; Stop still ends it at once.

## [v2.0.32](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.0.32) (2026-12-30)

### Fixed

- **Search rotations.** More of the rotations found now get a setup for their first round, also where your main DPS needs their own Skill and then the supports’ turns before the first attacks. On slower devices, more of the rotations listed are looked at for one.

## [v2.0.31](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.0.31) (2026-12-30)

### Fixed

- **Search rotations.** It finds rotations again for teams whose normal rotation takes a little longer than “Longest rotation”, because a Skill or Burst isn’t ready sooner. Before, such a search ended with nothing found: at 25 s with a 25 s cooldown in the team, and at 20 s for many teams.

## [v2.0.30](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.0.30) (2026-12-30)

### Fixed

- **Tabs left open.** Searches and Team optimize start normally in a tab that stayed open while several updates came out.

## [v2.0.29](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.0.29) (2026-12-30)

### Fixed

- **Rotations in any language.** Character names in a rotation are now understood in every language, whatever language the site is in. Before, some members could be skipped after you changed the language or opened a team shared by someone who plays in another one, and the DPS was far too low.

## [v2.0.28](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.0.28) (2026-12-30)

### Fixed

- **Search rotations.** On slower devices too, all rotations listed are now looked at for a first rotation or a setup, not only the best ones. The same rotation is no longer listed twice.
- **Loading.** A slow or blocked picture on the loading screen no longer makes the site load twice.

## [v2.0.27](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.0.27) (2026-12-30)

### Fixed

- **Enlightened constellations.** A Skill that a constellation makes free for a moment no longer waits for its cooldown when you use it three times in a row, so rotations built around it get shorter. A team saved before shows it once you use Replace rotation in Write rotation.

## [v2.0.26](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.0.26) (2026-12-30)

### Fixed

- **Search rotations.** A rotation that goes on from its own end (a Skill used last, or the supports' turns after the main DPS) now comes with a first rotation or a setup, so its first round is no longer much weaker than the ones after it.

## [v2.0.25](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.0.25) (2026-12-30)

### Fixed

- **Runs on slow connections.** Team optimize, KQM and rotation searches start much sooner after an update, as there is far less to download.

## [v2.0.24](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.0.24) (2026-12-30)

### Improved

- **3★ weapons in Team optimize.** 3★ weapons at level 70 and up are now tried without ticking them first, so a support can get one when it does more for the team. If you picked weapons by hand before, look through the list once: untick those you don't want, or choose "All 4–5★".

## [v2.0.23](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.0.23) (2026-12-30)

### Fixed

- **Artifact screenshots.** Reading them no longer hangs when the connection drops for a moment: it goes on by itself, and tells you when it can't.
- **Runs on phones.** A run you start just before the screen turns off goes on in the background once you are back, so the page stays quick.

## [v2.0.22](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.0.22) (2026-12-30)

### Fixed

- **Search rotations.** A search no longer offers one rotation played twice as a longer, stronger one. How long a rotation may be is up to you: "Longest rotation" starts at 25 s.

## [v2.0.21](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.0.21) (2026-12-29)

### Improved

- **Top builds.** Ranking your team's weapons and artifact sets takes about a tenth less time again, with the same builds found, and saving a large result needs much less memory.
- **gcsim export.** Whoever wears Archaic Petra now picks up Crystallize shards in the exported config too, so the set works in gcsim as it does here.

### Fixed

- **Opening your data.** The site opens again when the browser cannot read one large saved entry for a moment, instead of saying that your data could not be opened.
- **Team variants.** Deleting a team now also ends the search for its rotation.
- **Constellation rotations.** Each row now fits the screen on phones.

## [v2.0.20](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.0.20) (2026-12-29)

### Fixed

- **Weak connections.** When the connection drops while a page opens, the site now waits up to half a minute for it to come back, instead of staying empty. A run whose parts do not arrive goes on by itself more often.
- **Memory.** Searching rotations takes less memory while a KQM run goes on beside it, and for a week after the tab has closed during a run, so the browser is less likely to close it.
- **Full disk.** The site now tells you when your device is out of space and your changes are not being saved.

## [v2.0.19](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.0.19) (2026-12-29)

### Improved

- **7.4 beta 3.** The Enlightened characters and both new bosses of the next Stygian Onslaught season now follow the timings and values of the beta's game files. A team saved before shows it once you use Replace rotation in Write rotation.

## [v2.0.18](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.0.18) (2026-12-29)

### Fixed

- **Search on phones.** Lists with a search now open with the whole list in view, and the keyboard comes up once you tap the search.
- **KQM Theorycrafting.** Dragging with the mouse inside a member's lock menu no longer moves the member in the team.

## [v2.0.17](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.0.17) (2026-12-29)

### Fixed

- **Energy Recharge.** What a team needs now counts the Energy that an artifact set takes from its wearer, and KQM Theorycrafting ranks such sets by the Energy Recharge they ask for.
- **Rotation damage.** Some hits that follow a Charged Attack, and some buffs that build up with each hit, now come at the moment they do in the game. A team saved before shows it once you use Replace rotation in Write rotation.

## [v2.0.16](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.0.16) (2026-12-29)

### Improved

- **Top builds.** Ranking your team's weapons and artifact sets after Team optimize takes about a third less time, and half as long for some teams, with the same best teams found.

## [v2.0.14](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.0.14) (2026-12-29)

### Fixed

- **Weak connections.** The page no longer reloads by itself when something it was loading in the background does not arrive, and texts that did not arrive are loaded again instead of staying as codes.
- **Team optimize results.** A saved result whose artifacts have changed since no longer counts two artifacts in the same slot: the one that is gone is shown as missing.

## [v2.0.13](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.0.13) (2026-12-29)

### Improved

- **Search rotations.** Finds better rotations, and starting it again gives a similar result more often. It now tries many more combos for the main DPS, and goes on with rotations where the main DPS comes in once, twice or more often side by side.

## [v2.0.12](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.0.12) (2026-12-29)

### Fixed

- **Blocked browser data.** The site now opens in browsers that block saved data, and tells you that nothing will be kept, instead of stopping at "Your data could not be opened".
- **Slow starts.** When the browser takes long to open your data, the site now goes on by itself once they are there, without a reload.
- **iPhones and iPads in Lockdown Mode.** Uploading a database file works again.

## [v2.0.11](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.0.11) (2026-12-29)

### Improved

- **Export team on the KQM tab.** The team file and the gcsim config can now carry the KQM builds you see there, and the gcsim window lets you choose between Team optimize and KQM.

### Fixed

- **Archaic Petra.** Picking up a Crystallize shard now takes a dash, which the timeline shows and the rotation's length counts. It cost nothing before, so the set looked better than it is. Write PU in a rotation to say yourself where a shard is picked up.
- The help for PU in the rotation writer is right in every language.

## [v2.0.10](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.0.10) (2026-12-29)

### Improved

- **Search rotations.** Finds better rotations for teams that need a lot of Energy Recharge: it now knows what that costs with the artifacts you own.

## [v2.0.9](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.0.9) (2026-12-29)

### Improved

- **Top builds.** The ranking after Team optimize now misses hardly any of the best alternatives: it tries far more combinations of weapons and artifact sets across the team, and gives every member its best artifacts in each of them. For some teams, ranking takes a little longer.

### Fixed

- Top builds no longer lists the same weapons and sets twice.

## [v2.0.8](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.0.8) (2026-12-29)

### Fixed

- **Team builds picture.** Every character's face is now in view, instead of being cut off at the edge for some.

## [v2.0.7](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.0.7) (2026-12-29)

### Improved

- **Improve.** Exact results come up to three times sooner and take far less memory, so long lists no longer slow down or close the tab.

### Fixed

- **Lost connections.** Pages and searches that were cut off while loading now recover by themselves in Safari and on iPhones and iPads too, without a reload.
- **Memory.** Searches leave more room for a large page and take less memory on iPhones and iPads, so the browser is less likely to close the tab.
- KQM builds no longer stop halfway in older versions of Safari.
- Improve no longer fails for some targets that depend on enemy RES.
- The artifact editor stays on screen when you pick a set.

## [v2.0.6](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.0.6) (2026-12-29)

### Fixed

- **Search rotations.** Your main DPS is now played at its constellation, with the extra Skills and Bursts it makes room for.

## [v2.0.5](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.0.5) (2026-12-29)

### Improved

- **Team optimize.** When your current builds show more damage than the result, it now says which minimum they miss, such as the Energy Recharge a member needs, right beside their DPS.

## [v2.0.4](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.0.4) (2026-12-28)

### Fixed

- **Memory.** Rotation searches take about half as much memory in Safari, and less in every browser, so the browser is much less likely to close the tab during a long one.
- **Lost connections.** A page or search that didn't load because the connection dropped is tried again by itself, and slow connections get more time.
- Changing the slot of an equipped artifact now moves it to that slot, and takes off what was worn there.

## [v2.0.3](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.0.3) (2026-12-28)

### Fixed

- **Top builds.** Team optimize no longer misses close alternatives where one member takes a weapon or artifact set from another, and shows more accurate damage for builds that change several members.

## [v2.0.2](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.0.2) (2026-12-28)

### Improved

- **Rotation length.** With the first rotations of a fight counted, the length and field times shown are now those of the rotation you repeat, in share pictures too. The shorter first rotation no longer pulls them down: its length is shown beside it. DPS stays the same.

## [v2.0.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v2.0.0) (2026-12-28)

_The biggest update yet: the best rotations found for you, stronger teams in less time, every page rebuilt, and the whole site in 14 languages._

### New

- **Rotations found for you.** Pick your main DPS, and Search rotations finds the best rotations for your team from nothing, with builds for the best few. You no longer have to write one yourself.
- **Stronger teams, found faster.** Team optimize now chooses everyone's weapons, artifact sets and artifacts together, so each one goes to whoever the team gains most with. It is also several times faster.
- **Every page rebuilt.** Home, teams, characters, weapons and artifacts have a new design for desktop, tablets and phones. Change gear, levels and the enemy right beside the damage, and undo what you equip, save or delete.
- **7.4 beta 3 is in.** New values and rules for Pingmo, Qingping, Xiao, Zhongli, Chongyun, Ganyu, Keqing, Hu Tao and Shenhe, the names of both new polearms, and the latest descriptions in every language.
- **The whole site in 14 languages.** Rotations, Energy, share pictures and every setting are translated, with the game's own terms. Pick yours in Settings.
- **Share pictures worth posting.** Pick a layout and one of 14 color themes for your team or its variants, and which weapon or artifact set counts as 100%. All of them are redrawn to read well on Discord, Reddit and X.
- **Burst scenarios.** See how often each character should use their Burst: every rotation, every 2nd, every 3rd or never. Each way gets its own builds and the Energy Recharge it needs.
- **Team variants.** Compare constellations, signature weapons and teammates in KQM Theorycrafting: every variant finds its own rotation and builds, and one picture shows them side by side.
- **Rotations at your own pace.** Player skill shows how long your rotation takes at Pro, Normal and Casual, with presses as late as people really make them. Search rotations finds rotations for each.
- **How good your artifacts are.** Everyone's artifacts are rated from Casual to Top by what they do for the team's damage, and the Improve tab picks the ones to level next for your whole team.
- **Your teams, your order.** Sort teams by DPS or cost, group them, drag teams and members into place, and pick characters from one screen by name, element, weapon or nation.
- **Teams travel complete.** A shared or exported team brings its members' levels, constellations, talents and artifacts. Export to gcsim includes the rotation and runs as it is.
- **The next Stygian Onslaught season.** Battle of Surging Thunder has its three bosses as the enemy, with their HP and RES, and their mechanics counted in the time to defeat them.
- **A new rule for Grand Accord** in 7.4 beta 3: it needs at least two Enlightened characters, with Radiant Yang and Profound Yin among them, so some teams' DPS changes. In a team with an older rotation, press Replace rotation once.

### Improved

- **KQM Theorycrafting** is about three times faster and finds better builds for some teams. One search tries every weapon and artifact set you allow and ranks them all.
- **Rotations play closer to the game** for almost every character: when hits land, what an action can be cancelled into, how long buffs last and when Stamina runs out. You can also set how long Energy particles take to arrive.
- **One DPS everywhere.** The Team page, the character pages and Team optimize show the same number, and it follows as soon as you change gear.
- **Team buffs side by side.** The Team tab shows every member's gear and buffs with a switch for each, and buffs you set by hand count on all of a character's own pages.
- **Clear answers when nothing is found.** The message says exactly which artifacts, requirement or setting is the cause, and where it is a setting, a button changes it and searches again.
- **A faster site.** Pages and lists open, scroll and sort more smoothly, results answer at once, and after an update only what changed is downloaded.
- **Safer data.** Uploading a file can keep what your characters have equipped, changes made right before closing the tab are saved, and a damaged entry no longer affects the rest.
- **Visits and errors are counted,** without cookies or an ID for you, so problems are fixed sooner. You can turn this off in Settings.

### Fixed

- **More than 70 fixes** to damage, buffs, Energy, imports and phones. The notes from v1.105.0 on list each of them.

## [v1.133.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.133.0) (2026-12-28)

### Improved

- 7.4 beta 3: the Enlightened characters and the new polearms have the new beta's values and rules, with the latest descriptions in every language.
- Imported teams and uploaded files are read more strictly: what doesn't belong in them is left out.
- The screenshot scanner says which pictures it couldn't read.

### Fixed

- Builds that exactly reach a minimum, such as Energy Recharge, are no longer left out.
- Uploading a file or importing a team no longer mixes up items, teams or builds saved in another database.
- What you change right before closing the tab is saved, and one damaged entry no longer affects the rest.
- Another tab's changes no longer reload the page while a search is running.
- Copying, downloading or switching a database says so when it fails.
- Cooldowns and durations on the Talents pages are no longer rounded to whole seconds.

## [v1.132.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.132.0) (2026-12-28)

### New

- The whole site is now translated into all 14 languages, with the game's own terms: Team optimize, KQM Theorycrafting, rotations, Energy, share pictures and Settings. Pick yours in Settings; if a text reads wrong, tell us with the Feedback button.

### Improved

- Attack names, simulator messages and exported hit reports are in your language too.
- On phones, long buttons and constellation rotations are no longer cut off.

### Fixed

- Browsers set to Chinese now get the Chinese texts.
- Turkish has the names and descriptions of Stygian Onslaught bosses.

## [v1.131.5](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.131.5) (2026-12-28)

### Fixed

- Deleting a team from its own page no longer ends in an error: you're back at your teams, with Undo.
- Copying the text report of every hit says when it's copied, and saves a file when the browser doesn't allow it.

## [v1.131.4](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.131.4) (2026-12-28)

### Fixed

- Team optimize: a run started right after the rotation changed always keeps to the automatic Energy Recharge minimums.

## [v1.131.2](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.131.2) (2026-12-28)

### Improved

- Using a rotation from Search rotations or Burst scenarios no longer freezes the page, even while the search is still running.

### Fixed

- Auto-rank after optimize also ranks the equipment when you use a rotation with its builds from Search rotations or Burst scenarios.

## [v1.131.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.131.0) (2026-12-28)

### New

- Visits and errors are now counted to help fix problems, without cookies or an ID for you. You can turn this off in Settings.

## [v1.130.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.130.0) (2026-12-28)

### New

- The next Stygian Onslaught season, Battle of Surging Thunder: its three bosses as the enemy, with their HP and RES, and their mechanics counted in the time to defeat them.

### Improved

- Stygian Onslaught bosses with modelled mechanics show the RES of all their phases at once. DPS and builds are always for the boss's main phase, and a team set to another one moves to it by itself.

## [v1.129.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.129.0) (2026-12-28)

### Improved

- Search rotations is easier to find: it's next to Write rotation, and first in the rotation window.
- The rotation window is simpler. Burst scenarios is on the rotation's line in the tab, and Export to gcsim is under Export team.
- The built-in rotation templates are gone: Search rotations finds rotations for your own team instead.

### Fixed

- Team variants: rotations you change by hand in Combinations are marked as edited.
- On phones, the buttons in the rotation window are no longer cut off.

## [v1.128.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.128.0) (2026-12-28)

### New

- The Improve tab can pick the artifacts to level for your whole team: one button switches it to Team DPS, which counts every hit of the rotation. A character's menu in Team optimize opens it too.

### Improved

- The progress line of Team optimize and KQM Theorycrafting keeps moving during long runs instead of standing still for seconds.

### Fixed

- The ER calculator's How it works opens in front of the calculator, and closing it leaves the calculator open.

## [v1.127.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.127.0) (2026-12-28)

### Improved

- Team optimize finds better teams. It now chooses everyone's weapons, artifact sets and artifacts together, so a weapon or artifact that several characters want goes to whoever the team gains most with.
- Team optimize finds a team that meets every minimum in more cases where it said there was none.
- Team optimize is faster: a typical run that also chooses weapons takes about 40% less time.

### Fixed

- How good a character's artifacts are always counts for the team's damage now, not for the character's own optimization target. The rating was missing for some characters.

## [v1.126.2](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.126.2) (2026-12-27)

### Fixed

- Team optimize: runs that had become slower in the last update are fast again, and the longest ones take about a third less time.

## [v1.126.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.126.0) (2026-12-27)

### Improved

- Team optimize is much faster, most of all when it chooses weapons too. It finds the same builds as before.

## [v1.125.4](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.125.4) (2026-12-27)

### Fixed

- Search rotations works for a main DPS whose Skill attacks by itself while they stay on the field: they are found as the main DPS, their turn is a stay in the Skill instead of attack combos, and Tweak yours is there for the rotation you wrote.

## [v1.125.2](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.125.2) (2026-12-27)

### Improved

- Share pictures name Stygian Onslaught in a small note, like the other settings.
- Share pictures leave out the player skill, and the swap back to the first character at the end of a rotation.

## [v1.125.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.125.1) (2026-12-27)

### Fixed

- Team variants stay up to date when the original team gets its first rotation.
- Stop in a team variant's rotation search keeps the best rotation found so far, in its last step too.

## [v1.125.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.125.0) (2026-12-27)

### Improved

- Buffs you set by hand, under Team buffs or with the Team tab’s switches, count on all of a character’s own pages: Overview, Talents, Optimize and Improve. Team DPS, Team optimize and KQM still time every buff from your rotation.
- A character’s Overview and Talents say which buffs their numbers have, and Change buffs beside it sets them.
- A buff that only part of a character’s hits have says for how many of them it is on or off. One with a number that changes from hit to hit, as many stacks do, counts by its average.
- A Polestar Field is one for the whole team: set any part of it by hand and every character counts as inside it. The Team tab shows for each of them whether they are.
- Improve has Team buffs among its options.

### Fixed

- Team buffs left out some characters’ own buffs, as for being inside a Polestar Field.
- The rotation’s notes say by how much a character came too late for a summon that ran out.

## [v1.124.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.124.0) (2026-12-27)

### New

- Burst scenarios is rebuilt. It shows how often each character should use their Burst: every rotation, every 2nd, every 3rd or never, and the combinations of these that may be better still. Every way gets its own builds with the Energy Recharge it needs. Use one with its builds and the tab shows the same DPS.
- Burst scenarios also shows in which rotations each Burst is used, and what changes in everyone's builds and in the rotation. Pick what is played in a Burst's place, or compare another rotation of your own.

### Improved

- Burst scenarios no longer needs a run first, can be stopped and continued, keeps its results when you close it, and fits phones.
- A rotation changed by Burst scenarios keeps its notes, line breaks and the frames you set by hand.

### Fixed

- When no build has enough Energy Recharge, the message says the most a build of yours can have. It could say what was equipped before.

## [v1.123.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.123.0) (2026-12-27)

### New

- Player skill shows how long your rotation takes at Pro, Normal and Casual, so you can pick the time closest to your own. It also says which actions no longer fit at a level because a stance or Burst ends first.

### Improved

- Normal and Casual are closer to how people really press. Attacks mostly stay on time, because the game keeps a press that comes a little early. Skills, Bursts, dashes and swaps come a few frames late, cancels and the first press after a swap later, and going back and forth between two buttons the latest. What then comes too late is skipped. Results at these two levels change; Pro plays as before.
- Search rotations at Normal or Casual finds rotations you can play at that pace.

## [v1.122.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.122.0) (2026-12-27)

### New

- Frame data in the rotation writer has a Particles setting: how long Energy particles take to reach the character on the field, for everyone or for one member. The Energy Recharge each member needs, KQM Theorycrafting, Team optimize and the rotation search all follow it. It stays at 100 frames until you change it.

## [v1.121.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.121.1) (2026-12-27)

### Fixed

- Stellar-Conduct and Stellar Swirl damage that was missing on some characters' own pages (Talents, Optimize) is shown again and can be picked as a target.

## [v1.121.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.121.0) (2026-12-27)

### New

- Team variants in KQM Theorycrafting find their rotations for you: a new variant gets its best rotation, first rotation and builds with nothing to write. Search again for one variant, several or all of them; Undo puts the old rotations back.

### Improved

- Team variants has a clearer panel: what each variant changes, its place, its DPS beside the best one's and its rotation, with search, filters and sorting.
- Combinations: pick members, constellations and signature weapons in one window, and see the teams they make before you create them.
- Share picture of team variants: pick which teams are on it and in what order.

### Fixed

- A variant run from the list no longer turns out of date when you open its page.

## [v1.120.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.120.0) (2026-12-27)

### New

- Share pictures: pick the layout and the colors separately. A team's picture has seven layouts and the one comparing team variants has five, each in any of 14 color themes. All of them are redrawn to read well when you post them on Discord, Reddit or X.
- Weapon and artifact set pictures: pick which weapon or set counts as 100%; the others are measured against it.
- Team and team variants pictures: leave out the team's name if you like, and edit the notes before you copy or download the picture.

### Improved

- Share pictures say Stygian Onslaught when that is the team's game mode.
- Share pictures and result sheets also show a team's first rotation when it differs from the rest.

## [v1.119.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.119.1) (2026-12-26)

### Fixed

- Search rotations no longer lists rotations that need more Energy Recharge than your builds can have, also when some members keep a build of their own. If your own rotation needs more than its builds have, the search says who is short and by how much.

## [v1.119.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.119.0) (2026-12-26)

### Improved

- When Team optimize, KQM or the rotation search can't find a result, the message now says exactly why: which artifact slots are short and for whom, how many artifacts your settings leave out and for what reason, or which requirement or set rule can't be met. Where a setting is the cause, a button changes it and searches again.
- Failed comparisons, investment charts and share pictures say what went wrong and what to do about it.

### Fixed

- The rotation search no longer says that no builds meet your requirements when there are too few free artifacts for the team.
- Top builds no longer lists the same team twice when two members trade identical weapons.

## [v1.118.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.118.1) (2026-12-26)

### Fixed

- The Team tab no longer crashes when a member uses a theorycraft build without an artifact set.

## [v1.118.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.118.0) (2026-12-26)

### New

- A team's Team tab has its older layout back: every member's loadout, build, gear and team buffs side by side, with switches for each buff. The switches count on a character's own Optimize tab; Team optimize times buffs by the rotation and is the better way to optimize a team.
- KQM Theorycrafting: see what better or worse artifacts would add to the team's damage, for each member.
- Teams page: fold groups of teams, sort by KQM DPS and rename a team in place.

### Improved

- Picking a team's characters starts with the newest ones.
- Each member's received team buffs say who gives them and which ones its hits don't use.

### Fixed

- A buff that a rotation never triggers no longer counts because its switch was left on, for example one that needs a plunge or a Charged Attack the rotation doesn't have. Some teams' DPS goes down with this.
- A team's DPS no longer shows a wrong figure for a moment after its rotation changes.

## [v1.117.5](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.117.5) (2026-12-26)

### Fixed

- The rotation search no longer suggests some plunges that can't be done in the game.

## [v1.117.3](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.117.3) (2026-12-26)

### Fixed

- When your browser translates the page (Yandex Browser, for example), it no longer crashes, and its numbers keep updating.

## [v1.117.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.117.0) (2026-12-25)

### New

- Search rotations works from nothing: pick your main DPS and it finds the best rotations for the team, with builds for the best few. You no longer have to write a rotation or run an optimizer first.

### Improved

- The rotation search finds better rotations sooner: about 10 seconds now do what used to take 20.
- The rotations it suggests still work when a swap comes a little early or late, and take into account how much Energy Recharge your builds can reach.

### Fixed

- Team optimize: the DPS shown for a found rotation now counts Bursts used only when ready as often as they really come up, and HP changes during the rotation.

## [v1.116.15](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.116.15) (2026-12-25)

### Improved

- The home page opens faster, and switching between Characters, Weapons, Artifacts and Teams is much quicker.
- After an update the site opens faster: only what changed is downloaded again.

## [v1.116.14](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.116.14) (2026-12-25)

### New

- Teams page: sort by Current builds’ DPS, the DPS each team does with the gear it has now. Each team shows it beside its name while sorted by it.

## [v1.116.13](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.116.13) (2026-12-25)

### Improved

- KQM Theorycrafting is faster for teams with a Sacrificial weapon and for teams whose buffs build up over the rotation, and finds better builds for some teams.

## [v1.116.10](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.116.10) (2026-12-25)

### Fixed

- Investment comparison: when your team already misses an Energy Recharge or stat requirement, upgrades are no longer ranked last because of it. An option that lowers your damage could come out on top.
- Investment comparison now says when the starting team already misses a requirement and who misses it, and its bars show how big each gain is.

## [v1.116.9](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.116.9) (2026-12-25)

### Fixed

- Reading an artifact from a screenshot knows the Epochal Advent and Empyrean Sojourn sets. They were taken for another set, which also threw off the stars, level and main stat.
- Exported files write these two sets by their official names, so other tools can read them. Files with the older names still import.

## [v1.116.8](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.116.8) (2026-12-25)

### Improved

- Teams, Artifacts, Weapons and Characters scroll more smoothly, most of all Teams with one team per row. Cards no longer light up or open tooltips while they pass under the mouse.

## [v1.116.7](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.116.7) (2026-12-25)

### Fixed

- Long lists such as Teams, Artifacts and Weapons no longer jump back up while you scroll when animations are turned off in your system or browser.

## [v1.116.5](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.116.5) (2026-12-25)

### Fixed

- The rotation timeline under the results shows each hit's own damage in the first rotations too, before the counted ones. Hits with other buffs there showed the attack's average. Downloaded hit lists are fixed as well; Team DPS and results don't change.
- KQM Theorycrafting: the damage and DPS in the Write rotation window read too high once a result was shown, because weapon and set effects counted even while they were down. They now match the result, which was right.

## [v1.116.4](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.116.4) (2026-12-25)

### Fixed

- Artifact editor: changing the main stat no longer clears the artifact when its 4th substat isn't unlocked yet.
- Artifact editor: marking the 4th substat as unactivated works until the artifact reaches +4, not only at +0.
- Artifact editor: a substat's first roll can be set at every level, and its rolls always add up to its value.
- Buffs that are shared out among the team go by the number of members it has, so the DPS of some teams of two or three changes.
- An attack's list of buffs also shows a teammate's buff that a constellation extends to the whole team.

## [v1.116.3](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.116.3) (2026-12-25)

### Improved

- KQM Theorycrafting can take about half as long and need a third less memory for teams that count on a Sacrificial weapon to reset a skill in every rotation. The resets are also averaged more exactly, so the DPS of such teams can go down by up to 1%.

### Fixed

- Team buffs that don't stack in the game now count once when two members' weapons or artifact sets both give them, so some teams' DPS goes down.
- A claymore's timed buff no longer counts for the whole rotation, so its wielder's DPS goes down a little.
- KQM Theorycrafting: a member's stats window shows the level its builds are made with.

## [v1.116.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.116.0) (2026-12-25)

### New

- Drag a team's members into another order, on the Teams page, the Team page, Team optimize and KQM Theorycrafting. On a phone, use the dots beside a member's name; on the Teams page, swipe the member sideways. The team's results stay as they are.
- Excluded artifacts have a switch in Optimize gear, so a run can use them without emptying the list.
- Weapons can be edited right in Weapons to choose from, and hovering over one shows its details.
- Uploading a database can keep what your characters have equipped here, and the page remembers the options you chose. Click a number in the summary to see which characters, weapons or artifacts it counts.

## [v1.115.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.115.1) (2026-12-24)

### Improved

- Picking a weapon or an artifact set in the results of Team optimize and KQM Theorycrafting responds at once, also when you click through several quickly. The DPS follows a moment later, without holding up the page.
- In KQM Theorycrafting, choosing which weapons and artifact sets a member may use no longer lags.
- The bars in weapon and artifact set rankings start from zero, so their length shows how close the options really are.

## [v1.115.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.115.0) (2026-12-24)

### New

- The Team page and the character pages are rebuilt for desktop, tablets and phones: gear, damage and the settings that count come first, and the old settings that did nothing are gone.
- Buffs on these pages follow the team's rotation, so there are no switches to keep up any more. A team without one goes by its KQM rotation, which it can take over in one click, or by a standard one. To set buffs yourself, open Team buffs on a character's Optimize tab: it shows what each one adds to the target.
- The Team page shows each member's gear with every substat, its stats and its share of the team's DPS. Levels, builds, artifacts and the enemy can be changed right there.
- The home page, the Characters, Weapons, Artifacts and Teams lists and their editors have a new design that matches the team pages, with the details of gear on hover.
- Artifact benchmarks rate a character's artifacts from Casual to Top, for its optimization target or for the team's damage. The rating is also on the Team page, in the build list, in theorycraft and when you swap or equip artifacts.
- Team optimize lets you change members, their levels and their gear without leaving it, and the Teams list opens Team optimize or KQM Theorycrafting directly.
- A shared or exported team now brings its members' levels, constellations, talents and artifacts. You can switch an imported team to your own characters' levels, and back.
- Every change is saved at once, and equipping, saving, deleting and distributing rolls can be undone.

### Improved

- The Team page, the character pages and Team optimize now show the same DPS, and it follows as soon as you change a weapon, an artifact set or a constellation.
- Stats and damage on a character's pages are as most of its hits have them in the rotation, so some figures differ from before. An older team updates once, a moment after you open it.
- KQM Theorycrafting has one search now: it tries every weapon and artifact set you allow and ranks them all. Quick and Full are gone: a run takes a little longer than Quick did and finds what Full found.
- Pages and lists open, scroll, sort and search much faster, also with a large inventory and many teams, and no longer jump around while they load.
- Equipping a build shows only what changes and whose gear it takes, and Optimize's results save, theorycraft or equip a build in one click.
- The build list uses, renames and edits builds in place: click a piece to change it.
- Theorycraft keeps the weapon, main stats and substats beside the result, and a build can have levels of its own.
- On the Improve tab, the artifacts worth leveling are listed right beside what each stat is worth.
- The Artifact sets window shows whether each set effect counts for the character. It is worked out from the team, and you can still set one by hand.
- Team optimize and KQM Theorycrafting keep their results when members change places.
- In the weapon and artifact lists, the filters all work the same way: pressing Equipped or Unequipped shows only those, and characters can be picked right away.
- The Settings, Archive, Tools, Scanners and Documentation pages match the rest of the site. The Archive can filter characters by element and shows a weapon's passive at each refinement.
- Large numbers read as in the game, with their thousands apart.

### Fixed

- Closing the character picker no longer creates a team or changes one: only Done does.
- Lists that fold open, such as a character's saved builds, no longer fail the first time they are opened.
- Buff settings that a written rotation doesn't use no longer change the damage shown.
- Moving a member to another place no longer changes the damage of attacks entered by hand, or plays the rotation again.
- Artifact benchmarks no longer judge Good and Great too strictly, and count Energy Recharge only as far as it is needed.
- A member on a theorycraft or imported build without levels of its own is played at its character's constellation, not at C0, so the DPS of some teams changes.
- Opening a team no longer counts as editing it: the recently edited teams only change when you change a team.
- On the Tools page, the resin counter counts up by itself after a change, and the server's date is right in every time zone.
- On phones, the artifact editor shows substat values in full. In Safari, and on iPhones and iPads, the graphs on the Improve tab are complete.
- 7.4 beta: Grand Accord is one switch for the whole party. Left on for a single member, it no longer counts for every hit, so some teams' DPS goes down.

## [v1.114.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.114.1) (2026-12-24)

### Fixed

- KQM in Full took several times longer for some teams since v1.113.0. It is fast again.

## [v1.114.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.114.0) (2026-12-24)

### New

- The Teams page can sort by Team optimize DPS, by team cost (limited 5★ characters and weapons, with their constellations and refinements) or in your own order: drag a team to move it.
- The Teams page can group teams by on-field DPS and list one team per row.
- Once Team optimize has ranked a member's equipment, Artifact sets has a Pieces view: the next best builds with the same sets, each by the pieces it swaps.

### Improved

- Extra buffs stays closed when you open Team optimize or KQM while it is switched off.

### Fixed

- Bonuses to Stellar Swirl's base reaction multiplier now multiply it instead of adding to it, so the DPS of teams with one changes a little.

## [v1.113.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.113.1) (2026-12-24)

### Fixed

- Team optimize took several times longer since the last update. It is as fast as before again.

## [v1.113.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.113.0) (2026-12-24)

### Improved

- KQM runs are about three times faster, in Quick and in Full, and find better builds for some teams.
- KQM compares gear that changes the rotation itself (resetting a Skill, healing, raising attack speed) by the rotation as it plays with that gear.
- The resets of Sacrificial weapons are counted exactly, not from random tries, so the DPS of teams with one can change a little.

### Fixed

- KQM no longer ends with an error for some teams.
- With weapons, sets or Energy Recharge targets of your own, KQM could stop before it had found the best builds.

## [v1.112.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.112.0) (2026-12-23)

### Improved

- Rotations play closer to the game for almost every character: when hits land, what an action can be cancelled into, how long buffs and stances last, and how often attacks apply their element. The DPS of many teams changes a little, up or down.
- Attacks that go on after a swap keep the buffs they were cast with, for every character that works this way in the game.
- Dendro Cores burst only when an attack reaches them, heavy attacks shatter Frozen enemies, and where several weapon infusions meet, the one that wins in the game counts.
- An action marked "?" that is left out no longer takes any time, and a third dash in a row waits as it does in the game.
- Walking (WK) starts as soon as the game allows after each action, and a character's frame data shows when.
- gcsim import and export keep more of a rotation's details.

## [v1.111.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.111.0) (2026-12-23)

### Improved

- Team optimize now also looks at the whole team's artifacts together, not only one member at a time, and can find better teams when several members have to change at once.
- Team optimize has one search: it tries every weapon and artifact you allow and is nearly as fast as Quick was, so there is no Quick or Full to choose any more. KQM keeps its own choice.

## [v1.110.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.110.1) (2026-12-23)

### Fixed

- 7.4 beta 2: Pingmo's, Qingping's and the Enlightened kits' hits, buffs and cooldowns now work as they do in beta 2, so the DPS of their teams can go up or down.
- 7.4 beta 2: Skills and Bursts used during Grand Accord's 18 s cooldown no longer count towards the next one, so some rotations have it less often.
- 7.4 beta 2: Enlightened Hu Tao can take a short walk after N2, N3 or N4 and go straight into a Charged Attack, and the rotation writer no longer warns about it.
- Yanfei: the extra hit from her passive Blazing Eye now counts CRIT Rate that only her Charged Attacks get, such as from her C2 or Resolution of Sojourner.

## [v1.110.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.110.0) (2026-12-23)

### Improved

- The weapon, artifact set and constellation pictures in KQM's Share menu have a cleaner look without the yellow tint: the character's element colour marks the 100% option and what better ones add to it.
- Weapon and artifact set pictures show percentages to one decimal, so close options are easy to tell apart, and options short on Energy Recharge are grouped under one heading.

## [v1.109.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.109.0) (2026-12-22)

### New

- The rotation writer warns when a Charged Attack is missing the Normal Attack it needs, and can add it in one click.

### Improved

- Team optimize is several times faster, with weapon search and in browsers without WebGPU too, and Quick can find better teams than before.
- Rank equipment, after a Team optimize run, now takes only a few seconds.
- KQM runs finish sooner, with the same builds.
- Rotations count the party's Stamina: a Charged Attack or dash waits when there isn't enough left, and the rotation writer, the timeline and the KQM notes say when a wait is for Stamina.
- Rotation search no longer adds Charged Attacks without the Normal Attack they need.

## [v1.108.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.108.0) (2026-12-21)

### Improved

- KQM runs finish sooner (about 10% with Great or Top artifacts), and Team optimize searches do less repeated work, with the same builds.
- Adding or editing a weapon from Team optimize's weapon list is much snappier: the page behind it no longer redraws on every change.
- A weapon added from the weapon list is ticked straight away (1–3★ and low-level ones too), and the list scrolls to it and lights it up.
- Saving anything is lighter across the site: pages no longer redraw for changes that don't concern them.

### Fixed

- Quick search no longer comes up empty when only a few pieces meet the set or stat requirements together: it tries the whole inventory instead.
- Optimize keeps artifacts that matter for a requirement with an upper limit or a penalty, where a bigger stat isn't always better.
- KQM Custom keeps the main stats that leave room for the substat rolls you set.
- KQM compares where the five-star piece sits in builds with a four-star set, which can find more CRIT Rate.

## [v1.107.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.107.1) (2026-12-21)

### Improved

- 7.4 beta 2: the latest descriptions in every language for Pingmo, Qingping, Adeptal Melody and the Enlightened kits of Xiao, Zhongli, Chongyun, Ganyu, Keqing, Hu Tao, Yanfei, Yelan, Shenhe and Xianyun. Each Enlightenment passive now says whether the character counts as Radiant Yang or Profound Yin, and the Grand Accord tooltip gives its 8s window.
- 7.4 beta 2: Pingmo's and Qingping's talent values use the beta's final names, such as Capture DMG and Enigma Creation Interval.
- Share pictures of Pingmo, Qingping and Enlightened kits are marked "7.4 beta 2".

## [v1.107.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.107.0) (2026-12-21)

### New

- Picking characters is faster: Add character and team selection show every character on one screen, with search by name, element, weapon or nation (try "pyro bow"), and Enter adds the only match.
- Filter characters by nation, and sort them by release version, newest or oldest first.
- Picking a team keeps all four slots in view at the bottom: tap one to swap that teammate out.

### Improved

- The character picker remembers your filters and sort for next time, separately for Add character and for teams.
- Characters you already have are listed after the ones you can still add.

### Fixed

- A click beside the team picker no longer closes it and saves a half-picked team.

## [v1.106.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.106.0) (2026-12-21)

### New

- Export to gcsim now includes your rotation, written as gcsim actions, and an Export to gcsim button sits in the rotation writer next to Import from gcsim.
- The exported config runs in gcsim as it is: it includes the enemy, the swap time from your ping and standard energy drops.

### Improved

- Export to gcsim has a cleaner layout: builds and options on the left, the config on the right with line numbers, and one Copy button.
- Export to gcsim tells you when a character isn't in gcsim yet, or is only in kqmsim.

### Fixed

- Export to gcsim: HP at the start is now read by gcsim, and a sword or polearm Charged Attack from idle no longer stops the run in gcsim.
- Export to gcsim: a Traveler is named for your gender, as gcsim expects.

## [v1.105.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.105.0) (2026-12-21)

### New

- Search rotations has a new layout: its settings beside the results, and each better rotation on one line with what it changes, its DPS and gain. Open a line for the whole rotation.
- Use a better rotation as soon as it's found, even while the search is still running.
- Closing Search rotations keeps your last search: open it again to see it, with a note if your rotation or builds have changed since.

### Improved

- Searching rotations is smoother: no freeze when you press Search or while builds are checked.
- Better rotations say what they change in plain words, like "Adds N1 before E" or "Drops D".

### Fixed

- A click outside Search rotations no longer closes it by accident.
- KQM: rotations found by Search rotations are now compared with your KQM run's DPS.
- A search you stop no longer says your rotation is the best.

## [v1.104.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.104.0) (2026-12-20)

### New

- Compare investments can be limited per member: how far to pull constellations (for example up to C2) and refinements (for example up to R1), and which 5★ weapon to pull, the signature or any other 5★ of their weapon type, including a 5★ for a 4★ character. Its options are now in a dialog with one row per member.

## [v1.103.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.103.0) (2026-12-20)

### New

- The Teams page shows each team's DPS from its last Team optimize result and KQM run.
- View stats on a Team optimize result has an Unbuffed view: each member's stats without team buffs.
- What raises team damage shows a Level 90 row for members below level 90.
- Team optimize's weapon list can be searched by name, with All 4–5★ and All 3–5★ quick picks.
- Artifact set pickers can list sets by release (Newest first), and the Artifacts page can sort by set release.
- A character's Optimize tab says when your equipped build is already the best, or when your filters leave it out.
- The empty rotation screen and the empty rotation writer offer to copy the rotation from the other tab (Team optimize or KQM Theorycrafting).

### Improved

- Rotation searches and Team optimize runs are faster: they play about 10% more rotations in the same time.
- The notice about the changed Energy calculation default is gone.

### Fixed

- While you write a rotation in Team optimize, the members it will gear play at the Energy Recharge they need instead of their current builds, so the timeline no longer shows Energy waits the run won't have.
- Search rotations says it's trying first rotations when it builds them from your opener.

## [v1.102.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.102.0) (2026-12-20)

### New

- Search rotations shows the last rotations it tried as it plays them, each with how it compares with yours, and better rotations appear as soon as they're found instead of at the end of each round.

### Fixed

- Search rotations with First N rotations now also optimizes the first rotation: it tries whole first rotations from a short opener, shows your opener in the dialog, and says what it found for the first rotation even when yours is already the best.

## [v1.101.2](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.101.2) (2026-12-19)

### Improved

- What raises team damage: a talent at its highest shows its last step in its box (“9→10 2.31%”: what level 10 adds over 9) instead of a note under the table.

## [v1.101.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.101.1) (2026-12-19)

### Fixed

- What raises team damage: a talent already at its highest (level 10) now shows “max” with what its last level adds, so talents can still be compared, for example on a team imported at talents 10/10/10. Those talents used to be listed under “No gain for this team”.
- What raises team damage: a theorycraft build without its own character settings no longer shows “max” for every talent and level.

## [v1.101.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.101.0) (2026-12-19)

### New

- Stygian Onslaught's next season, Frostblade Clash, is in and shown as the current season. Its new boss, the Chimeric Shellspinner, is turtled up at 130% RES until its Rage fills (Cryo Stellar Glimmer hits fill it fastest), then at 80%, and after its spin is enraged for 30 s at 10% RES and −30% Cryo RES. Interrupting the spin with Stellar Radiance costs it 5% of its HP. The fight timeline shows its Rage, phases and spins.

### Improved

- Search rotations runs faster, several times faster on some teams (like ones with Mavuika or Citlali), with the same results.

## [v1.100.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.100.0) (2026-12-19)

### New

- KQM Theorycrafting can pick Black Tassel (R5) among its 3★ weapons: an HP% option for polearm supports like Zhongli and Chevreuse. Its bonus against Slimes stays off.

## [v1.99.3](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.99.3) (2026-12-19)

### Fixed

- Uploading a scan reads Epochal Advent and Empyrean Sojourn pieces as those sets. Before, they were filed as A Day Carved From Rising Winds: upload your scan again with "Delete weapons/artifacts not in import" on to replace them.
- An artifact from a set the site doesn't know yet is listed as invalid in the upload summary instead of being filed under another set.

## [v1.99.2](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.99.2) (2026-12-18)

### Fixed

- Long pop-up windows, like the Artifact sets list in Optimize gear, open at their top again instead of a little scrolled down with their title cut off.

## [v1.99.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.99.1) (2026-12-18)

### Fixed

- Anastasya's attacks now land when they do in the live game: her fifth Blessed Spear attack hits three times, its last hit later than before, and rotations wait for that hit before her dash; her fourth attack and Palestar Edict: Doom are corrected too. Her on-field rotations take a little longer (about 1 s on a typical one).
- Danica's Will to Protect on a swap-in hits and ends a little later, she can swap out a little sooner after her Burst, and Mitya's Burst after a tapped Skill starts a few frames later, all as in the live game.

## [v1.99.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.99.0) (2026-12-18)

### New

- Player skill: next to a rotation's Steady DPS setting, pick Pro, Normal or Casual to see the team played at a person's pace. Pro is every input on its earliest frame, as before. Normal and Casual press a few frames late, the most when weaving two buttons (like Danica's Normal Attacks and Will to Purge): a weaving rotation runs about 6% or 11% longer, one that presses the same button again and again only about 2–3%.

## [v1.98.2](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.98.2) (2026-12-18)

### Fixed

- Danica's Will to Purge now lands when it does in the live game: it starts a few frames after the Anchor hit that fills Will to Cleanse and hits 44 frames later, however many ATK SPD stacks she has. Her Burst's hits and her first Normal Attack after it are corrected too, so her on-field rotations take a little longer (about 0.8 s on a typical one).

## [v1.98.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.98.0) (2026-12-18)

### New

- Rotation writer: choose the order of Qingping's Subtle Foresight buffs on her Skill. E[foresight=crit,er] gives CRIT Rate, then Energy Recharge, then DMG; E[foresight=average] gives a third of a stack of each per White Stone.

### Improved

- Qingping's Subtle Foresight gives its buffs in turn by default (DMG, CRIT Rate, Energy Recharge), so her stacks are whole numbers as on a real Game Board.

## [v1.97.2](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.97.2) (2026-12-18)

### Improved

- Team optimize and the optimizer search faster on long rotations.

### Fixed

- Team optimize no longer stalls on teams with Qingping. Her Subtle Foresight now counts its average buffs (a third of a stack of each per White Stone) instead of playing the rotation 16 times with random draws.

## [v1.97.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.97.1) (2026-12-17)

### Fixed

- ER calculator: in a fight that starts with no Energy, a first Burst that would need more Energy Recharge than any build can reach now waits for its Energy, and the requirement comes from the Bursts after it, instead of asking for 1000% or more.

## [v1.97.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.97.0) (2026-12-17)

### New

- Rotation writer: Furina's high plunge (HP), low plunge (LP) and the collision hit on the way down ([collision]) are now played with Xianyun, as they are for Xiao, Hu Tao and Diluc. Her plunges also count as blunt hits now.

## [v1.96.2](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.96.2) (2026-12-17)

### Fixed

- Danica's frames are updated to match the live game: her Skill's Storm Anchor, her Normal Attacks with and without the Anchor, Will to Purge, her Burst and Will to Protect.

## [v1.96.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.96.1) (2026-12-17)

### Fixed

- KQM: Shimenawa's Reminiscence now takes the 15 Energy its 4-piece effect spends on each Skill from the ER its wearer needs.
- Team optimize stops right away, naming the member, when no build of the pieces they may use fits their allowed sets (say, a 4-piece set whose pieces are below the run's artifact level). It used to run for minutes and then say a slot couldn't be filled.
- Team optimize finishes much faster for teams whose rotation reads the team's stats (Hu Tao's among them): the last check after the rounds no longer replays every free piece, and the progress line says "checking free pieces" while it runs.

## [v1.96.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.96.0) (2026-12-17)

### New

- Rotation writer: CA[ground] shoots Ganyu's Frostflake Arrow at the ground next to the opponent, so only its bloom hits. In Melt teams the bloom then melts the Pyro aura the arrow would have taken. Her C1 Energy and Cryo RES shred come with the bloom.

### Fixed

- Ganyu's CA[weakspot] now counts as a weak-point hit, so Prototype Crescent's passive triggers.
- 7.4 beta: Enlightened Ganyu's Ice Lotus bloom refreshes her C1 Cryo RES shred like her other blooms.

## [v1.95.9](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.95.9) (2026-12-17)

### Improved

- Team optimize: runs finish much faster for teams whose rotation reads the team's stats (Vodyanitsa's teams among them), instead of sitting on "exchanges between members" for minutes after the last round.

### Fixed

- Ganyu's C4 adds to DMG Bonus again, as in the game, instead of counting as a separate damage multiplier.
- Finale of the Deep and Flowing Purity, tried as weapons for a member, now get their bonus from a healer's heals in teams where nobody loses HP.

## [v1.95.8](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.95.8) (2026-12-17)

### Improved

- Team optimize: a greyed-out Equip button now says why when you hover it.
- Team optimize: when Automatic ER can't be met, the message says how to set your own ER minimums instead (ER requirements: Manual in Optimize gear).

### Fixed

- Team optimize: equipping a result no longer marks it out of date after a reload, so the result and its Equip button keep working.

## [v1.95.7](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.95.7) (2026-12-17)

### Fixed

- Anastasya and Danica now show their in-game character cards, namecards and side icons instead of pre-release art.

## [v1.95.6](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.95.6) (2026-12-17)

### Fixed

- Timeline: a moment's details list every buff in effect then, including what a constellation or another passive adds to a buff, and the buffs the hit there takes on its own (marked "This hit").

## [v1.95.5](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.95.5) (2026-12-17)

### Improved

- Team investment comparison: the share picture uses the site's current colours instead of gold.

### Fixed

- Team investment comparison: a higher cost no longer shows a weaker team than the cost below it. Near the top of the chart, a cost could drop to a lower constellation (up to 12% less DPS) before climbing back.

## [v1.95.4](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.95.4) (2026-12-17)

### Improved

- Team optimize: hovering a changed artifact now shows where the piece it replaces goes: to a teammate, or unused in this team.
- Team optimize: a result says "Gear changed" when the artifacts or weapons it used were edited, removed or swapped since the run (equipping the result, or undoing that, doesn't count), and pieces from a saved build are labelled "Current build" instead of "Equipped".

### Fixed

- Team optimize no longer finishes with a member on a weaker artifact while a better one for them sits unused: every result now gets a last check against all of each member's artifacts.
- Diona's held Elemental Skill now hits at its in-game time.

## [v1.95.3](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.95.3) (2026-12-17)

### Fixed

- Searching characters for Aether or Lumine now finds the Traveler, whichever one you picked.

## [v1.95.2](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.95.2) (2026-12-17)

### Fixed

- KQM: picking a weapon at a refinement that is only shown for comparison (such as a Battle Pass weapon at R1 when builds use R5) no longer fails with "This weapon is not allowed by the run settings".

## [v1.95.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.95.1) (2026-12-17)

### Fixed

- Anastasya's frames are updated to match the live game: her Blessing of Honor dash, Blessed Spear N3, hold Skill hit, both Bursts, Palestar Edict: Doom's third strike and Triumph.

## [v1.95.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.95.0) (2026-12-16)

### New

- Team optimize: Frame data opens in its own window and lists every action of each character, including the versions a stance or Skill state plays, with its length, hit frames, cancels and hitlag. Edit any value or reset it, and filter to the actions in use or the ones you changed.
- Team optimize: This rotation shows every step with when it starts, its frames and why the rotation waits (a cooldown, Energy or a swap), linked to the timeline.
- Team optimize: hitlag on each hit and a projectile's travel can be edited, and every edited value is marked with its own reset.

## [v1.94.2](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.94.2) (2026-12-16)

### Fixed

- Team optimize: after you pick something in Equipment rankings, the other members' rows now time weapon and set effects that nobody in the result wears, so their estimates match what picking them gives instead of overstating timed party buffs.

## [v1.94.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.94.1) (2026-12-16)

### Fixed

- Energy Recharge: with a counted first rotation that leaves out a member's Burst, the ER calculator's rotation average no longer spreads that member's later Bursts over the extra rotation, so it no longer understates the Energy each Burst needs.

## [v1.94.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.94.0) (2026-12-16)

### New

- Version 7.3 is live, so stellaroptimizer.com now has Danica, the Tsaritsa, Torrents of Spring, Silverdawn, and the Epochal Advent and Empyrean Sojourn artifact sets, with their optimizer pages.

## [v1.93.5](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.93.5) (2026-12-15)

### Fixed

- Team optimize: the search now scores each build with its own stat-based effects (HP drains and heals, Bond of Life, CRIT and HP readings), the same way the shown result is calculated, so the search and the result agree.
- Team optimize: when a run stops on minimums or set rules, it now also names kept teammates who are below their own minimums.
- Optimize gear: each member shows which limits come from their Optimize tab (sets, main stats, Min ER, constraints), with a Clear button. The set and set-effect tags are clearer buttons, and the weapon count says how many other weapons each member can try.
- Team optimize results: one Rank equipment action per result. While weapons are still being ranked, the list says so instead of asking you to tick more weapons.
- Energy Recharge: the weapon card and the ER calculator say whether a figure comes from the timed rotation or the rotation average, and a Traveler who catches Favonius particles is shown by name.
- Enemy: when the time to defeat includes an opening rotation (empty starting Energy), the label and breakdown say so.
- Hit download: buffs from a teammate's weapon or artifact set (such as Elegy for the End) now appear under From teammates, and your own weapon no longer does.
- Rotation: actions the rotation skips are now listed in words in the team's rotation summary.
- KQM Theorycrafting: if the page is reloaded while a search runs, it now says the search was interrupted and how to run it again.
- Character Optimize: the Feedback button no longer covers Generate, and on phones the build and thread counts get their own row.
- Home and Settings count teams the same way as the Teams page and list hidden versions separately.
- Settings: uploading a single team's file now points you to Teams → Import team instead of saying the format is unknown.
- Weapons: an empty Weapons page shows how to import or add weapons, and a search with no matches offers Clear filters.
- On a phone, the error page shows the recovery steps first.
- Languages: pages that aren't translated yet show English without failed downloads in the background.

## [v1.93.4](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.93.4) (2026-12-15)

### Fixed

- Team optimize: a result's attack details and timeline now list the buffs of the weapons and sets the optimizer picked. Before, a picked weapon such as Thrilling Tales of Dragon Slayers could show as "not equipped" even though its buff was already counted in the damage.
- Team optimize: the "Weapons to choose from" tooltip now says that weapon passives are applied automatically, so they don't need switching on.

## [v1.93.3](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.93.3) (2026-12-15)

### Fixed

- Settings: uploading a file that holds only part of your inventory no longer removes the weapons or artifacts it doesn't list by default. The dialog shows how many are missing, and the Update button names what it will remove.
- Team optimize: picking a weapon or set in Equipment rankings now shows that gear's real DPS and moves it to its true place in the list. The other rows are marked as estimates.
- Team optimize: the Team card shows an imported or theorycraft member's weapon, sets and pieces instead of Empty, and says when a detail isn't known.
- KQM Theorycrafting: after Run all, the variants list and the result agree on whether a run is up to date, so Share is no longer disabled by mistake.
- Energy Recharge: when a Sacrificial weapon's Skill resets change the rotation's length, the ER calculator explains that ER is worked out without resets and shows both times.
- Character Optimize: a run that finds no build now says so and names the requirement that can't be met, instead of going back to None yet. The earlier builds stay visible.

## [v1.93.2](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.93.2) (2026-12-15)

### Fixed

- Team optimize: when no build within a member's allowed sets and main stats reaches a minimum such as Energy Recharge, the run now says which minimum and how close the best allowed build gets, instead of blaming the sets.
- Team optimize: a run no longer returns a build with an empty artifact slot. When no piece fits a slot (its main stat, level or other rules), the run stops and names the slot.
- Team optimize and KQM: a Favonius trigger count or catcher set on a weapon card is now saved, survives a reload, and is the value the ER calculator and runs use. The card explains the setting and has a Use rotation link to go back to the rotation's value.

## [v1.93.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.93.1) (2026-12-15)

### Fixed

- Team optimize: the Optimize gear dialog no longer crashes the page when the pointer or the keyboard reaches a member's Constraints button that lists a talent-based constraint.

## [v1.93.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.93.0) (2026-12-15)

### New

- Rotation writer: Gaming's Burst and E-plunge take [man_chai_delay=N], as in gcsim: the frames until Suanni Man Chai comes back and resets his Skill. A quicker return, as when juggling him, fits more E-plunges in Wushou Stance. Gaming teams get an E-plunges shortcut, and gcsim imports keep the setting.

## [v1.92.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.92.1) (2026-12-15)

### Improved

- Rotation writer: More syntax explains plunges for every team: P at the usual height, HP high, LP low, and HP[collision] for the hit on the way down.

## [v1.92.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.92.0) (2026-12-15)

### Improved

- Rotation writer: the action bar always has Wait (W1) and Walk (WK). A wait keeps the Normal Attack string going, while a walk starts it again at N1, as in N2 WK N2.

## [v1.91.4](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.91.4) (2026-12-15)

### Improved

- Loading a database file in Settings no longer freezes the page: it shows its progress step by step and finishes faster. Updating, replacing and importing from Enka are smoother too.

### Fixed

- A database file from a newer version of the site is always refused, also after changing an upload option.

## [v1.91.3](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.91.3) (2026-12-15)

### Fixed

- Vodyanitsa's normal attacks, charged attack and Burst now follow their counted in-game frames, so rotations where she attacks are timed correctly.

## [v1.91.2](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.91.2) (2026-12-15)

### Improved

- KQM: changing a version's enemy, talents, constellations, Burst cadence or custom rolls no longer freezes the page for a moment: the rotation now plays in the background. Burst scenarios and the results timeline open without the pause too, most noticeably on phones and slower computers.
- KQM runs stutter less while they search.

### Fixed

- KQM's weapon and set pickers update their count as you tick items, and the lock menu keeps its size while you search and switches tabs with the arrow keys.
- On phones, KQM version rows no longer overlap their buttons.

## [v1.91.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.91.1) (2026-12-15)

### Fixed

- Summons that keep the stats they were cast with, such as Fischl's Oz, now get Yelan's A4 and Mona's Omen (with her C4) whenever those are up at the hit, as in the game. Before, they counted only if they were up when the summon was cast.
- The attack dialog no longer shows "No effect" for buffs a summon's hit keeps from when it was cast (such as Celestial Gift on Fischl's Oz): they show as on, and turning one off removes it from that hit.
- Nicole's A1 (+300 ATK) now stays with the member on the field and ends when they swap out, so a member who is not Hexerei waits 3 s on the field again after each swap-in. Before, after the first upgrade every member had it until her Grace ended.

## [v1.91.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.91.0) (2026-12-15)

### New

- Damage share has an Elemental application table: for each element the team applies to the enemy, how many applications a second and a rotation, the gauge applied a second, and how long its aura stays on. Hover a member to see their own.

### Fixed

- Team optimize results show the same team DPS as Recalculate on teams with a written rotation. The figure came from the search's own estimate and could differ slightly.

## [v1.90.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.90.1) (2026-12-15)

### Fixed

- Team optimize and KQM no longer apply a character page's reaction (Vaporize, Melt, Spread or Aggravate) to rotation hits that did not react: every such hit of that member was counted as reacting. Teams with a reaction set on a member's page now show lower, correct DPS.

## [v1.90.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.90.0) (2026-12-14)

### New

- The hit download has a "From teammates" column: what each other member, their weapon or set, and the elemental resonance add to the hit, with the amount ("Enemy Cryo DMG RES (Vodyanitsa) -30%"), passives included, as the hit's stats show them.

### Improved

- The investment comparison names who misses a requirement: "ER unmet: Sandrone, Alyosha" instead of only "ER unmet".

### Fixed

- The investment comparison no longer marks upgrades "ER unmet" that meet every requirement: an upgrade that plays the rotation again counted its Favonius hits at 50% CRIT Rate instead of the builds' own, so teammates with Favonius weapons seemed to need more ER.

## [v1.89.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.89.0) (2026-12-14)

### Improved

- Database backups (Settings → Download or Copy) are about a fifth of the size: each team's saved attacks are written compactly, with nothing left out. Older backups load as before, and Genshin Optimizer still imports the new ones.

### Fixed

- The hit download calls its per-hit damage "Average damage": the expected damage with CRITs counted at their rate, which falls between the Non-CRIT and CRIT damage columns. The Markdown file gives the formula.

## [v1.88.2](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.88.2) (2026-12-14)

### Fixed

- Vodyanitsa's A4 shows on each hit that spends a Lead Vocal or Chorus stack, with what it adds, in Team optimize and KQM. The Lead Vocal and Chorus switches, which a rotation turns off on every hit (it spends the stacks hit by hit), are no longer listed as off there.

## [v1.88.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.88.1) (2026-12-14)

### Fixed

- 7.4 beta: a hit's buffs show what Grand Accord adds to it. With two members' Grand Accord on (as KQM plays it), both were listed under "No effect on this attack", though the damage already counted it.

## [v1.88.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.88.0) (2026-12-14)

### New

- The hit download has two more columns: each hit's damage without a CRIT and with one, next to its expected damage.

### Fixed

- Search rotations keeps to its switches: with Order or Coming back off, it no longer offers rotations in another order or with members coming back.

## [v1.87.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.87.1) (2026-12-14)

### Improved

- Teams with a C6 Chongyun play their rotation several times faster: the rotation writer no longer freezes for seconds on each change, most of all with Qingping in the team.

## [v1.87.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.87.0) (2026-12-14)

### New

- Download every hit of a rotation: the download icon at the top right of the rotation timeline saves a spreadsheet (CSV, a row per hit) or a text report (Markdown). Each hit has its time and rotation, who dealt it, the attack, element and reaction, its damage, the attacker's stats as it lands (ATK, CRIT, DMG Bonus, the enemy's RES and DEF) and the buffs it takes. The report adds the setup, each rotation's damage and DPS and each member's share, and can be copied to read or give to an AI.

## [v1.86.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.86.0) (2026-12-14)

### New

- Import from gcsim takes a link too: paste a gcsim.app or sim.kqm.gg share link, or a KQM database entry (db.kqm.gg), into the import or straight into the rotation box, and its config loads.

### Fixed

- The rotation writer's "How to write it" sheet keeps its descriptions readable: long entries wrap instead of squeezing the text into a narrow column.
- 7.4 beta: Zhongli's signature weapon is now Geo Contract, for KQM's signature lock and investments.

## [v1.85.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.85.0) (2026-12-14)

### New

- Import from gcsim: paste a gcsim config, or just its rotation, into the rotation writer (or use its Import from gcsim button). It is written out in the writer's words, with anything read differently listed by line.
- Rotations can decide whole steps across members: {Xiangling Q? -> Bennett E | Bennett N1} plays the first part when Xiangling's Burst is ready, the second otherwise. gcsim's conditions work too, as {if .element.t0.pyro: … | …} and {while …: …}, checked as the rotation plays.
- PU picks up a Crystallize shard where you write it (PU[pyro] for one element). Without it, shards are still picked up automatically.
- LP[short] plays Alhaitham's shorter low plunge, and hE[short] Kirara's short hold.
- When a rotation names characters outside the team, the writer offers to make a new team with them, with the rotation copied there.
- A tidier rotation writer toolbar: Import from gcsim and Templates together, Burst scenarios and Search rotations together, Discard beside the title, and help as a ? icon. A team with no rotation yet also offers Import from gcsim.

## [v1.84.6](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.84.6) (2026-12-14)

### Fixed

- 7.4 beta: Enlightened Ganyu's Ice Lotus no longer explodes when a Frostflake Arrow uses it up for the 300% bloom. As in the game files, it vanishes without damage and still gives its particles.

## [v1.84.5](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.84.5) (2026-12-14)

### Fixed

- Damage: effects that make opponents take more DMG now apply as their own multiplier, as in game, instead of as DMG Bonus.
- 7.4 beta: several Enlightened kit effects now match the game files.
- Enlightened characters' passives say what Accord still needs when the party has no Enlightened Profound Yin or Radiant Yang member, and the Grand Accord switch appears only once the party has Accord.

## [v1.84.4](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.84.4) (2026-12-14)

### Fixed

- Qingping's Charged Attack, Skill, Captures and Burst apply Cryo every hit, with no element ICD, and her Burst applies 1U instead of 2U, as the game's attack data has them.
- Pingmo's Vista triggers and Enigma manifestations now share one Hydro application per 1.5 s, and her Skill and Burst each give 5 particles (at most one drop per 12 s between them), as the game's attack data has them.

## [v1.84.3](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.84.3) (2026-12-14)

### Improved

- The rotation writer stays responsive while you type, even on slower computers: its previews, Energy timeline and damage figures now work in the background.

## [v1.84.2](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.84.2) (2026-12-14)

### Fixed

- 7.4 beta: Enlightened Xiao's C2 now gets its CRIT DMG stacks from Bane of All Evil's HP drain, and his C6 lets him use his Skill freely for 1 s after Feathered Fight is spent.

## [v1.84.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.84.1) (2026-12-13)

### Fixed

- Hu Tao's plunging attacks play the height you write in the rotation: J HP is a High Plunge (before, every plunge was played as a Low Plunge), and [collision=…] adds the falling hit.

## [v1.84.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.84.0) (2026-12-13)

### New

- An Equip button on each member's page puts their saved build's artifacts and weapon on the character. You see first what moves and who loses a piece, and Undo puts it all back.
- Equip builds puts every member's saved build on at once, from Team Settings or from Team gear on Team optimize.
- Unequip artifacts in the character editor takes off everything the character wears, with Undo.

### Improved

- KQM: picking Custom on a member's row changes only that member, and the Custom editor can go back to a preset.

### Fixed

- Equip gives a weapon two members share to the member you picked to keep it.
- 7.4 beta: Pingmo's C6 Hydro infusion gives way to another infusion such as Chongyun's field, Ganyu's Enlightened C1 row no longer renames every DMG Bonus on the site, and Pingmo's and Qingping's texts match the beta.

## [v1.83.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.83.0) (2026-12-13)

### New

- 7.4 beta 1: Pingmo and Qingping, two new 5★ polearms, and Empyrean Sojourn's full 4-piece.
- 7.4 beta 1: Xiao, Zhongli, Chongyun, Ganyu, Keqing, Hu Tao, Yanfei, Yelan, Shenhe and Xianyun get their Enlightened kits, with switches for the Enlightenment quest and Grand Accord; Team optimize and KQM play them Enlightened.

### Improved

- Buff lists and the rotation timeline show a quest passive by its own name instead of “Passive”.
- The rotation writer and the KQM timeline no longer show the Reactions summary.

### Fixed

- Danica's C4 Energy counts her own on-field Stellar-Conduct hits again, as the latest beta text says.

## [v1.82.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.82.1) (2026-12-13)

### Improved

- Rotation writer: each Burst chip says whether its frequency is Auto or Fixed, Energy Recharge updates by itself as you edit (no Refresh), and changing a Burst frequency keeps your draft.

### Fixed

- KQM timeline: Bursts no longer wait for Energy with builds that meet the run's Min ER (Favonius procs now count at the shown builds' CRIT).
- A Skill used again while a Burst waits for Energy is held when written held, so Anastasya keeps her Blessing of Honor.

## [v1.82.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.82.0) (2026-12-13)

### New

- Optimize, Improve and Theorycraft can aim at the team's rotation: pick Team DPS (the buffs a member gives count too) or the member's own DPS from Team optimize's rotation in the target picker.
- Investment comparison: Check all budgets fills in the combinations the quick search skipped, and options that miss a requirement are marked.

### Improved

- Investment comparison shows its first results sooner, and Share › Constellations reuses its plan instead of searching again.

### Fixed

- Investment comparison could score an upgrade with outdated fight conditions or miss a hand-set Energy Recharge requirement.

## [v1.81.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.81.0) (2026-12-13)

### New

- Team builds: one compact picture of every member's current build (art, weapon, sets, stats and artifacts), from the Team builds button next to Build card on a team member's page.
- Team optimize: one switch on the Extra buffs section turns all of them off, the members' own bonus stats included, without deleting them. The KQM tab has its own.

### Improved

- KQM: a Full search finishes faster on big teams and holds a little less memory.

### Fixed

- A Burst every 2nd rotation after an opener: the opener now counts toward the cadence, so the Burst no longer lands in rotations 1 and 2 back to back, which asked for far too much Energy Recharge.

## [v1.80.5](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.80.5) (2026-12-13)

### Improved

- KQM: runs finish faster, up to nearly twice as fast on some teams, with the same results.
- KQM: runs use 20–30% less memory. Auto now runs two formula threads to leave memory for the search; pick more under Threads if your device has room.

## [v1.80.4](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.80.4) (2026-12-13)

### Fixed

- Raiden Shogun: her A1 gains Resolve when any party member picks up particles, not only from her own, and Resolve keeps its decimals, so Raiden teams below C1 gain a few stacks a Burst.
- Jean: C2's ATK SPD bonus also comes from teammates' particles she catches on the field.

## [v1.80.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.80.1) (2026-12-12)

### Improved

- KQM: runs finish faster on many teams, with the same results.

## [v1.80.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.80.0) (2026-12-12)

### New

- Rotation timelines show reactions: a hit that triggered Vaporize, Melt, Spread or Aggravate gets a thin ring in the reaction's colour, and reaction damage (Overloaded, Swirl, Electro-Charged and more) is marked under whoever set it off.
- Reaction chips above the timeline count each reaction; click one to pick it out on the timeline.
- A Reactions section under the timeline shows each reaction's count and damage, and for Vaporize, Melt, Spread and Aggravate how many of each attack's hits reacted and why the others didn't.
- The detailed timeline adds a Reactions row beside the enemy's auras.

### Fixed

- Timeline: infused Normal Attacks show their element's colour instead of Physical.

## [v1.79.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.79.0) (2026-12-12)

### New

- Rotations track each member's HP and Bond of Life: Skill costs, drains and heals move them, and effects that depend on HP follow them as the rotation plays.
- HP at the start: set any member's starting HP in the enemy settings on Team optimize and KQM. It is also included in the gcsim export.
- The rotation timelines show HP and Bond of Life rows for teams where HP matters.
- Rotations: write D[pickup=2] for a dash that picks up Sourcewater Droplets.

### Improved

- Weapons and artifact sets with low-HP bonuses, HP-change stacks or Bond of Life effects now follow the rotation's HP instead of a fixed assumption. Effects that need low HP stay off while HP is full: set a starting HP to have them from the start.
- Heals missing from several characters' and items' effects are now played, so buffs that count healing include them.
- Effects that depend on the enemy's HP use how much of the fight the enemy spends above or below it.

### Fixed

- Energy: characters whose Skill Energy depends on their talent level now use your talent level in every team, which can lower their Energy Recharge target.
- Rotation timelines: number labels no longer overlap where values change often.

## [v1.78.3](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.78.3) (2026-12-12)

### Improved

- KQM: a search keeps the best team it finds along the way, so its last steps can no longer leave you with a weaker team.

### Fixed

- Rotations: buffs a rotation already gives to the member on the field were counted twice when their switch was also on.
- Energy: several characters' Elemental Particles now drop from the right hits and at the right moments, which moves some Energy Recharge targets.
- Rotations: hit pauses and attack timings are corrected for several characters, including plunges after an airborne jump.
- Rotations: several constellation and passive effects now start, stack and end as they do in game.
- Damage: Stellar Swirl's Anemo hit now gets the CRIT DMG bonuses that also count on it in game.
- gcsim export: newer artifact sets are named the way gcsim expects.

## [v1.78.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.78.0) (2026-12-11)

### New

- Builds: export to gcsim from a team's Export menu, with any of each member's builds, or from the Builds window, ready to paste without comments.

### Improved

- The site opens much faster on a first visit.

### Fixed

- Theorycraft: the gcsim export uses the build's own level, constellation and talents.

## [v1.77.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.77.0) (2026-12-10)

### Improved

- KQM: the Versions picture lists the settings its results were run under, such as Stygian Onslaught, the enemy and extra buffs.

### Fixed

- Rotation writer: the Burst chips show the right cadence when the first rotation is counted.

## [v1.76.10](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.76.10) (2026-12-10)

### Fixed

- KQM: more accurate weapon picks for teams with a Favonius weapon.

## [v1.76.9](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.76.9) (2026-12-10)

### Fixed

- KQM: Full searches no longer get stuck on some teams.

## [v1.76.4](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.76.4) (2026-12-10)

### Fixed

- In the Energy timeline, an optional Burst ("Q?", "Q?/N4", a group or ternary led by Q, "EQ/E") that is short of Energy at your ER is now left out and its fallback plays, as the writer's tip says. It used to wait for the Energy, up to 30 s, or cast without it in a warm-up rotation. A Burst written as a fallback ("tE/Q") is left out the same way.
- Rotation text: spaces inside a group's brackets ("[ Q N1 ]?"), around "/" ("Q? /N2") and before a group's "?" are now read, and a repeated group ("2[[Q N1]?/[N2]]") and a ternary as a group's fallback ("[Q N1]?/[E? N2 : N3]") now work. A rotation played without its Bursts (an empty start's first rotation) also leaves out a Burst in a Skill's fallback now.
- The rotation shown on the Team optimize and KQM pages now matches what you wrote: groups, ternaries, repeats and "E!" were shown rebuilt (a group as "Q?/N2N3 N1").
- Burst scenarios now include members whose Burst leads a group or ternary ("[Q N1]?/[N2]", "[Q? N1 E : N4 E]"), and keep that form when they change it.
- Wriothesley: from C1, his Rebuke: Vaulting Fist heals 30% of his Max HP (50% at C4), as in the game; it healed nothing. His enhanced Normal Attacks turn plain at the hit his HP falls to 50% or below, not only when a written string starts.
- Chevreuse's C6 now stacks up to 3 times, one per heal with its own 8 s; it stayed at 1.
- Mitya's Gradient Beacons now make a Polestar Field without a Stellar-Conduct (his Burst's 3, C1's and C6's), there until they expire, as in the game files.
- Radiance: Stellar-Conduct now lasts 2 s after its Polestar Field ends, as in the game files; it ended with the field.
- Vodyanitsa's Skill hit and Song of Ages Past now start 0.6 s after the press, as in real game runs; the hit landed on the press.
- Anastasya's Palestar Crown now hits 2.4 s after her tap, then every 2 s, its second hit 0.1 s and the Burst's 0.3 s after the first (game files). It came about 0.35 s early and every 1.97 s.

## [v1.76.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.76.0) (2026-12-09)

### New

- Each member has a build button next to its tabs: switch between Equipped and your saved builds in one click. “All builds…” opens Build Studio, where you make, edit, copy and delete builds; deleting asks first, names the teams using the build, and can be undone.
- Team optimize has a Team gear panel below the rotation: for each member, choose Optimize or Use a build, and pick the build it keeps.
- Equip shows what will move before anything moves, including pieces taken from characters outside the team, and Undo puts it all back.
- The Characters page lists a character's saved builds, to rename, equip, copy or delete them without opening a team.

### Improved

- Save and use updates the build your team made instead of adding another copy each time.
- A bar above the equipment says whether you are changing the equipped build or a saved build, with Equip this build or Save as a build right there.
- Exporting a team includes only the build each member uses (tick “Include every saved build” for all of them), and importing puts each member back on its build.
- Duplicate Team gives the copy its own settings: changing one team no longer changes the other.
- KQM builds can be kept in your saved builds with “Save this build”, to compare your own build with them.
- Switching a member's loadout keeps its build, swap lists mark the pieces a teammate uses, and the Teams page marks members on a saved build.

### Fixed

- “Back” on the Theorycraft tab returns to the build you started from. It could go to Equipped or to another saved build.

## [v1.75.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.75.0) (2026-12-09)

### New

- Team optimize tells you when a member's own build (entered stats, an Enka import or a team link) has another constellation or other talent levels than their character page. The build's are the ones played; one click moves it to the page's, with its entered stats kept.

### Improved

- The ER calculator's Opponent settings (clear time, enemy particles and particle RNG) are now at the top, and you can change them in Automatic mode too.
- The rotation writer says when Danica's Burst comes with no Storm Anchor out: without her Skill once, she has no Maid form and gives no party ATK.

### Fixed

- With Bennett's C6, Navia's Geo Normal Attacks and her later Pyro ones are listed in separate rows, each in its own colour. They were listed together as Pyro; the damage was already right.

## [v1.74.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.74.1) (2026-12-08)

### Fixed

- The rotation timeline's DPS so far, and the DPS of a stretch dragged across it, now count the rotation as its result does: every way the rotation can play out, and both counted rotations under Steady DPS. At the end of the timeline it read up to a few percent lower than the result.

## [v1.74.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.74.0) (2026-12-08)

### New

- Drag across the rotation timeline (hold, then drag on a phone) for the damage per second of any stretch: each member's and the team's. Near a rotation's line the edge snaps onto it, and a whole rotation is named.
- The home screen's first steps in French, Spanish, Portuguese and Italian, with a home page in each of those languages (/fr/, /es/, /pt/ and /it/).

### Improved

- Hovering the rotation timeline shows the damage per second from the start up to that moment, instead of over the last 3 s.

## [v1.73.2](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.73.2) (2026-12-08)

### Improved

- KQM's Full search no longer sits on “searching artifacts” for a minute with 4★ sets like Instructor: big teams now finish in a few minutes.

### Fixed

- KQM runs on heavy teams use much less memory, so the tab no longer crashes partway through.

## [v1.73.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.73.1) (2026-12-07)

### New

- KQM results: hover a member's tile for View stats, the build's pieces, weapon and sets beside its final stats, as in Team optimize.

### Improved

- Clicking a moment on the rotation timeline shows every member's Energy then, the hit there and the damage per second over the last 3 s.
- The Energy rows show weapon Energy a full gauge wasted, and a trigger its cooldown left out with when it is ready again.
- The ER calculator has the Automatic / Manual switch at its top.

### Fixed

- Qiqi's C6 now counts only for the hits after her Burst, where turning it on applied it to every hit.

## [v1.73.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.73.0) (2026-12-07)

### New

- A redesigned rotation timeline: each member's actions as blocks, with their hits drawn by damage. Hover a hit for its damage, the member's Energy and the damage per second over the last 3 s; double-click a hit or block for its details.
- The timeline shows the gauges a kit keeps, such as Zibai's Radiance and Natlan characters' Nightsoul points.
- KQM Custom artifacts take each substat's roll count, member by member.
- KQM can lock a member to several weapons, each at its own refinement, and to artifact sets.

### Improved

- Favonius weapons trigger on each hit's own CRIT Rate instead of 50% for every hit, and Stellar Swirl hits count.
- The timeline's Energy is a simple on/off switch, quicker to toggle, and each Burst shows the Energy it had (such as 60/60).
- KQM's Setup shows the ER the generated builds need.
- Anastasya's Sealing gauges show on the timeline, and her Skill waits for the others' Sealing to fill before Palestar Edict: Doom.

### Fixed

- KQM's attack window keeps its builds' damage and buffs after the setup changes.

## [v1.72.4](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.72.4) (2026-12-06)

### Fixed

- Yoimiya, Hu Tao, Kamisato Ayato, Clorinde, Tartaglia, Wanderer and Lohen get the particles their attacks drop during their Skill as the rotation plays them, one drop per cooldown, instead of a fixed amount per Skill: a Skill state cut short makes fewer, a long one more. The ER calculator shows how many their hits make a rotation.
- For Zibai, a Skill use typed by hand in the ER calculator counts her usual Skill particles again, caught by her, instead of sharing them out by field time.

## [v1.72.3](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.72.3) (2026-12-05)

### Improved

- Automatic ER works everything out from the rotation alone, so any change to the rotation updates the Burst cadence and Min ER straight away. Min ER shows … and Generate waits while it is being worked out. In Automatic, the ER calculator shows what it uses, read-only; choose Manual to set the inputs yourself.
- The rotation writer shows when a draft's ER is out of date, with a Refresh that works out its Burst cadence and Energy timeline before you use it.
- A Normal Attack count longer than the character's string, such as N7, starts the string again from N1, as extra presses do in the game, and the writer says so.
- While the ER calculator works from the rotation average (an input typed by hand), the timeline shows no timed Energy waits that could contradict its Min ER, and the Energy chip says why.

### Fixed

- Steady DPS counts rotations 3–4, as its label says, when a member bursts only every 2nd rotation (it counted rotations 5–8), so its Min ER and damage match the first 4 rotations played. A Burst every 3rd rotation or rarer is counted over a whole cycle, and the tooltip says which rotations are counted.
- Changing an optional Burst (Q?) to Q, or switching ER from Manual back to Automatic, no longer leaves Automatic ER on an old Burst cadence or old values.
- "First N rotations" with the first rotation counted plays a Burst every 2nd rotation in every 2nd rotation, where it could play it once and show 100% Min ER.
- From an empty start, "First N rotations" checks the ER of optional Bursts (Q?) in the rotations after the first, where it left them out and could show 100% Min ER for a member whose Burst its damage counts.
- Skill uses typed in the ER calculator count Skill presses again for a character whose particles come from her attacks, so she no longer asks for far more ER.
- KQM no longer hangs when a member's Custom artifacts set exact substat rolls.

## [v1.72.2](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.72.2) (2026-12-05)

### Improved

- The rotation timeline shows why a Burst waits for Energy: a member whose build has less ER than the rotation needs shows both figures on its Energy row and in the wait's tooltip.

### Fixed

- "First rotation" and "First N rotations" count only those rotations when a member bursts every 2nd or 3rd rotation, so Bursts paid by a full start no longer ask for ER.
- Builds at their Min ER no longer show Bursts waiting for Energy on the timeline: a warm-up Burst before the counted rotations plays short instead of pushing the rest back.
- Timeline blocks are named correctly: actions in later rotations of a Burst-every-2nd rotation and a Skill used again while a Burst waits for Energy no longer show as automatic entries.
- Particles that come from a character's attacks during her Skill's state now arrive hit by hit, one every 2 s, instead of all at once when she uses the Skill.
- A Normal Attack count past 6 hits, such as N10, is skipped with a warning instead of being read as N1.

## [v1.72.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.72.0) (2026-12-05)

### New

- Export Team copies the team or saves it as a file straight from its button, and Import Team opens a team file or takes one dropped on it.

### Improved

- Energy rows on the rotation timeline mark Energy from weapons, sets and skills (such as Frostbreath, Favonius and Electro Resonance), and their tooltips show what each gain gave and what the gauge kept.
- On the rotation timeline, a Burst waiting for Energy with none on its way has its member use their Skill again instead of standing idle.

### Fixed

- Large KQM teams no longer crash the tab while generating builds.
- In a fight that starts with no Energy, a first Burst that can't be charged in time no longer makes its member's ER unreachable: it waits for its Energy, and the ER shown is for the Bursts after it.
- Uploading a database into a slot that already holds data no longer fails with an error.

## [v1.71.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.71.0) (2026-12-05)

### New

- KQM Custom artifacts in full: per member, pieces that start as 3- or 4-liners, every roll at its average or highest value, and how many rolls each substat gets (free, exactly, or a range).

### Improved

- KQM's Full search places every substat roll exactly, and both searches place rolls better: Casual to Perfect builds deal a little more damage.
- Substat roll tables show whole roll counts: random rolls sit on actual stats, and a 4★ piece's rolls count as rolls.

### Fixed

- KQM Custom no longer forces a third substat on every piece: a piece can put all its upgrades on two stats, as in the game, so 35 rolls can all go to crit.

## [v1.70.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.70.0) (2026-12-05)

### New

- Fischl: write E[recast] to call Oz back to her side while he's out, the Burst's Oz too, instead of waiting for him to leave and summoning a new one.

### Improved

- The damage share shows Stellar Swirl vortex damage as its own slice.

### Fixed

- The rotation box's cursor no longer drifts a few letters off on its second line (seen on Windows).

## [v1.69.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.69.0) (2026-12-05)

### Improved

- Tabs now keep each other up to date: a change in one shows in the others without reloading.

### Fixed

- Buffs that take the giver's stats when they're applied now keep them for their whole duration, as in the game: Sucrose's, Kazuha's, Rosaria's and Chevreuse's A4, Noelle's and Hu Tao's ATK, Nahida's A1 and Yaoyao's C4. They used to follow the giver's current stats, so a Sucrose Skill inside Kazuha's C2 field shared too little EM once the field ended.
- Danica's Royal Guard party ATK keeps her ATK from when it begins, as in the game.

## [v1.68.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.68.1) (2026-12-05)

### Improved

- Opening Stellar Optimizer in another tab no longer interrupts the first one. A tab only steps aside when another tab saves a change, and one left in the background simply reloads when you come back to it.
- Notifications have a cleaner look and a close button.

## [v1.68.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.68.0) (2026-12-04)

### New

- With the ER calculator on Timed rotation, the rotation timeline shows each member's Energy at its build's ER: the gauge, a dot where particles reach it, and the Energy it has at each Burst. The Energy button above the timeline turns it on or off.
- A Burst without enough Energy waits for it on the timeline, as for a cooldown, and the rest of the rotation plays later.
- The rotation timelines under Team optimize and KQM results show Energy too, at the result's builds' ER.

## [v1.67.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.67.0) (2026-12-04)

### New

- Share pictures come in 14 themes, light and dark: Paper, Ledger, Sakura, Parchment, Bento, Breeze, Graphite, Midnight, Abyss, Terminal, Lantern, Ember, Glass and Neon. Pick one at the top of the Team card, Team sheet or Versions compared picture; your pick is kept for next time.
- Each theme has its own layout: a classic sheet, a spreadsheet ledger, a scoreboard with the team's figures large, members side by side, splash-art banners and a bento of tiles.

## [v1.66.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.66.0) (2026-12-04)

### New

- Search rotations tries other plans for your rotation first: your steps in other orders, the team's templates, a Burst used only when ready ("Q?", every 2nd rotation) or left out, particles funneled to the member whose Energy Recharge costs the most, and buffs ordered to last onto your main DPS. It climbs from the best of several plans, not one, and tries combos a single change can't reach: a repeated combo's last copy cut short, your main DPS's combo swapped or played as its template, jump-plunges with Xianyun. The best few of different plans get builds of their own.
- Each rotation the search finds shows what it changes from yours: the order, a member's visits, Burst cadence or attacks, and Energy Recharge needs that moved. The search shows what it is doing, and a new "Burst cadence" option keeps Bursts as written.
- With "First N rotations", the search also finds a better first rotation, used as your counted opener. With an opener written, or a fight that starts with no Energy, it improves the opener. "Use" applies both.
- Against an enemy with HP (a Stygian boss, or HP you set), rotations are ranked by how fast they clear it, and each shows its clear time.
- Team optimize and KQM runs show their progress live: the members' portraits (the one being optimized on a turning ring, the ones done checked off), builds per second, and a smooth progress line. The browser tab's title shows it too, and a ✓ when a run finishes while you are on another tab.
- The logo's ring shows when the site is working: a light orbits it while a page loads or a run goes on. The loading screen and the link preview (Discord and others) are new.
- Let it snow (Settings) has an intensity: Light, Medium or Heavy. Through the holidays, the logo wears a Santa cap.

### Improved

- Team optimize and KQM feel smoother: figures roll to their new values, KQM's results come in like Team optimize's, hovering a member's damage share lights up their card (and the other way round), the rotation's Team DPS shows its change for a moment, and buttons answer a press.
- Nothing jumps any more: KQM's "Final builds" note folds away instead of moving the results, and changing figures keep their width.
- Search rotations plays each rotation about 1.4× faster.
- The snowfall is about six times lighter on your computer.
- On the beta site, the header marks this site as the beta, with a separate link to the released site.
- The logo, icons and the guide pages' links are white, as the rest of the site.

### Fixed

- Search rotations counted a "Q?" played every rotation with half its Energy Recharge; it now plays it every 2nd rotation, as the tab does once the rotation is used.
- Search rotations no longer writes a held Skill ("hE") where a kit takes the button for a press (Chiori's Tapestry, Kachina mounting Turbo Twirly, and other kits' states like these); a held Skill written there now shows a warning.
- KQM rotation search prices an ER Sands: a rotation that no longer needs one frees a main stat, and a need past what substats hold takes one. Raiden's and an Emblem's ER rolls count their own damage. Team optimize keeps needs within what your artifacts can reach.
- Full search no longer marked good rotations as fragile because of your own rotation's timing warnings.
- Hovering the edge of a team's tabs, a result card or an artifact no longer makes it flicker.

## [v1.65.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.65.0) (2026-12-04)

### New

- The enemy settings (both tabs) have a Game mode switch: Spiral Abyss or Stygian Onslaught. In the Abyss the ER calculator counts 9 enemy particles over the clear time, as before; a Stygian boss drops none, so Energy Recharge requirements are worked out without them.

### Fixed

- Valeriy, Mitya and Tsaritsa's Blessing of Honor use the newer frame counts from KQM's simulator: their Normal and Charged Attacks, Skills and Bursts take their counted lengths and land their hits at the counted frames. Mitya's Charged Attack windup now depends on what he did before it, his Skill switch window is 6.2 s, and his core pulses every 1.47 s. Tsaritsa's Blessed Spear, hold Skill, The Evernight Yields to Dawn and her dash in the Blessing of Honor are shorter, so her teams' rotations run about a second shorter (the built-in Tsaritsa + Mitya rotation adds an N3 D before Doom to fill Mitya's Skill cooldown).

## [v1.64.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.64.0) (2026-12-04)

### New

- Team optimize result cards show each member's level next to its constellation: quiet at 90, amber below 90 and red below 80, with the level its ascension allows in the tooltip. The member's stats window shows it too, and the team sheet and its picture mark a member below 90.
- Each row of a member's Weapons and Artifact sets rankings has a small flower button that shows the row's five artifacts, marking the pieces the build shown now doesn't have, without picking the row.

### Improved

- Compact result cards put the level, constellation, talents and Energy Recharge on one line under the name, so the cards keep one height and their artifacts line up on laptop screens.

### Fixed

- The artifact set and weapon choosers show each member its own passive switches. They used to read the first member's: with a Pyro character first, Scroll of the Hero of Cinder City offered no Pyro reaction switch for the others, so its bonus couldn't be turned on for them.
- Anastasya's Palestar Edict: Doom attacks take their real lengths (the third is now the longest), so Blessing of Honor rotations run about 0.4 s shorter.

## [v1.63.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.63.0) (2026-12-03)

### New

- Enemies can have an innate aura, as Slimes do: pick Pyro, Hydro, Electro, Cryo or Dendro under the enemy's settings, next to Frozen. The aura is always on the enemy and no reaction uses it up, so every hit that applies another element reacts with it, in Team optimize and KQM. Custom enemies and bosses can both have one.
- Team cards and team sheets show the enemy the damage is for (its level, RES at a glance, DEF changes, boss, freezing and innate aura) and each member's elemental infusion, such as Xiangling's Pyro Infusion from a C6 Bennett.

### Fixed

- Changing whether the enemy can be frozen, or its innate aura, plays the written rotation again, so its damage follows. Before, the attacks played earlier stayed.
- The Enemy window opened from the KQM tab shows and changes the KQM tab's own enemy. Its Frozen switch seemed not to work there.

## [v1.62.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.62.1) (2026-12-03)

### Fixed

- Team optimize, Full search: finds the better team when two members should trade artifact sets, for example Tenacity of the Millelith on one and a damage set on the other. Each member was improved with the other's set held, so neither moved alone. Full search can take a little longer.

## [v1.62.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.62.0) (2026-12-03)

### New

- Danica C2: a Charged Attack within 6 s of her C2 entry is the Cleansing Edict's Will to Purge (150% DMG), as in the game. Her C2 entry is the fight's first swap-in, so it shows when the first rotation is counted.

### Improved

- The site opens faster and uses much less memory when you have saved Team optimize results: each team's result is stored compactly and only loaded when you open that team. With several large saved results the home page used over 1 GB of memory; it now needs under 400 MB. The "What raises team damage" table of a result saved before this update is worked out once more.

### Fixed

- Vesna: the damage split by element counts her Stellar Swirl Spirit Blades as Stellar Anemo (they showed as Anemo).
- KQM rankings: the warning on a weapon or set says which requirement it misses, also when no build can meet it (it was empty).
- Sucrose: a note explains why her Skill waits in later rotations: at C1 her two charges come back one at a time, 15 s each.

## [v1.61.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.61.0) (2026-12-02)

### New

- Team optimize result cards show each member's talent levels (Normal Attack · Skill · Burst), with the ones raised by constellations highlighted.
- Share weapons in Team optimize: several members may use the same weapon, as if each had a copy, to see whether another copy is worth getting. Equip gives it to one of them.
- Write E! in a rotation to recast a Skill as if a Sacrificial weapon reset it, whenever the weapon could have (E? still averages in the chance).
- The investment comparison can raise a signature weapon's refinement up to R5.

### Improved

- The rotation writer offers E? and E! with a hint for members holding a Sacrificial weapon, on the page as well as in the writer.

### Fixed

- The rotation search no longer suggests a Sandrone Charged Attack that fires no condensed beams (a second one in a row at C0), and writing one shows a warning.

## [v1.60.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.60.0) (2026-12-02)

### New

- KQM's Top Teams also show teams where a one-copy weapon goes to another member, with its holder on its next-best weapon.

### Improved

- Optimize and Team optimize searches are much faster in browsers without WebGPU.
- KQM searches and "What raises team damage" finish sooner on big teams.
- A Full search in Team optimize compares weapons with effects of their own as they play: Skyward Harp's procs, Song of Broken Pines' attack speed, Prototype Amber's heals.

### Fixed

- Team optimize no longer keeps a piece the run's settings leave out (such as one below the chosen level) just because a member wears it.
- Kazuha's and Arlecchino's Skill cooldowns count resonance, resets and cooldown cuts.
- Favonius weapons no longer proc for Kokomi, who cannot crit.
- Shimenawa's Reminiscence only triggers when its wearer has Energy to spend, and Dori's passive gives at most 15 Energy per Skill.
- Energy Recharge checks count a Burst's Energy refund in every Energy mode.
- Wolf's Gravestone's uptime also counts for snapshotted hits.
- Buffs turned off for some of a saved rotation's hits stay off after a reload.
- A rotation that fails to play no longer stops the whole search, and a rare search that never finished now does.

## [v1.59.3](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.59.3) (2026-12-02)

### Fixed

- Noelle's Charged Attack spin keeps going when her Breastplate explodes (C4), instead of starting a new wind-up, so her chained Charged Attacks are as quick as in the game.

## [v1.59.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.59.1) (2026-12-01)

### Fixed

- With Automatic ER, Optimize gear no longer finds less damage than with Manual for rotations with an optional Burst (Q?), and writing such a rotation is fast again.

## [v1.59.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.59.0) (2026-12-01)

### New

- Choose how Team optimize and KQM theorycrafting results look: Compact (every build side by side, the default again), Tiles (with the character art) or Sheet (a theorycrafting table). The switch is at the top of the result, and your choice is remembered for both tabs.

### Improved

- The Sheet is one table in both tabs: each member’s weapon, sets and artifacts (KQM: substat rolls) beside their damage, share, field time and ER, then the totals, the rotation and notes. On a phone, each member’s gear sits above their numbers.
- Switches now clearly show when they’re on.
- With Compare with equipped on, the artifacts and weapon new to a member are marked with a green ring and dot.
- Danica and Anastasya have their official splash art.
- The enemy section shows the RES values instead of “RES set by hand”.
- The equipment comparison starts with just the member’s name: pick weapons and sets from the rankings below it.
- KQM theorycrafting runs the Traveler at C6 by default, since their constellations are free in the game.

### Fixed

- Field time on the KQM team card and in the Sheet now matches the rotation as played. Teams with a Sacrificial weapon showed the wrong split.
- Moving quickly between artifacts no longer leaves the previous comparison box on screen.

## [v1.58.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.58.0) (2026-12-01)

### New

- Simple view shows a Team optimize result as a theorycrafting sheet: each member’s face, weapon and sets beside their damage, share, field time and ER, then the rotation. Turn it on from the result’s ⋯ menu; it’s remembered.
- Team sheet: a picture of a Team optimize result with the builds, damage table and written rotation, like the KQM team card. Open it from the result’s ⋯ menu.
- View stats opens a member’s final stats and damage in a window. Switch members with their portraits or the arrow keys.

### Improved

- Team optimize and KQM results have a new look: each member gets a tile with their art, framed on their face, and the biggest damage dealer gets the large tile. The gold accent is replaced across the site.
- Weapons and artifact sets are ranked side by side, each with a bar and how much switching to it would change the team’s damage.
- Constellations and Energy Recharge are shown as badges, so a C6 or a missed ER requirement stands out.
- What raises team damage starts with the best next step, and its gains read as a heatmap.
- The enemy section is simpler: the level as a badge, a compact view when nothing is set, and Energy at the start and Immune to freeze right in the section.
- Investment comparison and the home page tiles are refreshed, and character art loads smaller images where tiles are small.

### Fixed

- Switching the enemy to a Stygian Onslaught boss and back to Custom now brings back your custom level, RES and HP instead of keeping the boss’s.
- The Feedback button no longer covers Calculate DPS on short pages.
- Short blocks in the rotation timeline no longer cut their labels mid-letter.

## [v1.57.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.57.0) (2026-11-30)

### Improved

- The team import page has a new layout. Each member’s weapon, artifacts, and key stats are shown at a glance, the rotation appears as character steps, and the source’s reference DPS sits beside the Import button. All substats are one click away.
- Importing shows its progress right away. Importing several teams at once is faster and no longer freezes the page.

## [v1.56.3](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.56.3) (2026-11-30)

### Improved

- Team links can specify freeze immunity and exact swap frames. Imported teams keep the source’s benchmark damage, duration, and notes beside the DPS.
- The team-link spec now includes current rotation syntax and an example of how to match the source’s scored rotations.

### Fixed

- Team import previews report skipped rotation actions and keep working when a source URL is malformed. Artifact piece counts now apply the correct set bonuses.

## [v1.56.2](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.56.2) (2026-11-30)

### Improved

- Imported teams show the source’s benchmark DPS separately from Team Optimize’s calculation. When every member uses a fixed build, Calculate DPS runs those builds directly.

### Fixed

- Imported rotations respect timed weapon and artifact buffs from the first preview, so Calculate DPS agrees when the builds and settings stay the same.
- Danica’s fifth Will to Purge now lands before Maid: Cleaner and her Burst enhancement end.
- Qiqi’s coordinated attacks and Stellar team buff now use the separate 17-second window. The Herald’s regular swipes and healing still use their 15-second duration.

## [v1.56.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.56.0) (2026-11-30)

### New

- Enter full character stats directly in Team Optimize to calculate rotation DPS without adding individual artifacts. Each team member has a tab, and you can review and apply several builds together.
- Import from Enka in the team stat editor. One UID loads the matching characters from your showcase, including their stats, talents, weapons, and artifact sets. You can also import only the selected member.

### Improved

- Team Optimize comparison tooltips show the equipped and optimized items side by side.
- The team stat editor uses the searchable weapon picker from KQM Theorycrafting. Weapon level, refinement, and set pieces are easier to edit on smaller screens.

### Fixed

- Pasted rotations now play spreadsheet shorthand such as 2(N1CE) and (Q/N3C)E. The writer, timeline, and rotation search read the same actions.
- Team Optimize investment comparisons now use the played rotation when evaluating upgrades with inventory gear.
- The Thrilling Tales of Dragon Slayers cooldown now accounts for hitlag on its wielder.
- Manual substat entry in Theorycrafting is easier to use on mobile.

## [v1.55.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.55.0) (2026-11-30)

### New

- Mizuki’s pull-out technique is now available in Team Optimize and KQM Theorycrafting. Place the cursor after Mizuki’s Skill (E) and click Mizuki out of range to insert W0.8 OUT0.8. This waits 0.8 s, moves her out of cloud range for 0.8 s, then returns. Try E W0.8 OUT0.8 W7.4 and check the OUT segment in the timeline. How to write it has more examples.

### Fixed

- Mizuki’s Burst can now empower a cloud already in flight when Burst triggers a Swirl and Revelation is ready.

## [v1.54.4](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.54.4) (2026-11-30)

### Fixed

- The KQM Theorycrafting rotation preview now uses locked weapons before the first run. When you lock a Sacrificial weapon, repeat Skills and cooldown waits reflect the reset chance at the selected refinement.

## [v1.54.3](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.54.3) (2026-11-29)

### Fixed

- Mitya’s Talent tab now shows total Steady State Core Detonation damage under Elemental Skill when he has Gradient Beacons. The per-beacon value uses his Elemental Mastery after the beacons are consumed, matching the rotation simulator.
- Mitya’s Charged Attack total now identifies Gradient Detonation as the Overload attack.

## [v1.54.2](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.54.2) (2026-11-29)

### Fixed

- Attacks you add or edit by hand are kept in Team optimize and KQM runs; playing the written rotation again replaces them, as before.

## [v1.53.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.53.0) (2026-11-29)

### Improved

- KQM artifact standards: Good now reaches up to 228 CV and Great up to 261 (they were 254 and 287), so Good, Great and Top each sit at their own level. Good is 31 useful rolls, Great 36. KQM results made with Good or Great ask to be run again.
- Artifact standards show total CV, a crit circlet’s main stat included, as builds count it: KQM Standard up to 208, Top 287, Perfect 327.

## [v1.52.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.52.0) (2026-11-29)

### New

- Damage share: hover a member to see Cryo Resonance and Polestar Field for that member alone: the share of their hits and damage under Cryo Resonance, and their Polestar Field hits, stacks and stacks by damage. Off-field hits count too.

### Fixed

- Damage share’s Cryo Resonance and Polestar Field damage figures now count every hit. Many hits used to be left out, often in teams with Furina.

## [v1.51.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.51.1) (2026-11-29)

### Fixed

- Written rotations keep both Skills in sequences like Val E E C. The rotation search, writer, and timeline read the same actions.

## [v1.51.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.51.0) (2026-11-29)

### New

- Recalculate Team DPS for the equipment shown using current talents, passives, buffs, and rotation.

### Improved

- Team Optimize results flag character bonus stats. Extra buffs opens automatically so you can edit or remove them.

## [v1.50.3](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.50.3) (2026-11-29)

### Fixed

- KQM Theorycrafting stays responsive while generating builds or comparing weapons for long rotations.

## [v1.50.2](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.50.2) (2026-11-28)

### Fixed

- Sacrificial weapons now reset Mizuki’s Skill when the reset comes from the Skill’s first hit. That reset used to be wasted, so her E? recast rarely played and Sacrificial Fragments looked weak on her. Sayu, Freminet and Mavuika get the same fix.

## [v1.50.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.50.1) (2026-11-28)

### Fixed

- Steady DPS ER no longer comes out too high for characters whose Energy comes on its own cooldown, like Mitya’s C1: each Burst is checked against the Energy it really gets in the rotations played.

## [v1.50.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.50.0) (2026-11-27)

### New

- Import from Enka: enter your UID to bring in the characters from your in-game Character Showcase, with their level, constellation, talents, weapon and artifacts. It's on the Characters page and in Getting Started on the home page.
- Importing again updates those characters. Weapons and artifacts you already have are matched, not added twice.

## [v1.49.4](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.49.4) (2026-11-27)

### Fixed

- Fixed UI lag and freezing when saving builds via "Save and use on this team" in Team Optimize.

## [v1.49.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.49.0) (2026-11-27)

### New

- Auto-rank equipment toggle in Team Optimize: automatically compare alternative weapons and artifact sets right after optimization finishes, saved across teams.
- Custom build name format on "Save and use on this team" in Team Optimize: edit the build name per save or persist a reusable format (using {team}) for future saves.

## [v1.48.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.48.0) (2026-11-27)

### New

- Investment comparison auto-adapts rotations for constellations that add extra Skill casts or beam counts, with one-click Edit, Revert, and an in-place Auto-find rotation search for combo constellations.
- Artifact benchmarks on character overviews compare your equipped useful substat rolls against KQM Standard, Good, and Great targets.
- Timed rotation ER calculation: opt in inside the ER calculator to track Energy at every Burst in your written rotation, including 0 starting Energy on custom enemies and opening Bursts.
- Bulk-level all currently filtered weapons to 90 (1★–2★ to 70) from the Weapons page.

### Fixed

- KQM weapon and set comparisons always rank a member's own baseline build using the build the run kept, never a weaker refit.

## [v1.47.3](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.47.3) (2026-11-27)

### New

- Casual artifact standard, below KQM Standard: 20 useful rolls, as artifacts of average luck.

### Improved

- Artifact standards count only useful rolls; the rest go on stats the build does not use. Good gives 35, Great 40 and Top 45, so Good is now above KQM Standard. KQM results made before this show as out of date.
- Artifact standards say their substat crit value, and how a crit circlet adds to it.

### Fixed

- Investment comparison counts the ER that extra constellations, R1 signatures and alternative rotations change, and refits the teammates it affects.

## [v1.47.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.47.0) (2026-11-27)

### New

- Investment comparison: after a run, see which extra 5★ pulls (constellations, R1 signature weapons) raise team DPS the most for a number of pulls.
- Lock a member's weapon straight from its row in KQM Setup.
- The ER calculator shows how much energy each teammate gives.

### Improved

- The weapon lock picker is compact: search with the keyboard, weapons grouped by rarity with their substat, and the refinement set as you pick.
- Artifact standards say whether they use average or highest roll values, and the most crit value their substats reach.

### Fixed

- Vodyanitsa's Skill makes a particle with each Horn of Spring's Call attack (6 a Skill, not 1), so her teammates need less ER.
- The rotation writer plays Bursts set to every 2nd or 3rd rotation in the ER calculator the way the optimizer does, and says so.

## [v1.46.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.46.0) (2026-11-26)

### New

- Damage share shows how long Cryo Resonance (+15% CRIT Rate) is up in teams with two Cryo members: its share of the rotation's time and of its damage.
- Damage share shows the Polestar Field too: its uptime and average stacks, over time and by damage (Anastasya's +1 included).

### Fixed

- Anastasya's Normal Attacks in Honor apply Cryo on every other hit (was every third).

## [v1.45.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.45.0) (2026-11-26)

### New

- Team variants are easier to find: a Team variants button above Rotation on the KQM tab shows how many you have saved, and KQM results have a Compare variants button beside Share.

### Improved

- The rotation optimizer suggests sturdier rotations: a pick that only wins on one exact frame is checked with small timing changes, supports stick to moves that make sense for them (no idle dashes, jumps or long Normal Attack strings), pointless cancels are dropped, and Energy Recharge changes are priced from your own builds.
- Team optimize Burst Scenarios: skipping a Burst is scored on its own, your written rotation stays the baseline, and each member's unmet requirements are named. The rotation search says which DPS each gain is measured against.
- Team optimize on phones: the rotation writer and run setup fit narrow screens. Setup says your edits save as you go and offers Reset edits, and the writer marks drafts you can discard.
- Gear ranking runs when you ask for it and can be stopped, saved builds can be restored after a reload, and discarding a result asks first. Runs no longer freeze the page while they search.
- Gear rankings in the build inspector and Top builds have a clearer, more compact layout.

### Fixed

- Thrilling Tales of Dragon Slayers is counted correctly on rotations shorter than 20 s (it triggers every other rotation), and its on-field share is shown.
- Sandrone at C1 and above: the rotation writer suggests CA[beams=6] (C0 keeps CA[beams=2]).
- Blazing Lionfang's passive uses the official English text (Revitalizing Spark).
- Beta V5 changes updated: Anastasya's C2 Honor bonus is 130% of the original DMG (was 125%).
- Beta V5 changes updated: Danica's C4 Energy comes only from the other party members' Stellar-Conduct hits under her Royal Aegis, not her own.
- Beta V5 changes updated: official English names for Danica's and Anastasya's constellations and for the Epochal Advent and Empyrean Sojourn pieces.

## [v1.44.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.44.0) (2026-11-26)

### New

- Batch version combinations in KQM Theorycrafting: pick a pool of up to 8 characters (with core member locks, 1-click common teammate suggestions, per-character constellations C0–C6, and signature weapon refinements Any / No sig / R1–R5) to generate all team combinations at once with auto-filled rotations and 1-click action presets.
- Versions now stay hidden from the main Teams tab by default so creating variations doesn't clutter your teams list. Pin individual versions to Teams whenever you want, or toggle Show versions right from the Teams page.
- Multi-select and bulk delete versions directly from the Versions sidebar.

### Improved

- Redesigned the Versions sidebar with a wider layout, search and character filters, Best DPS and Original sorting, inline rotation previews, and rounded character portraits showing each member's constellation and signature refinement right on the portrait.
- Share comparison sheets open and update much faster by rendering directly to canvas, caching decoded icons, and encoding the watermarked PNG lazily in the background.

## [v1.42.2](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.42.2) (2026-11-25)

### Improved

- Team optimize runs faster when comparing weapons for a written rotation, especially when Sacrificial weapons are available.

## [v1.42.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.42.0) (2026-11-25)

### New

- Sacrificial weapons can reset Elemental Skills in written rotations. Add an optional E? to cast again when the Skill is ready and continue immediately when it is still on cooldown.
- The rotation writer shows how often the extra Skill played and lets you compare cast and skipped timelines. Compare ER with Sacrificial shows the no-reset target alongside the average with resets. Automatic ER uses the no-reset target.

### Fixed

- Mavuika’s Flamestrider Charged Attack finisher now counts when it ends a rotation. Follow-up actions also respect its hitlag and recovery.
- Vesna’s Charged Attack now requires an open Normal Attack combo, so the rotation simulator flags inputs that the game cannot execute.

## [v1.41.2](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.41.2) (2026-11-25)

### Fixed

- Burst scenarios progress now advances smoothly without jumping backward between weapons, rounds, or repair passes.
- Optimize rotation now uses your team's live ER calculator settings, Burst frequency, and constellations when scoring and confirming builds, drops rotations whose real builds fail requirements or lose DPS, and marks unconfirmed rotations that need more ER.
- Team optimize waits for automatic ER to update after switching rotations and explains in the Below current tooltip when current builds miss a requirement such as Min ER.

## [v1.41.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.41.1) (2026-11-25)

### Improved

- Team optimize runs noticeably faster and keeps the page smoother while searching, especially for alternative weapon and artifact set rankings and repeat runs.

### Fixed

- Team optimize no longer puts the main carry on an energy weapon like Favonius in round 1 just because a teammate's starting artifacts miss their ER requirement before that teammate has been optimized; when an energy weapon is genuinely needed, lower-damage supports now take it first.

## [v1.41.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.41.0) (2026-11-25)

### New

- Burst scenarios (Team optimize and KQM): compare using a character's Burst every rotation, every 2nd or 3rd rotation, or skipping it (with an optional replacement action such as N4), recalculating ER requirements and builds for each scenario and ranking them by team DPS.

### Improved

- Optimize rotation now shows your current rotation's length alongside its ER needs, so you can compare it directly with the suggested rotations.

## [v1.40.6](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.40.6) (2026-11-25)

### Fixed

- Team Optimize now ranks up to three 2-piece + 2-piece artifact builds per character alongside 4-piece builds. Select a pair to compare its team damage.
- Varesa's Skill charges now recharge one at a time. The rotation also ends Fiery Passion when she swaps out after a plunge that spent her Nightsoul points.

## [v1.40.2](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.40.2) (2026-11-24)

### Improved

- Team optimize is much faster with big inventories: Quick searches in full only the weapons that can come close to the best (Full still tries every one), and skips weaker copies of the same weapon.
- Team optimize stops at once when a member's minimum, like Energy Recharge, can't be reached with any of their weapons, and says how far off it is.
- A built-in Melt rotation for Mavuika, Citlali, Xilonen and Bennett.

### Fixed

- Artifact sets: turning every set off but one (or Only) now makes every build wear 4 pieces of it, instead of still allowing mixed sets.
- Mavuika: tapping her Skill during Nightsoul's Blessing switches form without extra damage or particles, and a cancelled Charged Attack no longer fires its finisher later.
- Faruzan makes particles only from Pressurized Collapses (5.5 s cooldown, C6 included), each going to whoever is on the field.
- Citlali's Nightsoul points no longer go past 100.

## [v1.40.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.40.0) (2026-11-24)

### New

- Weapons can be limited to the members you choose ("Usable by" on each weapon), in Team optimize and KQM: a Favonius is only tried on the members you want.
- ER is now an explicit choice, Automatic or Manual, in Team optimize and KQM. In Automatic, Favonius and other energy weapons show what they save each member right on their card, where their triggers can be set too.
- Rotation writer: a warning shows when the rotation waits for cooldowns (what waits, and how long), and the timeline can show every rotation played, with each wait where it happens.

### Improved

- Optional Bursts (Q?, Q/N3, EQ/E) count as every 2nd Burst in the ER calculator.
- Result cards are easier to read and show each member's ER requirement.
- Ticking weapons, members and sets in the weapon and set lists is instant.
- Rotation search no longer tries a held Skill on characters who can't hold it, and tries every Normal Attack length inside repeats such as 2[N1 C].

### Fixed

- Using a rotation no longer turns buffs such as Cryo resonance back on in your team settings: the rotation still times them hit by hit, shown as "From rotation".
- Manual ER stays Manual when the rotation changes.
- The ER calculator's dropdowns open on top of the calculator again.

## [v1.39.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.39.1) (2026-11-24)

### Improved

- Team optimize stays responsive on phones while it runs: the page no longer freezes for a second at a time.

### Fixed

- Cryo Traveler: Charged Attack: Freezing Ice without Stellar Radiance showed as a plain white Charged Attack. It now shows as Freezing Ice, in Cryo.

## [v1.39.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.39.0) (2026-11-24)

### New

- Team optimize results now show Top builds and Damage share, as the KQM tab does: the best team, then the best builds that change one member's weapon or set. Pick one to see it.
- After a run, pick a member to try its other weapons and artifact sets: each is ranked by team damage, and picking one shows the team with it.
- Team optimize turns on weapon and artifact set effects automatically where you haven't set them, and times set effects from the rotation, as KQM does. Anything you set yourself still wins.

### Improved

- Damage share by element now keeps Stellar and Lunar damage apart from their element's other damage (for example Cryo and Stellar Cryo, Electro and Lunar-Charged).
- The Optimize team dialog asks for the best build or all builds, instead of a number.
- Team optimize results header is quieter: a larger team DPS figure, and warnings, your picks and Undo equip as small labels beside it instead of extra lines.
- Team optimize results no longer jump while the members' other builds are ranked: a label shows the progress, and What raises team damage comes in once they are done.
- Team optimize results appear with a short animation.

### Fixed

- Clicking a Burst on the rotation timeline opens its hit when the hit lands after the member's next action.
- Arlecchino's Masque Normal Attack bonus and C1 now need 30% Bond of Life or more.
- Citlali's C1 Normal Attack bonus goes to the active member only.

## [v1.38.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.38.0) (2026-11-24)

### Improved

- Optimize team dialog redesigned: each member on one line with its sets, set effects, main stats and minimum ER (100% unless you set one), the inventory options side by side, and the weapons list opens at once.
- Artifact sets dialog is simpler: one switch per set in alphabetical order, set effects turned on right in the set's row (which also lets the optimizer use that set), and the 2-piece/4-piece choices under Advanced.
- Mixed builds (one or no set bonus) are always considered now: the optimizer keeps them only when they are better.
- A member's Constraints button opens just its minimum stats.

## [v1.37.4](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.37.4) (2026-11-23)

### Fixed

- Yae Miko's Charged Attack deals one hit per cast, as in the game (it was counted twice).
- Danica C2: her first swap-in of a fight plays Will to Protect (Maid: Royal Guard and a Storm Anchor) even without a full Will to Cleanse or an Anchor out, as in the game.

## [v1.37.3](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.37.3) (2026-11-23)

### Fixed

- Valeriy's Burst fires 21 shells, starting about 2 s after it's cast, as in the game (it fired too many, too soon). Its Impact Momentum gain starts with its turret too.

## [v1.37.2](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.37.2) (2026-11-23)

### Fixed

- Rotations: a character's buffs from their Skill or Burst now count only when the rotation uses that Skill or Burst. Before, a buff left on in the character's own settings could apply to a rotation without it, so some teams showed more damage than they would deal.

## [v1.37.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.37.0) (2026-11-23)

### Improved

- The KQM tab's Versions sidebar always shows Run all, so you can run every version again even when they're all up to date.

### Fixed

- Team optimize: opening a grouped attack row no longer crashes the page on some imported teams.

## [v1.36.2](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.36.2) (2026-11-23)

### Improved

- Beta V4 changes updated: Anastasya's Blessed Spear Stellar-Conduct and Stellar Swirl DMG is lower (hits 1–3 ×0.84, hits 4–5 ×0.88), and so are the 1st and 2nd hits of her Burst's Palestar Edict: Doom.
- Beta V4 changes updated: Danica's C2 Maid: Cleaner bonus is 500% of her ATK, casting her Skill again no longer refreshes a Storm Anchor already out, and her Skill particles drop once every 16 s.
- Beta V4 changes updated: Silverdawn refunds Energy once every 18 s and also works off-field, and Torrents of Spring's enhancement also comes from triggering a Stellar-Conduct reaction.

## [v1.36.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.36.1) (2026-11-23)

### Fixed

- Cyno's C1: a Judication now gives his Normal Attack SPD bonus on its own, without his Burst, as in the game; and Together We Rise passes once, to the first character switched in after him, who keeps it until it ends.

## [v1.36.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.36.0) (2026-11-23)

### New

- Optimize rotation now works on the Team optimize tab too: it tries thousands of rotations with your last run's builds and checks the best few with builds from your own artifacts and weapons.
- The enemy can be set as one that can't be frozen (Stygian Onslaught bosses by default): Hydro and Cryo still react, but it never becomes Frozen, so no Shatter or Frozen bonuses.
- Rotations: write N3-4 to play only the 3rd and 4th hits of a Normal Attack string, for when the string carries on after a Skill instead of starting over (for example N2 E N3-4).

### Improved

- Danica's Skill, Anchor Normal Attacks, Will to Purge, Burst and Entry Skill follow timings measured in the game, and her rotation says why her Anchor ran out when a swap-in couldn't refresh it.

## [v1.35.2](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.35.2) (2026-11-23)

### Fixed

- KQM share pictures name the artifact standard the builds used (Good, Great, Top, Perfect, Custom or Mixed) instead of always KQM Standards, and KQM's tooltips describe the new standards.

## [v1.35.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.35.0) (2026-11-23)

### New

- KQM artifacts now come in five standards: KQM Standard, Good, Great, Top and Perfect. Above KQM Standard, each artifact is built as the game makes one (4 different substats and 4 or 5 upgrades), so a build never has more substat rolls than five artifacts can hold (Top used to give 60; the most is 45). Perfect is the best set the game can make. Saved settings move to the nearest standard: run them again to refresh.
- Teams from other sites open with one link: preview, import, then run them on their builds or switch to your own (link format: stellaroptimizer.com/import-spec).

### Fixed

- What raises team damage: Level rows count the ascension that level needs, a talent at its ascension's cap shows no gain, and Wolf's Gravestone uptime counts as it does in the run's damage.
- Team optimize results now show for teams where a member uses a TC build.

## [v1.34.3](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.34.3) (2026-11-23)

### Improved

- Iansan: her Kinetic Energy Scale now restores Nightsoul points from the on-field member's movement, as in gcsim. Each action counts as 6 m of movement unless you write [movement=N] after it ([movement=0] for none), so her Burst's ATK bonus no longer drains away during a normal rotation.

## [v1.34.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.34.1) (2026-11-23)

### Fixed

- Energy Recharge calculator: what a rotation filled in no longer stays once the rotation stops giving it. Lowering a character's constellation now removes that constellation's Energy, and Favonius and energy weapon triggers update the same way. Open the KQM tab and run it again to refresh its builds.
- KQM Optimize rotation (Full): the better rotations found by every start stay listed while it searches, each compared with your rotation, a rotation no longer ends with a swap to someone who no longer plays first, and up to 25 are shown.

## [v1.34.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.34.0) (2026-11-22)

### New

- KQM Optimize rotation: a Full search. Besides your rotation, it tries every other member order and the built-in templates, searches from each until nothing nearby is better, then gets fresh KQM builds for the best ones and searches again with them. It finds the best rotation within reach of your plan. Quick still searches within a time limit.

### Improved

- KQM Optimize rotation can move a member anywhere in the order (a support played right before the character who catches its particles), bring a member back on the field to refresh a buff, and counts the damage stats a lower Energy Recharge need frees. You choose what it may change (order, coming back, attack strings, skills and kit options), and its best rotations are checked with their own KQM builds.

### Fixed

- KQM builds: Crystallize teams (like Navia's) now show the DPS they really get. An Archaic Petra the search was only trying used to pick up shards for the whole team, which read up to about 1.5% high.
- KQM builds: the result is always scored on the rotation its final weapons and sets play. When two builds each change the rotation in the other's favor, the one that's better on its own rotation is kept.

## [v1.33.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.33.1) (2026-11-22)

### Fixed

- Sucrose: the party's Elemental Mastery from her Mollis Favonius passive now applies only after her Elemental Skill or Burst hits. A rotation where she uses neither no longer gives it to the team.

## [v1.33.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.33.0) (2026-11-22)

### Improved

- KQM Optimize rotation: a cleaner look. Each rotation found is shown in full with its DPS gain and the Energy Recharge each member needs, the best ones show while it searches, and the page stays smooth during the search.

### Fixed

- Energy Recharge calculator: during a rotation, Energy particles now go to whoever is on the field when they land, so a support that uses its skill and swaps out quickly feeds the next character and lowers that character's Energy Recharge need. Turret and Favonius particles too, and the calculator shows each catcher's share when particles are split.

## [v1.32.2](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.32.2) (2026-11-22)

### Fixed

- Lohen: both hits of his Charged Attack in Masterstroke now gain Joy, so N1 CA N1 CA fills it for Etched Into Bone and Soul.

## [v1.32.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.32.0) (2026-11-22)

### New

- KQM Theorycrafting: Optimize, on the rotation's line, looks for a better rotation. It starts from yours, tries thousands of small changes (step order, actions, Normal Attack lengths, kit options such as how many beams a Charged Attack takes) with the builds of your last KQM run, and lists the best ones with their DPS gain and the Energy Recharge each member needs. Your main DPS keeps its Burst and field time. Use one, then generate builds again for it.

## [v1.31.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.31.0) (2026-11-22)

### New

- KQM Theorycrafting: “What raises team damage” now shows under the results too. It shows what one more KQM substat roll, talent level or character level on each member's KQM build adds to the team's damage, and it is saved with the run.
- Versions: choose which teams go in the share picture with tick boxes. The Versions panel and the share pictures also work better on phones.

### Improved

- Rotation writer: your “First rotation only” is now played before the start as a setup and not counted, unless you tick Counted. When you count rotations from the start, teams with a first rotation now count the main rotation; tick Counted to count the first rotation again.

### Fixed

- Team optimize with weapons: Thrilling Tales of Dragon Slayers tried on a member who doesn't hold it now only buffs the character who takes the field when that member leaves it, not everyone all the time. Press “Use this rotation” again on a saved rotation to update it.
- Nicole C6: every party member gets her A1 Guidance as soon as she is upgraded.
- A walk (WK) in a rotation now ends the Normal Attack string, so the next attack starts again from N1.
- Rotation timeline: Bennett's burst field now shows as his buff.
- Silken Moon's Serenade now triggers on elemental attacks that apply an element without dealing damage, such as Nilou's Tranquility Aura.
- Duplicate and New version: picking a member of the original team for a slot now works, and the members brought in keep their loadout.

## [v1.30.2](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.30.2) (2026-11-22)

### Fixed

- Importing a database now shows everything you imported: the Artifacts, Weapons and Characters pages open without the filters saved in the file, and your sort order is kept.
- Labels with a description show it only when you point at the label itself, not at the empty space next to it.

## [v1.30.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.30.1) (2026-11-22)

### Improved

- Team optimize is faster again on teams with big rotations, often by half or more: each member's search no longer starts with a slow warm-up step when your GPU does the search.

## [v1.30.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.30.0) (2026-11-22)

### Fixed

- Wriothesley C4: his Attack Speed bonus is now counted. In a Polestar Field (Radiance: Stellar-Conduct) he attacks 20% faster and the rest of the party 10%; outside it, an overflowing heal gives him +20% for 4 s on the field, or the party +10% for 6 s while he is off the field.
- Wriothesley C6 in Radiance: Stellar-Conduct: the Stellar-Conduct hit of his third Repelling Fist now gets the C6 CRIT Rate and CRIT DMG bonus, and Luster: Vaulting Fist makes its C6 icicle even after Icefang Rush ends.
- Anastasya's Lament for the Lost: with her in the party, a new Stellar Vortex now starts at Level 2 (at most once per second), as in the game.
- ER calculator: Varesa's C2 now also restores 11.5 Energy when her Volcanic Kablam hits, not only on her Plunging Attacks.

## [v1.29.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.29.0) (2026-11-22)

### New

- Team optimize: a Search setting in the Optimize team window. Quick, the default, narrows very large searches to the artifacts that can matter: much faster, and it rarely misses the best build (by a little when it does). Full always searches every artifact.

### Improved

- Team optimize runs are much faster: small searches now run on your GPU too, not only big ones. Runs on real inventories that took over a minute now take around 10 seconds.

## [v1.28.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.28.0) (2026-11-21)

### Improved

- ER calculator: Energy from constellations, passives, artifact sets and weapons is now filled into Bonus energy from the written rotation, for the member who gets it. This covers Mitya's C1, Yae's C1 and C4, Furina's C4, Xingqiu's C6, Raiden's Burst (from her Energy Recharge), Sara's A4, Venti's A4, the Scroll of the Hero of Cinder City 2-piece, The Dockhand's Assistant, Portable Power Saw and about 60 more.
- KQM Theorycrafting keeps the generated builds of your last 100 teams instead of 6, so a team you ran earlier still shows its results when you come back to it.

## [v1.27.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.27.0) (2026-11-21)

### New

- KQM Theorycrafting: Versions. From the Versions button next to Share, make versions of a team with members swapped, other constellations, or a signature weapon set to R1–R5 or left out. Each version is a team of its own with its own rotation, and every version runs under the original's KQM settings, so they compare like for like. Run them all in the background, edit a version's rotation in place, duplicate one, make any version the original, and share them all as one picture.
- Rotation writer: write hE[stacks=1] for Beidou's hold with one Polaris stack (hE alone holds for two).

### Improved

- ER calculator: turrets (Fischl's Oz, Raiden's Eye, Yae's Sakuras, Xiangling's Guoba, Nahida, Kokomi, Zhongli and more) now count the particles they actually make in the written rotation. A turret that needs the party's hits, ends early, or is replaced by its own Burst no longer counts a full duration of particles.
- ER calculator: Beidou's Polaris Energy and Diona's C1 Energy are now filled in from the written rotation, and Beidou's 1-stack hold counts as 1 stack for her particles.

### Fixed

- Raiden's Eye of Stormy Judgement now lasts longer for members whose attacks pause on hit (hitlag), as in game, so it strikes more often with hard-hitting on-field characters.
- Beidou's Lightning Storm bonus (A4) now starts when Tidecaller is released rather than when it hits.

## [v1.26.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.26.1) (2026-11-21)

### Fixed

- Team optimize no longer counts a weapon or artifact passive that needs a shield (such as Calamity of Eshu's) while the written rotation has no shield on that member, even when its switch was left on. For a rotation written before this update, press Use this rotation once more.

## [v1.26.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.26.0) (2026-11-21)

### Improved

- KQM Theorycrafting: with several refinements ticked for a weapon group, the builds now use the highest, and the lower ones are ranked for comparison (Battle Pass R1 and R5 ticked now builds at R5).
- Anastasya at C6: the rotation's notes now say when her Honor strike went unused because the others' Sealing ended before her Skill was tapped, and how to keep it.

### Fixed

- KQM Theorycrafting no longer runs out of memory on some teams whose rotation has random hits, such as Chasca with Ororon, Furina and Bennett.

## [v1.25.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.25.0) (2026-11-20)

### New

- KQM Theorycrafting can set each member's artifacts: every member in Setup has its own Artifacts choice (KQM Standard, Good, Great, Top or a custom number of rolls), and the Artifacts menu above still sets them all at once.

## [v1.24.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.24.0) (2026-11-20)

### New

- KQM Theorycrafting can lock a member's weapon: in Choose weapons, each weapon type has a Lock a weapon row. Every build of that member then uses the locked weapon, even if it isn't ticked, and the rest of the team is optimized around it.

### Improved

- KQM Theorycrafting runs faster, most of all for teams with many buffs (up to about half the time).

### Fixed

- Anastasya's ascension talent now adds 10% to the Stellar Swirl reaction multiplier (300% becomes 310%) instead of multiplying it, as the game does.

## [v1.23.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.23.0) (2026-11-20)

### New

- KQM Theorycrafting finds builds quicker by default: after the first round, each member only tries the weapons and artifact sets close to its best (and every one that helps the team or its Energy), and the rest are listed as screened out under the rankings. Search: Full in the setup tries every weapon and set in every round, as before.

## [v1.22.6](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.22.6) (2026-11-20)

### Fixed

- KQM Theorycrafting's rotation no longer lists, under an attack's parts, the effects of artifact sets and weapons the builds don't hold, so an attack is split only where something that counts for the builds differs.

## [v1.22.4](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.22.4) (2026-11-20)

### Improved

- A rotation note says when Danica's Skill drops no particles: both her Skills share one 14 s particle cooldown.

### Fixed

- Equip on Team optimize puts the artifacts and weapons on the characters even when a member uses a saved build: that member switches to its equipped build and the saved build stays as it was. Equip is also still offered after Save as builds.
- The Widsith plays the song picked in its switch in the rotation, instead of the average of the three.
- Arlecchino's C2 Balemoon Bloodfire lands right after she absorbs the directive, before her next Normal Attack, so in Melt teams it Melts and no longer takes the Cryo her Normal Attacks need.

## [v1.22.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.22.0) (2026-11-19)

### Improved

- The setting beside the rotation now says what it counts: Steady DPS (rot 3–4), the default, plays the rotation 4 times in a row and averages the last 2; First 1 to 6 rotations count from the start.
- The parts of a grouped attack name what sets them apart: who is on the field, then the buffs that differ, each with its owner's picture and the characters' own buffs first. The Show buff conditions switch is gone.
- Team optimize can copy the KQM Theorycrafting rotation, as KQM can copy Team optimize's, played at your own constellations. Neither button shows when the two rotations are already the same.
- The team page header is more compact, with a back arrow to your teams.
- KQM Theorycrafting: the passive switches in the weapon and artifact set choosers line up in columns.

### Fixed

- stellaroptimizer.com: Polestar Field, Radiance and other reaction buffs showed internal names instead of their text, in Team settings and when editing an attack.
- Team settings: buff descriptions no longer overlap the next column on wide screens.
- A member's Overview no longer shows an empty card when there is nothing in it.

## [v1.21.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.21.1) (2026-11-19)

### Improved

- Team optimize: an attack the rotation plays with different members on the field or different buffs up is now one row with its total. Open it to see each part, named by who is on the field.
- Each member's rotation header counts its hits, as the rotation writer does, and its damage says DPS.
- Attacks changed by hand after a rotation was played are marked "Attacks edited", and when playing the rotation again replaces those changes, the message says so (Undo is still there).
- Rotation text: names that aren't in the team are listed in one warning, warnings name members in full, and full-width commas and semicolons work as step breaks. "Hits per rotation" explains why some hits are fractions.
- Loadouts the app named itself show the character's name, as "Raiden Shogun Loadout".
- Deleting a team says that its rotations and its Team optimize and KQM results go with it.
- On phones, the button that leaves an artifact out of a team's runs is easier to tap.

### Fixed

- The Feedback button and pop-up messages no longer cover the Optimize team button.
- On phones, the written rotation uses the whole width of the screen.
- KQM Theorycrafting: the setup's time to defeat the Radiant Moongecko now matches the results.
- Closing the rotation writer keeps a "First rotation only" you haven't used yet, as it keeps the rotation, and Undo reverts both.
- Closing the team name window with Esc keeps the name you typed.
- An attack's buff conditions no longer show internal names.
- When the team uses saved builds, Team optimize's header says Current DPS instead of Equipped DPS.
- The "Could not copy" message can be closed, and goes away once the attacks change.
- Importing text that isn't a team shows a plain message.

## [v1.21.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.21.0) (2026-11-19)

### New

- Undo equip on Team optimize puts back the equipment and saved builds the team had before the last Equip.
- Export attacks and Import attacks move a rotation's attacks as JSON, and KQM Theorycrafting can copy Team optimize's current rotation into its own.
- Team export can download the team as a JSON file, and the export now includes both of the team's written rotations.

### Improved

- Written rotations are saved with their team: duplicating a team keeps them, with their opener and timing, and deleting a team removes them.
- When no team matches the search on the Teams page, a Clear filters button brings them back, and an imported team opens right away.
- The rotation writer's revert button just says Undo.

### Fixed

- KQM Theorycrafting counts the Energy restored by Bloodsoaked Ruins, Jadefall's Splendor, Lumidouce Elegy and Amenoma Kageuchi, so a member holding one of them needs less Energy Recharge.
- A new team no longer opens with the rotation of a team deleted before it, and deleting a team from its own page no longer shows an error.
- A Team optimize or KQM result is shown as out of date once the team's members or a member's requirements change.
- Importing a file that doesn't hold a valid team shows an error instead of adding an empty team.
- When copying to the clipboard fails, a message says so and the JSON can be downloaded instead.
- Team optimize says to add artifacts first when there are none to choose from, instead of running without any.
- Opening a team no longer counts as an edit in the Teams page's Last edit order.

## [v1.20.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.20.0) (2026-11-19)

### New

- Built-in rotations: "Templates" in the rotation writer, and the start screen of an empty rotation, list standard rotations for the main DPS characters (your team's own first). Picking one opens it in the writer.
- New rotation words: "WK" walks ("WK11f": 11 frames; Tartaglia's next Skill is his walking one), "HP" and "LP" are high and low plunges with "HP[collision]" for the hit on the way down (Xiao, Diluc), "CA[cancel]" cancels Arlecchino's Charged Attack before it hits, "CA[bullets=4]" fires Chasca's Shadowhunt after 4 bullets, "CA[weakspot]" aims at a weak point (Lyney, Prototype Crescent), and "D?/CA" dashes only when Wanderer's Descent is up, else a Charged Attack.

### Improved

- Rotation damage: Geo resonance now comes from shields, and Crystallize shards are picked up on dashes (Itto and Navia teams); Kazuha absorbs Pyro inside Bennett's field and his Burst's damage over time keeps the stats it was cast with; Bennett's field ATK goes only to the member standing in it.
- Finale of the Deep tracks its Bond of Life: heals wear it down, Fragment of Harmonic Whimsy stacks on each change, and Clorinde clearing her own Bond gives the full ATK bonus. Furina's Endless Waltz no longer heals twice when it is set off again.
- Kit fixes: Cyno's Mortuary Rite with Thundering Fury, Fischl's Oz after a cut-short Burst and her Skill waiting for Oz to leave, Clorinde's Night Vigil, Navia's Crystal Shrapnel, Itto's Superlative Superstrength before his Burst, Wanderer's Windfavored, Xiao's and Diluc's plunges, Chasca's Shadowhunt and Tartaglia's walking Skill.
- Team optimize and KQM respond faster: opening a member's attacks, switching to the KQM tab, and clicks while builds generate.

### Fixed

- Mitya's Talent tab shows the total of a Gradient Detonation.

## [v1.19.2](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.19.2) (2026-11-19)

### Fixed

- KQM Theorycrafting's Damage share follows the rotation that was played and counts each hit under the element it actually dealt, so the split by element and by attack matches the result.
- Hovering a passive, buff, attack or weapon on Team optimize and KQM Theorycrafting while its text is still loading no longer blanks the page: the tooltip shows a placeholder until the text arrives.

## [v1.19.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.19.1) (2026-11-19)

### Fixed

- A fight that starts with no energy no longer waits, in its first rotation, for what the Bursts would have made ready (Anastasya's Skills after her Burst, for example). What isn't ready is left out and the rotation goes on, as a player would, so teams like that defeat Stygian bosses much sooner in the estimate.
- The fight timeline names the Domovoy Sculptor's statue blasts, Lysis Shears' cannon HP loss and the Guardian Blade's heal, which read "Horns broken".

## [v1.19.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.19.0) (2026-11-19)

### New

- Time to defeat now follows the mechanics of five more Stygian Onslaught bosses, from the game files: the Battle-Hardened Domovoy Sculptor, the Guardian Blade of Drifting Snow, the Chimeric Winged Lion and both Secret Source Automatons. The fight timeline shows each one's states, wards, shields and backlash.
- Domovoy Sculptor: Radiance: Stellar Glimmer on it as it sculpts turns the sculptures into statues that explode on it and take its RES down, as the game does. Without Radiance it stays at 90% RES.
- Guardian Blade of Drifting Snow: its Ice Coffin at 81% HP is worn down by the team's Pyro, Electro, Anemo and Geo, or turned into a shield by Radiance. A coffin that holds 20 s gives it 10% of its HP back, and a second coffin follows.
- Chimeric Winged Lion: its Electro Ward is worn down by the team's reactions and by its own shockwave under Radiance. Breaking it brings the backlash, paralysis, flight and vortex.
- Secret Source Automatons: the Overseer Device's Sweeper Modes stop under Cryo hits and turn to Forced Counterstrike with Nightsoul's Blessing; Lysis Shears' shield holds until Nightsoul's Blessing fills its Adaptive Countermeasures.

## [v1.18.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.18.0) (2026-11-19)

### New

- Team optimize works out each member's Min ER from the written rotation with the ER calculator, as KQM Theorycrafting does. The run window shows the targets, "Calculate ER" opens the same side panel to adjust them, and a run works them out for the weapons each build holds. Typing a member's minimum keeps your own values instead.
- The fight timeline shows the team's damage in every 3 s, into a shield or ward too, and pointing at a bar shows the team's DPS in those 3 s.
- On KQM Theorycrafting, a weapon row says when its passive is counted ("Passive on", or the share of the fight it is on), and a pick lists how it changes the teammates' Energy Recharge, for example with Favonius particles.

### Improved

- KQM Theorycrafting keeps its own enemy, team buffs, kit switches and extra buffs, apart from Team optimize's, and never uses the switches or buffs of your own builds. A weapon passive switched off on Team optimize no longer changes KQM's results. The first time, KQM starts with a copy of Team optimize's.
- Clicking the rotation opens the rotation writer at once, and the rotation time and the number of rotations sit at the end of the rotation's line, in a menu.
- The rotation, setup and result sections each have their own colour, the toggles are redesigned, and Export and Import moved to the right of the header.

### Fixed

- Switching the enemy from a Stygian boss to Custom no longer keeps the boss's HP.
- The equipped team's DPS counts Wolf's Gravestone's passive as a run does, so it matches the result's DPS.
- On Team optimize, the rotation timeline plays Team optimize's own rotation, not KQM's.

## [v1.17.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.17.0) (2026-11-18)

### New

- "If ready, else" in written rotations: "Q/N3" (or "Q?/N3") uses the Burst when it is ready and N3 when it is not ("E/N2CA" does the same for a Skill on cooldown). The rotation's notes say when the alternative was played.
- KQM Theorycrafting keeps its own rotation, apart from Team optimize's, and plays it at the constellations set in its Setup. The first time, it starts as a copy of Team optimize's.
- Changing a constellation plays the written rotation again by itself (your own on Team optimize, the Setup ones on KQM), and a notice says how the rotation time and attacks changed. For example, Zibai's C1 fifth Stride no longer doubles the rotation time.
- Against the Radiant Moongecko, Team optimize picks builds with Disentangled's CRIT Rate and DMG Bonus in mind, so it no longer caps CRIT Rate without them.

## [v1.16.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.16.0) (2026-11-18)

### New

- Radiant Moongecko's fight is modelled from the game: its Moonstone Anchor's ward (9 layers of 4U Geo, 35 s) takes the team's damage, and breaking it moves 70% of the Geo DMG and 10% of the rest onto the boss (at most 40% of its HP). Radiant Cocoon lowers the team's CRIT Rate and DMG until it is healed to full, then Disentangled buffs it for 15 s.
- For the Moongecko, the enemy box shows how long the team takes to break the ward (estimated from the rotation's Blunt hits) and when it is healed out of the cocoon; both can be changed.
- The fight timeline shows the team's DPS over the fight, so you can line up Bursts with the boss's weak moments.
- Stygian Onslaught fights start with no energy, as in the game: the first rotation is counted without its Bursts. "Energy at the start" in the enemy box switches it to full energy.
- Wolf's Gravestone's passive (enemies under 30% HP) now counts for the part of the fight it is actually on, in Team optimize and KQM, whenever the enemy has HP.
- Write a repeated group once with its count: "4[N5 CD]" (KQM's notation) or "4N5CD".
- Varesa's rotation notes explain why a Burst or Skill waited.

### Fixed

- The ER calculator updates by itself when the opener or timing settings change, not only the rotation text, and no longer assumes an energy weapon the build may not hold (Sandrone showed 100%).
- With a Burst every 2nd or 3rd rotation, the other rotations still play short Bursts like Varesa's Volcanic Kablam and Flins' Thunderous Symphony.
- Boss descriptions show the right element and reaction icons.
- While the GPU optimizer runs, progress shows as a share instead of a huge combination count.
- "What raises team damage" says its rows are one average substat roll.

## [v1.15.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.15.0) (2026-11-18)

### New

- Stygian Onslaught bosses as the enemy: pick one from a catalogue with each boss's icon, HP, RES and the game's description, at Fearless or Dire, and its level and RES are set at once. The enemy editor is redesigned around it: a custom enemy or a Stygian boss.
- How long your builds take to defeat the enemy, beside its HP in Team optimize and KQM Theorycrafting. Wavebinder's Courage, drinks and Valiant Assaults are counted, so Stellar Glimmer teams face fewer of them; for now the other bosses are mostly their HP divided by the team's DPS.
- A fight timeline under the results: the boss's states, its HP and Wavebinder's Courage over the fight. Point at a moment (or click to pin it) to read its HP, Courage, RES, the team's DPS there and what its shield has taken.
- A custom enemy can have HP too (type 20M, 1.5B or 20,000,000) to see how long the builds take to defeat it.
- Team optimize: choose whose artifacts the team may borrow, as the solo optimizer can.
- Team optimize shows the enemy as KQM Theorycrafting does, and its results now include the rotation timeline, played with the result's weapons and artifact sets.
- The rotation writer is redesigned: the rotation is coloured as you type, with unknown words underlined; the name and action chips insert into the box you're typing in, First rotation only included; a How to write it sheet; and one chip for the time spent waiting for cooldowns.

### Improved

- KQM Theorycrafting's setup shows the enemy beside the members, with its HP and time to defeat as figures.
- A pinned moment on the writer's timeline is shown once, and Hits per rotation names each attack once, with its other parts (Stellar-Conduct, DoT) under it.
- Rotation notes say when Danica's E ends Maid: Royal Guard and her Burst's party ATK, and how to set Sandrone's condensed beams (CA[beams=N]).

### Fixed

- Anastasya's Blessed Spear N3 can be cancelled by a dash or her Skill almost at once, as in footage.

## [v1.14.3](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.14.3) (2026-11-17)

### Fixed

- Danica's Elemental Burst cooldown starts 0.4 s into the cast, as in the game, so her Bursts are 18.4 s apart in a written rotation.
- Anastasya's Lament for the Lost adds 1 Polestar Field stack instead of 2, as in the latest beta.

## [v1.14.2](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.14.2) (2026-11-17)

### Improved

- KQM Theorycrafting generates builds about 30% faster.

### Fixed

- Phones: the character picker's Done button no longer hides under Android Chrome's bottom bar, and it sits beside the pick count.

## [v1.14.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.14.1) (2026-11-17)

### Improved

- KQM builds now use 10/10/10 talents by default, as the current KQM Standards do. If you pick 9/9/9 instead, new teams start with your last pick.
- Phones: every team tab is in view (Team optimize and KQM were off-screen), Feedback moved into the menu and footer so nothing covers the Optimize team button, "Use this rotation" stays at the bottom of the screen, and attack lists stay folded after you apply a written rotation.
- Phones: the character picker shows each pick's team order and no longer opens the keyboard, timelines show avatars so the chart has more room, ER targets are no longer cut off, and the home page shows your inventory as compact tiles.

### Fixed

- Team optimize: the Optimize team button stays usable when every member is switched off, so you can turn them back on (it used to lock).
- Team optimize says when every member is on a TC build, and warns when a member has no artifacts to choose from.
- The rotation summary shows waits as written (W1f), not as long decimals.

## [v1.14.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.14.0) (2026-11-17)

### New

- The KQM tab is now three clear steps: 1 Rotation, 2 Setup and 3 Team builds, with the team's builds raised as the result.
- Damage share beside Top builds: each member's share of the team's damage, and the damage by element.
- The rotation timeline under the KQM results, played with the builds shown. Click an attack to see its damage and the buffs during it; an action with several hits (Mitya's Gradient Detonation) lists them as tabs, most damage first.
- Pin a moment on the timeline to see each member's stats then and what every buff gives at that moment ("Elemental Burst +400 ATK"), with the time it has left.
- An empty rotation now starts with a choice: write the rotation, or add attacks yourself (or import one).
- Rotations can swap a member in and straight out: write "Danica" (or "Danica entry") on its own to play just her Entry Skill, and the rotation says why when no Entry happens.

### Improved

- KQM builds now assume C2 for standard 5★ characters (Jean, Diluc, Mona, Keqing, Qiqi, Tighnari, Dehya, Mizuki) and C1 for the 5★ characters in the free constellation event; other 5★ stay at C0 and 4★ at C6. Each can still be changed in Setup.
- Top builds show only what changes from the best build, or every member's gear with the All gear switch.
- The run summary above the results is shorter: weapons and artifact sets read Default or Custom, and the ER target Auto-calculated or Custom.
- An attack's buffs read as where they come from and what they give ("Elemental Skill −30% Electro RES"), with the condition in the tooltip. Effects the hit doesn't use are faded, buffs with no effect are folded into one list, and the enemy's aura when the hit lands is shown.
- A buff that only counts together with another is listed once, on the one that gives the effect, with the other's setting on it.
- The detailed timeline has a full-screen button, and clicking a bar there pins its moment instead of closing the window.
- The On field setting shows only when attacks were added by hand: a written rotation already says who is on the field for each attack.

## [v1.13.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.13.0) (2026-11-17)

### New

- Share → Constellations: compare each member's constellations by team DPS and their own DPS. Write another rotation for a constellation that plays differently (it carries to the higher ones), then make every member's chart with one click.
- Constellation investment, the Team tab of the Constellations picture: the team's best constellations at each cost, counting copies (a 5★ is 1 at C0, each constellation 1 more). Rotations for combinations of constellations can be set under Advanced.
- The ER calculator, redone: members as tabs, every setting in clear sections, a bar showing where each member's energy comes from against what its Bursts cost, its own Thunderous Symphony or Kablam count, and a tip for each character.
- KQM Setup: choose the artifact standard: KQM Standards' 20 distributed rolls, or 25, 30, 40 or a custom number for better-farmed builds. The setup, the run summary and each build show it.
- A Feedback button at the bottom right: report a bug or share an idea, with screenshots (add, drop or paste them).

### Improved

- Rotation timeline: a scrollbar you can see, one pin shared with the detailed view, Escape to unpin, a legend for the buffs, and a detailed view that no longer jumps while you scrub.
- Share: the team card shows the team as you picked it (another weapon or sets, a top team), and the charts' character art stands beside the bars, sized and centred for the list.
- Sandrone's Charged Attack fires 3 beams at every constellation unless the rotation says otherwise (CA[beams=6] from C1), so a rotation plays the same at C1.
- The ER calculator counts per rotation as the KQM run plays it (the written rotation's own length).

### Fixed

- Weapon groups with several refinements ticked (R1 + R5) build at the group's usual refinement (Battle Pass R1, 4★ standard wish R5) and show the others as compared rows; the weapon chart's 100% is at that refinement.
- ER calculator: the written rotation fills Skill uses and options correctly for more characters (Kazuha, Arlecchino, Cyno, Wanderer, Xilonen, Tartaglia, Amber, Alhaitham, Wriothesley and others), counts Ineffa's C4 Energy and fills in Exaiphanes Blade's triggers.
- Thrilling Tales of Dragon Slayers: with a written rotation, only the wielder's switch-outs give its ATK (once every 20 s, to the member who comes in).
- Flins: the rotation says when an E comes after Manifest Flame has ended (it starts it again and the next Q is a full Burst). Two Thunderous Symphonies fit at C0, three from C1.
- Anastasya's and Danica's talent and constellation icons are the game's own.

## [v1.12.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.12.0) (2026-11-17)

### New

- Share your KQM results as pictures for Discord, Reddit or X (the Share button above the results): a theorycrafting team card with each member's weapon, sets, damage share, field time and Energy Recharge and the rotation, and weapon and artifact set charts for each member, measured against the best weapon from the default list. Every picture notes the version and the date, and pictures with beta characters, weapons or sets are marked as beta.
- Weapon groups can count several refinements at once, for example R1 and R5: builds use the highest, and the rankings and weapon charts show each weapon at the others too. Favonius, Sacrificial and the other 4★ standard wish weapons now have their own group (R5 by default).

### Improved

- "Opener counted" sits beside the rotation count in the KQM run settings: the same switch as the writer's "Counted" for First rotation only.

## [v1.11.2](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.11.2) (2026-11-16)

### New

- Anastasya C6: her Honor strike (Doom's third attack at 250%, with every member's Accolades) is used by tapping her Skill while the others are still Sealed, with no cooldown, so write it right after her Burst: "hE Q E N5D N5D E E E".
- You can stop Anastasya's Doom after two stages and swap: the next rotation starts with her hold Skill again.

### Fixed

- Anastasya: one Blessed Spear N5 string ends the others' Sealing, leaving the field ends the Blessing of Honor and Doom, and a hold Skill ends the Blessing of Love, as in the game.
- Danica: her Skill ends her Maid form and her Burst's buff window, as in the game; use her Skill before swapping back in for her Burst to keep Royal Guard. A Burst cast first now also enhances a later Will to Purge, its DMG bonus multiplies the base DMG, and her C2 Toast counts once.
- ER calculator: Danica's C1 and C4 Energy is counted from the written rotation.
- Mitya: his C4 strike gets C6's 115% with a Steady core and counts Beacons across Skills; his detonation and hold Skill no longer count Beacons the game doesn't give.
- Odette: her C6 self Elevation needs her Dance Double out, Snow Swan's Dream starts when her Burst is cast, and the Double's Stellar moves last until it leaves.

## [v1.11.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.11.1) (2026-11-16)

### Fixed

- Danica and the Tsaritsa follow the 7.3 beta (7.2.52) kit changes: the Tsaritsa ascends with CRIT DMG (38.4% at 90) instead of CRIT Rate, has higher Blessed Spear and Palestar Edict: Doom Stellar Glimmer multipliers, an 18s Burst cooldown, 10% Stellar Swirl base coefficient (A4), 50% Love Stellar Glimmer CRIT DMG (C2), 200% C6 Triumph and 250% C6 Doom multipliers, and keeps C6 Honor's 20% Elevation after teammates unseal.
- Danica's Maid: Royal Guard burst ATK buff is 10% up to 400 at Lv10 (18s Burst cooldown, 16s Will to Protect cooldown), C1 Royal Guard burst boost is 100%, C2 is reworked (10 Let Us Toast stacks at 80% ATK, up to 2 at 350% ATK in Maid: Cleaner, and a once-per-combat 150% Cleaning Decree Will to Purge hit), and C6 grants 15% Stellar-Conduct Elevation.

## [v1.11.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.11.0) (2026-11-16)

### New

- Weapons now follow your written rotation: for 4★ and 5★ weapons, timed buffs, stacks, their cooldowns and weapon damage procs (Skyward, Prototype, The Flute, Kagotsurube Isshin and more) count from the hits and actions that trigger them.
- Weapons that react to healing (Song of Stillness, Tidal Shadow, Dialogues of the Desert Sages and others) now count heals from Diona, Qiqi, Yaoyao, Charlotte, Chevreuse, Sayu and Iansan, and heals by Max HP % (Gaming, Furina, Neuvillette, Wriothesley, Lyney).
- ER calculator: Energy from Amenoma Kageuchi, Everlasting Moonglow, Kitain Cross Spear, Katsuragikiri Nagamasa, Frostbreath and other energy weapons is counted from the written rotation, and Favonius below R5 procs less often, as in the game.
- The rotation writer reads KQM's Mavuika notation: C3 holds her Flamestrider Charged Attack for 3 spins and F waits for its finisher, as in "C3FD C3FD CF".

### Fixed

- Navia's Verdict gets its Seals from the Crystallize shards she and Gorou pull in.
- A Thousand Blazing Suns' Nightsoul boost counts for the wielder's hits during Nightsoul's Blessing, and the Ring Mavuika leaves when she swaps out keeps hitting.
- Frostbreath's ATK buff lasts only as its wielder's Cryo- and Hydro-related reactions keep it up.
- The Unforged, Summit Shaper, Memory of Dust and Vortex Vanquisher build their Golden Majesty stacks from the wielder's hits instead of always counting 5.
- Attacks that take their stats when cast (Xiao's Skill, Zhongli's Stone Stele and others) now count weapon and set buffs that were up at the cast.
- Amos' Bow gives Ganyu's Frostflake Bloom its 4 stacks for the arrow's flight.
- Tulaytullah's Remembrance, Song of Broken Pines and Cashflow Supervision speed up Normal Attacks in the rotation.
- KQM: weapon buffs a rotation can't show (Talking Stick, Wine and Song, Prospector's Drill and others) are no longer counted by default, and weapons such as Mistsplitter Reforged, Azurelight and Haran Geppaku Futsu count only what the member's attacks can give.

## [v1.10.2](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.10.2) (2026-11-16)

### New

- KQM: the ER targets from the ER calculator now apply by themselves when you use or change the rotation; there's no need to open Calculate ER and press Apply. Targets you type by hand stay until the rotation changes.
- ER calculator: the random Energy from each member's Normal and Charged Attack hits is now counted from your written rotation (in Bonus energy).

### Fixed

- The rotation's steps on the page keep each name and its actions on one line; on Windows the actions sat slightly higher than the names.

## [v1.10.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.10.1) (2026-11-16)

### New

- The rotation writer is wider and split into clear sections: the rotation, its time and timeline, and hits per rotation.
- The Rotations setting (Repeating, or the first 1–6 from the start) is now on the page beside the rotation; changing it updates the rotation in use.

### Fixed

- KQM tab: teams with Flins no longer crash with "Unexpected Error Occurred" when the ER targets come from the calculator.

## [v1.10.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.10.0) (2026-11-16)

### New

- Rotation writer: choose whether to count the repeating pace or only the first 1 to 6 rotations from the start, with every cooldown ready (as in a timed challenge's first rotation). Team optimize and the KQM tab use the same choice.

### Fixed

- KQM tab: builds can now pair two sets with the same 2-piece bonus, such as Gladiator's Finale + Shimenawa's Reminiscence (ATK) or Wanderer's Troupe + Gilded Dreams (Elemental Mastery).
- A rotation that opens by waiting for a cooldown now shows the wait at its end instead of its start.
- Mitya: when his second tap E comes too late to switch his Detection Core, the writer says it is a new Skill and why it waits.
- The rotation writer's button is now called "Write rotation".

## [v1.9.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.9.1) (2026-11-16)

### Fixed

- Rotation writer: ping now sets the swap time instead of delaying every action. A swap waits for the server, so it takes about twice your ping (100 ms is 12 frames, the KQM standard), and attacks, Skills and Bursts keep their own timing.
- The Human timing preset is gone: type your ping instead, or use the KQM standard button to go back to 12 frames.
- ER calculator: Flins' particles now come from his Manifest Flame normal attacks (one every 2 s), Thunderous Symphony counts as its own 30-Energy Burst next to his 80-Energy one, and his C1 gives 8 Energy on the party's Lunar-Charged.
- ER calculator: a Burst cadence you set by hand no longer counts Thunderous Symphony or Volcanic Kablam on top of it.
- Prototype Amber's Energy now counts once per Burst of its wielder.
- KQM tab: Deathmatch now counts a single opponent (ATK +24% at R1) instead of the bonus for two or more.

## [v1.9.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.9.0) (2026-11-15)

### New

- The KQM ER calculator now fills in each member's field time, skill uses, Burst cadence, particle catcher and Electro resonance from your written rotation; anything you change yourself stays, and "Use rotation" brings the rotation's values back.
- Timeline: weapon and set effects that last the whole rotation now show as gold lines and are named at each moment, instead of only inside "Always on".

### Fixed

- Long written rotations no longer lose attacks past the 40th per member, which cut their damage (for example Emilie's Burning and Lumidouce Case hits). Use your written rotation again to update a saved team.
- Clash of Kings' ATK and Elemental Mastery bonus now lasts 6 s after the wielder's Skill (once every 12 s), and a Charged Attack hit while it's up adds 6 s once; it was counted for the whole rotation.
- KQM tab: the timeline shows the set effects KQM counts by rule (such as Disenchantment in Deep Shadow), and buff lists no longer show sets a build doesn't wear.
- Sandrone's Charged Attack after a pause now includes its wind-up, so rotations with waits are timed correctly.
- Varesa's plunges now deal their falling hit.
- ER calculator: Durin's Skill counts the Energy it restores, Varesa's Volcanic Kablam counts as her 30-Energy short Burst, and Sandrone starts at 5 particles and 5 bonus Energy.
- The rotation's wait note now says when it waits for cooldowns left from the previous rotation.

## [v1.8.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.8.0) (2026-11-15)

### New

- KQM builds now find team setups where one member hands a set to a teammate (for example Danica taking Tenacity of the Millelith from Odette), worth up to a few percent more team DPS.
- Shields now count in rotations: Angelos Heptades, Starcaller's Watch, Fractured Halo and the weapons and sets that work while shielded (The Bell, The Unforged, Summit Shaper, Memory of Dust, Vortex Vanquisher, Calamity of Eshu, Retracing Bolide) turn on while your team's shields are up, and Beacon of the Reed Sea's HP bonus while you're not shielded.
- Rotation writer: write CA[beams=2] to choose how many beams Sandrone fires in a Charged Attack (up to 3, or 6 from C1).

### Fixed

- Fischl's Skill summons a new Oz whenever it is ready, even while Oz is still out (after a Sacrificial reset, or with her Burst's Oz up); it only calls Oz back while on cooldown. Fischl teams were counted up to 16% low.
- Bloom, Hyperbloom and Burgeon deal damage at most twice every 0.5 s per character, as in the game; Hyperbloom teams were counted too high.
- Alhaitham's Projection Attacks follow their in-game cooldown (his hitlag lengthens it), so they no longer use up the Electro and Hydro that Lunar-Charged needs.
- Sandrone releases her Charged Attack right after her last beam, so her rotations are about 1 s shorter and her DPS is higher.
- Zhongli's stele now resonates with Lunar-Crystallize's Moondrifts, recasting Albedo's, Ningguang's or Itto's construct no longer counts it twice, and Chiori's A4 triggers on every construct created.
- Rainbow Serpent's Rainbow, Tidal Shadow and Song of Stillness now turn on when the rotation triggers them.
- Freminet's Pressure Level now builds correctly when a Normal Attack string starts just before his Burst's Stalking ends.
- With two non-Moonsign members, Ascendant Gleam now comes from the latest one to use a Skill or Burst.
- A team's only Hexerei member now gets its Witch's Homework bonuses (for example A Day Carved From Rising Winds' CRIT Rate); Secret Rite effects still need two Hexerei.

## [v1.7.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.7.0) (2026-11-15)

### New

- The ER calculator counts every energy weapon from its game text (Lumidouce Elegy, Dialogues of the Desert Sages, Tome of the Eternal Flow, Frostbreath and more), each at most once per its cooldown.
- The ER calculator counts The Exile's 4-piece: 6 Energy to each other member per Burst of the wearer.
- The rotation writer shows the time per rotation as Team Optimize and KQM count it, and when a rotation has to wait for a cooldown, how long it takes without waiting and what it waits for.
- The KQM tab's timeline shows the weapon and set buffs of the builds shown, each named by its weapon or set.
- The timeline fits a phone in landscape: the detailed view opens full screen and the writer is one column.
- The weapon chooser in Team optimize has a None button: untick everything, then tick just the weapons you want.

### Fixed

- Heart of the Furnace's 4-piece now needs the wearer's own Stellar Glimmer hits or reactions and lasts 12 s; it was counted all rotation whenever anyone in the team made Stellar reactions.
- Instructor's 4-piece now needs the wearer to trigger the reaction while on the field.
- Shimenawa's Reminiscence lasts 10 s after the wearer's Skill on the field; it was counted all rotation.
- Gilded Dreams' 4-piece now counts in KQM, for 8 s after the wearer's own reactions (once every 8 s); KQM always had it off.
- Disenchantment in Deep Shadow's CRIT Rate now counts while Superconduct or the Polestar field is on the enemy; it never counted.
- Finale of the Deep Galleries counts only for characters without Energy (Skirk, Mavuika), and its two halves lock each other out for 6 s; it was counted for everyone.
- Scroll of the Hero of Cinder City: Spread counts as Dendro only, and Hyperbloom and Burgeon now trigger it.
- A Day Carved From Rising Winds needs the wearer's own Normal, Charged, Skill or Burst hits and lasts 6 s; it was on for everyone.
- Crimson Witch of Flames: each Skill refreshes all its stacks, as in the game.
- Deepwood Memories is triggered by the wearer's Skill and Burst hits of any element, not by Dendro hits.
- Nymph's Dream counts one stack per kind of attack the wearer landed on the field in the last 8 s; it was counted at 3 stacks.
- Long Night's Oath stacks come from the wearer's Plunging, Charged and Skill hits on the field, 6 s each, up to 5.
- Legacy of the First Chronicle gives one Starspark per Normal Attack; it was counted twice.
- Martial Artist lasts 8 s after the Skill and Maiden Beloved 10 s after the Skill or Burst; they were counted all rotation.
- Lavawalker, Thundersoother and Blizzard Strayer count hit by hit from the enemy's element at that hit, KQM's candidate sets too.
- A set's switch turned on by hand no longer keeps its effect on all rotation when the rotation never triggers it (for example, Viridescent Venerer's shred of an element nobody swirls).
- Without a written rotation: Aubade of Morningstar and Moon counts for members that make no Normal or Charged Attacks, Husk of Opulent Dreams only for Geo characters, and Berserker, Brave Heart and Tiny Miracle are off.
- Team Optimize counts a rotation's real pace: a rotation that uses a skill faster than its cooldown allows was counted at its first, fastest time.
- KQM: a character you set to use their Burst every 2nd or 3rd rotation in the ER calculator now does so in the played rotation, instead of waiting for it every time.
- The rotation text now understands character names in your language (Russian, Chinese and so on), and a rotation written without arrows between characters is read correctly.
- The timeline no longer disappears behind the hit cards on a laptop screen at 100% zoom.

## [v1.6.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.6.0) (2026-11-15)

### New

- Your data now live in the browser's database (IndexedDB) instead of local storage, so the 5 MB storage limit is gone. Everything moves over by itself on your first visit, and every entry is checked before the old copy is removed.
- Saving happens in the background and no longer stalls the page. If a save ever fails, a notice says so and leaving the page asks first.
- Saved KQM results take about a fifth of the space they did.
- The rotation writer's hit cards show each attack in its own colour, as the rotation panel does.

### Fixed

- Sandrone's Stellar-Swirl charged beam used the Stellar-Conduct multiplier; it now uses its own, higher one.
- Exaiphanes Blade's ATK bonus at R4 and R5 is 32% and 40%, as in the game.
- DEF reduction is capped at 90%, as in the game.
- Team buffs from elemental resonance and reactions say so in their tooltip, instead of naming the active character.
- Theorycraft: when no substat distribution meets your stat filters, your substats are kept and a warning says so; they used to be overwritten.
- Optimize: a target that adds up to nothing (for example, its talent conditional is off) can't be started, and the button's tooltip says why.
- Team import: errors show in the import dialog, and pasting a character's multi-target setup tells you where to import it.

## [v1.5.5](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.5.5) (2026-11-15)

### New

- Rotation writer: point at any moment of the timeline to read it (who is on the field, the enemy's aura, stacks, the hit there and its damage), and click to pin it. "Detailed timeline" opens a large window with the enemy's aura, every stack and resource over time, each member's buffs, the damage as it adds up, and a card for each member showing their stats, stacks and buffs at that moment.
- The Teams page is redesigned: each member is a game-style card with their weapon, artifact sets and main stats, hover any of them for details, and every team shows its elemental resonance.
- KQM Theorycrafting: Instructor and The Exile can be chosen, counted by KQM Standards for 4★ artifacts (lower main stats, 0.8 of the substats and 2 fewer distributed rolls for each 4★ piece, one 5★ off-piece).
- KQM Theorycrafting: each weapon group's refinement (R1 to R5) is chosen right in the setup.

### Improved

- Rotation writer: each member's hits are cards with every attack's share, and the notes fold behind one line.

### Fixed

- KQM Theorycrafting: the rotation preview and timeline on the KQM tab play at the constellations set in KQM Setup, not your own.
- Heretic's Molten Blade counts only after its wielder's Elemental Skill while they are on the field, not for every hit.

## [v1.5.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.5.0) (2026-11-15)

### New

- KQM Theorycrafting: the attacks of the rotation played for the builds open to show each buff up during the attack, what it gives and how much it adds, and the hit's stats, all for the builds shown. Picking other equipment in the results updates the rotation's attacks and damage.

### Fixed

- Moonpiercer's ATK counts only when its wielder triggers Dendro reactions itself, as for Sapwood Blade and Forest Regalia, so it no longer ranks first in teams without Dendro.
- KQM Theorycrafting: a weapon that changes a teammate's Energy Recharge requirement (Favonius) is scored with that teammate's artifacts built again, so the Energy Recharge it frees turns into damage, and picking another weapon never leaves a teammate short of its Energy Recharge.
- KQM Theorycrafting: an attack opened before a run, or with an older run, no longer shows its buffs loading forever.

## [v1.4.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.4.1) (2026-11-15)

### Improved

- KQM Theorycrafting: the setup has a Weapons and artifact sets section. Battle Pass, 4★ event wish, 5★ standard wish and 5★ event wish weapons switch on and off right there, each showing the refinement it counts at; Choose weapons and Choose sets pick them one by one.

### Fixed

- The Widsith counts the average of its three songs, for 10 s each time its wielder takes the field (once per 30 s), instead of always its ATK song. Its passive also has an "Average of the three" option.

## [v1.4.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.4.0) (2026-11-15)

### Fixed

- Rotation writer: tapping Mitya's Skill again to switch his Detection Core between modes no longer detonates his Gradient Beacons, so his next Charged Attack in Overload is a Gradient Detonation that spends them. As in game, only a Steady core detonates them: when it ends, or when his Skill is tapped or held anew after its cooldown.

## [v1.3.3](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.3.3) (2026-11-14)

### New

- KQM Theorycrafting: Top teams, under the member inspector: the best team, then the best teams that change one member's weapon or artifact sets, each with its team DPS and how far it is from the best. The member that changes stands out; pick a team to see it. The top 50 open in a window.

## [v1.3.2](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.3.2) (2026-11-14)

### New

- Rotation writer: a wait while Mualani surfs in Nightsoul's Blessing builds Wave Momentum, as walking does in game, so "E W90f N1" plays a Surging Bite. Waits can now be written in frames: W90f is 90 frames.
- KQM Theorycrafting: member cards show the weapon and artifact sets of each build, and the constellation as a badge.

### Improved

- KQM Theorycrafting generates builds about 4 times faster, with the same results.

### Fixed

- KQM Theorycrafting now counts what a set or weapon does in the rotation before it is picked, so sets like Viridescent Venerer are chosen when their effect helps the team (Stellar Swirl teams no longer stay on Blizzard Strayer).
- KQM Theorycrafting: picking another weapon or set in a result plays the rotation again with it, so the buffs and debuffs it gives the team are counted.
- KQM Theorycrafting gives a weapon the game has one copy of (Exaiphanes' Blade and other quest rewards) to one member at most.
- Rotation writer: Mualani's surfing jumps, dashes and bites no longer delay her next Skill, so every rotation plays its Surging Bites.
- Epochal Advent's 4-piece bonus counts while the wearer is off the field again.

## [v1.3.1](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.3.1) (2026-11-14)

### New

- KQM Theorycrafting: picking another weapon or set now updates the team DPS and every member card, and picks for several members add up.
- KQM Theorycrafting: each member card shows how many rolls went to each substat (hover for fixed, added and total); the same line sits next to Artifact totals.
- Rotation timeline: each swap now shows as its own block before the next member's actions.
- Frame data: actions that change in a mode or stance (Zibai's Spirit Steed's Stride, Wanderer's Windfavored attacks, Raiden's Musou Isshin and more) have their own rows, so editing one no longer changes the other.

## [v1.3.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.3.0) (2026-11-14)

### New

- KQM Theorycrafting (Beta): a new tab on every team. It builds each member from KQM-standard artifacts and the weapons you allow, for the team's rotation, and ranks the sets and weapons for each member. Runs keep going in the background, and the last result is still there after a reload.
- Team Optimize: write a rotation as text, like “Odette EE -> Mitya E -> Sandrone Q”. It is played out with each character's frame data: cooldowns, energy, reactions and when buffs are up.
- Team Optimize has a cleaner look, with details in tooltips, and “What raises team damage” now stays with the saved result.

### Fixed

- Every character released or buffed since 5.0 now follows the game text at every constellation.
- Many older characters' buffs and constellations now follow the game text too.

## [v1.2.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.2.0) (2026-11-11)

### New

- Team Optimize: exclude artifacts from a team's optimization. Press ⊘ on an artifact in a result, or find artifacts by set, slot and main stat under Optimize team → Excluded artifacts, where each can be used again.

## [v1.1.6](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.1.6) (2026-11-11)

### Fixed

- Optimize and Team Optimize keep running at full speed when the tab is in the background or the window is minimised.
- Anastasya: her C2 and C6 bonuses now show their Stellar Swirl lines too (the damage already counted them).

## [v1.1.2](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.1.2) (2026-11-09)

### Improved

- Danica and the Tsaritsa follow the latest beta data: the Tsaritsa's Palestar Crown and her burst's Stellar Glimmer bonus are lower.
- The upcoming artifact sets have their official names, Epochal Advent and Empyrean Sojourn.

### Fixed

- Epochal Advent's 4-piece bonus only counts while the wearer is on the field, as in the latest beta.

## [v1.1.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.1.0) (2026-11-09)

_Build cards_

### New

- Build card: a picture of a character's build to download or copy, from the character page or a team member's page. It shows the character's art, constellation, talents, weapon, artifacts with their Roll Value and Crit Value, the artifacts' totals and the character's own stats.
- Choose which substats count toward a character's Roll Value on its build card; the others are dimmed.
- Team card in Team Optimize results: the team's DPS and rotation, then every member's build card with its share of the damage, in one picture.

## [v1.0.0](https://github.com/s-naveen/stellar-optimizer/releases/tag/v1.0.0) (2026-11-09)

_The first Stellar Optimizer release_

### New

- Team Optimize: optimize the whole team's artifacts and weapons for one rotation, with energy weapons, member swaps, the closest build when a requirement can't be met, and the next best team builds.
- Improve tab (formerly the Artifact Upgrader), with a built-in substat value and a what-to-farm strip.
- One-click theorycraft of any build, with its best roll distribution.
- Mitya and Valeriy, with their weapons, from beta data ahead of their release.
- The unreleased characters Danica and Anastasya, with the upcoming weapons and artifact sets.
- A best-build page for every character, and an FAQ.
- This changelog, links to the source on GitHub and a Buy me a coffee link.

### Improved

- A much faster artifact optimizer: a new search engine, sped up with WebGPU where the browser supports it.
- A new look: dark theme, compact navigation, a home dashboard, and redesigned Optimize tab, filters and character cards.
- Pages answer clicks at once, art loads as WebP, and the site always runs its latest version.
- Official Chinese terms, and stat names that can be translated.
- No ads; privacy-friendly analytics without cookies.

### Fixed

- Team Optimize keeps each member to its allowed sets: a member takes the pieces its sets need from a teammate, or the run tells you who can't fit.
- Team Optimize no longer keeps a weapon left out of "Weapons to choose from" when a ticked one was free.
