# Trova i team migliori: design

Stato: approvato dall’utente il 24/12/2026.

## Intento
Dato il personaggio in campo (main DPS), l'app cerca i tre compagni migliori e mostra una **top 3 per DPS del team**.
Funziona in Team optimize e in KQM Theorycrafting. Chi è già buildato entra con la sua build vera, non toccata; agli
altri viene creata una TC build con lo stesso investimento del main, così un supporto "perfetto" non falsa il confronto.
Perché (lettura nostra, non detta dall'utente): decidere con chi giocare e chi buildare.

## Richieste dell'utente
- Calcolo in base al main DPS / personaggio in campo; risultato: i 3 team migliori in ordine.
- Vale per il team e per KQM TC.
- Personaggio già buildato: si usa quella build e **non si tocca**. Altrimenti gli si crea una TC build apposita.
- Stesso investimento del main: se Hu Tao ha 28 roll utili, ogni TC build ne usa 28.
- Un **selettore dei personaggi** da prendere in considerazione.
- Un **selettore dei roll** per generare le TC build, come in KQM TC (aggiunto il 24/12/2026).
- Servono altre rotazioni: fonti affidabili Prydwen e keqingmains.com.
- Il piano di lavoro va scritto dal modello Fable (interpretazione di "per pianificare una fable", comunicata all'utente).

## Non obiettivi
- Migliorare o riequipaggiare build esistenti; suggerire pull; scrivere rotazioni nuove con la ricerca di rotazioni.
- Garantire l'ottimo assoluto: la top 3 è la migliore fra i team provati, e la schermata lo dice.

## Anti-obiettivi
- Modificare manufatti, armi, build, team o risultati KQM esistenti durante la ricerca.
- Mostrare una rotazione adattata come se venisse da una guida.
- Usare una TC build con più roll utili del main, quando il selettore dei roll è su "Come il main".
- Cambiare i risultati attuali di Team optimize e KQM quando la funzione non è usata.

## Comportamento
Pulsante **Trova i team migliori** nelle due schede. Apre una finestra:

```
Trova i team migliori
In campo   [Hu Tao ▾]   28 roll utili (build equipaggiata)
Roll delle TC build   [Come il main (28) ▾]
Personaggi da considerare   [cerca…] [elemento ▾] [Miei] [Tutti] [Nessuno]
  [Xingqiu ✓ build] [Yelan ✓ build] [Zhongli ✓ TC] [Furina   TC] …
  tocco: considera / ignora     lucchetto: sempre nel team
Rotazione  pronta per 14 dei team possibili
                                       [Annulla]  [Cerca]
------------------------------------------------------------
1  Hu Tao · Yelan · Xingqiu · Zhongli       84.200 DPS
   build · build · build · TC 28   KQM, rotazione pronta
2  …                                        81.900   −2,7%
3  …                                        79.400   −5,7%   rotazione adattata
   [Dettagli]  [Salva come nuovo team]
```
(cifre d'esempio)

**Main.** Preselezionato: chi ha più azioni nella rotazione scritta (`comboMainMember`), altrimenti il primo membro. Modificabile.

**Selettore.** All'apertura sono attivi i personaggi posseduti; "Tutti" aggiunge gli altri. La scelta resta salvata nel
browser. Fino a 3 compagni bloccati. Un solo Viaggiatore per team. Servono almeno 3 compagni disponibili.

**Già buildato.** Arma e 5 manufatti equipaggiati. La build usata è quella equipaggiata, con livello, talenti,
costellazione, arma e manufatti del personaggio, in entrambe le schede. I membri del team aperto usano la build scelta
per quel team, se è completa. Valgono gli interruttori (effetti condizionali) salvati per quel personaggio; ai membri TC si
applicano le regole KQM. Se due build vere usano lo stesso pezzo, il membro torna alla build equipaggiata; se il conflitto
resta, il team è escluso.

**Roll utili del main.** Somma dei substat che servono al main, in roll medi 5★ equivalenti, come già fa la sua scheda
(`artifactBenchmarks`), ma con le statistiche che aumentano il suo danno nella rotazione, senza bisogno di un obiettivo impostato. La
Ricarica conta solo fino al requisito del main nel team aperto; senza una rotazione scritta conta tutta. Il numero è uno solo,
fissato prima della ricerca e uguale per tutti i team. Totale arrotondato e
limitato a 10-45, l'intervallo di KQM; se il limite interviene, si vede. Main non buildato: riceve anche lui una TC
build con lo standard impostato in KQM, e gli altri usano lo stesso standard.

**Selettore dei roll.** Vale per tutte le TC build della ricerca, mai per le build vere. Voci: **Come il main** (predefinita, con il
numero), poi gli stessi standard di KQM TC con gli stessi nomi e descrizioni (KQM Standard, Casual, Good, Great, Top, Perfect) e
**Personalizzato**: un numero di roll utili da 10 a 45. I roll per singola statistica di KQM TC non ci sono, perché la stessa
distribuzione non può andare bene per personaggi diversi. Se il main non è buildato, "Come il main" non è disponibile e si parte
dallo standard impostato in KQM; la voce scelta vale anche per la sua TC build. Scegliendo più roll del main la
schermata avvisa che il confronto favorisce le TC build. Cambiare voce dopo una ricerca segna i risultati come da ricalcolare.

**TC build.** Con "Come il main": stesso numero di roll utili (standard KQM personalizzato con `rolls`), a valore medio. Eccezione: a chi servono
poche statistiche (per esempio un supporto solo HP) i pezzi non possono contenerne così tanti; riceve il massimo possibile e
la schermata mostra il numero reale (es. "TC 14/28"). Mai più del numero scelto. KQM sceglie set,
main stat e distribuzione rispettando l'ER richiesta. Costellazione: quella posseduta, altrimenti la predefinita KQM.
Talenti: impostazione KQM. Armi: quelle possedute se il personaggio è posseduto e ne ha di adatte, senza usare più copie
di quante ne esistono nel team; altrimenti quelle ammesse da KQM. L'arma già equipaggiata a un membro del team non è disponibile.

**Ricarica.** La richiesta di ogni membro viene sempre dal calcolatore ER sulla rotazione del team in esame, anche se la scheda usa
valori manuali: quelli valgono per il team aperto, non per gli altri.

**Classifica.** DPS del team = danno di una rotazione / durata, contro il nemico della scheda aperta. Un team che non
raggiunge l'ER richiesta resta in fondo con un avviso, perché la build vera non si modifica. Meno di 3 team validi: se ne
mostrano meno e si spiega perché. Se il team attuale è fra quelli provati, viene evidenziato.

**Salvataggio.** Solo a richiesta, e in entrambe le schede come **nuovo team** con build vere, TC build e rotazione. Non come versione
KQM: le versioni riprendono lo standard dall'originale e non conservano build vere, quindi il DPS salvato cambierebbe. Prima di allora tutto avviene su una copia temporanea del database.

**Durata.** Avanzamento con il team in esame e classifica provvisoria. "Interrompi" tiene ciò che è già stato trovato.
Le misure del progetto danno circa 20-70 s per un calcolo KQM completo. Obiettivo: entro 5 minuti su un PC normale; su telefono meno finalisti, non più attesa. Se non basta si
riducono i finalisti, non la precisione del calcolo finale.

## Ricerca
1. **Candidati.** Tutte le terne del selettore con i bloccati. Punteggio iniziale da: rotazione pronta per quel team,
   DPS del database KQM, compagni ricorrenti con quel main, risonanze e reazioni. Circa 40 passano oltre, con posti riservati anche a team
   senza rotazione pronta.
2. **Stima.** Un giro KQM breve, senza classifiche di armi e set; le TC build trovate fanno da partenza per i team seguenti.
3. **Calcolo completo** dei primi 10 circa; da qui esce la top 3.

I numeri 40 e 10 sono punti di partenza da tarare sui tempi misurati.

## Rotazioni
Ordine di scelta per ogni team:
1. quella scritta dall'utente per quello stesso team;
2. un modello integrato o della nuova libreria per quello stesso team;
3. quella del team più simile con lo stesso main, sostituendo le azioni dei compagni (`versionRotation`,
   `supportPart`), con l'etichetta **adattata**;
4. nessuna adatta: il team è escluso e contato nel riepilogo.

**Libreria nuova.** Verificato il 24/12/2026:
- `db.kqm.gg`: 6.064 simulazioni leggibili dalla sua API. Dopo i controlli ne restano 2.757, per 2.589 team e 91 main.
  Contengono script, DPS e autore. L'app converte già questi script (`gcsimRotation`). È la fonte principale.
- `keqingmains.com`: leggibile. Le due guide aperte danno combo e uso dei personaggi più che sequenze di team intere; serve per i main
  scoperti e per correggere le azioni dei compagni.
- Prydwen: risponde con un controllo anti-bot, che non va aggirato. Si usa solo ciò che l'utente incolla.

Uno script in `tools/` scarica, converte e **gioca** ogni rotazione nel simulatore. Entrano solo quelle senza avvisi, senza parti
non supportate e senza attese lunghe (gli stessi controlli di `templates.test.ts`). Fino a 3 per team, a
costellazioni diverse: si usa la migliore che non richiede costellazioni superiori a quelle dei membri. Una rotazione scritta a
costellazioni più alte (spesso i 4★ a C6) non le richiede se il simulatore, alle costellazioni vere dei membri, la gioca ancora
senza problemi: in quel caso si usa e lo si dice. Anche le rotazioni adattate passano da questo controllo. Ogni
voce tiene link, autore e fonte. File separato e caricato solo all'apertura della finestra; `templates.json` di Stellar
non si tocca. I contenuti beta seguono la stessa esclusione dei modelli attuali.

## Approcci valutati
1. **Motore KQM con membri a build vera (scelto).** KQM impara a tenere fermo un membro con i suoi manufatti reali;
   cerca le TC build e calcola la classifica nelle due schede. Pro: un solo metro di giudizio e le TC build si adattano ai compagni veri.
   Contro: tocca il motore di Stellar; l'aggiunta va tenuta piccola e segnata `juanlab`.
2. **KQM crea le TC build, Team optimize dà il punteggio.** Meno modifiche al motore, ma le TC build nascerebbero accanto a
   compagni approssimati, e i due calcoli possono differire.
3. **Solo i DPS del database KQM.** Istantaneo, ma ignora build e investimento dell'utente. Resta come aiuto alla scrematura.

La scelta 1 è una nostra proposta, approvata dall’utente.

## Vincoli
- Oggi KQM non usa i manufatti dei membri (`KqmRunArgs.replay`); `spaceLimits: 'keep'` tiene ferma solo una build KQM.
- I calcoli sono legati a un `teamId`: i candidati vivono in una copia temporanea del database, come già fanno i worker.
- Talenti KQM: un valore comune (9 o 10); i membri a build vera devono usare i propri.
- Regole di `engine/AGENTS.md` (motore senza UI, dipendenze, file sotto 800 righe) e `TeamOptimize/DESIGN.md`.
- Testi in italiano e inglese; telefono da 360 px; tastiera e lettore di schermo.
- Ramo `claude/cool-carson-0vezue`; nessuna PR se non richiesta.

## Fatto quando
- Con un main da 28 roll, ogni TC build ha 28 roll utili, o il massimo possibile se i pezzi non li contengono; la build vera ha statistiche identiche a quelle della scheda personaggio.
- Un team di sole build vere dà lo stesso DPS di Team optimize con stessi rotazione, nemico, interruttori e
  ripetizioni contate, a meno di arrotondamenti.
- Ogni voce del selettore dei roll dà lo stesso standard che la stessa voce dà in KQM TC.
- Database identico prima e dopo una ricerca non salvata, anche se interrotta.
- I risultati KQM e Team optimize esistenti non cambiano; test, tipi e lint passano.
- Prova nel browser dalle due schede, fino al salvataggio.

## Al costruttore
Forma dei dati della build vera nel motore, pesi della scrematura, valori finali di 40 e 10, parallelismo, divisione in
file, testi minori.
