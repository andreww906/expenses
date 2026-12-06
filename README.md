# Spese

Webapp per il controllo delle spese.

- **Utenti**: entrano con la sola password e inseriscono una spesa in due schermate a tutto schermo
  (importo → categoria). Con il tasto piccolo «Le mie spese» vedono solo le proprie, mese per mese,
  e possono annullare una spesa appena inserita (entro 10 minuti).
- **Amministratore**: dashboard con riepilogo (mese/anno, filtri per utente e categoria, andamento,
  ripartizione, elenco, esportazione CSV), gestione utenti e gestione categorie (nome, colore, icona,
  ordine, nascondi/mostra).

## Avvio

Serve Node.js 22.13 o successivo (nessuna dipendenza da installare: usa il modulo SQLite integrato).

```sh
npm start          # http://localhost:3000
npm test           # test delle API
```

Al primo avvio la pagina chiede di creare l'account amministratore.

Variabili d'ambiente:

| Variabile | Default | Uso |
|---|---|---|
| `PORT` | `3000` | porta HTTP |
| `DATA_DIR` | `./data` | cartella del database `spese.db` e della chiave `secret.key` |
| `APP_SECRET` | generato in `DATA_DIR/secret.key` | chiave per l'indice delle password |
| `TZ_APP` | `Europe/Rome` | fuso orario con cui si assegna il giorno a ogni spesa |
| `SECURE_COOKIE` | vuoto | metti `1` quando l'app è servita in HTTPS |

Fai il backup di tutta la cartella `DATA_DIR`: senza `secret.key` le password esistenti non funzionano più.

## Login con sola password

La password identifica l'utente, quindi ogni utente deve averne una diversa: l'app rifiuta una password
già in uso. Viene salvata in due forme: un HMAC con la chiave del server (per trovare l'utente) e un
hash scrypt con sale (per verificarla). Dopo 10 tentativi sbagliati lo stesso indirizzo IP viene bloccato
per 15 minuti. La sessione dura 90 giorni.

## Sul telefono

Aprendo l'app dal browser e scegliendo «Aggiungi a schermata Home», si apre a tutto schermo come un'app.

## Struttura

- `server.js`: avvio del server HTTP
- `lib/`: API, database, autenticazione
- `public/`: interfaccia (HTML, CSS, JavaScript senza framework)
- `test/`: test delle API
- `prototypes/`: i prototipi UI iniziali (stili A, B, C)

Font Manrope (SIL Open Font License) incluso in `public/fonts`.
