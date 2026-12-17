# Centro aggiornamenti software – Studio Manager Pro

## Attivazione (una sola volta)

1. Aprire il progetto Supabase SMP e il suo SQL Editor.
2. Eseguire integralmente `supabase/migrations/20261217110000_centro_aggiornamenti_software.sql`. È una migrazione additiva; non cancella/modifica tabelle operative preesistenti. Usa tre nuove tabelle e una funzione di pubblicazione atomica accessibile solo al service role.
3. Attendere un deployment **READY** di produzione in Vercel. Il centro usa le variabili già in uso `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `VERCEL_ENV`, `VERCEL_GIT_COMMIT_SHA` e, se presente, `VERCEL_URL`. La service role non va mai esposta al browser.
4. Accedere come amministratore: Impostazioni / Centro aggiornamenti oppure campanella / Gestisci aggiornamenti.

## Flusso operativo

- Selezionare il modulo e la tipologia, compilare titolo e descrizione. I settori iniziali sono proposti automaticamente. L'amministratore può cambiarli e salvare l'associazione per le prossime comunicazioni del proprio studio.
- Selezionare uno o entrambi i canali: avviso interno con conferma di lettura e email Microsoft 365. L'anteprima elenca solo gli utenti attivi del proprio studio.
- Salvare una bozza senza inviare nulla. Se è noto lo SHA della release futura, inserirlo (40 caratteri): l'API blocca la pubblicazione finché la release richiesta non è in esecuzione in produzione. Se non indicato, viene associato lo SHA della versione in produzione corrente. Le bozze devono essere approvate esplicitamente, non ogni commit tecnico richiede un avviso.
- Pubblica e avvisa richiede una seconda conferma e verifica che la bozza non sia stata modificata e l'elenco dei destinatari sia rimasto identico. Il registro conserva lo snapshot, lo SHA GitHub, il riferimento Vercel e le date.
- Le email partono tramite il servizio email interno esistente con account Microsoft 365 personale del mittente. Se la pagina si chiude mentre invia, le email ancora in attesa sono recuperabili dallo storico. Gli esiti incerti non sono reinviati automaticamente; verificare la posta inviata prima di riprovare un errore.
- Gli operatori vedono la campanella e possono confermare la lettura; lo storico dell'amministratore espone esiti e destinatari. Solo il destinatario può confermare la propria lettura, anche se non è amministratore.
- Per il primo test utilizzare **Carica esempio LIPE**, rivedere il testo e salvarlo come bozza. Nessun avviso viene creato o spedito automaticamente durante il deployment o la migrazione.

## Collaudo

- Admin: verificare anteprima Fiscale, selezionare Lavoro / Consulenza e verificare che cambi correttamente; salvare una bozza.
- Non-admin: apertura URL amministrativo negata; campanella visibile.
- Provare pubblicazione con SHA diverso: bloccata. In preview Vercel, pubblicazione e invio bloccati indipendentemente dallo SHA.
- Su produzione, dopo autorizzazione, pubblicare con un settore di prova e account Microsoft 365 collegato. Verificare che un destinatario possa confermare lettura e un non destinatario non legga l'avviso. Controllare i contatori e gli esiti.
- Provare due studi distinti: nessun accesso ai destinatari, bozze, avvisi o mappature dell'altro.
