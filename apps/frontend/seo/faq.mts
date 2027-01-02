/** `/faq/`: plain answers, written to be quoted (search snippets, AI answers) */
import { type Character, characterPath, plainName } from './characters.mts'
import type { Site } from './parts.mts'
import { ROTATIONS } from './settings'
import {
  CALCULATOR_PATH,
  ENERGY_PATH,
  esc,
  fmtInt,
  list,
  page,
} from './shell.mts'
import { fewFiveStars } from './teamPages.mts'
import { type Team, teamName, teamPath } from './teams.mts'
import { ENEMY } from './words'

/** KQM's published teams played by our simulator, those both can play the same way */
const COMPARED = { teams: 328, average: 2.8, half: 1.5, when: 'December 2026' }

export function faqPage(
  { opts, data, characters }: Site,
  all: readonly Character[]
) {
  const { teams } = data
  const { one, none } = fewFiveStars(data, characters)
  const teamLink = (team: Team) =>
    `<a href="../${teamPath(team)}">${esc(teamName(team))}</a> (${fmtInt(team.dps)} DPS)`
  const upcoming = all.filter((c) => c.upcoming)
  const link = (c: Character) =>
    `<a href="../${characterPath(c)}">${esc(plainName(c))}</a>`
  const qa: { q: string; a: string }[] = [
    {
      q: `What is ${opts.siteName}?`,
      a: `${esc(opts.siteName)} is a free Genshin Impact build optimizer that runs in your browser. You import your artifacts and weapons, pick a character and a target (a talent's damage, healing or shield), and it searches the combinations of artifacts you own for the build that gives the highest number, using the game's damage formulas.`,
    },
    {
      q: 'Is it free? Do I need an account?',
      a: 'It is free, with no account and no ads.',
    },
    {
      q: 'Where is my data stored?',
      // juanlab: Juan-optimizer counts no visits; Google Drive sync only with its privacy page
      a:
        opts.privacyPage === false
          ? `In your browser's storage on your own device, and you can export a backup file at any time. Your artifacts, weapons and characters leave it only when you send them: with a team you share, or with the details of a message in Feedback. The site counts no visits.`
          : opts.privacyPage
            ? `In your browser's storage on your own device, and you can export a backup file at any time. Your artifacts, weapons and characters leave it only when you ask for that: with Google Drive sync, with a team you share, or with the details of a message in Feedback. The site counts no visits. More on the <a href="../privacy/">privacy page</a>.`
            : `In your browser's storage on your own device, and you can export a backup file at any time. Your artifacts, weapons and characters leave it only when you ask for that: with Google Drive sync, with a link to a team, or with a message you send us. The site counts visits, and which pages and features are used, without cookies or an ID for you, and sends itself the errors it runs into. You can turn this off in Settings. More on the <a href="../privacy/">privacy page</a>.`,
    },
    ...(opts.privacyPage === false
      ? []
      : [
          {
            q: 'Can I use it on more than one device?',
            a: 'Yes. Connect Google Drive in Settings on each device, and your characters, gear, teams, rotations and their results are the same on all of them. They are kept in your own Google Drive, in a hidden folder that only this site can open, together with earlier versions you can go back to. Without it, download the database on one device and upload the file on the other.',
          },
        ]),
    {
      q: 'How do I import my artifacts?',
      a: 'Scan your inventory with a scanner such as Inventory Kamera, Irminsul or AdeptiScanner, which save a GOOD file, then import that file in the app. You can also add artifacts from screenshots or by hand.',
    },
    {
      q: 'Which characters are supported?',
      a: upcoming.length
        ? `Every playable character, including upcoming ones from the current beta data: ${list(
            upcoming.map(link)
          )}. Upcoming kits can still change before release.`
        : 'Every playable character.',
    },
    {
      q: 'How does it find the best build?',
      a: 'It goes through the artifact combinations you own that fit your rules (sets, main stats, minimum stats such as Energy Recharge) and keeps the builds with the highest result. Combinations that provably cannot win are skipped, so millions are checked in seconds, on your graphics card when the browser supports WebGPU.',
    },
    {
      q: 'Where do the "best build" rankings on character pages come from?',
      a: "The optimizer computes them: it plays the character's best team hit by hit with every weapon and artifact set, each with its best main stats and KQM-standard substats, and ranks them by the DPS of the whole team. Who is played both as the main DPS and as a support has a ranking for each. Your best build depends on your own artifacts and team, which the app works out for you.",
    },
    {
      q: "How do I calculate my team's DPS?",
      a: `Pick the four characters in the <a href="../${CALCULATOR_PATH}">team DPS calculator</a>: it plays a rotation hit by hit and gives the team's DPS, each member's share and the Energy Recharge they need, with standard builds or the weapons and constellations you choose. For the number with your own artifacts, import them into <a href="../">${esc(opts.siteName)}</a>. The <a href="../teams/">team DPS ranking</a> has ${teams.length} known teams.`,
    },
    {
      q: "How is a team's DPS calculated?",
      a: `Its rotation is played hit by hit, with the game's frame data, cooldowns, internal cooldowns, reactions, buffs and Energy. The DPS is the damage of the first ${ROTATIONS} rotations divided by the time they take, with average CRIT, against ${ENEMY}, without food or the buffs of a game mode. In the Spiral Abyss a team starts with full Energy, in Stygian Onslaught with none. What you leave out is filled in: 5★ characters at C0 to C2 and 4★ characters at C6, level 90, talents 10, the best weapon that is not from a limited banner, and artifacts by KQM Standards with the Energy Recharge the rotation needs, as far as artifacts reach.`,
    },
    {
      q: 'How accurate is it?',
      a: `Played like the teams of KQM's public simulation database, its DPS differs from theirs by ${COMPARED.average}% on average, and by less than ${COMPARED.half}% for half of them (${COMPARED.teams} teams, ${COMPARED.when}). In the game your number also depends on your artifacts, your timing, and enemies that move.`,
    },
    {
      q: 'Is the DPS ranking a tier list?',
      a: 'No. It has one enemy only, a support is judged in one team, and teams differ in how many 5★ characters they need.',
    },
    {
      q: 'Which Genshin Impact team does the most damage?',
      a: `Of the ${teams.length} teams calculated for version ${esc(data.game)}, ${teamLink(teams[0])}. With one 5★ character it is ${teamLink(one[0])}, with 4★ characters only ${teamLink(none[0])}. All of them use weapons that are not from a limited banner. The <a href="../teams/">team DPS ranking</a> has the others.`,
    },
    {
      q: 'How much Energy Recharge does my character need?',
      a: `It depends on the team and its rotation. The <a href="../${ENERGY_PATH}">Energy Recharge calculator</a> gives it for yours, and has the usual need of every character in known teams.`,
    },
    {
      q: 'Does it include teams and buffs?',
      a: 'Yes. Add up to four characters to a team and their buffs, elemental resonance and reactions are included in the damage.',
    },
    {
      q: 'How is it different from Genshin Optimizer and gcsim?',
      a: `<a href="https://github.com/frzyc/genshin-optimizer">Genshin Optimizer</a> finds the artifacts that give one character the highest number you choose. <a href="https://gcsim.app/">gcsim</a> plays a team whose builds and rotation you write down, many times over, with random CRITs and particles. ${esc(opts.siteName)} is built on the work of the first and uses the frame data of the second: it plays the whole team's rotation, chooses everyone's builds and artifacts for it, and searches for better rotations. It can export a team to gcsim to compare.`,
    },
    // juanlab: without the page for AI agents, no answer about them
    ...(opts.agentsPage === false
      ? []
      : [
          {
            q: 'Can ChatGPT, Claude or another AI agent use it?',
            a: `Yes. ${esc(opts.siteName)} has a free connector for ChatGPT, Claude, Gemini and other chats on the web and on your phone, with the DPS of ${teams.length} teams, and a card that calculates any other. For agents on your own computer there is a program that also searches for rotations and finds builds from your own artifacts. The <a href="../mcp/">page for AI agents</a> has the setup of both.`,
          },
        ]),
    {
      q: 'Where does the rotation timing come from?',
      a: 'The rotation simulator uses frame data, hitmarks and ICDs adapted from <a href="https://github.com/genshinsim/gcsim">gcsim</a> and <a href="https://github.com/KQM-git/kqmsim">kqmsim</a>, the open-source Genshin Impact combat simulators, and its results are checked against their simulations. Thanks to their maintainers and contributors.',
    },
  ]
  const strip = (h: string) => h.replace(/<[^>]+>/g, '')
  const body = `<section class="opening plain">
<h1>${esc(opts.siteName)} FAQ</h1>
<p class="lead">Questions about the Genshin Impact build optimizer: what it does, your data, importing artifacts and the computed builds.</p>
</section>
<dl class="faq">
${qa.map(({ q, a }) => `<div><dt>${esc(q)}</dt>\n<dd>${a}</dd></div>`).join('\n')}
</dl>
<p class="go"><a class="cta" href="../">Open ${esc(opts.siteName)}</a></p>`
  return page({
    opts,
    path: 'faq/',
    title: `${opts.siteName} FAQ: Genshin Impact Build Optimizer`,
    description: `${opts.siteName} FAQ: a free Genshin Impact build optimizer in your browser, no account. Your data stays on your device; import artifacts from scanners.`,
    body,
    breadcrumb: [
      { name: opts.siteName, path: '' },
      { name: 'FAQ', path: 'faq/' },
    ],
    extraLd: [
      {
        '@type': 'FAQPage',
        mainEntity: qa.map(({ q, a }) => ({
          '@type': 'Question',
          name: q,
          acceptedAnswer: { '@type': 'Answer', text: strip(a) },
        })),
      },
    ],
  })
}
