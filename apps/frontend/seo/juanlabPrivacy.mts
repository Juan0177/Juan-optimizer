/**
 * juanlab: `/privacy/` on Juan-optimizer, in English and Italian, in place of Stellar Optimizer's
 * (legal.mts), whose site counts visits, saves shared teams and keeps its messages otherwise. Google
 * asks for the address of this page for the sign-in (tools/drive-worker/README.md), so it is there
 * only with the sync. Keep it true: what leaves the browser has to be here, in both languages.
 */
import { esc, type Options, page } from './shell.mts'

const ISSUES = 'https://github.com/Juan0177/Juan-optimizer/issues'
const DISCORD = 'https://discord.gg/dGxBC2VeMD'
const POLICY =
  'https://developers.google.com/terms/api-services-user-data-policy'
const CONNECTIONS = 'https://myaccount.google.com/connections'

const english = (name: string) => `<h1>Privacy</h1>
<p class="lead">What you enter in ${name} stays in your browser. With Google Drive sync, a copy is in your own Google Drive as well.</p>
<p class="note">Last changed on December 31, 2026 · <a href="#it" lang="it">In italiano</a></p>
<h2>Your characters, gear and teams</h2>
<p>They are kept in your browser's storage on your own device. There is no account on this site. You can download them as a file or delete them in Settings at any time.</p>
<h2>Google Drive sync</h2>
<p>It is off until you connect Google Drive in Settings.</p>
<ul>
<li><strong>What the site may do.</strong> It asks Google for one permission: to keep its own data in a hidden folder of your Google Drive. It can't see, change or delete any of your other files.</li>
<li><strong>What it saves there.</strong> Your databases (characters, weapons, artifacts, builds, teams and rotations) with earlier versions of them, the last results of your teams' Team optimize and KQM runs, and which browser and system each version was saved with.</li>
<li><strong>Your Google account.</strong> The site reads your e-mail address from Google Drive to show which account is connected, and keeps it on your device only.</li>
<li><strong>Signing in.</strong> Google gives lasting access only through a server, so the sign-in passes through ours, at Cloudflare. It keeps nothing: the access goes back to your browser, encrypted so that only that browser can use it. Your data go straight from your browser to Google.</li>
<li><strong>Ending it.</strong> <em>Disconnect</em> in Settings ends the sync on that device. <em>Delete the copy</em> removes all that the site has in your Google Drive. You can also remove the site from <a href="${CONNECTIONS}">your Google account's connections</a>.</li>
</ul>
<p>What the site gets from Google is used for the sync only. It is not sold, used for ads, given to anyone or read by people. Its use follows the <a href="${POLICY}">Google API Services User Data Policy</a>, including the Limited Use requirements.</p>
<h2>What the site counts</h2>
<p>Nothing: it has no visit counter, no ads and no tracking cookies. It is hosted by GitHub Pages, and <a href="https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages#data-collection">GitHub logs visitors' IP addresses</a> for its own security.</p>
<h2>Messages you send</h2>
<p>A message sent with the Feedback button becomes a <strong>public</strong> <a href="${ISSUES}">issue on GitHub</a>, with the page it was sent from and the site's version. Your Discord name, your screenshots and, if you tick them, details of the page, its team and your device are not public: they go to the site's owner on Discord. A message is sent through our server, at Cloudflare.</p>
<h2>Imports</h2>
<p>Importing with a UID sends that UID, through our server, to <a href="https://enka.network/">Enka.Network</a> or <a href="https://akasha.cv/">Akasha</a>, whichever you choose. Importing a shared gcsim simulation sends its link to the site it is from: directly for KQM's database, else through the server of <a href="https://stellaroptimizer.com/">Stellar Optimizer</a>, which ${name} is made from.</p>
<h2>Pictures</h2>
<p>A picture of a build or a team is drawn in your browser. Its font is loaded from the public server jsDelivr.</p>
<h2>Questions</h2>
<p><a href="${ISSUES}">Open an issue on GitHub</a> or write on <a href="${DISCORD}">Discord</a>.</p>`

const italian = (name: string) => `<section id="it" lang="it">
<h1>Privacy, in italiano</h1>
<p class="lead">Quello che inserisci in ${name} resta nel tuo browser. Con la sincronizzazione con Google Drive, una copia è anche nel tuo Google Drive.</p>
<p class="note">Ultima modifica: 31 dicembre 2026</p>
<h2>Personaggi, equipaggiamento e team</h2>
<p>Sono conservati nella memoria del tuo browser, sul tuo dispositivo. Questo sito non ha account. In Impostazioni puoi scaricarli come file o eliminarli quando vuoi.</p>
<h2>Sincronizzazione con Google Drive</h2>
<p>È spenta finché non connetti Google Drive in Impostazioni.</p>
<ul>
<li><strong>Cosa può fare il sito.</strong> Chiede a Google un solo permesso: conservare i propri dati in una cartella nascosta del tuo Google Drive. Non può vedere, cambiare o eliminare nessun altro tuo file.</li>
<li><strong>Cosa ci salva.</strong> I tuoi database (personaggi, armi, manufatti, build, team e rotazioni) con le loro versioni precedenti, gli ultimi risultati di Team optimize e KQM dei tuoi team, e con quale browser e sistema è stata salvata ogni versione.</li>
<li><strong>Il tuo account Google.</strong> Il sito legge da Google Drive il tuo indirizzo e-mail per mostrare quale account è connesso, e lo conserva solo sul tuo dispositivo.</li>
<li><strong>L'accesso.</strong> Google dà un accesso che dura solo tramite un server, quindi l'accesso passa dal nostro, su Cloudflare. Non conserva nulla: l'accesso torna al tuo browser, cifrato in modo che solo quel browser possa usarlo. I tuoi dati vanno direttamente dal tuo browser a Google.</li>
<li><strong>Come si termina.</strong> <em>Disconnetti</em>, in Impostazioni, termina la sincronizzazione su quel dispositivo. <em>Elimina la copia</em> toglie tutto ciò che il sito ha nel tuo Google Drive. Puoi anche togliere il sito dalle <a href="${CONNECTIONS}">connessioni del tuo account Google</a>.</li>
</ul>
<p>Ciò che il sito riceve da Google serve solo alla sincronizzazione. Non viene venduto, usato per la pubblicità, dato ad altri o letto da persone. L'uso segue le <a href="${POLICY}">norme di Google sui dati degli utenti dei servizi API</a>, compresi i requisiti di uso limitato (Limited Use).</p>
<h2>Cosa conta il sito</h2>
<p>Niente: non ha contatori di visite, pubblicità o cookie di tracciamento. È ospitato da GitHub Pages, e <a href="https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages#data-collection">GitHub registra gli indirizzi IP dei visitatori</a> per la propria sicurezza.</p>
<h2>Messaggi che invii</h2>
<p>Un messaggio inviato con il pulsante Feedback diventa una <a href="${ISSUES}">segnalazione su GitHub</a> <strong>pubblica</strong>, con la pagina da cui è partito e la versione del sito. Il tuo nome Discord, le immagini e, se metti la spunta, i dettagli della pagina, del suo team e del dispositivo non sono pubblici: arrivano al proprietario del sito su Discord. Il messaggio passa dal nostro server, su Cloudflare.</p>
<h2>Importazioni</h2>
<p>Importare con un UID invia quell'UID, tramite il nostro server, a <a href="https://enka.network/">Enka.Network</a> o ad <a href="https://akasha.cv/">Akasha</a>, secondo la tua scelta. Importare una simulazione gcsim condivisa ne invia il link al sito da cui viene: direttamente per il database di KQM, altrimenti tramite il server di <a href="https://stellaroptimizer.com/">Stellar Optimizer</a>, da cui ${name} deriva.</p>
<h2>Immagini</h2>
<p>L'immagine di una build o di un team è disegnata nel tuo browser. Il suo carattere viene caricato dal server pubblico jsDelivr.</p>
<h2>Domande</h2>
<p><a href="${ISSUES}">Apri una segnalazione su GitHub</a> o scrivi su <a href="${DISCORD}">Discord</a>.</p>
</section>`

export function juanlabPrivacyPage(opts: Options) {
  const name = esc(opts.siteName)
  return page({
    opts,
    path: 'privacy/',
    title: `Privacy | ${opts.siteName}`,
    description: `What ${opts.siteName} does with your data: it stays in your browser and, with Google Drive sync, in your own Google Drive.`,
    body: `${english(name)}
${italian(name)}
<a class="cta" href="../">Open ${name}</a>`,
    breadcrumb: [
      { name: opts.siteName, path: '' },
      { name: 'Privacy', path: 'privacy/' },
    ],
  })
}
