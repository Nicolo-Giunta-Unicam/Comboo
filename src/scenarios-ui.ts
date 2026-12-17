// Pannello "Scenari": scegli lo scenario con cui giocare, importa/esporta file .comboo.json, crea un pacchetto dai dati correnti dell'editor.
import { RAW } from './gamedata';
import { t } from './i18n';
import { SCENARIO } from './scope';
import { type ScenarioFile, activeId, cleanScenario, deleteScenario, listScenarios, packScenario, saveScenario, setActive, svgIsSafe, validateScenario } from './scenario';
const esc = (v: unknown) => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const btn = (a: string, label: string, cls = '') => `<button data-sc="${a}" class="${cls}">${label}</button>`;
const field = (id: string, label: string, ph = '') => `<label class="scf">${label}<input id="${id}" placeholder="${ph}"></label>`;
let box: HTMLElement | null = null, msg = '', list: ScenarioFile[] = [], picked: Record<string, string> = {};
const slug = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
const kb = (f: ScenarioFile) => Math.round(JSON.stringify(f).length / 1000) + ' KB';
function download(name: string, text: string) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }
const readText = (f: File) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsText(f); });
const readUri = (f: File) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(f); });
/** Immagini grandi: si riducono a max 1024 px (PNG resta PNG per la trasparenza, il resto diventa WEBP). */
async function shrink(uri: string, type: string): Promise<string> {
  const im = new Image(); await new Promise((res, rej) => { im.onload = res; im.onerror = rej; im.src = uri; });
  const k = Math.min(1, 1024 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
  c.getContext('2d')!.drawImage(im, 0, 0, c.width, c.height); return c.toDataURL(type === 'image/png' ? 'image/png' : 'image/webp', 0.85);
}
async function install(f: ScenarioFile): Promise<boolean> {
  const errs = validateScenario(f); if (errs.length) { msg = '❌ ' + errs.slice(0, 6).map(esc).join('<br>❌ ') + (errs.length > 6 ? '<br>… ' + t('e altri {0} errori', errs.length - 6) : ''); return false; }
  await saveScenario(cleanScenario(f)); msg = '✅ ' + t('Scenario installato:') + ` <b data-notr>${esc(f.meta.name)}</b>`; return true;
}
async function paint() {
  if (!box) return; list = await listScenarios().catch(() => []); const act = activeId() ?? null;
  const row = (id: string | null, name: string, sub: string, extra: string) => `<div class="scrow${act === id ? ' cur' : ''}"><div class="scinfo"><b data-notr>${esc(name)}</b>${act === id ? ' <span class="scbadge">' + t('In uso') + '</span>' : ''}<small>${sub}</small></div>${extra}</div>`;
  box.innerHTML = `<div class="modal" data-sc="bg"><div class="mbox scbox">
    <h2>🌐 ${t('Scenari')}</h2>
    ${row(null, t('Gioco base'), t('Lo scenario incluso nel gioco'), act === null ? '' : btn('play:', t('Gioca')))}
    ${list.map(sc => row(sc.meta.id, sc.meta.name, `<span data-notr>${esc(sc.meta.author ?? '')}</span>${sc.meta.author ? ' · ' : ''}${kb(sc)}${sc.meta.description ? '<br><span data-notr>' + esc(sc.meta.description) + '</span>' : ''}`, `${act === sc.meta.id ? '' : btn('play:' + sc.meta.id, t('Gioca'))}${btn('exp:' + sc.meta.id, '⬇')}${btn('del:' + sc.meta.id, '🗑')}`)).join('')}
    <div class="scbtns">${btn('imp', t('⬆ Importa file'))}${btn('url', t('🔗 Importa da link'))}<input id="scfile" type="file" accept=".json,application/json" hidden></div>
    <details class="scmake"><summary>${t('📦 Crea uno scenario dai dati correnti')}</summary>
      <div class="scform"><small>${SCENARIO ? t('Parte dai dati dello scenario in uso e dalla bozza dell\'Editor.') : t('Parte dai dati del gioco base e dalla bozza dell\'Editor.')} ${t('Le immagini si scelgono dal computer: il nome del file è la chiave (es. eq-wraps.png, foe-boxing.svg, duel-boxing.jpg), come in assets/KEYS.md.')}</small>
      ${field('scname', t('Nome dello scenario'), t('Es. Cyberpunk 2099'))}${field('scauthor', t('Autore'))}${field('scdesc', t('Descrizione'))}${field('sclic', t('Licenza / crediti'), t('Es. immagini originali, CC-BY'))}
      <div class="scbtns">${btn('pick', t('🖼 Scegli immagini'))}<span id="scpicked">${Object.keys(picked).length ? t('{0} immagini pronte.', Object.keys(picked).length) : ''}</span><input id="scimgs" type="file" multiple accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml" hidden></div>
      <div class="scbtns">${btn('make', t('⬇ Esporta scenario'))}${btn('makeinst', t('➕ Installa qui'))}</div></div></details>
    <div class="scmsg" id="scmsg">${msg}</div>${btn('close', t('Chiudi'), 'on')}</div></div>`;
}
async function onClick(ev: Event) {
  const el = (ev.target as HTMLElement).closest<HTMLElement>('[data-sc]'); if (!el) return; const [k, id = ''] = el.dataset.sc!.split(':'); const q = (i: string) => (box!.querySelector('#' + i) as HTMLInputElement);
  try {
    if (k === 'bg' && ev.target !== el) return; // clic dentro il pannello, non su un pulsante
    if (k === 'close' || k === 'bg') { box?.remove(); box = null; return; }
    if (k === 'play') { setActive(id || null); location.reload(); return; }
    if (k === 'del') { if (!confirm(t('Eliminare questo scenario? I suoi salvataggi restano nel browser.'))) return; await deleteScenario(id); if (activeId() === id) setActive(null); msg = ''; }
    else if (k === 'exp') { const s = list.find(x => x.meta.id === id); if (s) download(`${id}.comboo.json`, JSON.stringify(s, null, 1)); return; }
    else if (k === 'imp') { q('scfile').click(); return; }
    else if (k === 'url') { const u = prompt(t('Indirizzo del file .comboo.json (deve consentire l\'accesso da altri siti, come GitHub Pages o raw.githubusercontent.com):')); if (!u) return; const r = await fetch(u); if (!r.ok) throw new Error(t('Download non riuscito ({0})', r.status)); await install(await r.json()); }
    else if (k === 'pick') { q('scimgs').click(); return; }
    else if (k === 'make' || k === 'makeinst') {
      const name = q('scname').value.trim(); if (!name) { msg = '❌ ' + t('Scrivi il nome dello scenario.'); await paint(); return; }
      const f = packScenario({ id: slug(name), name, author: q('scauthor').value.trim() || undefined, description: q('scdesc').value.trim() || undefined, license: q('sclic').value.trim() || undefined, version: '1.0' }, RAW, { ...(SCENARIO?.assets ?? {}), ...picked });
      const errs = validateScenario(f); if (errs.length) { msg = '❌ ' + errs.slice(0, 6).map(esc).join('<br>❌ '); }
      else if (k === 'make') { download(`${f.meta.id}.comboo.json`, JSON.stringify(f)); msg = '✅ ' + t('File esportato.'); } else await install(f);
    }
  } catch (e) { msg = '❌ ' + esc((e as Error).message); }
  await paint();
}
async function onChange(ev: Event) {
  const el = ev.target as HTMLInputElement; if (!el.files?.length) return;
  try {
    if (el.id === 'scfile') { const f = JSON.parse(await readText(el.files[0])); await install(f); }
    else if (el.id === 'scimgs') {
      for (const f of Array.from(el.files)) {
        const key = slug(f.name.replace(/\.[^.]+$/, '')), type = f.type;
        if (type === 'image/svg+xml') { const svg = await readText(f); if (!svgIsSafe(svg)) { msg = '❌ ' + t('{0}: l\'SVG contiene elementi non ammessi.', esc(f.name)); continue; } picked[key] = 'data:image/svg+xml,' + encodeURIComponent(svg); }
        else { let u = await readUri(f); if (f.size > 350_000 && type !== 'image/gif') u = await shrink(u, type); picked[key] = u; }
      }
      msg = t('{0} immagini pronte.', Object.keys(picked).length);
    }
  } catch (e) { msg = '❌ ' + esc((e as Error).message); }
  el.value = ''; const keep = ['scname', 'scauthor', 'scdesc', 'sclic'].map(i => (box!.querySelector('#' + i) as HTMLInputElement | null)?.value ?? '');
  await paint(); ['scname', 'scauthor', 'scdesc', 'sclic'].forEach((i, n) => { const e = box!.querySelector('#' + i) as HTMLInputElement | null; if (e) e.value = keep[n]; }); box!.querySelector('details')?.setAttribute('open', '');
}
export function openScenarios() {
  if (box) return; box = document.createElement('div'); document.body.appendChild(box); msg = ''; picked = {};
  box.addEventListener('click', onClick); box.addEventListener('change', onChange); void paint();
}
