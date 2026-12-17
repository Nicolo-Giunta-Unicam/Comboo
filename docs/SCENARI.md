# Scenari (file `.comboo.json`)

Uno scenario è **un solo file JSON** con dati di gioco e immagini incorporate. Si gestisce dal menu → **🌐 Scenari**.

```json
{
  "format": "comboo-scenario",
  "formatVersion": 1,
  "meta": { "id": "cyberpunk-2099", "name": "Cyberpunk 2099", "author": "…", "description": "…", "version": "1.0", "license": "…" },
  "game": { "…": "stesso schema di data/game.json" },
  "assets": { "eq-wraps": "data:image/svg+xml,…", "foe-boxing": "data:image/png;base64,…", "duel-boxing": "data:image/webp;base64,…" }
}
```

- **`meta.id`**: 3-40 caratteri (a-z, 0-9, `-`, `_`). Salvataggi, record e correzioni di bilanciamento sono separati per id.
- **`assets`**: stesse chiavi di `assets/KEYS.md` (`eq-<id>`, `foe-<isola>`, `layer-<id>`, `menu-<isola>` e `duel-<isola>` per gli sfondi…). Con uno scenario attivo si usano **solo** queste immagini: quelle mancanti restano le icone di ripiego.
- **Limiti**: 700 KB per immagine, 8 MB in totale, 400 immagini. Solo PNG, JPG, WEBP, GIF, SVG come data URI codificato. Gli SVG non possono contenere script, eventi o collegamenti esterni. Le immagini raster oltre 350 KB vengono ridotte a 1024 px quando si crea il pacchetto.
- **Testi**: all'importazione `<`, `>`, `"` e `` ` `` vengono sostituiti (i testi finiscono in template HTML).
- Gli scenari installati stanno in IndexedDB. Quello attivo si legge in `src/boot.ts` prima del resto del gioco: **cambiare scenario ricarica la pagina**.
- Con uno scenario attivo il tutorial è nascosto (dipende dalle carte del gioco base).
- **Crea pacchetto**: nel pannello Scenari, «Crea uno scenario dai dati correnti» usa i dati attuali (anche la bozza dell'Editor) e le immagini scelte dal computer (il nome del file è la chiave).

- **Lingue**: il pannello Scenari, il pannello di bilanciamento e i messaggi di validazione sono tradotti (italiano/inglese) come il resto del gioco. I testi di uno scenario restano nella lingua in cui sono scritti (`meta.lang` è solo informativo).
