import { test } from 'node:test'; import assert from 'node:assert/strict';
import { newRun, maxHp, askMercy, healRun, setStyle, effCost, choosePick, drawDiscard, sellCard, chooseRegion, unlocked, resolvePending, enemyFor, buyOfferEq, buyOfferMv, buyEnergy, rerollOffers, maxEnergy, energyPrice, buyEquipment, sellEquipment, buyMove, sellMove, toggleDeck, ownedCards, beginArena, playCard, endTurn, enemyStep, type Run } from '../src/engine';
import { slotsFor } from '../src/engine';
import { actionOn, buySkill, skillErr, hasSkill, maxDeckOf, maxHandOf, slotsOf, finishRun, recallCard, moveCard, moveErr, retrieveCard, dismissIntro, shieldsOf, moveCardTo, moveToErr } from '../src/engine'; import type { ActionId } from '../src/engine';
import { EQUIPMENT, MOVES, STYLES } from '../src/data'; import { REGIONS } from '../src/regions'; import { CONFIG } from '../src/config'; import { saveRun, loadRun, SAVE_KEY, loadBest, saveBest, runScore, type KV } from '../src/save';
const kv = (): KV & { m: Map<string, string> } => { const m = new Map<string, string>(); return { m, getItem: k => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: k => void m.delete(k) }; };
// Le regole di base si verificano senza vantaggio/svantaggio del primo turno (che ha un test dedicato in fondo).
const FIRST = { turn: (CONFIG as any).energyRamp, guard: (CONFIG.enemy as any).openGuard };
(CONFIG as any).energyRamp = undefined; (CONFIG.enemy as any).openGuard = 0;
const settle = (r: Run) => { const c = r.combat!; for (let i = 0; i < 10 && c.phase === 'resolve'; i++) enemyStep(r); };
const rich = (): Run => { const r = newRun(1); r.gold = 9999; return r; };
test('vittoria: nemico a 0 PV -> store, oro e arena avanzano', () => {
  const r = newRun(1); assert.equal(beginArena(r), null); r.combat!.enemy.hp = 1;
  const j = 'base:jab:0'; r.combat!.hand.push(j);
  if (j) { const g = r.gold; assert.equal(playCard(r, j), null); assert.equal(r.phase, 'combat'); endTurn(r); settle(r); assert.equal(r.phase, 'store'); assert.equal(r.arena, 2); assert.ok(r.gold > g); }
});
test('sconfitta: PV a 0 -> fine run', () => {
  const r = newRun(1); beginArena(r); r.hp = 1; endTurn(r); enemyStep(r); r.combat!.queue = [{ name: 'x', icon: '', dmg: 5, hits: 1, block: 0, heal: 0, dur: 1 }]; enemyStep(r); enemyStep(r);
  assert.equal(r.phase, 'over'); assert.equal(r.combat, null); assert.ok(r.hp === 0);
});
test('acquisti: oro insufficiente e sottrazione corretta', () => {
  const r = newRun(1); r.gold = 5; assert.ok(buyEquipment(r, 'wraps')); assert.equal(r.gold, 5);
  r.gold = 100; assert.equal(buyEquipment(r, 'wraps'), null); assert.equal(r.gold, 100 - EQUIPMENT.wraps.price);
  assert.ok(buyEquipment(r, 'wraps'));
});
test('vendita: rimborso 50% e oggetti non posseduti', () => {
  const r = rich(); assert.ok(sellEquipment(r, 'servo')); buyEquipment(r, 'servo'); const g = r.gold;
  assert.equal(sellEquipment(r, 'servo'), null); assert.equal(r.gold, g + EQUIPMENT.servo.price * CONFIG.sellRatio);
  buyEquipment(r, 'wraps'); assert.ok(sellMove(r, 'wraps_a0')); assert.equal(buyMove(r, 'wraps_a0'), null);
  const g2 = r.gold; assert.equal(sellMove(r, 'wraps_a0'), null); assert.equal(r.gold, g2 + 11);
  assert.ok(buyMove(r, 'servo_a0'), 'serve equipaggiamento installato');
});
test('limite slot', () => {
  const r = rich(); ['wraps', 'plating', 'servo', 'blade'].forEach(e => assert.equal(buyEquipment(r, e), null));
  assert.ok(buyEquipment(r, 'reactor')); r.slots = 5; assert.equal(buyEquipment(r, 'reactor'), null);
});
test('mazzo attivo max 30, collezione può superarlo', () => {
  const r = rich(); r.slots = 15; Object.keys(EQUIPMENT).forEach(e => { buyEquipment(r, e); buyMove(r, EQUIPMENT[e].advanced[0]); });
  const owned = ownedCards(r); assert.ok(owned.length > CONFIG.maxDeck); assert.equal(r.deck.length, CONFIG.maxDeck);
  const out = owned.find(c => !r.deck.includes(c.uid))!; assert.ok(toggleDeck(r, out.uid));
  assert.equal(toggleDeck(r, r.deck[0]), null); assert.equal(toggleDeck(r, out.uid), null); assert.equal(r.deck.length, CONFIG.maxDeck);
});
test('persistenza e ripristino', () => {
  const s = kv(), r = rich(); buyEquipment(r, 'blade'); beginArena(r); saveRun(r, s);
  assert.deepEqual(loadRun(s), r); s.m.set(SAVE_KEY, '{"v":1}'); assert.equal(loadRun(s), null); s.m.set(SAVE_KEY, 'x'); assert.equal(loadRun(s), null);
});
test('punteggio migliore: si salva solo il più alto e resiste ai dati rovinati', () => {
  const s = kv(), r = rich(); r.arena = 6; assert.equal(runScore(r), 5); assert.equal(loadBest(s), 0);
  assert.equal(saveBest(5, s), true); assert.equal(loadBest(s), 5); assert.equal(saveBest(3, s), false); assert.equal(saveBest(5, s), false); assert.equal(loadBest(s), 5);
  assert.equal(saveBest(9, s), true); assert.equal(loadBest(s), 9); s.setItem('cardrogue.best.v1', 'x'); assert.equal(loadBest(s), 0); s.setItem('cardrogue.best.v1', '-4'); assert.equal(loadBest(s), 0);
});
test('mano: 5 iniziali, +1 a turno, la mano persiste; il nemico gioca una carta per volta', () => {
  const r = newRun(3); beginArena(r); const c = r.combat!; assert.equal(c.hand.length, 5); const keep = [...c.hand];
  endTurn(r); settle(r); const n = c.queue.length; assert.ok(n >= 2); enemyStep(r); assert.equal(c.queue.length, n - 1); assert.ok(c.last);
  for (let i = 0; i < 20 && c.phase === 'enemy'; i++) enemyStep(r);
  assert.deepEqual(c.played, {}); assert.equal(c.phase, 'player'); assert.equal(c.hand.length, 7); assert.ok(keep.every(u => c.hand.includes(u)));
});
test('energia: il costo viene scalato e senza energia la carta non si gioca', () => {
  const r = newRun(3); beginArena(r); const c = r.combat!; c.enemy.hp = c.enemy.maxHp = 1000; c.hand = ['eq:wraps:1', 'eq:wraps:2', 'base:jab:0'];
  const e0 = c.energy, k1 = effCost(c, 'eq:wraps:1'); assert.equal(playCard(r, 'eq:wraps:1'), null); assert.equal(c.energy, e0 - k1); assert.equal(playCard(r, 'eq:wraps:2'), null);
  c.energy = 0; assert.ok(playCard(r, 'base:jab:0')); assert.equal(c.hand.length, 1); // senza energia non si gioca
});
test('estensioni energia: prezzo crescente, limite 10, energia a inizio turno', () => {
  const r = rich(); assert.equal(maxEnergy(r), CONFIG.energyPerTurn); const p0 = energyPrice(r), g = r.gold;
  assert.equal(buyEnergy(r), null); assert.equal(r.gold, g - p0); assert.ok(energyPrice(r) > p0);
  while (maxEnergy(r) < CONFIG.maxEnergy) assert.equal(buyEnergy(r), null);
  assert.equal(maxEnergy(r), 10); const g2 = r.gold; assert.ok(buyEnergy(r)); assert.equal(r.gold, g2);
  beginArena(r); assert.equal(r.combat!.energy, 10); const q = newRun(1); q.gold = 0; assert.ok(buyEnergy(q));
});
test('costi carta diversificati e crescenti con la forza', () => {
  assert.ok(new Set(Object.values(MOVES).map(m => m.cost)).size >= 5); assert.ok(MOVES.jab.cost < MOVES.rift_a0.cost);
});
test('combo base: stessa carta nello stesso round +10%/+20%, massimo 3', () => {
  const r = newRun(3); beginArena(r); const c = r.combat!; c.enemy.hp = c.enemy.maxHp = 1000; c.energy = 10; c.hand = Array(4).fill('eq:servo:0');
  for (let i = 0; i < 4; i++) assert.equal(playCard(r, 'eq:servo:0'), null); assert.deepEqual(c.field.off.map(p => p.dmg), [9, 11, 12, 12]); assert.equal(c.enemy.hp, 1000);
});
test('concatenazione: bonus solo se la carta precedente è quella indicata', () => {
  const r = newRun(3); beginArena(r); const c = r.combat!; c.enemy.hp = c.enemy.maxHp = 1000; c.energy = 10; c.hand = ['eq:wraps:2', 'base:jab:0', 'eq:wraps:2'];
  for (let i = 0; i < 3; i++) assert.equal(playCard(r, c.hand[0]), null); assert.deepEqual(c.field.off.map(p => p.dmg), [5, 4, 10]);
});
test('campo: danni solo a fine turno; pesca immediata al piazzamento', () => {
  const r = newRun(3); beginArena(r); const c = r.combat!; c.energy = 10; c.enemy.hp = c.enemy.maxHp = 1000; c.hand = ['base:jab:0', 'base:focus:8']; const dr = c.draw.length;
  assert.equal(playCard(r, 'base:jab:0'), null); assert.equal(c.enemy.hp, 1000); assert.equal(c.field.off.length, 1);
  assert.equal(playCard(r, 'base:focus:8'), null); assert.equal(c.field.def.length, 1); assert.equal(c.hand.length, 1); assert.equal(c.draw.length, dr - 1);
  endTurn(r); settle(r); assert.equal(c.enemy.hp, 996); assert.equal(c.field.off.length, 0);
});
test('difese: durata in turni', () => {
  const r = newRun(3); beginArena(r); const c = r.combat!; c.energy = 10; c.hand = ['eq:plating:0'];
  assert.equal(playCard(r, 'eq:plating:0'), null); assert.equal(c.field.def[0].ttl, 2);
  endTurn(r); settle(r); c.queue = []; enemyStep(r); assert.equal(c.field.def.length, 1); assert.equal(c.field.def[0].ttl, 1);
  endTurn(r); settle(r); c.queue = []; enemyStep(r); assert.equal(c.field.def.length, 0);
});
test('difesa "finché abbattuta" assorbe i colpi e poi cade', () => {
  const r = newRun(3); beginArena(r); const c = r.combat!; c.energy = 10; c.hand = ['buy:plating_a0'];
  assert.equal(playCard(r, 'buy:plating_a0'), null); assert.equal(c.field.def[0].ttl, -1);
  endTurn(r); settle(r); c.queue = []; c.foeField.off.push({ uid: '', name: 'x', icon: '', src: '', dmg: 20, hits: 1, block: 0, ttl: 1 }); enemyStep(r);
  assert.equal(r.hp, 36); assert.equal(c.field.def.length, 0);
});
test('store: 3 offerte casuali, acquisto per offerta, mosse offribili solo se l\'equipaggiamento è installato', () => {
  const r = rich(); assert.equal(r.offers.eq.filter(Boolean).length, 3); assert.equal(r.offers.mv.filter(Boolean).length, 0);
  const id = r.offers.eq[0]!, g = r.gold; assert.equal(buyOfferEq(r, 0), null); assert.equal(r.gold, g - EQUIPMENT[id].price); assert.equal(r.offers.eq[0], null); assert.ok(buyOfferEq(r, 0));
  const mi = r.offers.mv.findIndex(m => m && MOVES[m].source === id); assert.ok(mi >= 0);
  const g2 = r.gold; assert.equal(buyOfferMv(r, mi), null); assert.ok(r.gold < g2); assert.equal(r.offers.mv[mi], null); assert.ok(buyOfferMv(r, mi));
});
test('i nemici hanno equipaggiamento che cresce con l\'arena', () => {
  assert.equal(enemyFor(1).gear.length, 1); assert.equal(enemyFor(4).gear.length, 2); assert.ok(enemyFor(40).gear.length <= Object.keys(EQUIPMENT).length);
  assert.ok(enemyFor(1).hp >= Math.round(CONFIG.enemy.hpBase));
});
test('carta misteriosa: prezzo ridotto, carta reale, rimborso 50% sul prezzo pagato', () => {
  const r = rich(), id = r.offers.eq[2]!, g = r.gold, p = r.offers.eqPrice; assert.ok(p > 0 && id);
  assert.equal(buyOfferEq(r, 2), null); assert.equal(r.gold, g - p); assert.ok(r.equipped.includes(id)); assert.equal(r.paid[id], p); assert.equal(r.offers.eq[2], null);
  const g2 = r.gold; assert.equal(sellEquipment(r, id), null); assert.equal(r.gold, g2 + Math.floor(p * CONFIG.sellRatio));
});
test('carta misteriosa senza slot liberi: si paga, poi sostituisci o scarta (metà del valore)', () => {
  const r = rich(), hid = r.offers.eq[2]!; Object.keys(EQUIPMENT).filter(e => e !== hid).slice(0, CONFIG.startSlots).forEach(e => assert.equal(buyEquipment(r, e), null));
  const g = r.gold; assert.equal(buyOfferEq(r, 2), null); assert.equal(r.pending!.id, hid); assert.equal(r.gold, g - r.offers.eqPrice); assert.ok(beginArena(r));
  const g2 = r.gold; assert.equal(resolvePending(r, 'discard'), null); assert.equal(r.gold, g2 + Math.floor(EQUIPMENT[hid].price * CONFIG.sellRatio)); assert.equal(r.pending, null);
  r.pending = { id: hid, paid: 10 }; const old = r.equipped[0]; assert.ok(resolvePending(r, 'replace', 'nope')); assert.equal(resolvePending(r, 'replace', old), null);
  assert.ok(r.equipped.includes(hid) && !r.equipped.includes(old)); assert.equal(r.paid[hid], 10); assert.equal(r.pending, null);
});
test('isole: bloccate finché non si vincono 5 partite; progressi, sblocco e nemici per isola', () => {
  const r = newRun(1); assert.deepEqual(unlocked(r), ['boxing']); assert.ok(chooseRegion(r, 'nope')); assert.ok(chooseRegion(r, 'battlefield')); assert.equal(chooseRegion(r, 'boxing'), null);
  assert.equal(enemyFor(1, 'desert').art, 'desert'); assert.notEqual(enemyFor(1, 'desert').name, enemyFor(1, 'volcano').name);
  const win = () => { beginArena(r); r.combat!.enemy.hp = 1; r.combat!.hand.push('base:jab:0'); playCard(r, 'base:jab:0'); endTurn(r); settle(r); };
  beginArena(r); assert.equal(r.combat!.enemy.name, REGIONS.boxing.enemies[0].name); assert.equal(r.combat!.enemy.art, 'boxing'); r.phase = 'store'; r.combat = null;
  win(); assert.equal(r.progress!.boxing, 1); assert.equal(r.needsMap, false); assert.deepEqual(unlocked(r), ['boxing']);
  r.progress = { boxing: 4 }; win(); assert.equal(r.progress.boxing, 5); assert.equal(r.needsMap, true); assert.deepEqual(unlocked(r), ['boxing', 'battlefield']);
  assert.equal(chooseRegion(r, 'battlefield'), null); beginArena(r); assert.equal(r.combat!.enemy.name, REGIONS.battlefield.enemies[0].name);
});
test('vendita carte: tutte vendibili, ma nel mazzo restano almeno 10 carte', () => {
  const r = rich(); assert.ok(sellCard(r, 'base:jab:0')); buyEquipment(r, 'wraps'); const g = r.gold;
  assert.equal(sellCard(r, 'base:jab:0'), null); assert.equal(r.gold, g + CONFIG.cardValueBase); assert.equal(r.deck.length, 12); assert.ok(!ownedCards(r).some(c => c.uid === 'base:jab:0'));
  assert.equal(sellCard(r, 'eq:wraps:0'), null); assert.equal(sellCard(r, 'eq:wraps:1'), null); assert.equal(r.deck.length, 10);
  assert.ok(sellCard(r, 'eq:wraps:2')); assert.ok(sellEquipment(r, 'wraps')); assert.ok(sellCard(r, 'nope'));
});
test('god mode: tutte le isole sbloccate', () => {
  const r = newRun(1); assert.deepEqual(unlocked(r), ['boxing']); r.god = true; assert.equal(unlocked(r).length, 6); assert.equal(chooseRegion(r, 'volcano'), null);
});
test('carta di fuga: requisiti di partita, poi si lascia il duello senza conseguenze', () => {
  const r = rich(); beginArena(r); const c = r.combat!, g = r.gold, a = r.arena; c.energy = 10; c.hand = ['buy:footwork_a1'];
  assert.ok(playCard(r, 'buy:footwork_a1')); assert.equal(r.phase, 'combat'); r.hp = 10;
  assert.equal(playCard(r, 'buy:footwork_a1'), null); assert.equal(r.phase, 'store'); assert.equal(r.combat, null); assert.equal(r.outcome, 'flee'); assert.equal(r.gold, g); assert.equal(r.arena, a); assert.equal(r.needsMap, false);
});
test('pietà: se risparmiato soldi dimezzati e si torna allo store; altrimenti il duello continua', () => {
  let s1 = false, s2 = false;
  for (let s = 1; s < 80 && !(s1 && s2); s++) {
    const r = rich(); r.rng = s; beginArena(r); const g = r.gold, res = askMercy(r);
    if (res.spared) { s1 = true; assert.equal(r.phase, 'store'); assert.equal(r.gold, Math.floor(g / 2)); assert.equal(r.outcome, 'spared'); assert.equal(r.needsMap, false); }
    else { s2 = true; assert.equal(r.phase, 'combat'); assert.equal(r.combat!.phase, 'resolve'); assert.equal(r.gold, g); for (let i = 0; i < 30 && r.combat && (r.combat.phase as string) !== 'player'; i++) enemyStep(r); assert.match(askMercy(r).err ?? '', /già/); }
  }
  assert.ok(s1 && s2);
});
test('vita: duello a PV pieni (anche con PV massimi aumentati); sotto il 30% parti all\'80% finché non paghi la cura', () => {
  const r = rich(); buyEquipment(r, 'plating'); beginArena(r); assert.equal(maxHp(r), 48); assert.equal(r.hp, 48);
  r.hp = 10; r.combat!.enemy.hp = 1; r.combat!.hand.push('base:jab:0'); playCard(r, 'base:jab:0'); endTurn(r); settle(r); assert.equal(r.wounded, true);
  const r2: Run = JSON.parse(JSON.stringify(r)); beginArena(r2); assert.equal(r2.hp, Math.ceil(maxHp(r2) * 0.8));
  const g = r.gold; assert.equal(healRun(r), null); assert.equal(r.gold, g - 15); assert.ok(healRun(r)); beginArena(r); assert.equal(r.hp, maxHp(r));
});
test('combo: valida solo tra carte consecutive; Comboo = catena di almeno 3 mosse (uguali o concatenate)', () => {
  const r = rich(); beginArena(r); const c = r.combat!; c.enemy.hp = c.enemy.maxHp = 1000; c.energy = 10; c.hand = ['eq:servo:0', 'base:jab:0', 'eq:servo:0'];
  for (let i = 0; i < 3; i++) assert.equal(playCard(r, c.hand[0]), null); assert.deepEqual(c.field.off.map(p => p.dmg), [9, 4, 9]); assert.equal(c.tier, 0); // non adiacenti: nessun bonus
  c.hand = ['base:jab:1', 'base:jab:2', 'eq:wraps:2']; c.lastBy = { off: null, def: null }; c.runs = { off: 0, def: 0 }; c.chains = { off: 0, def: 0 }; c.field.off = [];
  playCard(r, 'base:jab:1'); assert.equal(c.tier, 0); playCard(r, 'base:jab:2'); assert.equal(c.tier, 1); playCard(r, 'eq:wraps:2'); assert.equal(c.tier, 2); // jab, jab (+20%), Uno-due dopo Jab: Comboo
  c.hand.push('base:guard:5'); playCard(r, 'base:guard:5'); assert.equal(c.tier, 0); assert.equal(c.combo, '');
});
test('combo: una carta di genere diverso non interrompe la combo (jab, guardia, jab = combo di jab)', () => {
  const r = newRun(3); beginArena(r); const c = r.combat!; c.enemy.hp = c.enemy.maxHp = 1000; c.energy = 30; c.hand = ['base:jab:0', 'base:guard:5', 'base:jab:1'];
  for (let i = 0; i < 3; i++) assert.equal(playCard(r, c.hand[0]), null); assert.deepEqual(c.field.off.map(p => p.dmg), [4, 5]); assert.equal(c.field.def.length, 1);
});
test('concatenazione tra generi: Distorsione (difesa) -> Nova (attacco) anche con un attacco in mezzo', () => {
  const r = newRun(3); beginArena(r); const c = r.combat!; c.enemy.hp = c.enemy.maxHp = 1000; c.energy = 30; c.hand = ['eq:rift:1', 'base:jab:0', 'buy:rift_a0'];
  for (let i = 0; i < 3; i++) assert.equal(playCard(r, c.hand[0]), null); assert.deepEqual(c.field.off.map(p => p.dmg), [4, 35]);
});
test('stile iniziale scelto a mano: ogni stile ha il suo mazzo base di 10 carte', () => {
  for (const st of STYLES) { const r = newRun(1); assert.equal(setStyle(r, st.id), null); assert.equal(r.deck.length, 10); assert.deepEqual(ownedCards(r).map(c => c.move), st.deck); }
  assert.ok(setStyle(newRun(1), 'nope'));
});
const fresh = (hand: string[]) => { const r = newRun(3); beginArena(r); const c = r.combat!; c.enemy.hp = c.enemy.maxHp = 1000; c.energy = 30; c.hand = hand; return { r, c }; };
test('sinergie: Adrenalina (+2 alle offensive, anche già schierate), Momentum, Flow', () => {
  let { r, c } = fresh(['base:jab:0', 'buy:wraps_a1', 'base:jab:1']); playCard(r, 'base:jab:0'); playCard(r, 'buy:wraps_a1'); assert.equal(c.field.off[0].dmg, 6); playCard(r, 'base:jab:1'); assert.equal(c.field.off[1].dmg, 7); assert.equal(c.field.def.length, 0);
  ({ r, c } = fresh(['base:jab:0', 'base:guard:5', 'buy:servo_a1'])); for (let i = 0; i < 3; i++) playCard(r, c.hand[0]); assert.equal(c.field.off[1].dmg, 3);
  ({ r, c } = fresh(['base:jab:0', 'base:jab:1', 'buy:stance_a1'])); for (let i = 0; i < 3; i++) playCard(r, c.hand[0]); assert.equal(c.field.def[0].block, 4);
});
test('sinergie: Riscaldamento (prossima carta a costo 0), Duplicazione (schierata due volte), Punti deboli (scudi nemici ignorati)', () => {
  let { r, c } = fresh(['buy:footwork_a2', 'eq:servo:0']); c.energy = 5; playCard(r, 'buy:footwork_a2'); assert.equal(c.energy, 4); playCard(r, 'eq:servo:0'); assert.equal(c.energy, 4);
  ({ r, c } = fresh(['buy:fruit_a2', 'base:jab:0'])); playCard(r, 'buy:fruit_a2'); playCard(r, 'base:jab:0'); assert.equal(c.field.off.length, 2); assert.equal(c.field.off[1].uid, '');
  ({ r, c } = fresh(['base:jab:0', 'buy:blade_a1'])); c.foeField.def.push({ uid: '', name: 's', icon: '', src: '', dmg: 0, hits: 1, block: 50, ttl: 5 }); for (let i = 0; i < 2; i++) playCard(r, c.hand[0]);
  endTurn(r); settle(r); assert.equal(c.enemy.hp, 996); assert.equal(c.foeField.def[0].block, 50);
});
test('sinergie: Clonazione copia l\'ultima carta; Stratega mostra 3 carte e la scelta costa 1', () => {
  let { r, c } = fresh(['buy:dash_a2']); assert.ok(playCard(r, 'buy:dash_a2'));
  ({ r, c } = fresh(['base:jab:0', 'buy:dash_a2'])); playCard(r, 'base:jab:0'); playCard(r, 'buy:dash_a2'); assert.ok(c.hand.some(u => u.startsWith('clone:jab:'))); const cl = c.hand[0]; assert.equal(playCard(r, cl), null); assert.equal(c.discard.includes(cl), false);
  ({ r, c } = fresh(['buy:reactor_a1'])); c.draw = ['base:guard:5', 'base:jab:1', 'eq:servo:0']; playCard(r, 'buy:reactor_a1'); assert.equal(c.pick!.length, 3); assert.ok(playCard(r, 'buy:reactor_a1')); assert.ok(endTurn(r));
  assert.equal(choosePick(r, 'eq:servo:0'), null); assert.ok(c.hand.includes('eq:servo:0')); assert.equal(effCost(c, 'eq:servo:0'), 1); assert.equal(c.draw.includes('eq:servo:0'), false);
});
test('mazzo finito: nessun rimescolo automatico; mano massima 10; spendendo energia gli scarti tornano nel mazzo e si pesca', () => {
  const { r, c } = fresh(Array(9).fill('base:jab:0')); c.draw = ['base:guard:5', 'base:guard:6', 'base:guard:7']; endTurn(r); settle(r); c.queue = []; enemyStep(r);
  assert.equal(c.hand.length, 10); assert.equal(c.draw.length, 2); // a 9 carte se ne pesca una sola
  c.draw = []; c.discard = ['base:jab:3', 'base:jab:4']; c.hand = ['base:guard:5']; c.energy = CONFIG.discardDrawCost - 1; assert.ok(drawDiscard(r)); c.energy = CONFIG.discardDrawCost + 2; const n0 = c.hand.length;
  assert.equal(drawDiscard(r), null); assert.equal(c.energy, 2); assert.equal(c.hand.length, n0 + CONFIG.discardDrawCards); assert.equal(c.discard.length, 0); assert.equal(c.draw.length, 2 - CONFIG.discardDrawCards); assert.ok(['base:jab:3', 'base:jab:4'].includes(c.hand[1]) && ['base:jab:3', 'base:jab:4'].includes(c.draw[0]) && c.hand[1] !== c.draw[0]);
  c.draw = ['base:jab:1']; assert.ok(drawDiscard(r)); c.draw = []; c.hand = Array(10).fill('base:jab:0'); c.energy = 9; assert.ok(drawDiscard(r));
});

test('Scudo d\'assalto: danno pari agli scudi attivi, aggiornato dalle difese giocate dopo', () => {
  const { r, c } = fresh(['base:guard:5', 'buy:stance_a2', 'base:guard:6']);
  assert.equal(playCard(r, 'base:guard:5'), null); const sh1 = c.field.def.reduce((s, p) => s + p.block, 0); assert.ok(sh1 > 0);
  assert.equal(playCard(r, 'buy:stance_a2'), null); assert.equal(c.field.off.length, 1); assert.equal(c.field.off[0].dmg, sh1); assert.equal(c.hand.length, 1);
  assert.equal(playCard(r, 'base:guard:6'), null); const sh2 = c.field.def.reduce((s, p) => s + p.block, 0); assert.ok(sh2 > sh1); assert.equal(c.field.off[0].dmg, sh2);
});

import { pendingChoice, makeChoice, chapterKey, goldUnit, choiceGold, resolveOutcome, scaledFx } from '../src/engine'; import { CHOICES } from '../src/data';
test('scelte di capitolo: nessuna prima della mappa, una per capitolo, effetti applicati e consumati nel duello', () => {
  const r = newRun(5); assert.equal(pendingChoice(r), null); assert.equal(chooseRegion(r, 'boxing'), null);
  const p = pendingChoice(r)!; assert.ok(p); assert.equal(p.options.length, 3); assert.equal(chapterKey(r), 'boxing:0');
  assert.ok(makeChoice(r, 'zzz')); // opzione inesistente
});
test('scelte di capitolo: ricompense e malus', () => {
  const r = newRun(7); chooseRegion(r, 'boxing'); r.gold = 50; const p = pendingChoice(r)!;
  const o = p.options[0], g0 = r.gold; assert.equal(makeChoice(r, o.id), null); assert.equal(r.gold, Math.max(0, g0 + choiceGold(r, o.fx)));
  assert.equal(pendingChoice(r), null); assert.ok(makeChoice(r, o.id)); // già fatta
  // un duello ripetuto (fuga) nello stesso capitolo non genera una nuova scelta
  r.boon = { block: 6, energy: 1, draw: 1, foeHp: -10, hp: -4 }; const hp0 = maxHp(r); beginArena(r); const c = r.combat!;
  assert.equal(r.boon, undefined); assert.equal(r.hp, hp0 - 4); assert.equal(c.energy, maxEnergy(r) + 1); assert.equal(c.hand.length, CONFIG.startHand + 1);
  assert.equal(c.field.def.reduce((s, x) => s + x.block, 0), 6); assert.ok(c.enemy.hp < enemyFor(r.arena, 'boxing', 0).maxHp);
  resolveOutcome(r, 'flee'); assert.equal(pendingChoice(r), null);
});
test('scelte di capitolo: ogni capitolo di ogni isola ha eventi suoi, coerenti col livello, deterministici e bilanciati', () => {
  for (const rg of Object.keys(REGIONS)) for (let at = 0; at < CONFIG.matchesPerIsland; at++) assert.ok(CHOICES.filter(e => e.region === rg && e.at === at).length >= 1, `${rg}:${at}`);
  const r = newRun(11); chooseRegion(r, 'boxing'); r.region = 'desert'; r.arena = 7; const p = pendingChoice(r)!; assert.equal(p.ev.region, 'desert'); assert.equal(p.ev.at, 0);
  assert.deepEqual(pendingChoice(r)!.options.map(x => x.id), p.options.map(x => x.id)); assert.equal(pendingChoice(r)!.ev.id, p.ev.id);
  // l'incontro successivo dell'isola pesca un evento del capitolo 2, diverso dal primo
  makeChoice(r, p.options[0].id); r.progress = { ...r.progress, desert: 1 }; const q = pendingChoice(r)!; assert.equal(q.ev.at, 1); assert.notEqual(q.ev.id, p.ev.id);
  // pesi misurati col simulatore (effetto di ogni bonus sui PV residui a fine duello): 1 punto ~ 7 punti % di PV; l'energia al 1° turno vale poco, scudo e PV nemici molto
  const W: Record<string, number> = { gold: 1, block: 1 / 6, energy: 0.2, draw: 0.35, foeHp: -0.06, hp: 0.2 };
  for (const e of CHOICES) { assert.ok(e.options.length >= 3 && e.options.length <= 4, e.id); assert.ok(e.options.some(o => !o.req), `${e.id}: serve almeno un'opzione sempre disponibile`); const pts = e.options.map(o => Object.entries(o.fx).reduce((s, [k, v]) => s + W[k] * (v as number), 0)); assert.ok(Math.min(...pts) >= 1.1 && Math.max(...pts) <= 1.9 && Math.max(...pts) - Math.min(...pts) <= 0.5, `${e.id}: ${pts}`); for (const o of e.options) assert.ok(Object.values(o.fx).filter(Boolean).length <= 2, `${e.id}/${o.id}: più di 2 effetti`); }
  // il livello conta: oro, scudo e malus crescono con l'arena
  const a = newRun(1), b = newRun(1); b.arena = 20; assert.ok(goldUnit(b) > goldUnit(a)); assert.ok(scaledFx(b, { block: 12 }).block! > scaledFx(a, { block: 12 }).block!); assert.ok(scaledFx(b, { hp: -4 }).hp! < scaledFx(a, { hp: -4 }).hp!);
});

test('cicatrici: un duello chiuso sotto il 30% di salute ne lascia una permanente (anche se poi ti curi); fuga e salute alta no', () => {
  const r = newRun(3); chooseRegion(r, 'boxing'); beginArena(r); r.hp = Math.floor(maxHp(r) * 0.2); resolveOutcome(r, 'win'); assert.equal(r.scars, 1); assert.match(r.msg, /cicatrice/);
  r.gold = 100; assert.equal(healRun(r), null); assert.equal(r.wounded, false); assert.equal(r.scars, 1); // curarsi non la toglie
  beginArena(r); r.hp = maxHp(r); resolveOutcome(r, 'win'); assert.equal(r.scars, 1);
  beginArena(r); r.hp = 1; resolveOutcome(r, 'flee'); assert.equal(r.scars, 1);
  for (let i = 0; i < 10; i++) { beginArena(r); r.hp = 1; resolveOutcome(r, 'spared'); } assert.equal(r.scars, CONFIG.maxScars);
});

test('regole di bilanciamento: PV per arena, mano rifornita a inizio turno, tetto ai danni subiti in un turno', () => {
  const r = rich(); const base = maxHp(r); r.arena = 11; assert.equal(maxHp(r), base + Math.round(CONFIG.hpPerArena * 10)); r.arena = 1;
  beginArena(r); const c = r.combat!; c.enemy.hp = c.enemy.maxHp = 100000; c.hand = ['base:jab:0']; c.enemy.atk = 1e6; endTurn(r); for (let g = 0; g < 300 && r.phase === 'combat' && c.phase !== 'player'; g++) enemyStep(r);
  assert.equal(r.phase, 'combat'); assert.ok(r.hp >= Math.floor(maxHp(r) * (1 - CONFIG.enemy.burstCap)) - 1, `PV ${r.hp}: il tetto ai danni per turno non regge`);
  assert.equal(c.hand.length, Math.max(1 + CONFIG.drawPerTurn, CONFIG.handTarget)); // 1 carta in mano: si rifornisce fino a handTarget
});

test('combo: pescaggio fisso di 2 carte, +1 al turno dopo se nel turno hai fatto almeno una combo', () => {
  const run = (combo: boolean) => { const r = rich(); beginArena(r); const c = r.combat!; c.enemy.hp = c.enemy.maxHp = 100000; c.energy = 9; c.hand = ['base:jab:0', 'base:jab:1', 'base:guard:5']; c.draw = ['base:jab:2', 'base:jab:3', 'base:jab:4', 'base:guard:6', 'base:guard:7']; c.discard = [];
    assert.equal(playCard(r, 'base:jab:0'), null); if (combo) assert.equal(playCard(r, 'base:jab:1'), null); else assert.equal(playCard(r, 'base:guard:5'), null);
    assert.equal(combo, (c.mods?.combos ?? 0) > 0); const before = c.hand.length; endTurn(r); for (let g = 0; g < 300 && r.phase === 'combat' && c.phase !== 'player'; g++) enemyStep(r); return c.hand.length - before; };
  assert.equal(run(false), CONFIG.drawPerTurn); assert.equal(run(true), CONFIG.drawPerTurn + CONFIG.comboDraw); assert.equal(CONFIG.drawPerTurn, 2);
});
test('nemici: ognuno ha un moveset riconoscibile e diverso dagli altri', () => {
  const sets = new Set<string>(); let n = 0; for (const rg of Object.values(REGIONS)) for (const e of rg.enemies) { assert.ok(e.moves && e.moves.length >= 3, e.name); sets.add([...new Set(e.moves)].sort().join(',')); n++; } assert.equal(sets.size, n);
});

// ---- categorie e effetti per categoria ----
const arena = (hand: string[], bought: string[] = [], equipped: string[] = []) => { const r = newRun(5); r.arena = 3; r.bought = bought; r.equipped = equipped; beginArena(r); const c = r.combat!; c.energy = 10; c.hand = [...hand]; c.draw = []; c.queue = []; return { r, c }; };
test('categorie: ogni carta ne ha una valida (le mosse base sono Corpo a corpo, le armi bianche Lame)', () => {
  for (const m of Object.values(MOVES)) assert.ok(['melee', 'blade', 'firearm', 'magic'].includes(m.cat), `categoria mancante: ${m.id}`);
  assert.equal(MOVES.jab.cat, 'melee'); assert.equal(MOVES.blade_0.cat, 'blade'); assert.equal(MOVES.revolver_0.cat, 'firearm'); assert.equal(MOVES.grimoire_0.cat, 'magic');
});
test('per ogni carta giocata nel turno: Furia scatenata dà +2 danni e +1 guardia per ogni Corpo a corpo già giocato', () => {
  const { r, c } = arena(['base:jab:0', 'base:kick:1', 'base:guard:2', 'buy:wraps_a3'], ['wraps_a3']);
  playCard(r, 'base:jab:0'); playCard(r, 'base:kick:1'); playCard(r, 'base:guard:2'); const b = c.block; playCard(r, 'buy:wraps_a3');
  const p = c.field.off.at(-1)!; assert.equal(p.dmg, 4 + 3 * 2); assert.equal(c.block - b, 3); // 3 carte Corpo a corpo giocate prima
});
test('per ogni carta in mano: Biblioteca viva pesca una carta per ogni Magia rimasta in mano (la carta stessa non conta)', () => {
  const { r, c } = arena(['buy:grimoire_a0', 'buy:grimoire_a1', 'buy:grimoire_a1', 'base:jab:0'], ['grimoire_a0', 'grimoire_a1']); c.draw = ['base:guard:7', 'base:guard:8', 'base:guard:9', 'base:guard:6'];
  playCard(r, 'buy:grimoire_a0'); assert.equal(c.hand.length, 3 + 2); // 2 Magie in mano -> pesca 2
});
test('categoria diversa non conta: Sparatoria (Armi da fuoco) ignora le carte Corpo a corpo', () => {
  const { r, c } = arena(['base:jab:0', 'buy:revolver_a0'], ['revolver_a0']); playCard(r, 'base:jab:0'); playCard(r, 'buy:revolver_a0'); assert.equal(c.field.off.at(-1)!.dmg, 5);
});
test('difesa permanente: infligge danni diretti ogni volta che viene colpita (Guardia spinata)', () => {
  const { r, c } = arena(['buy:stance_a4'], ['stance_a4']); playCard(r, 'buy:stance_a4'); endTurn(r); settle(r); c.queue = [];
  const hp0 = c.enemy.hp; c.foeField.off.push({ uid: '', name: 'x', icon: '', src: '', dmg: 2, hits: 1, block: 0, ttl: 1 }, { uid: '', name: 'y', icon: '', src: '', dmg: 2, hits: 1, block: 0, ttl: 1 });
  enemyStep(r); assert.equal(c.enemy.hp, hp0 - 2); enemyStep(r); assert.equal(c.enemy.hp, hp0 - 4); // due colpi assorbiti = due reazioni
});
test('difesa permanente: Torretta infligge 1 danno diretto per ogni Armi da fuoco giocata mentre è sul campo (non per se stessa)', () => {
  const { r, c } = arena(['buy:revolver_a1', 'buy:revolver_a0', 'buy:revolver_0', 'base:jab:0'], ['revolver_a1', 'revolver_a0']); const hp0 = c.enemy.hp;
  playCard(r, 'buy:revolver_a1'); assert.equal(c.enemy.hp, hp0); // non reagisce a se stessa
  playCard(r, 'buy:revolver_a0'); assert.equal(c.enemy.hp, hp0 - 1); playCard(r, 'base:jab:0'); assert.equal(c.enemy.hp, hp0 - 1); // il Corpo a corpo non fa scattare
});
test('equipaggiamento: passive per categoria (bonus +1 alle Lame, pesca una volta per turno con le Magie)', () => {
  let { r, c } = arena(['base:jab:0', 'buy:blade_a2'], ['blade_a2'], ['blade']); playCard(r, 'buy:blade_a2'); assert.equal(c.field.off[0].dmg, 3 + 1); // Lama: +1 (boost)
  ({ r, c } = arena(['buy:grimoire_0', 'buy:grimoire_0', 'base:jab:0'], [], ['grimoire'])); c.draw = ['base:guard:7', 'base:guard:8']; playCard(r, 'buy:grimoire_0'); assert.equal(c.hand.length, 3); playCard(r, 'buy:grimoire_0'); assert.equal(c.hand.length, 2); // pesca solo la prima volta
});
test('danni diretti che abbattono il nemico: vittoria alla prima risoluzione', () => {
  const { r, c } = arena(['buy:revolver_a1', 'buy:revolver_0'], ['revolver_a1'], []); r.equipped = []; playCard(r, 'buy:revolver_a1'); c.enemy.hp = 1; playCard(r, 'buy:revolver_0');
  assert.equal(c.enemy.hp, 0); assert.equal(c.phase, 'resolve'); enemyStep(r); assert.equal(r.phase, 'store'); assert.equal(r.outcome, 'win');
});

// ---- stato delle carte in mano (contorno verde / dorato / grigio) e acquisto libero in god mode ----
import { cardInfo, godGiveCard } from '../src/engine';
test('carte in mano: giocabile (energia) e potenziata (combo, passiva, "per ogni carta", sinergie)', () => {
  const { r, c } = arena(['base:jab:0', 'base:jab:1', 'base:guard:2', 'buy:blade_a2', 'buy:wraps_a3'], ['blade_a2', 'wraps_a3'], ['blade']);
  assert.deepEqual(cardInfo(r, 'base:guard:2'), { playable: true, boosted: false, why: [] }); // nessun bonus
  assert.equal(cardInfo(r, 'buy:blade_a2').boosted, true); // passiva dell'equipaggiamento: +1 alle Lame
  c.energy = 0; assert.deepEqual(cardInfo(r, 'base:guard:2'), { playable: false, boosted: false, why: [] }); c.energy = 10; // energia insufficiente
  assert.equal(cardInfo(r, 'base:jab:0').boosted, false); playCard(r, 'base:jab:0'); assert.equal(cardInfo(r, 'base:jab:1').boosted, true); // stessa carta di seguito = combo
  assert.equal(cardInfo(r, 'buy:wraps_a3').boosted, true); // "per ogni carta Corpo a corpo giocata nel turno": ne è stata giocata una
  assert.equal(cardInfo(r, 'nessuna').playable, false);
});
test('carte in mano: la passiva con limite per turno smette di potenziare dopo il tetto; riga piena = non giocabile', () => {
  const { r, c } = arena(['buy:blade_a2', 'buy:blade_a2'], ['blade_a2'], ['blade']); // passiva Lame: +1, massimo 2 volte per turno
  playCard(r, 'buy:blade_a2'); assert.equal(c.field.off.length, 1); const info = cardInfo(r, c.hand[0]); assert.equal(info.playable, true);
  c.field.off.length = 0; for (let i = 0; i < CONFIG.rowSize; i++) c.field.off.push({ uid: '', name: 'x', icon: '', src: '', dmg: 1, hits: 1, block: 0, ttl: 1 }); assert.equal(cardInfo(r, c.hand[0]).playable, false);
});
test('god mode: si può aggiungere qualsiasi carta gratis, una volta sola; senza god mode no', () => {
  const r = newRun(5); r.phase = 'store'; assert.equal(godGiveCard(r, 'revolver_a0'), 'Solo in god mode.');
  r.god = true; assert.equal(godGiveCard(r, 'revolver_a0'), null); assert.ok(ownedCards(r).some(k => k.move === 'revolver_a0')); assert.equal(godGiveCard(r, 'revolver_a0'), 'Già posseduta.'); assert.equal(godGiveCard(r, 'inesistente'), 'Carta sconosciuta.');
  assert.equal(sellMove(r, 'revolver_a0'), null); assert.ok(!ownedCards(r).some(k => k.move === 'revolver_a0')); // rivendibile
});

test('reroll dello store: costa CONFIG.rerollCost, rigenera le offerte, non senza oro né con carta misteriosa da risolvere', () => {
  const r = rich(); assert.equal(chooseRegion(r, 'boxing'), null); const g = r.gold; assert.equal(CONFIG.rerollCost, 15); assert.equal(r.needsMap, false); assert.equal(rerollOffers(r), null); assert.equal(r.gold, g - CONFIG.rerollCost);
  assert.equal(r.offers.eq.filter(Boolean).length, 3); r.offers.eq.forEach(id => id && assert.equal(EQUIPMENT[id].island, 'boxing'));
  r.gold = CONFIG.rerollCost - 1; assert.equal(rerollOffers(r), 'Oro insufficiente.'); assert.equal(r.gold, CONFIG.rerollCost - 1);
});

// ---- Onore, Fama, Ambizione, flag di storia ed epilogo ----
import { virtOf, rankOf, perkFx, condOk, epilogueOf, hasFlag, evParas, VIRT_IDS, startHp } from '../src/engine'; import { EPILOGUES, VIRTUES } from '../src/data';
const atChapter = (r: any, region: string, at: number) => { r.region = region; r.needsMap = false; r.progress = { ...r.progress, [region]: at }; return pendingChoice(r)!; };
test('statistiche: valori iniziali, variazioni con limiti 0–100, cambi di livello e flag registrati nella scelta', () => {
  const r = newRun(21); chooseRegion(r, 'boxing'); assert.deepEqual(VIRT_IDS.map(id => virtOf(r, id)), VIRTUES.list.map(x => x.start));
  assert.deepEqual(VIRT_IDS.map(id => rankOf(virtOf(r, id))), [2, 1, 1]); assert.deepEqual(perkFx(r), {}, 'all\'inizio nessun tratto attivo');
  const p = atChapter(r, 'boxing', 0), o = p.ev.options.find(x => x.id === 'b')!; assert.equal(o.flag, 'gorin_bond,vow_loyal'); // la prima scelta è un voto: il flag vow_* torna negli epiloghi
  assert.equal(makeChoice(r, 'b'), null); const dv = o.v!; assert.ok(dv.honor! > 0 && dv.ambition! < 0); assert.equal(virtOf(r, 'honor'), 40 + dv.honor!); assert.equal(virtOf(r, 'ambition'), 30 + dv.ambition!); assert.ok(hasFlag(r, 'gorin_bond'));
  const ch = Object.values(r.chapters!)[0]; assert.deepEqual(ch.v, { honor: dv.honor, ambition: dv.ambition });
  r.virt = { honor: 98, fame: 1, ambition: 50 }; r.chapters = {}; atChapter(r, 'boxing', 0); makeChoice(r, 'b'); assert.equal(virtOf(r, 'honor'), 100, 'limite superiore'); assert.equal(Object.values(r.chapters!)[0].v!.honor, 2, 'conta solo il valore davvero guadagnato');
  r.virt = { honor: 58 }; r.chapters = {}; atChapter(r, 'boxing', 0); makeChoice(r, 'b'); assert.deepEqual(Object.values(r.chapters!)[0].rk!.honor, [2, 3], 'cambio di livello');
  r.virt = { honor: 1 }; r.chapters = {}; atChapter(r, 'boxing', 2); makeChoice(r, 'a'); assert.equal(virtOf(r, 'honor'), 0, 'limite inferiore');
});
test('opzioni bloccate: richiedono statistiche o flag; le condizioni valgono per minimo, massimo e flag', () => {
  const r = newRun(5); chooseRegion(r, 'boxing'); const p = atChapter(r, 'volcano', 4); assert.equal(p.ev.id, 'volcano-titano');
  assert.equal(makeChoice(r, 'a'), p.ev.options[0].lock); assert.equal(Object.keys(r.chapters ?? {}).length, 0, 'scelta rifiutata: nulla viene registrato');
  r.virt = { ambition: 70 }; assert.equal(makeChoice(r, 'a'), null); assert.ok(hasFlag(r, 'end_throne'));
  assert.ok(condOk(r, { min: { honor: 10 }, max: { honor: 60 } })); assert.ok(!condOk(r, { min: { honor: 50 } })); assert.ok(!condOk(r, { flag: 'x' })); assert.ok(condOk(r, { noFlag: 'x' })); r.flags = ['x', 'y']; assert.ok(condOk(r, { flag: 'x,y' })); assert.ok(!condOk(r, { noFlag: 'y' }));
});
test('storia: gli eventi con condizioni hanno la precedenza e i richiami compaiono nel testo', () => {
  const a = newRun(8); chooseRegion(a, 'boxing'); a.flags = ['gorin_bond']; assert.equal(atChapter(a, 'desert', 1).ev.id, 'desert-lettera');
  const b = newRun(8); chooseRegion(b, 'boxing'); assert.equal(atChapter(b, 'desert', 1).ev.id, 'desert-voci');
  const c = newRun(8); chooseRegion(c, 'boxing'); c.flags = ['pact']; const ev = atChapter(c, 'battlefield', 0).ev; assert.ok(evParas(c, ev).length > 1); assert.equal(evParas(newRun(8), ev).length, 1);
});
test('tratti: livelli alti o bassi danno effetti passivi a ogni duello (scudo, oro, energia/carte con PV)', () => {
  const r = newRun(2); chooseRegion(r, 'boxing'); r.virt = { honor: 85, fame: 65, ambition: 85 }; assert.deepEqual(perkFx(r), { block: 8, goldPct: 10, energy: 1, draw: 1, hp: -4 });
  beginArena(r); const c = r.combat!; assert.ok(c.field.def.reduce((s, x) => s + x.block, 0) >= 8); assert.equal(c.energy, maxEnergy(r) + 1); assert.ok(r.hp < startHp(r), 'Insaziabile: parti con meno PV');
  const g0 = r.gold; resolveOutcome(r, 'win'); assert.equal(r.gold - g0, Math.round(CONFIG.reward(1) * 1.1));
  const s = newRun(2); chooseRegion(s, 'boxing'); s.virt = { honor: 5, fame: 5, ambition: 5 }; assert.deepEqual(perkFx(s), { foeHp: -6, goldPct: -10, draw: 1, block: 3 });
});
test('epilogo: arriva dopo l\'ultima isola e dipende dalla scelta finale e dalle storie vissute', () => {
  const r = newRun(4); chooseRegion(r, 'boxing'); assert.equal(r.ended, undefined); assert.equal(epilogueOf(r)!.title, EPILOGUES[EPILOGUES.length - 1].title, 'senza scelta finale: epilogo di base');
  r.flags = ['end_break', 'gym_saved']; const e = epilogueOf(r)!; assert.equal(e.title, EPILOGUES.find(x => x.id === 'break')!.title); assert.ok(e.paras.length >= 2);
  const w = newRun(4); w.progress = { boxing: 5, battlefield: 5, desert: 5, ocean: 5, forest: 5, volcano: 4 }; assert.equal(chooseRegion(w, 'volcano'), null); beginArena(w); resolveOutcome(w, 'win'); assert.equal(w.ended, true);
});
test('storia: ogni flag richiesto da una condizione viene impostato da almeno una scelta; ogni opzione con requisito ha una frase di blocco', () => {
  const set = new Set<string>(); for (const e of CHOICES) for (const o of e.options) for (const f of (o.flag ?? '').split(',')) if (f) set.add(f);
  const need = (c: any, where: string) => { for (const f of [...(c?.flag ?? '').split(','), ...(c?.noFlag ?? '').split(',')]) if (f) assert.ok(set.has(f), `${where}: flag \"${f}\" non viene mai impostato`); };
  for (const e of CHOICES) { need(e.needs, e.id); (e.extra ?? []).forEach(x => need(x.if, e.id + '/extra')); for (const o of e.options) { need(o.req, `${e.id}/${o.id}`); if (o.req) assert.ok(o.lock, `${e.id}/${o.id}: manca la frase di blocco`); } }
  for (const x of EPILOGUES) { need(x.needs, 'epilogo ' + x.id); (x.extra ?? []).forEach(y => need(y.if, 'epilogo ' + x.id)); }
  assert.equal(EPILOGUES[EPILOGUES.length - 1].needs, undefined, 'l\'ultimo epilogo vale sempre');
});

// ---- abilità acquistabili nell'albero (config.skills) ----
const ACTS: ActionId[] = ['recall', 'reorder', 'retrieve'];
const store = (gold = 1000) => { const r = newRun(1); r.phase = 'store'; r.gold = gold; return r; };
test('abilità: le tre azioni si sbloccano solo comprandole nell\'albero (non più con le isole)', () => {
  const r = store(); for (const id of ['boxing', 'battlefield', 'desert', 'ocean', 'volcano']) { r.region = id; assert.deepEqual(ACTS.map(a => actionOn(r, a)), [false, false, false]); }
  assert.equal(buySkill(r, 'recall', false), null); assert.deepEqual(ACTS.map(a => actionOn(r, a)), [true, false, false]);
  assert.equal(buySkill(r, 'reorder', false), null); assert.equal(buySkill(r, 'retrieve', false), null); assert.deepEqual(ACTS.map(a => actionOn(r, a)), [true, true, true]);
  const g = newRun(1); g.god = true; assert.deepEqual(ACTS.map(a => actionOn(g, a)), [true, true, true]);
});
test('abilità: costo in monete, requisiti di statistiche solo con la Storia attiva, ramo a nodi', () => {
  const r = store(10); assert.equal(skillErr(r, 'recall'), 'Oro insufficiente.'); assert.equal(buySkill(r, 'recall'), 'Oro insufficiente.'); assert.equal(r.gold, 10);
  r.gold = 1000; r.virt = { honor: 5, fame: 20, ambition: 30 }; assert.match(skillErr(r, 'recall') ?? '', /Requisito: .+ almeno 30/); assert.equal(skillErr(r, 'recall', false), null, 'con la Storia disattivata i requisiti non contano');
  assert.match(buySkill(r, 'recall') ?? '', /Requisito/); assert.equal(r.skills, undefined); assert.equal(buySkill(r, 'recall', false), null); assert.equal(r.gold, 1000 - 45); assert.ok(hasSkill(r, 'recall')); assert.match(buySkill(r, 'recall', false) ?? '', /già acquistata/);
  assert.match(skillErr(r, 'deck2', false) ?? '', /Prima serve/); assert.match(skillErr(r, 'slot2', false) ?? '', /Prima serve/);
  r.phase = 'combat'; assert.match(skillErr(r, 'reorder') ?? '', /solo nello store/);
});
test('abilità: mazzo 25 → 30 → 35, mano +1 al terzo nodo del ramo, slot +1 per nodo fino a +3', () => {
  const r = store(); r.virt = { honor: 100, fame: 100, ambition: 100 }; assert.equal(maxDeckOf(r), 25); assert.equal(maxHandOf(r), CONFIG.maxHand);
  assert.equal(buySkill(r, 'deck1'), null); assert.equal(maxDeckOf(r), 30); assert.equal(maxHandOf(r), CONFIG.maxHand);
  assert.equal(buySkill(r, 'deck2'), null); assert.equal(maxDeckOf(r), 35); assert.equal(maxHandOf(r), CONFIG.maxHand, 'il secondo nodo non dà carte in mano');
  assert.equal(buySkill(r, 'hand1'), null); assert.equal(maxDeckOf(r), 35); assert.equal(maxHandOf(r), CONFIG.maxHand + 1);
  const s0 = r.slots; for (const id of ['slot1', 'slot2', 'slot3']) assert.equal(buySkill(r, id), null); assert.equal(r.slots, s0 + 3);
  assert.equal(slotsOf(r), slotsFor(r.arena) + 3, 'gli slot dell\'albero restano dopo la vittoria');
});
test('slot: si parte da 4 e si guadagna uno slot a ogni nuova isola', () => {
  assert.deepEqual([1, 5, 6, 11, 26].map(slotsFor), [4, 4, 5, 6, 9]); assert.equal(CONFIG.maxDeck, 25);
});
test('abilità: percorsi alternativi — Riordina anche da Slot II, Recupera anche da Mazzo II', () => {
  const r = store(); r.virt = { honor: 100, fame: 100, ambition: 100 };
  assert.match(skillErr(r, 'reorder') ?? '', /Prima serve una di queste/); assert.match(skillErr(r, 'retrieve') ?? '', /Prima serve una di queste/);
  buySkill(r, 'slot1'); assert.match(skillErr(r, 'reorder') ?? '', /Prima serve/); buySkill(r, 'slot2'); assert.equal(skillErr(r, 'reorder'), null, 'Slot II sblocca Riordina senza passare da Riprendi');
  assert.match(skillErr(r, 'retrieve') ?? '', /Prima serve/); buySkill(r, 'deck1'); buySkill(r, 'deck2'); assert.equal(skillErr(r, 'retrieve'), null, 'Mazzo II sblocca Recupera senza passare da Riordina');
  assert.equal(buySkill(r, 'retrieve'), null); assert.ok(actionOn(r, 'retrieve') && !actionOn(r, 'reorder') && !actionOn(r, 'recall'));
  const q = store(); assert.equal(buySkill(q, 'recall', false), null); assert.equal(skillErr(q, 'reorder', false), null, 'il percorso normale resta Riprendi → Riordina → Recupera');
});
test('abilità: il popup di spiegazione compare all\'acquisto, una sola volta per azione', () => {
  const r = store(); assert.equal(buySkill(r, 'recall', false), null); assert.deepEqual(r.intro, ['recall']); assert.equal(dismissIntro(r), null); assert.equal(r.intro, undefined); assert.deepEqual(r.seen, ['recall']);
  assert.equal(buySkill(r, 'deck1', false), null); assert.equal(r.intro, undefined, 'le abilità senza azione non hanno popup');
  const g = newRun(1); g.god = true; g.phase = 'store'; assert.equal(buySkill(g, 'reorder'), null); assert.equal(g.intro, undefined, 'in god mode niente popup');
  const m = store(); m.region = 'battlefield'; m.progress = { boxing: 5 }; m.needsMap = true; assert.equal(chooseRegion(m, 'battlefield'), null); assert.equal(m.intro, undefined, 'entrare in un\'isola non sblocca più nulla');
});
test('fine del viaggio: dopo l\'epilogo la run termina', () => {
  const r = store(); assert.match(finishRun(r) ?? '', /non è concluso/); r.ended = true; assert.equal(finishRun(r), null); assert.equal(r.phase, 'over'); assert.equal(r.epiSeen, true);
});
test('riprendi in mano: la carta torna in mano senza rimborso, una volta per turno', () => {
  const r = newRun(3); r.region = 'boxing'; beginArena(r); const c = r.combat!; c.enemy.hp = c.enemy.maxHp = 1000; c.energy = 5; c.hand = ['base:jab:0'];
  assert.equal(playCard(r, 'base:jab:0'), null); const id = c.field.off[0].id!; assert.match(recallCard(r, id) ?? '', /sbloccata/);
  r.skills = ['recall']; assert.match(recallCard(r, 9999) ?? '', /campo/); const e0 = c.energy, sh = shieldsOf(c);
  assert.equal(recallCard(r, id), null); assert.deepEqual(c.hand, ['base:jab:0']); assert.equal(c.field.off.length, 0); assert.equal(c.energy, e0, 'nessun rimborso'); assert.equal(shieldsOf(c), sh);
  c.hand.push('base:guard:1'); assert.equal(playCard(r, 'base:guard:1'), null); assert.match(recallCard(r, c.field.def[0].id!) ?? '', /una sola volta/);
  endTurn(r); for (let i = 0; i < 60 && c.phase !== 'player'; i++) enemyStep(r); assert.equal(c.turn, 2); c.energy = 5; c.hand = ['base:guard:2']; playCard(r, 'base:guard:2'); const gid = c.field.def.find(p => p.uid === 'base:guard:2')!.id!;
  c.hand = Array(CONFIG.maxHand).fill('base:jab:0'); assert.match(recallCard(r, gid) ?? '', /Mano piena/); c.hand = []; assert.equal(recallCard(r, gid), null); assert.deepEqual(c.hand, ['base:guard:2']);
});
test('riordina il campo: le combo a sequenza si ricalcolano (concatenazione e stessa carta)', () => {
  const r = newRun(3); r.region = 'battlefield'; r.skills = ['recall']; beginArena(r); const c = r.combat!; c.enemy.hp = c.enemy.maxHp = 1000; c.energy = 10; c.hand = ['eq:wraps:2', 'base:jab:0'];
  playCard(r, 'eq:wraps:2'); playCard(r, 'base:jab:0'); const w = c.field.off[0], base = w.dmg; assert.equal(w.mv, 'wraps_2'); assert.match(moveErr(r, w.id!, 1) ?? '', /sbloccata/);
  r.skills = ['recall', 'reorder']; assert.equal(moveErr(r, w.id!, -1), 'Non si può spostare oltre.');
  assert.equal(moveCard(r, w.id!, 1), null); assert.deepEqual(c.field.off.map(p => p.mv), ['jab', 'wraps_2']); assert.equal(w.dmg, base + 5, 'Jab → wraps_2: concatenazione attiva'); assert.ok(w.tag?.includes('🔗'));
  assert.equal(moveCard(r, w.id!, -1), null); assert.equal(w.dmg, base, 'tornando all\'ordine di prima la combo si disattiva'); assert.equal(c.lastBy!.off, 'jab');
  const r2 = newRun(3); r2.region = 'desert'; r2.skills = ['recall', 'reorder']; beginArena(r2); const d = r2.combat!; d.enemy.hp = d.enemy.maxHp = 1000; d.energy = 10; d.hand = ['base:jab:0', 'eq:wraps:1', 'base:jab:1'];
  [...d.hand].forEach(u => playCard(r2, u)); const j2 = d.field.off[2], before = j2.dmg; assert.equal(j2.mv, 'jab'); assert.equal(moveCard(r2, j2.id!, -1), null);
  assert.deepEqual(d.field.off.map(p => p.mv), ['jab', 'jab', 'wraps_1']); assert.ok(j2.dmg > before, 'doppio jab: bonus della stessa carta ripetuta'); assert.equal(d.runs!.off, 1); assert.equal(d.lastBy!.off, 'wraps_1');
});
test('recupera dagli scarti: costa energia, serve spazio in mano', () => {
  const r = newRun(3); r.region = 'desert'; beginArena(r); const c = r.combat!; c.energy = 3; c.discard = ['base:jab:0', 'base:guard:1']; c.hand = [];
  assert.match(retrieveCard(r, 'base:jab:0') ?? '', /sbloccata/); r.skills = ['retrieve']; const cost = CONFIG.actions.retrieve.cost;
  assert.match(retrieveCard(r, 'base:nonc:9') ?? '', /scarti/); assert.equal(retrieveCard(r, 'base:jab:0'), null); assert.deepEqual(c.hand, ['base:jab:0']); assert.deepEqual(c.discard, ['base:guard:1']); assert.equal(c.energy, 3 - cost);
  assert.match(retrieveCard(r, 'base:guard:1') ?? '', /una sola volta/, 'al massimo una carta recuperata per turno'); c.act = {}; c.energy = cost - 1; assert.equal(retrieveCard(r, 'base:guard:1'), 'Energia insufficiente.'); c.energy = 10; c.hand = Array(CONFIG.maxHand).fill('base:jab:0'); assert.match(retrieveCard(r, 'base:guard:1') ?? '', /Mano piena/);
});

test('riordina col trascinamento: sposta la carta davanti a un\'altra o in fondo, ricalcolando le combo', () => {
  const r = newRun(3); r.region = 'battlefield'; r.skills = ['recall']; beginArena(r); const c = r.combat!; c.enemy.hp = c.enemy.maxHp = 1000; c.energy = 10; c.hand = ['base:jab:0', 'eq:wraps:1', 'base:jab:1'];
  [...c.hand].forEach(u => playCard(r, u)); const [j1, w, j2] = c.field.off, before = j2.dmg; assert.match(moveToErr(r, j2.id!, w.id!) ?? '', /sbloccata/);
  r.skills = ['recall', 'reorder']; assert.equal(moveToErr(r, j2.id!, 0), 'È già in questa posizione.'); assert.equal(moveToErr(r, w.id!, j2.id!), 'È già in questa posizione.'); assert.match(moveToErr(r, j2.id!, 9999) ?? '', /campo/);
  assert.equal(moveCardTo(r, j2.id!, w.id!), null); assert.deepEqual(c.field.off.map(p => p.mv), ['jab', 'jab', 'wraps_1']); assert.ok(j2.dmg > before, 'doppio jab dopo il trascinamento');
  assert.equal(moveCardTo(r, j1.id!, 0), null); assert.deepEqual(c.field.off.map(p => p.id), [j2.id, w.id, j1.id]); assert.equal(j2.dmg, before, 'senza carte uguali vicine il bonus sparisce'); assert.equal(c.lastBy!.off, 'jab');
  c.hand = ['base:guard:1']; playCard(r, 'base:guard:1'); assert.match(moveToErr(r, j1.id!, c.field.def[0].id!) ?? '', /campo|riga|sposta/i);
});

test('riprendi in mano: la carta rientra nel punto della mano scelto', () => {
  const r = newRun(3); r.region = 'battlefield'; r.skills = ['recall', 'reorder', 'retrieve']; beginArena(r); const c = r.combat!; c.enemy.hp = c.enemy.maxHp = 1000; c.energy = 9;
  const back = (at?: number) => { c.hand = ['base:guard:1', 'base:guard:2', 'base:guard:3', 'base:jab:0']; playCard(r, 'base:jab:0'); c.act = {}; assert.equal(recallCard(r, c.field.off.at(-1)!.id!, at), null); return c.hand.slice(); };
  assert.deepEqual(back(), ['base:guard:1', 'base:guard:2', 'base:guard:3', 'base:jab:0']); assert.deepEqual(back(0), ['base:jab:0', 'base:guard:1', 'base:guard:2', 'base:guard:3']);
  assert.deepEqual(back(2), ['base:guard:1', 'base:guard:2', 'base:jab:0', 'base:guard:3']); assert.deepEqual(back(99), ['base:guard:1', 'base:guard:2', 'base:guard:3', 'base:jab:0']);
});

test('primo turno: energia da 3 che cresce di 1, nemico in guardia al turno 1', () => {
  (CONFIG as any).energyRamp = FIRST.turn; (CONFIG.enemy as any).openGuard = FIRST.guard;
  const r = rich(); while (maxEnergy(r) < CONFIG.maxEnergy) buyEnergy(r); beginArena(r); const c = r.combat!;
  assert.equal(c.energy, 3); assert.equal(c.foeField.def[0].block, Math.round(c.enemy.maxHp * FIRST.guard));
  endTurn(r); for (let i = 0; i < 40 && c.phase !== 'player'; i++) enemyStep(r);
  assert.equal(c.turn, 2); assert.equal(c.energy, 4); assert.ok(!c.foeField.def.some(p => p.name === 'Guardia iniziale'));
  (CONFIG as any).energyRamp = undefined; (CONFIG.enemy as any).openGuard = 0;
});
