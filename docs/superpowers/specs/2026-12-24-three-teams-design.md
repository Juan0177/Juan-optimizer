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
- `stygianFight`: stima dei secondi per battere un boss. 9 boss hanno le meccaniche simulate. Stagione fino al 3/2/2027:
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
1. Candidati di ogni main con la logica di oggi.
2. Stima breve di ogni team contro un nemico neutro al livello del boss. Da una sola stima si ricavano i tempi contro **tutti e
   tre** i boss, perché `stygianFight` riporta il danno di ogni elemento alla RES di ogni fase: niente triplo calcolo.
3. Si trova la terna migliore; poi si stimano i team che possono migliorarla, cioè quelli compatibili con gli altri due. È il
   punto più delicato: i migliori team di main diversi vogliono quasi sempre gli stessi supporti.
4. Calcolo completo della terna contro i boss veri. Se cambia l'ordine, si ricalcolano le alternative finché la terna in testa è
   tutta calcolata.

**Durata.** Obiettivo 8 minuti, con avanzamento e «Interrompi» che tiene quanto trovato. Se la misura (primo passo del piano) dice
che non bastano, si riducono i main o i team stimati, non la precisione del calcolo finale.

## Fuori da questa versione
Abisso e Teatro; Minaccioso (mancano i PS); meccaniche del Lupo glaciale; immagine da condividere per i tre team; stagioni passate.

## Fatto quando
- Nessun personaggio, arma posseduta o manufatto è in due dei tre team, anche con il Viaggiatore e le armi in più copie.
- Il tempo di un team salvato coincide con quello che Team optimize mostra per lo stesso boss (tolleranza 2%).
- «Un team» dà gli stessi risultati di oggi; il database non cambia senza salvare, anche interrompendo.
- Con meno di tre main utilizzabili la finestra lo dice invece di fallire.
- Prova nel browser a 1280 e 360 px, fino al salvataggio.
