// Pannello "Scenari": scegli lo scenario con cui giocare, importa/esporta file .comboo.json, crea un pacchetto dai dati correnti dell'editor.
import { RAW } from './gamedata';
import { SCENARIO } from './scope';
import { type ScenarioFile, activeId, cleanScenario, deleteScenario, listScenarios, packScenario, saveScenario, setActive, svgIsSafe, validateScenario } from './scenario';
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const btn = (a: string, label: string, extra = '') => `<button data-sc="${a}" ${extra} style="padding:8px 10px;border-radius:8px;border:1px solid #c9a55a;background:#2a2118;color:#f4e6c4;cursor:pointer">${label}</button>`;
const field = (id: string, label: string, ph = '') => `<label style="display:flex;flex-direction:column;gap:2px;font-size:12px">${label}<input id="${id}" placeholder="${ph}" style="padding:6px;border-radius:6px;border:1px solid #6b5a3a;background:#0f0b07;color:#f4e6c4"></label>`;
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
  const errs = validateScenario(f); if (errs.length) { msg = '❌ ' + errs.slice(0, 6).map(esc).join('<br>❌ ') + (errs.length > 6 ? `<br>… e altri ${errs.length - 6} errori` : ''); return false; }
  await saveScenario(cleanScenario(f)); msg = `✅ Scenario «${esc(f.meta.name)}» installato.`; return true;
}
async function paint() {
  if (!box) return; list = await listScenarios().catch(() => []); const act = activeId();
  const row = (id: string | null, name: string, sub: string, extra: string) => `<div style="display:flex;gap:6px;align-items:center;padding:6px;border:1px solid ${(act ?? null) === id ? '#ffd43b' : '#4a3d27'};border-radius:8px"><div style="flex:1"><b>${esc(name)}</b>${(act ?? null) === id ? ' ✔' : ''}<br><small>${sub}</small></div>${extra}</div>`;
  box.innerHTML = `<div style="position:fixed;inset:0;background:#000a;display:flex;align-items:center;justify-content:center;z-index:10000" data-sc="bg"><div style="width:min(560px,94vw);max-height:92vh;overflow:auto;display:flex;flex-direction:column;gap:10px;padding:14px;border-radius:12px;border:2px solid #c9a55a;background:#17120d;color:#f4e6c4;font-size:14px">
    <b style="font-size:17px">🌐 Scenari</b>
    ${row(null, 'Gioco base', 'Lo scenario incluso nel gioco', act ? btn('play:', 'Gioca') : '')}
    ${list.map(s => row(s.meta.id, s.meta.name, `${esc(s.meta.author ?? 'anonimo')} · ${kb(s)}${s.meta.description ? '<br>' + esc(s.meta.description) : ''}`, `${act === s.meta.id ? '' : btn('play:' + s.meta.id, 'Gioca')}${btn('exp:' + s.meta.id, '⬇')}${btn('del:' + s.meta.id, '🗑')}`)).join('')}
    <div style="display:flex;gap:6px;flex-wrap:wrap">${btn('imp', '⬆ Importa file')}${btn('url', '🔗 Importa da link')}<input id="scfile" type="file" accept=".json,application/json" style="display:none"></div>
    <details><summary style="cursor:pointer"><b>📦 Crea uno scenario dai dati correnti${SCENARIO ? ' (parte da «' + esc(SCENARIO.meta.name) + '»)' : ' (gioco base o bozza dell\'editor)'}</b></summary>
      <div style="display:flex;flex-direction:column;gap:6px;margin-top:8px"><small>Usa i dati attuali (compresa la bozza dell'Editor). Le immagini si scelgono dal computer: il <b>nome del file</b> è la chiave (es. <code>eq-wraps.png</code>, <code>foe-boxing.svg</code>, <code>duel-boxing.jpg</code>), come in assets/KEYS.md.</small>
      ${field('scname', 'Nome dello scenario', 'Es. Cyberpunk 2099')}${field('scauthor', 'Autore')}${field('scdesc', 'Descrizione')}${field('sclic', 'Licenza / crediti', 'Es. immagini originali, CC-BY')}
      <div>${btn('pick', '🖼 Scegli immagini')} <span id="scpicked"><small>${Object.keys(picked).length} immagini scelte</small></span><input id="scimgs" type="file" multiple accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml" style="display:none"></div>
      <div style="display:flex;gap:6px">${btn('make', '⬇ Esporta .comboo.json')}${btn('makeinst', '➕ Installa qui')}</div></div></details>
    <div id="scmsg" style="min-height:1.2em">${msg}</div>${btn('close', 'Chiudi')}</div></div>`;
}
async function onClick(ev: Event) {
  const t = (ev.target as HTMLElement).closest<HTMLElement>('[data-sc]'); if (!t) return; const [k, id = ''] = t.dataset.sc!.split(':'); const q = (i: string) => (box!.querySelector('#' + i) as HTMLInputElement);
  try {
    if (k === 'bg' && ev.target !== t) return; // clic dentro il pannello, non su un pulsante
    if (k === 'close' || k === 'bg') { box?.remove(); box = null; return; }
    if (k === 'play') { setActive(id || null); location.reload(); return; }
    if (k === 'del') { if (!confirm('Eliminare questo scenario? I suoi salvataggi restano nel browser.')) return; await deleteScenario(id); if (activeId() === id) setActive(null); msg = ''; }
    else if (k === 'exp') { const s = list.find(x => x.meta.id === id); if (s) download(`${id}.comboo.json`, JSON.stringify(s, null, 1)); return; }
    else if (k === 'imp') { q('scfile').click(); return; }
    else if (k === 'url') { const u = prompt('Indirizzo del file .comboo.json (deve consentire l\'accesso da altri siti, come GitHub Pages o raw.githubusercontent.com):'); if (!u) return; const r = await fetch(u); if (!r.ok) throw new Error('Download non riuscito (' + r.status + ')'); await install(await r.json()); }
    else if (k === 'pick') { q('scimgs').click(); return; }
    else if (k === 'make' || k === 'makeinst') {
      const name = q('scname').value.trim(); if (!name) { msg = '❌ Scrivi il nome dello scenario.'; await paint(); return; }
      const f = packScenario({ id: slug(name), name, author: q('scauthor').value.trim() || undefined, description: q('scdesc').value.trim() || undefined, license: q('sclic').value.trim() || undefined, version: '1.0' }, RAW, { ...(SCENARIO?.assets ?? {}), ...picked });
      const errs = validateScenario(f); if (errs.length) { msg = '❌ ' + errs.slice(0, 6).map(esc).join('<br>❌ '); }
      else if (k === 'make') { download(`${f.meta.id}.comboo.json`, JSON.stringify(f)); msg = '✅ File esportato.'; } else await install(f);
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
        if (type === 'image/svg+xml') { const t = await readText(f); if (!svgIsSafe(t)) { msg = `❌ ${esc(f.name)}: l'SVG contiene elementi non ammessi.`; continue; } picked[key] = 'data:image/svg+xml,' + encodeURIComponent(t); }
        else { let u = await readUri(f); if (f.size > 350_000 && type !== 'image/gif') u = await shrink(u, type); picked[key] = u; }
      }
      msg = `${Object.keys(picked).length} immagini pronte.`;
    }
  } catch (e) { msg = '❌ ' + esc((e as Error).message); }
  el.value = ''; const keep = ['scname', 'scauthor', 'scdesc', 'sclic'].map(i => (box!.querySelector('#' + i) as HTMLInputElement | null)?.value ?? '');
  await paint(); ['scname', 'scauthor', 'scdesc', 'sclic'].forEach((i, n) => { const e = box!.querySelector('#' + i) as HTMLInputElement | null; if (e) e.value = keep[n]; }); box!.querySelector('details')?.setAttribute('open', '');
}
export function openScenarios() {
  if (box) return; box = document.createElement('div'); box.setAttribute('data-notr', ''); document.body.appendChild(box); msg = ''; picked = {};
  box.addEventListener('click', onClick); box.addEventListener('change', onChange); void paint();
}
