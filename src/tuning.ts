// Modalità bilanciamento: correggi PV e attacco dei nemici mentre giochi una run, rigioca il duello ed esporta game.json.
// Le correzioni (valori assoluti di hpMul/atkMul) restano in questo browser finché non le azzeri.
import { RAW } from './gamedata';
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
const baseOf = (id: string): Over & { name: string; boss: boolean } => {
  for (const g of RAW.regions as unknown as { enemies: { id: string; name: string; hpMul?: number; atkMul?: number }[] }[]) {
    const i = g.enemies.findIndex(e => e.id === id); if (i >= 0) { const e = g.enemies[i]; return { name: e.name, boss: i === g.enemies.length - 1, hp: e.hpMul ?? 1, atk: e.atkMul ?? 1 }; }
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
  box.style.top = open ? '8px' : '45%'; box.style.maxHeight = 'calc(100% - 16px)'; box.style.overflowY = 'auto';
  const b = baseOf(id), cur = all()[id] ?? b, e = run?.combat?.enemy, goal = b.boss ? '8-10' : '5-6';
  const btn = (a: string, label: string) => `<button data-t="${a}" style="padding:8px 10px;border-radius:8px;border:1px solid #c9a55a;background:#2a2118;color:#f4e6c4;cursor:pointer">${label}</button>`;
  const row = (k: 'hp' | 'atk', label: string, now: string) => `<div style="display:flex;gap:4px;align-items:center"><b style="flex:1">${label} ×${cur[k].toFixed(2)}${now}</b>${[-15, -5, 5, 15].map(p => btn(`${k}:${p}`, `${p > 0 ? '+' : ''}${p}%`)).join('')}</div>`;
  box.innerHTML = !open ? btn('open', `⚖️ ${last || 'Bilancia'}`) : `<div style="display:flex;flex-direction:column;gap:8px;width:min(340px,90vw);padding:12px;border-radius:12px;border:2px solid #c9a55a;background:#17120d;color:#f4e6c4;font-size:14px">
    <b>⚖️ ${b.name}${b.boss ? ' (boss)' : ''}</b><span>Obiettivo: ${goal} turni${e ? ` · turno ${turns}` : last ? ` · ${last}` : ''}</span>
    ${row('hp', 'PV', e ? ` (${e.hp}/${e.maxHp})` : '')}${row('atk', 'Attacco', e ? ` (${e.atk})` : '')}
    ${get(SNAP) ? btn('retry', '↻ Rigioca questo duello') : ''}${btn('reset', 'Annulla le correzioni di questo nemico')}${btn('export', '⬇ Esporta game.json')}${btn('clear', 'Azzera tutte le correzioni')}${btn('close', 'Chiudi')}</div>`;
}
/** Chiamata a ogni ridisegno: segue il duello in corso e ricorda l'esito dell'ultimo. */
export function tuningSync(r: Run | null, apply: (r: Run) => void) {
  restore = apply; const wasFighting = !!run?.combat && turns > 0; run = r;
  if (!tuningOn()) { box?.remove(); box = null; open = false; return; }
  if (!box) {
    box = document.createElement('div'); box.setAttribute('data-notr', ''); box.style.cssText = 'position:fixed;left:8px;top:45%;z-index:9999'; document.body.appendChild(box);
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
  else if (wasFighting && r) { const goal = baseOf(id).boss ? [8, 10] : [5, 6]; last = `${r.phase === 'over' ? 'Sconfitta' : 'Fine'} in ${turns} turni (${turns < goal[0] ? 'corto' : turns > goal[1] ? 'lungo' : 'ok'})`; turns = 0; }
  paint();
}
