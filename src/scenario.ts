// Scenari scaricabili: un unico file .comboo.json con dati di gioco (stesso schema di data/game.json) e immagini incorporate (data URI).
// Qui: formato, validazione, pulizia dei testi (i testi finiscono in template HTML) e archivio IndexedDB degli scenari installati.
// NB: da qui NON si importano valori da scope.ts: boot.ts importa questo file prima di impostare lo scenario attivo, e scope.ts lo legge una sola volta, alla prima importazione.
import { t } from './i18n';
import type { ScenarioMeta } from './scope';
const ACTIVE_KEY = 'comboo.scenario.v1';
export const FORMAT = 'comboo-scenario', FORMAT_VERSION = 1;
export const LIMITS = { image: 700_000, total: 8_000_000, keys: 400 };
export interface ScenarioFile { format: typeof FORMAT; formatVersion: number; meta: ScenarioMeta; game: Record<string, unknown>; assets: Record<string, string> }
const ID = /^[a-z0-9][a-z0-9_-]{1,39}$/, KEY = /^[a-z0-9][a-z0-9_-]{0,59}$/, GAME_ID = /^[A-Za-z0-9_.:-]{1,60}$/;
const MIME = /^data:image\/(png|jpeg|webp|gif|svg\+xml)(;charset=[\w-]+)?(;base64)?,/i;
const REQUIRED = ['config', 'baseMoves', 'equipment', 'enemyMoves', 'regions', 'styles'];

/** Toglie da ogni testo i caratteri con cui si potrebbe uscire da un template HTML o da un attributo. */
export function sanitizeTexts<T>(v: T): T {
  if (typeof v === 'string') return v.replace(/</g, '‹').replace(/>/g, '›').replace(/"/g, '”').replace(/`/g, "'") as unknown as T;
  if (Array.isArray(v)) return v.map(sanitizeTexts) as unknown as T;
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, sanitizeTexts(x)])) as T;
  return v;
}
/** Un SVG viene mostrato solo come <img> (gli script non girano), ma si rifiutano comunque contenuti attivi o collegamenti esterni. */
export function svgIsSafe(text: string): boolean { return !/<\s*(script|foreignObject|iframe|object|embed)|\son\w+\s*=|javascript:|(?:href|src)\s*=\s*["']?\s*(?:https?:|\/\/|data:text)|@import|url\(\s*["']?\s*https?:/i.test(text); }
function decodeSvg(uri: string): string { const body = uri.slice(uri.indexOf(',') + 1); try { return /;base64,/i.test(uri.slice(0, 80)) ? atob(body) : decodeURIComponent(body); } catch { return '<script>'; } }

/** Controlla un file importato. Restituisce l'elenco degli errori, già nella lingua dell'interfaccia (vuoto = valido). */
export function validateScenario(j: unknown): string[] {
  const err: string[] = [], o = j as Partial<ScenarioFile> | null;
  if (!o || typeof o !== 'object') return [t('Il file non è un oggetto JSON.')];
  if (o.format !== FORMAT) return [t('Non è un file scenario di Comboo (manca "format": "comboo-scenario").')];
  if (!Number.isFinite(o.formatVersion) || o.formatVersion! > FORMAT_VERSION) err.push(t('Formato {0} non supportato da questa versione del gioco.', String(o.formatVersion)));
  const m = o.meta; if (!m || !ID.test(m.id ?? '')) err.push(t('meta.id mancante o non valido (3-40 caratteri: a-z, 0-9, - e _).'));
  if (!m || typeof m.name !== 'string' || !m.name.trim() || m.name.length > 60) err.push(t('meta.name mancante o troppo lungo.'));
  const g = o.game; if (!g || typeof g !== 'object') err.push(t('game mancante.')); else {
    for (const k of REQUIRED) if (!(k in g)) err.push(t('game.{0} mancante.', k));
    const regions = (g as { regions?: { id?: string; enemies?: { id?: string }[] }[] }).regions;
    if (Array.isArray(regions)) { if (!regions.length) err.push(t('game.regions è vuoto.')); regions.forEach((r, i) => { if (!GAME_ID.test(r?.id ?? '')) err.push(t('regions[{0}].id non valido.', i)); (r?.enemies ?? []).forEach((e, k) => { if (!GAME_ID.test(e?.id ?? '')) err.push(t('regions[{0}].enemies[{1}].id non valido.', i, k)); }); }); }
    for (const k of ['baseMoves', 'equipment', 'enemyMoves', 'styles']) for (const [i, x] of ((g as Record<string, { id?: string }[]>)[k] ?? []).entries()) if (!GAME_ID.test(x?.id ?? '')) err.push(t('{0}[{1}].id non valido.', k, i));
  }
  const a = o.assets ?? {}; let total = 0; const keys = Object.keys(a);
  if (keys.length > LIMITS.keys) err.push(t('Troppe immagini (massimo {0}).', LIMITS.keys));
  for (const k of keys) {
    const u = a[k]; total += typeof u === 'string' ? u.length : 0; const kk = k.slice(0, 40);
    if (!KEY.test(k)) { err.push(t('Chiave immagine non valida: "{0}".', kk)); continue; }
    if (typeof u === 'string' && !/^data:image\/[a-z+]+(;[a-z0-9=-]+)*,[A-Za-z0-9+\/=%._~!*()'-]*$/i.test(u)) { err.push(t('Immagine "{0}": il data URI contiene caratteri non codificati.', kk)); continue; }
    if (typeof u !== 'string' || !MIME.test(u)) { err.push(t('Immagine "{0}": formato non ammesso (solo PNG, JPG, WEBP, GIF, SVG come data URI).', kk)); continue; }
    if (u.length > LIMITS.image) err.push(t('Immagine "{0}" troppo pesante ({1} KB, massimo {2} KB).', kk, Math.round(u.length / 1000), Math.round(LIMITS.image / 1000)));
    if (/^data:image\/svg/i.test(u) && !svgIsSafe(decodeSvg(u))) err.push(t('Immagine "{0}": l\'SVG contiene elementi non ammessi (script, eventi o collegamenti esterni).', kk));
  }
  if (total > LIMITS.total) err.push(t('Immagini troppo pesanti in totale (massimo {0} MB).', Math.round(LIMITS.total / 1e6)));
  return err;
}
/** Versione ripulita di un file già validato. */
export const cleanScenario = (f: ScenarioFile): ScenarioFile => ({ ...f, meta: sanitizeTexts(f.meta), game: sanitizeTexts(f.game) });
export const packScenario = (meta: ScenarioMeta, game: unknown, assets: Record<string, string>): ScenarioFile => ({ format: FORMAT, formatVersion: FORMAT_VERSION, meta, game: JSON.parse(JSON.stringify(game)), assets });

// ---- archivio IndexedDB (gli scenari possono pesare diversi MB: localStorage non basta) ----
const DB = 'comboo-scenarios', ST = 'sc';
const open = () => new Promise<IDBDatabase>((res, rej) => { const q = indexedDB.open(DB, 1); q.onupgradeneeded = () => q.result.createObjectStore(ST, { keyPath: 'meta.id' }); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
const tx = async <T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>) => { const db = await open(); return new Promise<T>((res, rej) => { const r = f(db.transaction(ST, mode).objectStore(ST)); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); };
export const saveScenario = (f: ScenarioFile) => tx('readwrite', s => s.put(f));
export const getScenario = (id: string) => tx<ScenarioFile | undefined>('readonly', s => s.get(id));
export const listScenarios = () => tx<ScenarioFile[]>('readonly', s => s.getAll());
export const deleteScenario = (id: string) => tx('readwrite', s => s.delete(id));
export const activeId = () => { try { return localStorage.getItem(ACTIVE_KEY); } catch { return null; } };
export const setActive = (id: string | null) => { try { if (id) localStorage.setItem(ACTIVE_KEY, id); else localStorage.removeItem(ACTIVE_KEY); } catch { /* storage non disponibile */ } };
/** Letto da boot.ts: lo scenario attivo, oppure null (gioco base) se manca o non è più valido. */
export async function readActive(): Promise<ScenarioFile | null> {
  const id = activeId(); if (!id) return null;
  try { const f = await getScenario(id); if (f && !validateScenario(f).length) return cleanScenario(f); } catch { /* archivio non disponibile */ }
  setActive(null); return null;
}
