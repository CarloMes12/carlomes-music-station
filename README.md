# Carlo.Mes Music Station · MVP 0.1

Tre pagine premium coordinate per richieste musicali, regia DJ e proiettore:

- `index.html` — richieste dal telefono, nome obbligatorio, dedica facoltativa, ricerca e antispam.
- `dj.html` — autenticazione Supabase, riproduzione Spotify, coda, playlist di riserva, annunci e controlli.
- `screen.html` — schermo 16:9, QR, copertina, titolo, progresso, nomi e coda live.

### Stato attuale

**Sviluppo / prototipo**, non pronto per eventi pubblici. Sono necessari deploy del servizio Supabase, configurazione Spotify, test di sicurezza e test di riproduzione. Il codice è pubblicato senza password o chiavi private. Spotify non autorizza automaticamente il suo utilizzo per eventi pubblici né la sovrapposizione di dediche audio.

### Configurazione necessaria

1. Le sette tabelle iniziali e lo script di permessi Supabase sono già stati applicati nel progetto dell'utente. La funzione SQL `submit_validated_request` richiede un backend con ruolo `service_role` ed effettua antispam su `device_id`; non va esposta direttamente ai visitatori.
2. Supabase → Edge Functions → crea `music-api` e inserisci il contenuto di `supabase/functions/music-api/index.ts`. **Disattiva Verify JWT** per permettere la ricerca e l'invio pubblici. Configura i segreti `SPOTIFY_CLIENT_ID` e `SPOTIFY_CLIENT_SECRET` nell'ambiente Edge Functions; lo `SUPABASE_SERVICE_ROLE_KEY` deve restare **solo lato server**. Non inserire il Client Secret in GitHub, HTML o chat.
3. Spotify Developers → aggiungi questa Redirect URI: `https://carlomes12.github.io/carlomes-music-station/dj.html` e mantieni autorizzate Web API / Web Playback SDK. Il DJ deve utilizzare Spotify Premium, se disponibile per questa app.
4. GitHub → Settings → Pages → Deploy from a branch → `main` / `(root)`. L'indirizzo pubblico sarà `https://carlomes12.github.io/carlomes-music-station/` dopo la pubblicazione.
5. Verifica che l'account DJ sia presente in `public.dj_admins`; la policy RLS deve impedire lettura/modifica a persone non autorizzate.
6. Testa una richiesta da un telefono, verifica la ricerca, il blocco delle richieste duplicate, la coda sul proiettore e i controlli DJ.

### Sicurezza da completare prima dell'uso con pubblico

- Il limite di 5 minuti è legato al `device_id` persistito dal browser: si può aggirare cancellando i dati del sito. Per uso reale aggiungere rate-limit lato server per indirizzo IP (con gestione privacy), e un controllo anti-bot/CAPTCHA.
- La lista `blocked_words` è una moderazione elementare; non è sufficiente da sola per impedire dediche offensive. Valutare anche un'approvazione preventiva o una moderazione lato server più robusta.
- La funzione Edge pubblica potrebbe ricevere traffico automatizzato ed esaurire quote gratuite. Impostare limiti.
- `dj.html` è visibile pubblicamente ma i dati e le operazioni amministrative sono protetti tramite login Supabase + RLS, che va verificata.
- La barra di avanzamento viene sincronizzata via Supabase ogni pochi secondi. I tempi possono non essere precisi se il browser è in background o il player è messo in pausa fuori dal pannello.
- La voce delle dediche in questo MVP usa `speechSynthesis` del browser. **Piper TTS non è ancora installato.**
- Gli annunci si caricano localmente tramite il pannello DJ, senza inviare il file a GitHub. La musica Spotify e gli annunci sono soggetti alle condizioni della piattaforma.

### Prossime migliorie

Test end-to-end della coda e fine brano, recupero sessione, vera modalità chiusura, dediche vocali locali con Piper e sistema di antiabuso robusto. Il file `annuncio.mp3` non è incluso perché deve essere registrato dall'utente.
