// Con uno scenario attivo: dati, immagini e salvataggi vengono dallo scenario (in un processo a parte: i dati si leggono all'avvio).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import game from '../data/game.json' with { type: 'json' };
const sc = JSON.parse(JSON.stringify(game)); sc.regions = sc.regions.slice(0, 2); sc.regions[0].name = 'Isola di prova'; sc.choices = [];
const IMG = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg"><rect width="4" height="4"/></svg>');
(globalThis as { __SCENARIO__?: unknown }).__SCENARIO__ = { meta: { id: 'mio-scenario', name: 'Mio' }, game: sc, assets: { 'eq-wraps': IMG } };
(globalThis as { localStorage?: unknown }).localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };

test('scenario attivo: dati, immagini e chiavi di salvataggio', async () => {
  const { GAME, RAW } = await import('../src/gamedata'), { eqIcon } = await import('../src/art'), { SAVE_KEY, BEST_KEY } = await import('../src/save');
  assert.equal(GAME.regions.length, 2); assert.equal(RAW.regions[0].name, 'Isola di prova');
  assert.ok(eqIcon('wraps').includes(IMG)); assert.ok(!eqIcon('muaythai').includes('data:image/png'));
  assert.ok(SAVE_KEY.endsWith(':mio-scenario') && BEST_KEY.endsWith(':mio-scenario'));
});
test('scenario ridotto: un duello si gioca fino in fondo senza errori', async () => {
  const E = await import('../src/engine'); const r = E.newRun(7); r.region = 'boxing'; r.gold = 200;
  assert.equal(E.beginArena(r), null); const c = r.combat!;
  for (let i = 0; i < 60 && r.combat === c && c.enemy.hp > 0 && r.phase === 'combat'; i++) { E.endTurn(r); for (let k = 0; k < 40 && r.combat === c && c.phase !== 'player' && r.phase === 'combat'; k++) E.enemyStep(r); }
  assert.ok(r.phase === 'store' || r.phase === 'over' || c.turn > 1);
});
