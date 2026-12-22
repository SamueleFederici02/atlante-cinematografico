# Atlante Cinematografico

I film che hai visto, come una galassia 3D da esplorare. Ogni stella è un film del tuo profilo
[Letterboxd](https://letterboxd.com).

![La galassia, con i film come stelle colorate lungo una spirale](docs/galassia.png)

**[Guarda l'esempio](https://samuelefederici02.github.io/atlante-cinematografico/)**: è la galassia di
Sam021, 1.411 film visti.

- Tocca un film: si accendono quelli con lo stesso regista, gli stessi attori e quelli visti prima e dopo.
- Accendi le costellazioni di registi e attori, e tocca un nome per vedere solo i suoi film.
- Riguarda il tuo percorso, mese per mese, se usi il diario di Letterboxd.
- Filtra per decennio, genere e voto, o cerca per titolo e regista.

È un sito statico: niente server, niente account, e i tuoi dati restano dove li metti tu.

## Crea la tua galassia

Ti servono circa 15 minuti e [Node.js](https://nodejs.org) 20.12 o successivo.

**1. Scarica il progetto.** Pulsante verde **Code → Download ZIP** ed estrai, oppure:

```
git clone https://github.com/SamueleFederici02/atlante-cinematografico.git
cd atlante-cinematografico
```

**2. Esporta i tuoi film da Letterboxd.** Dal sito: Settings → Data → Export your data. Estrai lo zip
dentro `data/letterboxd/`, in modo che `watched.csv` stia direttamente lì.

**3. Prendi una chiave TMDB.** Serve per locandine, registi e attori ed è gratuita: crea un account su
[themoviedb.org](https://www.themoviedb.org), poi Impostazioni → API. Copia il file `.env.example`,
chiamalo `.env` e incolla la chiave dopo `TMDB_API_KEY=`.

**4. Importa e guarda.** Dal terminale, nella cartella del progetto:

```
npm install
npm run import
npm run dev
```

Apri l'indirizzo che compare. Quello indicato come "Network" funziona anche dal telefono, se è sulla
stessa rete.

La prima volta l'import richiede qualche minuto. In seguito scarica solo i film nuovi: rifai i passi 2 e 4
quando vuoi aggiornare la galassia.

### Cosa resta privato

L'export (che contiene la tua email), la chiave TMDB e le correzioni sono esclusi da git.
`public/data/films.json` invece contiene i film, i voti e le date del diario: **se pubblichi il sito o il
repository, chiunque li può vedere.**

### Se un film è abbinato male

L'import elenca i casi dubbi in `data/da-correggere.json`. Crea `data/overrides.json` usando l'`id` indicato
nell'elenco, poi rilancia `npm run import`:

```json
{
  "2a9q": { "tmdbId": 603 },
  "aB3x": { "tmdbId": 87108, "tmdbType": "tv" },
  "cD4y": { "skipTmdb": true, "set": { "director": ["Nome Cognome"], "genres": ["Dramma"] } }
}
```

Il `tmdbId` è il numero nell'indirizzo del film su themoviedb.org. Se un abbinamento dubbio è giusto,
confermalo allo stesso modo e sparirà dall'elenco.

### Metterla online

Fai un fork, carica il tuo `public/data/films.json` e in **Settings → Pages** scegli **GitHub Actions**: a
ogni push il sito si aggiorna da solo.

## Come si legge

- **Posizione:** il tempo corre lungo la spirale, dal film più vecchio al più recente.
- **Colore:** il genere principale.
- **Altezza e luce:** il tuo voto. I film senza voto formano il disco.
- **Stelle con i raggi:** i preferiti del profilo. **Cerchi vuoti:** la watchlist.

La scala del tempo dà più spazio agli anni recenti (`YEAR_SCALE` in `src/data/layout.ts`). Dal pannello dei
filtri si può passare ai grappoli, un ammasso per genere.

## Per chi sviluppa

React, TypeScript, Vite e three.js.

- `npm run dev`: sviluppo in locale
- `npm test`: test
- `npm run build`: controllo dei tipi e sito in `dist/`

`scripts/` contiene l'import, `src/data/` la logica (filtri, ricerca, collegamenti, posizioni), `src/galaxy/`
la scena 3D, `src/ui/` l'interfaccia. `posterUrl` accetta anche la forma `foglio.webp#12`, un riquadro di un
foglio 6×6, per ospitare le locandine in proprio.

`letterboxd-raw.json` in `data/letterboxd/` è un formato alternativo senza anni né link, usato per la galassia
di esempio: l'import ricava gli anni dall'ordine di uscita. Se c'è l'export ufficiale, vince quello.

## Licenza e crediti

Codice con licenza [MIT](LICENSE). Dati e locandine da [TMDB](https://www.themoviedb.org): questo prodotto usa
l'API di TMDB ma non è approvato né certificato da TMDB. Progetto indipendente, non affiliato a Letterboxd.
