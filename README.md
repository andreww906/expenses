# Spese

Webapp per il controllo delle spese.

- **Utenti**: entrano con la sola password e inseriscono una spesa in due schermate a tutto schermo
  (importo → categoria). Con il tasto piccolo «Le mie spese» vedono solo le proprie, mese per mese,
  e possono annullare una spesa appena inserita (entro 10 minuti).
- **Progetti**: l'amministratore crea i progetti (es. Casa, Viaggio), ognuno con le sue categorie, e li
  assegna agli utenti. L'utente passa da un progetto all'altro con il tasto in alto; resta selezionato
  l'ultimo usato, anche su un altro dispositivo. Gli amministratori vedono tutti i progetti.
- **Amministratore**: dashboard con riepilogo (mese/anno, filtri per utente e categoria, andamento,
  ripartizione, elenco, esportazione CSV, filtro per progetto), gestione progetti, utenti e gestione categorie (nome, colore, icona,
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

## Docker

```sh
docker compose up -d --build     # http://localhost:3000
```

Il database e la chiave sono nel volume `spese-data` (montato in `/data`), quindi restano anche
se il container viene ricreato o aggiornato. Per aggiornare l'app: `git pull && docker compose up -d --build`.

Backup del volume:

```sh
docker run --rm -v spese_spese-data:/data -v "$PWD":/backup alpine tar czf /backup/spese-backup.tgz -C /data .
```

Se l'app è raggiungibile da Internet, mettila dietro un reverse proxy con HTTPS (Caddy, Nginx, Traefik)
e imposta `SECURE_COOKIE: "1"` in `docker-compose.yml`.

### NAS UGREEN (immagine da GitHub)

A ogni push GitHub Actions esegue i test, costruisce l'immagine e la pubblica su
`ghcr.io/andreww906/expenses` (`latest` = branch principale). Sul NAS crea un Progetto nell'app Docker
con il contenuto di `docker-compose.nas.yml`. Per aggiornare basta riavviare/ridistribuire il Progetto
(o `docker compose pull && docker compose up -d`): i dati restano nel volume `spese-data`.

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
