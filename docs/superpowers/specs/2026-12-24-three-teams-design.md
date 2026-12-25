# Tre team per Battaglia nel regno oscuro: design

Stato: approvato dall'utente il 24/12/2026, con la richiesta di segnalare sempre quando il tempo è solo PS ÷ DPS.

## Intento
Scegli i personaggi che hai e la difficoltà: l'app propone **tre team, uno per ciascun boss della stagione**, che si possono
usare insieme, e stima quanto ci mette ognuno. Lo scopo è battere tutti e tre i boss, non avere il DPS più alto su uno solo.

## Regole del gioco
Fonte: wiki di Fandom, «Stygian Onslaught», letta il 24/12/2026.
- Tre boss in tre campi separati. Da Minaccioso in su: 2 minuti per boss.
- Da Minaccioso in su un personaggio non può stare in due team. Armi e manufatti usati in una vittoria non si possono riusare
  in un'altra senza perdere il primo record.
- Si parte senza energia. A Terribile c'è un premio in più se la sfida è completata entro 180 s; trattiamo il limite come
  **somma dei tre tempi**, ma la wiki non lo dice in modo esplicito: da confermare con l'utente.

## Cosa c'è già
- 30 boss con PS e RES per fase, solo per **Impavido e Terribile**; la stagione in corso si ricava dalla data.
- `stygianFight` (dal sito si usa `enemyFight`): stima dei secondi per battere un boss. 9 boss hanno le meccaniche simulate. Stagione fino al 3/2/2027:
  Tessiguscio chimerico (sì), Lama guardiana della neve fluttuante (sì), Lupo glaciale agguerrito (**no**: PS ÷ DPS).
- «Trova i team migliori»: candidati, build vere e TC, costellazioni, rotazioni, salvataggio.

## Comportamento
In «Trova i team migliori» un selettore in alto: **Un team** (com'è oggi) | **Regno oscuro**.

```
[Un team] [Regno oscuro]
Stagione in corso  Tessiguscio · Lama guardiana · Lupo glaciale     Difficoltà [Impavido|Terribile]
In campo (da 3 a 6)   [Hu Tao] [Chasca] [Wanderer] [+]
Roll delle TC build   [Come il main ▾]
Personaggi da considerare   (come oggi, con costellazioni)
                                                          [Cerca]
---------------------------------------------------------------
Tessiguscio chimerico      1:32   Hu Tao · …              entro 2:00
Lama guardiana             1:48   Chasca · …              entro 2:00
Lupo glaciale              2:15   Wanderer · …            15 s di troppo   [PS ÷ DPS]
Totale 5:35                                    [Salva i 3 team]
```
(cifre d'esempio)

- **In campo.** Da 3 a 6 personaggi. Preselezionati: quelli con build vera che hanno più DPS nella libreria di rotazioni, fino a 6.
  Ogni team ne ha uno come main; gli altri scelti possono fare da compagni.
- **Roll.** «Come il main» vale team per team: ogni main con i suoi roll utili. Le altre voci valgono per tutti.
- **Personaggi, costellazioni.** Stesse scelte della modalità «Un team», condivise. I lucchetti qui non ci sono.
- **Ordine dei risultati.** Prima chi batte più boss entro 2:00, poi la somma dei tempi più bassa. Un team sotto l'ER richiesta
  viene dopo a parità di boss battuti. Si mostra la terna migliore; per ogni boss, nei dettagli, fino a 2 alternative
  compatibili con gli altri due team.
- **Senza una terna completa** si mostrano i boss coperti e si dice cosa manca.
- **Salvataggio.** Tre team nuovi, ciascuno con il proprio boss e la difficoltà già impostati come nemico.
- **Segnale PS ÷ DPS** (richiesta dell'utente). Quando il tempo di un boss è il «piano B», cioè solo PS ÷ DPS senza meccaniche
  (`!stygianFightModelled(boss.id)`), un'etichetta visibile **PS ÷ DPS** sta accanto al nome del boss prima della ricerca e accanto
  al suo tempo nei risultati, nelle alternative e durante la ricerca. È testo, non solo colore o tooltip; la spiegazione è nel
  tooltip («Meccaniche non simulate: il tempo è PS del boss ÷ DPS del team, quello vero può essere più lungo»). Se nel totale c'è
  almeno un tempo così, anche il totale porta l'etichetta.
- **Avvisi.** Rotazione adattata, ER insufficiente. Sempre: «stima, non una garanzia».

## Cosa non si può ripetere fra i tre team
Personaggi (il Viaggiatore conta uno, di qualunque elemento), armi e manufatti delle build vere, copie di armi possedute date
alle TC build. I manufatti delle TC build sono teorici e non si contano. L'arma di chi non possiedi è teorica anch'essa.

## Ricerca
Riscritta dopo la lettura del codice e le misure del 24/12/2026 (piano: `docs/superpowers/plans/2026-12-24-three-teams.md`).
La modalità non ha un «team aperto»: nemico, buff extra e rotazione scritta della scheda da cui si apre non contano, e ogni
build vera è l'equipaggiamento indossato (così due personaggi non hanno mai un pezzo in comune).
1. Candidati di ogni main con la logica di oggi (12 per main; misurato 0,4-1,2 s per main).
2. Stima breve di ogni team contro un **nemico neutro**: livello della difficoltà, tutte le RES al 10%, partenza senza energia.
   Dal `FightTeam` di quella stima si ricavano i tempi contro i boss (`enemyFight` riporta il danno di ogni elemento alla RES
   di ogni fase: misurato 0-0,3% di scarto rispetto alla stima fatta contro il boss vero). **Una stima sola non basta quando i
   boss non sono d'accordo sul congelamento**: questa stagione il Lupo glaciale si può congelare, gli altri due no, e un team
   Idro + Crio contro il Lupo misura 282 s invece dei 373 s ricavati dal nemico neutro. Perciò i boss sono divisi in «classi di
   gioco» per `freezeImmune`: chi non può congelare fa una stima per tutti, chi può ne fa una per classe.
3. Si trova la terna migliore fra i team stimati. I migliori team di main diversi vogliono quasi sempre gli stessi supporti
   (misurato su Hu Tao, Neuvillette e Arlecchino: 4 terne compatibili su 27 fra i primi 3 di ciascuno, 23 su 216 fra i primi 6).
   Perciò, per il boss messo peggio, si **richiedono i candidati di ogni main libero togliendo dal gruppo i personaggi degli
   altri due team** (0,25 s a richiesta). Le richieste da sole finiscono presto (mediana 3 stime con 3 main) e lasciano il
   tempo inutilizzato: servono a far conoscere candidati. **Quale stimare lo decide una previsione**: a ogni candidato non
   ancora stimato si dà, boss per boss, il 90% del tempo migliore già misurato per il suo main, corretto per il suo posto
   nell'ordine dei punteggi (la pendenza si ricava dai team già stimati); si cerca la terna migliore fra tempi misurati e
   previsti e si stima il team non ancora misurato che ne fa parte. Quando nessun candidato noto può entrare nella terna si
   allargano le liste (40 per main, poi le richieste più in profondità). Su 240 mondi inventati, con 40 stime, la terna con
   più boss battuti si trova in 93 casi su 120 dove l'ordine dei punteggi è esatto e in 94 su 120 dove è rumoroso, contro 48
   e 77 delle sole richieste. Il punteggio dei candidati dice poco fra i primi: 5 team di Hu Tao con punteggi fra 1519 e 1550
   hanno dato da 122 000 a 240 000 DPS, non in ordine.
4. Calcolo completo della terna contro i boss veri, un team alla volta: ogni team è preparato senza le armi che tengono gli
   altri due. Il tempo del calcolo completo sostituisce la stima solo per quel boss. Se cambia l'ordine si continua finché la
   terna in testa è tutta calcolata; le alternative restano stime e sono segnalate come tali.

**Armi.** Una TC build riceve le copie libere che possiedi. Oggi «libera» vuol dire non tenuta da una build vera dello stesso
team: fra tre team non basta (la copia può essere al main di un altro team, o data a due TC build). Qui non si dà mai l'arma
indossata da uno dei main scelti, e nel calcolo completo nemmeno quelle degli altri due team. Se a un personaggio che possiedi non
resta nessuna tua arma adatta, KQM gliene dà una che non possiedi: la riga lo scrive («arma non posseduta», con nome e arma) e, a
parità di boss battuti e di ER, vince la terna che non ne ha bisogno.

**Durata.** Obiettivo 8 minuti (480 s, fino a 520 s per finire un calcolo), con avanzamento e «Interrompi» che tiene quanto
trovato. Misure su questa macchina (Vitest, 4 core): stima 3,6-6,2 s con 2-3 TC build (9-10 s per un team che congela), tempi
contro i tre boss 0,25-0,75 s, preparazione 0,1-0,5 s; calcolo completo 10,4 s (riferimento di `searchSizes.ts`). Tenendo il
tempo di 6 calcoli completi restano circa 80 stime: 13 per main con 6 main, 26 con 3. Su una macchina lenta calano le stime,
mai sotto 2 per main, e la prima terna è sempre calcolata per intero. Si salva solo una terna calcolata per intero.
Misure finali (stessa macchina, ricerche intere). Nel browser: 3 main 338-457 s, 168-249 team provati; 6 main 352-400 s, 96-189
team. In Vitest, con altri dati: 388-499 s. Limite assoluto 900 s, per le macchine lente. «Interrompi» risponde in 1-5 s.

## Fuori da questa versione
Abisso e Teatro; Minaccioso (mancano i PS); meccaniche del Lupo glaciale; immagine da condividere per i tre team; stagioni passate.

## Fatto quando
- Nessun personaggio, arma posseduta o manufatto è in due dei tre team, anche con il Viaggiatore e le armi in più copie.
- Il tempo di un team salvato coincide con quello che Team optimize mostra per lo stesso boss (tolleranza 2%).
- «Un team» dà gli stessi risultati di oggi; il database non cambia senza salvare, anche interrompendo.
- Con meno di tre main utilizzabili la finestra lo dice invece di fallire.
- Prova nel browser a 1280 e 360 px, fino al salvataggio.
