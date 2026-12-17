// Modalità bilanciamento: correggi PV e attacco dei nemici mentre giochi una run, rigioca il duello ed esporta game.json.
// Le correzioni (valori assoluti di hpMul/atkMul) restano in questo browser finché non le azzeri.
import { GAME, RAW } from './gamedata';
import { t } from './i18n';
import type { Run } from './engine';
import { scoped } from './scope';
const KEY = scoped('comboo.tuning.v1'), SNAP = scoped('comboo.tuning.snap'), MODE = 'comboo.tuning.on';
type Over = { hp: number; atk: number };
const get = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const put = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* storage non disponibile */ } };
const all = (): Record<string, Over> => { try { return JSON.parse(get(KEY) ?? '{}'); } catch { return {}; } };
export const tuningOn = () => get(MODE) === '1';
export const toggleTuning = () => put(MODE, tuningOn() ? '0' : '1');
export const tuned = (id?: string): Over | undefined => (id ? all()[id] : undefined);
const nameOf = (id: string) => GAME.regions.flatMap(g => g.enemies).find(e => e.id === id)?.name ?? id;
const baseOf = (id: string): Over & { name: string; boss: boolean } => {
  for (const g of RAW.regions as unknown as { enemies: { id: string; name: string; hpMul?: number; atkMul?: number }[] }[]) {
    const i = g.enemies.findIndex(e => e.id === id); if (i >= 0) { const e = g.enemies[i]; return { name: nameOf(id), boss: i === g.enemies.length - 1, hp: e.hpMul ?? 1, atk: e.atkMul ?? 1 }; }
  }
  return { name: id, boss: false, hp: 1, atk: 1 };
};
/** Salva la run prima del duello, per poterlo rigiocare (anche dopo una sconfitta). */
export const snapshotRun = (r: Run) => { if (tuningOn()) put(SNAP, JSON.stringify(r)); };

let open = false, id = '', turns = 0, last = '', run: Run | null = null, restore: (r: Run) => void = () => {};
export const tuningOpen = () => open;
let box: HTMLElement | null = null;
function change(key: 'hp' | 'atk', f: number) {
  const o = all(), cur = o[id] ?? baseOf(id), next = { hp: cur.hp, atk: cur.atk }; next[key] = +(next[key] * f).toFixed(3); o[id] = next; put(KEY, JSON.stringify(o));
  const e = run?.combat?.enemy; if (e && e.id === id) { // effetto immediato sul duello in corso
    const k = next[key] / cur[key];
    if (key === 'hp') { e.maxHp = Math.max(1, Math.round(e.maxHp * k)); e.hp = Math.min(e.maxHp, Math.max(1, Math.round(e.hp * k))); } else e.atk = Math.max(1, Math.round(e.atk * k));
    restore(run!);
  }
}
function exportData() {
  const d = JSON.parse(JSON.stringify(RAW)), o = all();
  for (const g of d.regions) for (const e of g.enemies) if (o[e.id]) { e.hpMul = o[e.id].hp; e.atkMul = o[e.id].atk; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(d, null, 2) + '\n'], { type: 'application/json' })); a.download = 'game.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function paint() {
  if (!box) return; if (!id) { box.innerHTML = ''; return; }
  box.classList.toggle('open', open);
  const b = baseOf(id), cur = all()[id] ?? b, e = run?.combat?.enemy, goal = b.boss ? '8-10' : '5-6';
  const btn = (a: string, label: string, cls = '') => `<button data-t="${a}" class="${cls}">${label}</button>`;
  const row = (k: 'hp' | 'atk', label: string, now: string) => `<div class="tunerow"><b>${label} ×${cur[k].toFixed(2)}${now}</b><div class="tunebtns">${[-15, -5, 5, 15].map(p => btn(`${k}:${p}`, `${p > 0 ? '+' : ''}${p}%`)).join('')}</div></div>`;
  box.innerHTML = !open ? btn('open', `⚖️ ${last || t('Bilancia')}`, 'tunebtn') : `<div class="mbox tunebox">
    <h2>⚖️ <span data-notr>${b.name}</span>${b.boss ? ' · ' + t('Boss') : ''}</h2>
    <small>${t('Obiettivo: {0} turni', goal)}${e ? ' · ' + t('Turno {0}', turns) : last ? ' · ' + last : ''}</small>
    ${row('hp', t('PV'), e ? ` (${e.hp}/${e.maxHp})` : '')}${row('atk', t('Attacco'), e ? ` (${e.atk})` : '')}
    ${get(SNAP) ? btn('retry', t('↻ Rigioca questo duello')) : ''}${btn('reset', t('Annulla le correzioni di questo nemico'))}${btn('export', t('⬇ Esporta i dati'))}${btn('clear', t('Azzera tutte le correzioni'))}${btn('close', t('Chiudi'), 'on')}</div>`;
}
/** Chiamata a ogni ridisegno: segue il duello in corso e ricorda l'esito dell'ultimo. */
export function tuningSync(r: Run | null, apply: (r: Run) => void) {
  restore = apply; const wasFighting = !!run?.combat && turns > 0; run = r;
  if (!tuningOn()) { box?.remove(); box = null; open = false; return; }
  if (!box) {
    box = document.createElement('div'); box.className = 'tune'; document.body.appendChild(box);
    box.addEventListener('click', ev => {
      const a = (ev.target as HTMLElement).closest<HTMLElement>('[data-t]')?.dataset.t; if (!a) return; const [k, p] = a.split(':');
      if (k === 'open' || k === 'close') { open = k === 'open'; if (run) restore(run); }
      else if (k === 'hp' || k === 'atk') change(k, 1 + +p / 100);
      else if (k === 'reset' || k === 'clear') { const o = k === 'clear' ? {} : all(); delete (o as Record<string, Over>)[id]; put(KEY, JSON.stringify(o)); }
      else if (k === 'export') exportData();
      else if (k === 'retry') { const s = get(SNAP); if (s) { open = false; turns = 0; last = ''; run = null; restore(JSON.parse(s)); return; } }
      paint();
    });
  }
  const c = r?.combat;
  if (c?.enemy.id) { id = c.enemy.id; turns = c.turn; last = ''; }
  else if (wasFighting && r) { const goal = baseOf(id).boss ? [8, 10] : [5, 6]; last = `${r.phase === 'over' ? t('Duello perso') : t('Duello finito')} · ${t('{0} turni', turns)} · ${turns < goal[0] ? t('Troppo corto') : turns > goal[1] ? t('Troppo lungo') : t('Giusto')}`; turns = 0; }
  paint();
}
