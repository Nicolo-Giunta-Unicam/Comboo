// Punto d'ingresso: carica l'eventuale scenario attivo (asincrono) PRIMA del resto del gioco, che legge i dati in modo sincrono.
import { readActive } from './scenario';
(async () => {
  const f = await readActive().catch(() => null);
  if (f) (globalThis as { __SCENARIO__?: unknown }).__SCENARIO__ = { meta: f.meta, game: f.game, assets: f.assets };
  await import('./main');
})();
