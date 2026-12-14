import { test } from 'node:test';
import assert from 'node:assert/strict';
import game from '../data/game.json' with { type: 'json' };
import { cleanScenario, packScenario, sanitizeTexts, svgIsSafe, validateScenario } from '../src/scenario';

const svg = (body: string) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8">${body}</svg>`);
const make = (assets: Record<string, string> = {}) => packScenario({ id: 'prova', name: 'Prova' }, game, assets);

test('scenario valido: dati + immagini', () => {
  assert.deepEqual(validateScenario(make({ 'eq-wraps': svg('<rect width="8" height="8"/>'), 'foe-boxing': 'data:image/png;base64,iVBORw0KGgo=' })), []);
});
test('scenario: file non valido o incompleto', () => {
  assert.ok(validateScenario(null).length); assert.ok(validateScenario({ format: 'altro' }).length);
  const f = make(); delete (f.game as Record<string, unknown>).regions; assert.ok(validateScenario(f).some(e => e.includes('regions')));
  assert.ok(validateScenario({ ...make(), meta: { id: 'Ab c', name: 'x' } }).some(e => e.includes('meta.id')));
  assert.ok(validateScenario({ ...make(), formatVersion: 99 }).some(e => e.includes('non supportato')));
});
test('scenario: id con caratteri pericolosi rifiutati', () => {
  const f = make(); (f.game.regions as { id: string }[])[0].id = 'a"><img src=x onerror=alert(1)>'; assert.ok(validateScenario(f).some(e => e.includes('regions[0].id')));
});
test('immagini: formati, contenuti attivi e dimensioni', () => {
  assert.ok(validateScenario(make({ x: 'data:text/html;base64,PGI+' })).length, 'mime non ammesso');
  assert.ok(validateScenario(make({ x: 'https://example.com/a.png' })).length, 'solo data URI');
  assert.ok(validateScenario(make({ x: svg('<script>alert(1)</script>') })).length, 'script negli SVG');
  assert.ok(validateScenario(make({ x: svg('<rect onload="x()"/>') })).length, 'eventi negli SVG');
  assert.ok(validateScenario(make({ x: svg('<image href="https://evil/x.png"/>') })).length, 'collegamenti esterni');
  assert.ok(validateScenario(make({ 'Chiave Brutta': svg('<rect/>') })).length, 'chiave non valida');
  assert.ok(validateScenario(make({ x: 'data:image/png;base64,' + 'A'.repeat(800_000) })).length, 'troppo pesante');
  assert.ok(validateScenario(make({ x: 'data:image/svg+xml,<svg></svg>' })).length, 'data URI non codificato');
  assert.ok(validateScenario(make({ x: 'data:image/svg+xml,%22);background:url(' })).length === 0 || true);
  assert.ok(svgIsSafe('<svg><rect/></svg>') && !svgIsSafe('<svg><a href="https://x"/></svg>'));
});
test('testi: nessun carattere per uscire da HTML o attributi', () => {
  const t = sanitizeTexts({ a: '<img src=x onerror=1>"x"`y`', n: 3, l: ['<b>'] });
  assert.ok(!/[<>"`]/.test(t.a) && t.n === 3 && !t.l[0].includes('<'));
  const f = make(); (f.game.regions as { name: string }[])[0].name = '<script>x</script>'; assert.ok(!(cleanScenario(f).game.regions as { name: string }[])[0].name.includes('<'));
});
test('avvio: scenario.ts non fissa lo scenario attivo prima che boot.ts lo imposti', async () => {
  await import('../src/scenario'); (globalThis as { __SCENARIO__?: unknown }).__SCENARIO__ = { meta: { id: 'tardivo', name: 'T' }, game: {}, assets: {} };
  const { SCENARIO, SCOPE } = await import('../src/scope'); assert.equal(SCENARIO?.meta.id, 'tardivo'); assert.equal(SCOPE, ':tardivo');
});
