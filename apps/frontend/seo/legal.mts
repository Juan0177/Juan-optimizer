/** `/privacy/` and `/terms/` */
import { DATA_JSON } from './data.mts'
import { doc } from './doc.mts'
import { esc, type Options, page } from './shell.mts'

const REPOSITORY = 'https://github.com/s-naveen/stellar-optimizer'
const QUESTIONS = `<p>Use the <a href="#feedback">Feedback button</a>, or <a href="${REPOSITORY}/issues">open an issue on GitHub</a>.</p>`

export function privacyPage(opts: Options) {
  const name = esc(opts.siteName)
  const body = doc(
    `<h1>Privacy</h1>
<p class="lead">What you enter in ${name} stays in your browser. With Google Drive sync, a copy is in your own Google Drive as well.</p>
<p class="note">Last changed on January 2, 2027</p>`,
    `<h2>Your characters, gear and teams</h2>
<p>They are kept in your browser's storage on your own device. There is no account, and nobody else can see them unless you share a team. You can download them as a file or delete them in Settings at any time.</p>
<h2>Google Drive sync</h2>
<p>It is off until you connect Google Drive in Settings.</p>
<ul>
<li><strong>What the site may do.</strong> It asks Google for one permission: to keep its own data in a hidden folder of your Google Drive. It can't see, change or delete any of your other files.</li>
<li><strong>What it saves there.</strong> Your databases (characters, weapons, artifacts, builds, teams and rotations) with earlier versions of them, the last results of your teams' Team optimize and KQM runs, and which browser and system each version was saved with.</li>
<li><strong>Your Google account.</strong> The site reads your e-mail address from Google Drive to show which account is connected, and keeps it on your device only.</li>
<li><strong>Signing in.</strong> Google gives lasting access only through a server, so the sign-in passes through ours, at Cloudflare. It keeps nothing: the access goes back to your browser, encrypted so that only that browser can use it. Your data go straight from your browser to Google.</li>
<li><strong>Ending it.</strong> <em>Disconnect</em> in Settings ends the sync on that device. <em>Delete the copy</em> removes all that the site has in your Google Drive. You can also remove the site from <a href="https://myaccount.google.com/connections">your Google account's connections</a>.</li>
</ul>
<p>What the site gets from Google is used for the sync only. It is not sold, used for ads, given to anyone or read by people. Its use follows the <a href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</a>, including the Limited Use requirements.</p>
<h2>Links to a team</h2>
<p><em>Share link</em> on a team's page saves a copy of that team on our server, at Cloudflare: its name and description, its members with their levels, talents, weapons and artifacts, its rotation and settings, and its results where these are shown. Whoever has the link can open it. Nothing about you is saved with it. A link that nobody opens for a year is deleted; to have one deleted sooner, send it with the Feedback button.</p>
<p>A team opened from such a link is a copy in your browser. What you change there is not sent anywhere unless you share it again.</p>
<h2>What the site counts</h2>
<p>When a visit is and which pages and features it uses, how long runs take, which site it came from, whether it is your first, the browser, system, kind of device, language and country, and the errors the site runs into (with the memory and processor threads the browser has). There are no cookies and no ID for you, and your IP address is not kept. A visit's own record is deleted after 90 days; the totals of each day stay. In the guides each look at a page counts on its own, and nothing ties those of a visit together. Page views are also counted with Cloudflare Web Analytics, which uses no cookies either. You can turn all of it off in Settings.</p>
<h2>Messages you send</h2>
<p>The Feedback button sends what you write, your screenshots and, unless you untick it, a copy of your data with details of the page and your device, so that a problem can be found. Only the site's owner can read them. The copy of your data is deleted after 180 days. On the guides’ pages it sends only what you write and the page’s address.</p>
<h2>Imports</h2>
<p>Import from Enka.Network sends the UID you enter to <a href="https://enka.network/">Enka.Network</a>, and importing a shared simulation sends its link to the site it is from, through our server. Neither is logged.</p>
<h2>ChatGPT, Claude and other AI agents</h2>
<ul>
<li><strong>The connector.</strong> When you ask about a team, the chat sends our server, at Cloudflare, what the answer is looked up by: the names of the characters and, if you gave them, their constellations, weapons and rotation. No account and nothing else of your chat comes with it. The server keeps none of it: it only counts how often each of its tools answers, and in which app. A team it has no numbers for is calculated on your device, by the card in the chat, which loads what it needs from this site.</li>
<li><strong>The program.</strong> What you ask is calculated on the computer it runs on and stays there. A UID you give it goes to Enka.Network, the same way as above. It also tells our server which of its tools are used, how often, how long they take and how they end, with the app that uses them, the version and the system, and whether that is in a container. Whether it is the first time today, this week, this month or ever, only your computer remembers and says. For a fault it tells the kind of error and where in the program it was. Never a team, a character, a UID or a question, and there is no ID for you or your computer. A session's own record is deleted after 90 days. <code>npx -y stellar-optimizer usage off</code> turns it off, as does the switch in Claude Desktop.</li>
</ul>
<p>What the chat itself keeps is up to the company that makes it.</p>
<h2>Questions</h2>
${QUESTIONS}
<p class="go"><a class="cta" href="../">Open ${name}</a></p>`
  )
  return page({
    opts,
    path: 'privacy/',
    title: `Privacy | ${opts.siteName}`,
    description: `What ${opts.siteName} does with your data: it stays in your browser and, with Google Drive sync, in your own Google Drive.`,
    body,
    breadcrumb: [
      { name: opts.siteName, path: '' },
      { name: 'Privacy', path: 'privacy/' },
    ],
  })
}

export function termsPage(opts: Options) {
  const name = esc(opts.siteName)
  const body = doc(
    `<h1>Terms of use</h1>
<p class="lead">${name} is free to use, as it is and without any guarantee.</p>
<p class="note">Last changed on December 31, 2026</p>`,
    `<p>These terms are for this site, its connector for ChatGPT, Claude and other chats, and its program for AI agents.</p>
<h2>No guarantee</h2>
<p>The numbers come from a simulation of the game. They can be wrong, and an update of the game can change them. Everything here comes without any warranty, and you use it at your own risk. It can change, stop working for a time or end.</p>
<p>What you enter is kept in your browser, so keep a copy of it: <em>Settings</em> saves it as a file. The <a href="../privacy/">privacy page</a> says what happens with your data.</p>
<h2>Using it with programs</h2>
<p>Programs may use the pages, the data files and the connector as people do. Don't overload or attack them, and don't pass their numbers off as your own.</p>
<h2 id="numbers">The code and the numbers</h2>
<p>The <a href="${REPOSITORY}">source code</a> is free software under the <a href="https://www.gnu.org/licenses/agpl-3.0.html">GNU Affero General Public License</a>, version 3 or later. When you quote the <a href="../${DATA_JSON}">calculated numbers</a>, say that they are from ${name}, with a link.</p>
<h2>Genshin Impact</h2>
<p>${name} is made by players. HoYoverse has not made, checked or approved it. Genshin Impact, its characters, names and pictures belong to their owners.</p>
<h2>Questions</h2>
${QUESTIONS}`
  )
  return page({
    opts,
    path: 'terms/',
    title: `Terms of Use | ${opts.siteName}`,
    description: `The terms for using ${opts.siteName}, its connector for AI chats and its data: free, as it is, without any guarantee.`,
    body,
    breadcrumb: [
      { name: opts.siteName, path: '' },
      { name: 'Terms', path: 'terms/' },
    ],
  })
}
