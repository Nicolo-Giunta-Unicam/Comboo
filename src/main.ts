import { CONFIG } from './config';
import { CAT_INFO, CATS, CHOICES, ENEMY_MOVES, EQUIPMENT, MOVES, STYLES, catLabel, effectLines, moveOf, passiveLines, type ChoiceFx, type VirtId, type VirtMap, VIRTUES, type Move } from './data';
import { defeatOf, actionOn, skillDefs, skillReady, needsOf, skillErr, buySkill, hasSkill, finishRun, maxDeckOf, maxHandOf, recallCard, recallErr, moveCard, moveCardTo, moveErr, retrieveCard, retrieveErr, dismissIntro, evParas, condOk, virtOf, virtDef, rankOf, rankName, perkOf, VIRT_IDS, epilogueOf, makeChoice, pendingChoice, choiceGold, chapterKey, scaledFx, beginArena, buyEnergy, rerollOffers, buyOfferEq, buyOfferMv, buyEquipment, buyMove, endTurn, energyPrice, enemyStep, maxEnergy, maxHp, slotsFor, enemyFor, islandIndex, arenaEquipment, askMercy, setStyle, effCost, choosePick, drawDiscard, healRun, startHp, resolvePending, chooseRegion, unlocked, openMap, wins, sellCard, cardValue, newRun, ownedCards, playCard, sellEquipment, sellMove, toggleDeck, cardInfo, godGiveCard, type Combat, type EnemyCard, type Placed, type Err, type Run } from './engine';
import { applyPalette } from './theme';
import { LANG, LANGS, setLang, startLocalizer, tr } from './i18n';
import { openEditor } from './editor';
import { CUSTOM } from './gamedata';
import { ART, bodyImg, customImg, eqIcon, layerImg, layerZ, scarImg } from './art';
import { tutActive, tutPatchCombat, tutPatchEnemy, tutStart, tutSync } from './tutorial';
import { REGIONS, REGION_LIST, type Region } from './regions';
import { banner, burst, fitCap } from './fx';
import { config as audioCfg, setMode, sfx, unlock } from './audio';
import { setBackdrop } from './backdrop';
import { clearRun, loadBest, loadRun, runScore, saveBest, saveRun } from './save';
import { initDepth } from './depth';
import { SCENARIO } from './scope';
import { openScenarios } from './scenarios-ui';
import { snapshotRun, toggleTuning, tuningOn, tuningOpen, tuningSync } from './tuning';
const app = document.getElementById('app')!;
// Sfondo ambientale (bagliori + braci) dietro alle schermate non di combattimento: stessa atmosfera del menu principale, nei colori dell'isola
const embersHtml = (n: number) => Array.from({ length: n }, () => `<i style="--x:${Math.round(Math.random() * 100)}%;--s:${(0.5 + Math.random() * 1.4).toFixed(2)};--d:${(7 + Math.random() * 9).toFixed(1)}s;--w:-${(Math.random() * 16).toFixed(1)}s"></i>`).join('');
const amb = document.createElement('div'); amb.id = 'amb'; amb.className = 'mfx'; amb.setAttribute('aria-hidden', 'true'); amb.innerHTML = embersHtml(30); document.body.prepend(amb);
/** Notifiche (errori e messaggi come "Vittoria! +27 oro."): popup in sovrimpressione che non spostano l'interfaccia, spariscono dopo 3 secondi o con la X. */
const toastBox = document.createElement('div'); toastBox.id = 'toasts'; document.body.appendChild(toastBox);
const closeToast = (el: Element | null) => { const t = el as HTMLElement | null; if (!t || !t.isConnected || t.classList.contains('out')) return; t.classList.add('out'); setTimeout(() => t.remove(), 230); };
function pushToast(text: string, ok = false) {
  for (const o of Array.from(toastBox.children) as HTMLElement[]) if (o.dataset.t === text) o.remove(); // lo stesso messaggio non si accumula: ricomincia il conteggio
  const el = document.createElement('div'), sp = document.createElement('span'), x = document.createElement('button');
  el.className = 'ntoast' + (ok ? ' ok' : ''); el.dataset.t = text; el.setAttribute('role', 'status'); sp.textContent = text; x.className = 'x'; x.textContent = '✕'; x.setAttribute('aria-label', 'Chiudi'); x.title = 'Chiudi';
  el.append(sp, x); toastBox.appendChild(el); while (toastBox.children.length > 3) closeToast(toastBox.firstElementChild);
  setTimeout(() => closeToast(el), 3000);
}
/** Il messaggio dell'ultimo evento (es. "Vittoria! +27 oro.") compare una sola volta, quando si arriva alla schermata di mappa/store. */
const flushMsg = (r: Run | null) => { if (r?.msg && r.msg !== shownMsg) { pushToast(r.msg, true); shownMsg = r.msg; } };
toastBox.addEventListener('click', ev => closeToast((ev.target as HTMLElement).closest('.x')?.parentElement ?? null));
let lastScr = ''; // l'animazione d'ingresso parte solo quando cambia schermata (non a ogni ridisegno) e mai nel tutorial
const enter = (k: string) => { const f = lastScr !== k && !tutActive(); lastScr = k; return f ? ' enter' : ''; };
const ICON = new Proxy({} as Record<string, string>, { get: (_t, k: string) => EQUIPMENT[k] ? eqIcon(k, EQUIPMENT[k].kind) : undefined }); // icona dell'equipaggiamento (non per le carte base)
const FOE = ART.foe, foeArt = (art: string | undefined, tier: string, id?: string) => (id ? customImg('enemy-' + id) : undefined) ?? ART.region[art ?? ''] ?? FOE[tier];
const persist = (r: Run) => { if (!tutActive()) saveRun(r, localStorage); }; // il tutorial non tocca il salvataggio
const SET_KEY = 'cardrogue.settings.v1', DELAYS = [900, 450], LABELS = ['Normale', 'Veloce'];
const THEMES = ['classic', 'boxing', 'battle', 'forest', 'ocean', 'desert', 'ember']; // il tema dipende dalla regione scelta
const settings = { speed: 0, speedV: 2, calm: false, music: true, sfx: true, god: false, mv: 0.8, sv: 0.8, theme: 'classic', timer: true, tmode: 1, story: true }; try { const sv = JSON.parse(localStorage.getItem(SET_KEY) ?? '{}'); Object.assign(settings, sv); if (sv.speedV !== 2) settings.speed = (sv.speed ?? 1) >= 2 ? 1 : 0; settings.speedV = 2; } catch { /* ignora */ } // vecchie 4 velocità: Lenta/Normale -> Normale, Veloce/Rapida -> Veloce
if (!(settings.speed in DELAYS)) settings.speed = 0; if (![0, 1, 2].includes(settings.tmode)) settings.tmode = 1;
audioCfg(settings.music, settings.sfx, settings.mv, settings.sv); addEventListener('pointerdown', () => unlock());
let virtOpen = false; const virtShown: Record<string, number> = {};
let settingsOpen = false, sure = false, pileView: 'draw' | 'discard' | null = null;
let boardView: 'me' | 'foe' | null = null, flipAt = 0, lastTurn = 0, announcing = false, announceTurn = 0, arrowFor = ''; // lastTurn/announcing: targhetta del nuovo turno; arrowFor: freccia di rotta sulla mappa // vista del campo: 'me' = turno del giocatore, 'foe' = turno nemico
let fsel: number | null = null; // carta del proprio campo selezionata (per riprenderla in mano o spostarla)
let best = loadBest(localStorage), newBest = false; // punteggio migliore (arene superate) e flag "nuovo record" della schermata di sconfitta
let run = loadRun(localStorage), tab: 'sto' | 'st' | 'sk' | 'me' = 'sto', note = '', started = !!run && run.phase === 'combat', pop = { e: 0, p: 0 }, directHit = false, shownMsg = run?.msg ?? '';
const kind = (m: Move) => m.effect.syn ? 'syn' : (m.effect.dmg || m.effect.scale?.dmg) ? 'atk' : m.effect.block ? 'def' : 'utl';
/** Pallino della categoria (Corpo a corpo, Lame, Armi da fuoco, Magia) in alto a destra della carta. */
const catBadge = (m: Move) => m.cat && CAT_INFO[m.cat] ? `<span class="catb ${m.cat}" title="${catLabel(m.cat)}">${CAT_INFO[m.cat].icon}</span>` : '';
const cardArt = (m: Move) => customImg('card-' + m.id) ?? ICON[m.source] ?? ((m.effect.dmg || m.effect.scale?.dmg) ? ART.kind.atk : m.effect.block ? ART.kind.def : ART.kind.utl); // immagine della carta: card-<id> > icona equipaggiamento > tipo
function card(uid: string, o: { cls?: string; attr?: string; price?: number; badge?: string; cost?: number; sell?: number } = {}) {
  const m = MOVES[moveOf(uid)], e = m.effect;
  return `<div class="card ${kind(m)} ${o.cls ?? ''}" ${o.attr ?? ''}><span class="cost ${o.cost !== undefined && o.cost < m.cost ? 'disc' : ''}">${o.cost ?? m.cost}</span>${o.badge ? `<span class="bdg">${o.badge}</span>` : ''}<div class="nm">${m.name}</div><div class="art">${cardArt(m)}${catBadge(m)}</div><div class="efs">${effectLines(e).map(l => `<div class="ef">${l}</div>`).join('')}</div>${o.sell !== undefined ? `<div class="sellv">💵 Vendita: +${o.sell}</div>` : ''}<div class="src">${m.effect.syn ? '✨ Sinergia · ' : ''}${m.source === 'base' ? 'Base' : EQUIPMENT[m.source].name}${o.price ? ` · 💰${o.price}` : ''}</div></div>`;
}
const PIPS_KEY = 'comboo.pips';
let boltView = (() => { try { return localStorage.getItem(PIPS_KEY) === '1'; } catch { return false; } })();
const BOLT = (full: boolean) => `<svg viewBox="0 0 16 24" width="13" height="20" aria-hidden="true"><path d="M10 1 2 14h5l-1 9 8-13H9z" fill="${full ? '#ffd43b' : 'none'}" stroke="${full ? '#b97800' : '#ffd43b99'}" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
/** Energia in duello: testo "⚡ 3/5" oppure un fulmine per slot (pieno = disponibile, vuoto = consumato). Si alterna cliccandoci sopra. */
const energyView = (e: number, mx: number) => boltView ? `<span role="img" aria-label="Energia ${e}/${mx}" style="display:inline-flex;flex-wrap:wrap;justify-content:center;vertical-align:middle;gap:1px">${Array.from({ length: Math.max(e, mx) }, (_, i) => BOLT(i < e)).join('')}</span>` : `⚡ ${e}/${mx}`;
const bar = (v: number, mx: number, c = '') => `<div class="bar ${c}"><i style="width:${Math.max(0, v / mx * 100)}%"></i><b>${v}/${mx}</b></div>`;
const head = (r: Run) => `<div class="top"><span>⚔ ${REGIONS[r.region ?? '']?.name ?? 'Arena'} ${r.region ? Math.min(wins(r, r.region), CONFIG.matchesPerIsland) + '/' + CONFIG.matchesPerIsland : r.arena}</span><span>💰 ${r.god ? '∞' : r.gold}</span><span class="${(r.phase === 'combat' ? r.hp : startHp(r)) / maxHp(r) < CONFIG.woundedBelow ? 'lowhp' : ''}">❤ ${r.phase === 'combat' ? r.hp : startHp(r)}/${maxHp(r)}</span><span>🎴 ${r.deck.length}/${maxDeckOf(r)}</span><span>⚡ ${maxEnergy(r)}/${CONFIG.maxEnergy}</span><span>🔧 ${r.equipped.length}/${r.slots}</span><button class="gear" data-a="set">⚙</button></div>`;
let editorOpen = false, flashChoice = false, choicePop: { title: string; label: string; text: string; fx: ChoiceFx; gold: number; v?: VirtMap; rk?: Partial<Record<VirtId, [number, number]>> } | null = null, prevDraw = -1, layersSeen: { run: Run | null; ids: Set<string> } = { run: null, ids: new Set() }, finalView: Combat | null = null, finalHp = 0, creating = false, draft = { name: '', av: 'a0', style: 'boxing' }, sailing = false, mapSel: string | null = null, vs: { tier: string; art?: string; id?: string; name: string; hp: number; lv: number } | null = null, prevEn = -1, lastSynN = 0, lastCombo = '', lastEv: unknown = null, endAnim: { win: boolean; tier: string; art?: string; id?: string } | null = null, lastPhase: string | undefined, prevHand: string[] = [], timer = 0, bars: { me: number; foe: number } | null = null;
// ---- Timer di turno (disattivabile): scaduto il tempo, il turno termina da solo; in pausa con impostazioni/menu ----
const TLIM = [10, 30, 60];
let tLeft = 0, tTurn = -1, tTick = 0, mercyIdle = false; // mercyIdle: riquadro della pietà aperto ma non ancora girato (il tempo scorre)
function paintTimer() {
  const b = document.querySelector('.end') as HTMLElement | null, f = b?.querySelector('.tfill') as HTMLElement | null, s = b?.querySelector('.tsec') as HTMLElement | null; if (!b || !f || !s) return;
  f.style.width = Math.max(0, tLeft / (TLIM[settings.tmode] * 1000)) * 100 + '%'; s.textContent = Math.ceil(Math.max(0, tLeft) / 1000) + 's'; b.classList.toggle('urgent', tLeft < 5000);
}
function timerSync() {
  const c = run?.combat; if (run?.phase !== 'combat') tTurn = -1;
  if (c && c.phase === 'player' && c.turn !== tTurn) { tTurn = c.turn; tLeft = TLIM[settings.tmode] * 1000; }
  const on = settings.timer && !!c && c.phase === 'player' && started && !settingsOpen && !tuningOpen() && !vs && !endAnim && !tutActive() && (mercyIdle || !document.querySelector('.slotov'));
  if (!on) { clearInterval(tTick); tTick = 0; return; }
  if (!tTick) { let last = performance.now(); tTick = window.setInterval(() => { const n = performance.now(); tLeft -= n - last; last = n; paintTimer(); if (tLeft <= 0) { clearInterval(tTick); tTick = 0; pileView = null; if (mercyIdle) { mercyIdle = false; document.querySelector('.slotov')?.remove(); } act('end'); } }, 200); }
  paintTimer();
}
function tick() { // turno nemico: una carta alla volta, ripreso anche dopo un reload
  const c = run?.combat; if (timer || run?.phase !== 'combat' || !c || c.phase === 'player' || !started || settingsOpen || tuningOpen() || pileView || document.querySelector('.slotov')) return;
  timer = window.setTimeout(() => { timer = 0; if (!run || !started || settingsOpen || pileView || document.querySelector('.slotov')) return; const hp = run.hp, eh = run.combat?.enemy.hp ?? 0; const tier = run.combat?.enemy.tier ?? 'Strada', art = run.combat?.enemy.art, eid = run.combat?.enemy.id, snap: Combat | null = run.combat ? JSON.parse(JSON.stringify(run.combat)) : null, hp0 = run.hp; enemyStep(run); if (tutActive()) tutPatchEnemy(); pop.p = Math.max(0, hp - run.hp); pop.e = Math.max(0, eh - (run.combat?.enemy.hp ?? 0)); const ev = run.combat?.ev; if (pop.p || pop.e) sfx('hit'); else if (ev && ev.absorbed) sfx('shield'); if (run.phase !== 'combat' && snap) { // colpo finale: prima si vede l'attacco, poi i fuochi d'artificio (se vinci), poi la scena finale
      const win = run.phase === 'store'; if (win) snap.enemy.hp = 0; snap.ev = run.finalEv ?? null; (snap.phase === 'resolve' ? snap.field.off : snap.foeField.off).shift(); finalView = snap; finalHp = win ? hp0 : 0;
      const showEnd = () => { finalView = null; endAnim = { win, tier, art, id: eid }; render(); setTimeout(() => { endAnim = null; render(); }, 2800); };
      if (win) { setTimeout(fireworks, 1000); setTimeout(showEnd, 2900); } else setTimeout(showEnd, 1400);
    } persist(run); render(); }, Math.max(DELAYS[settings.speed] ?? DELAYS[0], 700 - (Date.now() - flipAt))); // dopo l'inversione del campo si aspetta la fine dell'animazione
}
const badge = (c: Combat, u: string) => { const m = MOVES[moveOf(u)], g = m.effect.dmg ? 'off' : 'def', fg = m.effect.link && MOVES[m.effect.link.from]?.effect.dmg ? 'off' : 'def', p = CONFIG.combo.same[Math.min(c.lastBy?.[g] === m.id ? (c.runs?.[g] ?? 1) + 1 : 1, CONFIG.combo.max) - 1]; return [p ? `🔥+${Math.round(p * 100)}%` : '', m.effect.link && c.lastBy?.[fg] === m.effect.link.from ? '🔗' : ''].filter(Boolean).join(' '); };
/** Misura l'altezza delle maiuscole del titolo con il font realmente usato e la passa al CSS (--capr, in em): serve a disegnare il simbolo ∞ alto quanto le lettere con qualunque font. */
function fitLogo() {
  const lg = app.querySelector<HTMLElement>('.mlogo'); if (!lg) return;
  fitCap(lg);
}
/** Sfondo a immagine dell'arena in corso: duel-<arena> durante il duello, menu-<arena> nelle altre schermate di quell'arena (store, storia, mazzo, abilità); nessuna in menu principale (anche con una partita salvata), creazione e mappa. */
function syncBackdrop() { const arena = run && started && run.region && run.phase !== 'over' && !(run.phase === 'store' && run.needsMap) ? run.region : ''; setBackdrop(arena ? (run!.phase === 'combat' && started ? 'duel' : 'menu') : null, arena); }
function render() { render0(); requestAnimationFrame(() => requestAnimationFrame(() => app.querySelectorAll<HTMLElement>('.vtr i').forEach(i => { i.style.width = i.dataset.to + '%'; }))); }
function render0() { if (editorOpen) return; hideTip(); if (run) { run.god = settings.god && !tutActive(); if (run.god && run.gold < GOD) run.gold = GOD; }
  if (!finalView) { if (lastPhase === 'combat' && run?.phase === 'store') { sfx(run.outcome === 'win' ? 'win' : 'click'); tab = 'sto'; } else if (lastPhase === 'combat' && run?.phase === 'over') sfx('lose'); lastPhase = run?.phase; } setMode(run?.phase === 'combat' && started ? 'combat' : 'calm', run && started && run.phase !== 'over' && !(run.phase === 'store' && run.needsMap) ? run.region ?? '' : '') /* ogni arena ha le sue musiche */; syncBackdrop(); document.body.classList.toggle('fs', (run?.phase === 'combat' || !!finalView) && started); document.body.classList.toggle('st', !!run && started && run.phase === 'store' && !finalView); document.body.classList.toggle('calm', settings.calm); document.body.classList.toggle('inmenu', !creating && (!run || (!started && run.phase !== 'over'))); const thId = run && started && run.phase !== 'over' && !(run.phase === 'store' && run.needsMap) ? REGIONS[run.region ?? '']?.theme ?? 'classic' : 'classic'; THEMES.forEach(t => document.body.classList.toggle('th-' + t, t === thId)); applyPalette(document.body, thId === 'classic' ? null : REGIONS[run?.region ?? '']?.palette); draw(); if (!run?.god || run.phase !== 'store') godShop.open = false;
  if (settingsOpen) app.insertAdjacentHTML('beforeend', modal()); else if (pileView && run?.combat) app.insertAdjacentHTML('beforeend', pileModal()); else if (godShop.open && run?.god) app.insertAdjacentHTML('beforeend', godModal());
  if (choicePop && run?.phase === 'store') app.insertAdjacentHTML('beforeend', chapterPopup()); else choicePop = null; if (virtOpen && run && !settingsOpen) app.insertAdjacentHTML('beforeend', virtModal()); if (run?.ended && !run.epiSeen && run.phase === 'store' && !tutActive() && !choicePop && !vs && !finalView && !endAnim && started) app.insertAdjacentHTML('beforeend', epiModal()); if (run?.intro?.length && run.phase === 'store' && started && !tutActive() && !settingsOpen && !choicePop) app.insertAdjacentHTML('beforeend', introModal()); if (run?.pending && started && !settingsOpen) choiceModal(); if (run?.combat?.pick?.length && started && !settingsOpen) pickModal(); tick(); timerSync(); tutSync(); tuningSync(started && !tutActive() ? run : null, r => { run = r; started = true; vs = null; finalView = null; endAnim = null; persist(r); render(); }); }
function turnBanner(n: number) { // targhetta "Turno N" al centro del campo: compare, resta un attimo, poi rimpicciolisce verso l'etichetta del turno a sinistra
  const f = app.querySelector('.field') as HTMLElement | null, done = () => { announcing = false; app.querySelectorAll('.mturn.wait').forEach(e => { e.classList.remove('wait'); e.classList.add('tpulse'); }); };
  if (!f) { done(); return; }
  const fr = f.getBoundingClientRect(), b = document.createElement('div'); b.className = 'tbanner'; b.textContent = `Turno ${n}`;
  Object.assign(b.style, { left: fr.left + fr.width / 2 + 'px', top: fr.top + fr.height / 2 + 'px' }); document.body.appendChild(b);
  const c0 = 'translate(-50%,-50%)';
  const a1 = b.animate([{ transform: `${c0} scale(.35)`, opacity: 0, offset: 0, easing: 'cubic-bezier(.2,1.4,.4,1)' }, { transform: `${c0} scale(1)`, opacity: 1, offset: .3 }, { transform: `${c0} scale(1)`, opacity: 1, offset: 1 }], { duration: 1250, fill: 'forwards' });
  a1.onfinish = () => { // il bersaglio si misura ora: a quest'ora l'animazione di inversione del campo è finita
    const t = app.querySelector('.mturn') as HTMLElement | null; if (!t) { b.remove(); done(); return; }
    const br = b.getBoundingClientRect(), tr = t.getBoundingClientRect(), dx = tr.left + tr.width / 2 - (br.left + br.width / 2), dy = tr.top + tr.height / 2 - (br.top + br.height / 2), sc = Math.max(0.12, tr.width / br.width);
    const a2 = b.animate([{ transform: `${c0} scale(1)`, opacity: 1 }, { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(${sc})`, opacity: 0.9 }], { duration: 650, easing: 'cubic-bezier(.55,0,.75,.35)', fill: 'forwards' });
    a2.onfinish = () => { b.remove(); done(); };
  };
}
function drawMap(r: Run) { // oceano con isola centrale + 5 isole a pentagono; hover = contorno tratteggiato lampeggiante; si salpa in barca
  const BP = 'M-9 0Q-8.5 -6 -2 -6.5Q6 -7.5 9 -1Q10 5 2 6.5Q-6 7 -9 0Z', ROT = [0, -12, 18, -8, 24, 10], here = REGIONS[r.region ?? 'boxing'] ?? REGION_LIST[0], sel = mapSel ? REGIONS[mapSel] : null;
  const ul = unlocked(r), src = (id: string) => /src="([^"]+)"/.exec(ART.region[id])?.[1] ?? '';
  const isl = REGION_LIST.map((g, i) => { const s = g.id === 'boxing' ? 1.3 : 1, t = `translate(${g.x} ${g.y}) rotate(${ROT[i % 6]})`; return `<g class="isl ${sel?.id === g.id ? 'sel' : ''} ${ul.includes(g.id) ? '' : 'locked'}" data-a="region" data-id="${g.id}"><path class="outl" d="${BP}" transform="${t} scale(${s * 1.38})"/><path d="${BP}" transform="${t} scale(${s * 1.13})" fill="#f0dca0"/><path d="${BP}" transform="${t} scale(${s})" fill="${g.color}"/><path d="${BP}" transform="${t} scale(${s * .6})" fill="#fff" opacity=".14"/><image href="${src(g.id)}" x="${g.x - 4.5 * s}" y="${g.y - 4.5 * s}" width="${9 * s}" height="${9 * s}"/></g>`; }).join('');
  const sea = `<svg class="mapsvg" viewBox="0 0 100 60"><defs><linearGradient id="sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b6aa5"/><stop offset="1" stop-color="#08294a"/></linearGradient><pattern id="wv" width="8" height="6" patternUnits="userSpaceOnUse"><path d="M0 3q2-2 4 0t4 0" stroke="#ffffff33" fill="none" stroke-width=".3"/></pattern></defs><rect width="100" height="60" fill="url(#sea)"/><g class="waves"><rect x="-8" width="116" height="60" fill="url(#wv)"/></g>${isl}</svg>`;
  const labels = REGION_LIST.map(g => `<span class="ilabel" style="left:${g.x}%;top:${(g.y + (g.id === 'boxing' ? 9.5 : 8)) / 60 * 100}%">${ul.includes(g.id) ? '' : '🔒 '}${g.name}${ul.includes(g.id) ? ` ${wins(r, g.id)}/${CONFIG.matchesPerIsland}` : ''}</span>`).join('');
  let arrow = ''; // freccia di rotta: arco con ombra a terra e punta in 3D dall'isola attuale a quella scelta
  if (sel && sel.id !== here.id) {
    const dx = sel.x - here.x, dy = sel.y - (here.y - 9.5), d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d; // parte dal segnalino dell'eroe (sopra l'isola attuale) e atterra in cima all'isola scelta
    const sx = here.x + ux * 3.6, sy = here.y - 9.5 + uy * 3.6, ex = sel.x - ux * 1.2, ey = sel.y - (sel.id === 'boxing' ? 6 : 4), ch = Math.hypot(ex - sx, ey - sy), mid = (sy + ey) / 2, h = Math.max(2 * (mid - 3) > 8 ? Math.min(0.9 * ch, 2 * (mid - 3)) : 8, 8);
    const qx = (sx + ex) / 2, qy = mid - h, f = (n: number) => n.toFixed(2);
    // l'asta si ferma alla base della punta (sulla curva, ~4.4 unità prima della cima): così non sporge dalla punta e resta allineata alla curva
    const P = (t: number) => [(1 - t) * (1 - t) * sx + 2 * (1 - t) * t * qx + t * t * ex, (1 - t) * (1 - t) * sy + 2 * (1 - t) * t * qy + t * t * ey];
    let t1 = 0.98; while (t1 > 0.4 && Math.hypot(P(t1)[0] - ex, P(t1)[1] - ey) < 4.4) t1 -= 0.01;
    const [bx, by] = P(t1), q1x = (1 - t1) * sx + t1 * qx, q1y = (1 - t1) * sy + t1 * qy, tl = Math.hypot(ex - bx, ey - by) || 1, vx = (ex - bx) / tl, vy = (ey - by) / tl, nx = -vy, ny = vx;
    const fresh = arrowFor !== sel.id; arrowFor = sel.id;
    arrow = `<svg class="parrow${fresh ? ' in' : ''}" viewBox="0 0 100 60"><path class="sh" d="M${f(sx)} ${f(sy + 5)}L${f(ex)} ${f(ey + 5)}"/><path class="arc0" pathLength="100" d="M${f(sx)} ${f(sy)}Q${f(q1x)} ${f(q1y)} ${f(bx)} ${f(by)}"/><path class="arc" pathLength="100" d="M${f(sx)} ${f(sy)}Q${f(q1x)} ${f(q1y)} ${f(bx)} ${f(by)}"/><path class="flow" d="M${f(sx)} ${f(sy)}Q${f(q1x)} ${f(q1y)} ${f(bx)} ${f(by)}"/><g class="head"><polygon class="hl" points="${f(ex)},${f(ey)} ${f(bx + nx * 2.8)},${f(by + ny * 2.8)} ${f(bx)},${f(by)}"/><polygon class="hd" points="${f(ex)},${f(ey)} ${f(bx - nx * 2.8)},${f(by - ny * 2.8)} ${f(bx)},${f(by)}"/></g></svg>`;
  } else arrowFor = sel ? sel.id : '';
  const pm = `<div class="pmark" style="left:${here.x}%;top:${(here.y - 9.5) / 60 * 100}%"><div class="pm">${heroImg()}</div></div>`;
  const info = sel ? `<div><b>${sel.name}</b><br><small>${sel.level} · ${sel.concept}<br>Partite ${wins(r, sel.id)}/${CONFIG.matchesPerIsland} · Nemici: ${sel.enemies.map(x => x.name).slice(0, 3).join(', ')}…</small></div><button class="pri" data-a="sail">${sel.id === here.id ? '⚔ Combatti qui' : `⛵ Salpa per ${sel.name}`}</button>` : '<small>Tocca un\'isola per sceglierla.</small>';
  flushMsg(r); app.innerHTML = `${head(r)}<div class="mapscr${enter('map')}"><div class="maptitle">🗺 Dove vuoi andare? · Arena ${r.arena}</div><div class="mapwrap"><div class="mapbox">${sea}${arrow}${labels}${pm}</div></div><div class="mapinfo">${info}</div></div>`;
  const wrap = app.querySelector('.mapwrap') as HTMLElement, box = app.querySelector('.mapbox') as HTMLElement, w = Math.min(wrap.clientWidth, wrap.clientHeight * 100 / 60); box.style.width = w + 'px'; box.style.height = w * 0.6 + 'px';
}
function sail() { // il protagonista raggiunge l'isola scelta in barca (animazione a rAF, indipendente dal DOM della mappa), poi si passa allo store
  if (sailing || !mapSel || !run) return; const to = REGIONS[mapSel], from = REGIONS[run.region ?? 'boxing'] ?? REGION_LIST[0], box = app.querySelector('.mapbox') as HTMLElement | null; if (!to || !box) return;
  if (to.id === from.id) { act('enter'); return; }
  sailing = true; const R = box.getBoundingClientRect(), P = (g: Region) => [R.left + g.x / 100 * R.width, R.top + g.y / 60 * R.height], [x1, y1] = P(from), [x2, y2] = P(to);
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, bow = from.id === 'boxing' || to.id === 'boxing' ? 0 : 0.7, cx = mx + (mx - (R.left + R.width / 2)) * bow, cy = my + (my - (R.top + R.height / 2)) * bow; // le rotte tra isole esterne girano al largo
  const sz = R.width * 0.11, boat = document.createElement('div'); boat.className = 'boat'; boat.innerHTML = `${ART.boat}<div class="bh">${heroImg()}</div>`;
  Object.assign(boat.style, { position: 'fixed', left: x1 + 'px', top: y1 + 'px', width: sz + 'px', height: sz + 'px', zIndex: '200', transform: `translate(-50%,-70%) scaleX(${x2 < x1 ? -1 : 1})` });
  document.body.appendChild(boat); box.querySelector('.pmark')?.classList.add('gone'); box.querySelector('.parrow')?.classList.add('gone'); sfx('draw');
  const t0 = performance.now(), step = (now: number) => {
    const p = Math.min(1, (now - t0) / 2400), e = p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2, u = 1 - e;
    boat.style.left = u * u * x1 + 2 * u * e * cx + e * e * x2 + 'px'; boat.style.top = u * u * y1 + 2 * u * e * cy + e * e * y2 + 'px';
    if (p < 1) requestAnimationFrame(step); else { boat.remove(); sailing = false; sfx('fort'); act('enter'); }
  }; requestAnimationFrame(step);
}
const esc = (t: string) => t.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const heroName = () => esc(run?.hero?.name ?? 'Protagonista');
/** Effetti di un'opzione di scelta come etichette (bonus verdi, malus rossi). Gli effetti non in oro valgono per il prossimo duello. */
/** Il mazzo è appena finito: la pila trema in rosso, compare un avviso e suona un allarme (il pulsante ♻ lampeggia finché non viene premuto). */
function deckEmptyAlert() {
  const p = app.querySelector('.pile.draw') as HTMLElement | null; if (!p) return; p.classList.add('alert'); sfx('warn');
  const q = p.getBoundingClientRect(), t = document.createElement('div'); t.className = 'deckfx'; t.textContent = '🂠 Mazzo finito!'; t.style.left = q.left + q.width / 2 + 'px'; t.style.top = q.top + 'px'; document.body.appendChild(t); setTimeout(() => t.remove(), 2200);
}
/** Onore, Fama e Ambizione: barre compatte sul riquadro del personaggio (toccandole si apre la scheda con livelli e tratti). */
const virtBars = (r: Run) => `<div class="hvirt" data-a="virt" role="button">${VIRT_IDS.map(id => { const d = virtDef(id), v = virtOf(r, id), p = perkOf(id, v), from = virtShown[id] ?? v; virtShown[id] = v; return `<div class="vrow" title="${esc(`${d.name} · ${rankName(id, v)} (${v}/100)${p ? ' — ' + p.text : ''}`)}"><span class="vi">${d.icon}</span><span class="vl">${esc(d.name)}</span><div class="vtr" style="--vc:${d.color}"><i data-to="${v}" style="width:${from}%"></i></div></div>`; }).join('')}</div>`;
/** Variazioni di statistica e cambi di livello (si vedono solo dopo aver scelto). */
const statChips = (v?: VirtMap, rk?: Partial<Record<VirtId, [number, number]>>) => [
  ...VIRT_IDS.filter(id => v?.[id]).map(id => { const d = virtDef(id), n = v![id]!; return `<i class="vchip ${n > 0 ? 'up' : 'down'}" style="--vc:${d.color}">${d.icon} ${d.name} ${n > 0 ? '+' : ''}${n}</i>`; }),
  ...VIRT_IDS.filter(id => rk?.[id]).map(id => { const [a, b] = rk![id]!, d = virtDef(id); return `<i class="vchip rank ${b > a ? 'up' : 'down'}" style="--vc:${d.color}">${b > a ? '▲' : '▼'} ${d.name}: ${d.ranks[b]}</i>`; })].join('');
function virtModal() {
  const r = run!;
  return `<div class="modal"><div class="mbox virtbox"><h2>Il tuo cammino</h2>${VIRT_IDS.map(id => { const d = virtDef(id), v = virtOf(r, id), k = rankOf(v), p = perkOf(id, v), nx = VIRTUES.ranks[k + 1];
    return `<div class="vcard" style="--vc:${d.color}"><div class="vhead"><b>${d.icon} ${d.name}</b><span>${d.ranks[k]} · ${v}/100</span></div><div class="vbig"><i style="width:${v}%"></i>${VIRTUES.ranks.slice(1).map(x => `<u style="left:${x}%"></u>`).join('')}</div><small>${d.desc}</small>${p ? `<small class="vperk">✦ ${p.text}</small>` : ''}${nx != null ? `<small class="vnext"><span>Prossimo livello</span> ${nx}: <b>${d.ranks[k + 1]}</b></small>` : ''}</div>`; }).join('')}<small>Le scelte della Storia fanno salire o scendere queste tre statistiche, ma i loro effetti si scoprono solo dopo aver scelto.</small><button class="pri" data-a="closeVirt">Chiudi</button></div></div>`;
}
function epiModal() {
  const r = run!, e = epilogueOf(r); if (!e) return '';
  return `<div class="modal epim"><div class="mbox epibox"><div class="chap">✦ Epilogo</div><h2>${e.title}</h2>${e.paras.map(x => `<p class="tale">${nmTxt(x)}</p>`).join('')}<div class="epistats">${VIRT_IDS.map(id => { const d = virtDef(id), v = virtOf(r, id); return `<span style="--vc:${d.color}">${d.icon} <b>${rankName(id, v)}</b></span>`; }).join('')}</div><small class="epinote">Il tuo punteggio verrà salvato e la run terminerà qui.</small><button class="pri" data-a="epiClose">Concludi il viaggio</button></div></div>`;
}
const fxChips = (r: Run, fx: ChoiceFx, gold = choiceGold(r, fx)) => [
  gold && `<i class="${gold < 0 ? 'neg' : ''}">💰 ${gold > 0 ? '+' : ''}${gold}</i>`, fx.block && `<i>🛡️ Scudo ${fx.block} a inizio duello</i>`, fx.energy && `<i>⚡ +${fx.energy} energia al 1° turno</i>`, fx.draw && `<i>🂠 Pesca +${fx.draw} al 1° turno</i>`,
  fx.foeHp && `<i class="${fx.foeHp > 0 ? 'neg' : ''}">👊 Nemico ${fx.foeHp > 0 ? '+' : ''}${fx.foeHp}% PV</i>`, fx.hp && `<i class="${fx.hp < 0 ? 'neg' : ''}">❤ ${fx.hp > 0 ? '+' : ''}${fx.hp} PV a inizio duello</i>`].filter(Boolean).join('');
const heroImg = () => { const a = run?.hero?.avatar; return a?.startsWith('data:') ? `<img class="ic photo" alt="" src="${a}">` : ART.avatar[a ?? 'a0'] ?? ART.avatar.a0; };
function drawCreate() { // creazione del personaggio: nome e foto profilo (avatar o foto caricata)
  const big = draft.av.startsWith('data:') ? `<img class="ic photo" alt="" src="${draft.av}">` : ART.avatar[draft.av];
  app.innerHTML = `<div class="creat${enter('create')}"><h2>👤 Crea il tuo combattente</h2><div class="cprev"><div class="cface">${big}</div><div class="nameplate big">${esc(draft.name) || 'Protagonista'}</div></div><input id="nm" class="nmin" maxlength="16" placeholder="Il tuo nome" value="${esc(draft.name)}">
    <div class="avgrid">${Object.keys(ART.avatar).map(k => `<button class="avb ${draft.av === k ? 'on' : ''}" data-a="avatar" data-id="${k}">${ART.avatar[k]}</button>`).join('')}<label class="avb upl" title="Carica una foto">📷<input type="file" accept="image/*" id="photo" hidden></label></div>
    <div class="stylerow">${STYLES.map(x => `<button class="stb ${draft.style === x.id ? 'on' : ''}" data-a="style" data-id="${x.id}"><span class="sti">${x.icon}</span><b>${x.name}</b><small>${x.desc}</small></button>`).join('')}</div><small class="stlore">${STYLE_LORE[draft.style] ?? ''}</small>
    <div class="crow"><button data-a="cancelnew">Indietro</button><button class="pri" data-a="startrun">⚔ Inizia</button></div></div>`;
}
function countUp(el: HTMLElement) { // il numero di danni/difesa sale da 0 al valore
  const n = +el.dataset.n!, p = el.textContent!.replace(/\d+$/, ''), t0 = performance.now(); const f = (t: number) => { const k = Math.min(1, (t - t0) / 450); el.textContent = p + Math.round(n * k); if (k < 1) requestAnimationFrame(f); }; requestAnimationFrame(f);
}
function fireworks() { // fuochi d'artificio ai lati dell'arena
  const q = app.getBoundingClientRect(); for (let i = 0; i < 8; i++) setTimeout(() => { const right = i % 2 === 1, mg = right ? innerWidth - q.right : q.left, k = 0.25 + Math.random() * 0.5, x = mg > 50 ? (right ? q.right + mg * k : q.left - mg * k) : (right ? innerWidth - 30 : 30); burst('fw', x, innerHeight * (0.15 + Math.random() * 0.45)); sfx('firework'); }, i * 200);
}
function pickModal() { // Stratega: scelta di una tra le prime 3 carte del mazzo
  const c = run?.combat; if (!c?.pick?.length || document.querySelector('.pickov')) return;
  const ov = document.createElement('div'); ov.className = 'slotov pickov'; ov.innerHTML = `<div class="slotbox"><h2>🔍 Stratega: scegli una carta</h2><div class="pickrow">${c.pick.map(u => `<div class="pk" data-pick="${u}">${card(u, { cost: 1 })}</div>`).join('')}</div><small>Va in mano e, se la giochi questo turno, costa 1.</small></div>`; document.body.appendChild(ov);
  ov.onclick = ev => { const t = (ev.target as HTMLElement).closest('[data-pick]') as HTMLElement | null; if (!t || !run) return; const err = choosePick(run, t.dataset.pick!); if (err) note = err; ov.remove(); persist(run); render(); };
}
let stash: { run: Run | null; started: boolean; tab: 'sto' | 'st' | 'sk' | 'me' } | null = null;
/** Tutorial: gira su una run di prova (mai salvata) e poi ripristina quella reale. */
function startTutorial() {
  stash = { run, started, tab }; const r = newRun(11); r.hero = { name: 'Recluta', avatar: 'a0' }; setStyle(r, 'boxing'); r.gold = 90; r.offers = { eq: ['wraps', 'stance', 'footwork'], mv: [null, null, null], eqPrice: r.offers.eqPrice, mvPrice: r.offers.mvPrice };
  run = r; started = true; tab = 'sto'; mapSel = null; settingsOpen = false;
  tutStart({ choicePop: () => !!choicePop, run: () => run, tab: () => tab, mapSel: () => mapSel, busy: () => !!vs || !!finalView || !!endAnim || sailing, render, exit: () => { choicePop = null; run = stash?.run ?? null; started = false; tab = stash?.tab ?? 'sto'; stash = null; vs = null; finalView = null; endAnim = null; render(); } }); render();
}
function drawVs() { // schermata di presentazione del duello
  lastScr = 'vs'; const v = vs!; app.innerHTML = `<div class="vsscene"><div class="mfx" aria-hidden="true">${embersHtml(26)}</div><div class="vsside l"><div class="vsimg">${heroImg()}</div><div class="vsname">${heroName()}</div><small>❤ ${maxHp(run!)} · 🔧 ${run!.equipped.length} equip.</small></div><div class="vstxt">VS</div><div class="vsside r"><div class="vsimg">${foeArt(v.art, v.tier, v.id)}</div><div class="vsname">${v.name}</div><small>❤ ${v.hp} · ${v.tier}</small></div><button class="vsskip" data-a="skipvs">Tocca per iniziare</button></div>`;
}
function drawEnd() { // animazione finale: il perdente va KO, il vincitore esulta, poi si passa alla schermata successiva
  lastScr = 'end'; const a = endAnim!; app.innerHTML = `<div class="endscene ${a.win ? 'win' : 'lose'}"><div class="stage"><div class="eh hero">${heroImg()}</div><div class="eh foe">${foeArt(a.art, a.tier, a.id)}</div></div><div class="endbanner">${a.win ? '🏆 VITTORIA!' : '💀 SCONFITTA'}</div></div>`;
  const ctr = (sel: string) => { const q = (app.querySelector(sel) as HTMLElement).getBoundingClientRect(); return [q.left + q.width / 2, q.top + q.height / 2]; };
  const [lx, ly] = ctr(a.win ? '.eh.foe' : '.eh.hero'), [wx, wy] = ctr(a.win ? '.eh.hero' : '.eh.foe');
  [100, 450, 800].forEach(d => setTimeout(() => burst('hit', lx, ly), d)); setTimeout(() => burst('combo', wx, wy), 900);
}
function draw() {
  if (creating) { drawCreate(); return; }
  if (vs) { drawVs(); return; }
  if (endAnim) { drawEnd(); return; }
  if (run?.phase !== 'combat' && !finalView) { boardView = null; lastTurn = 0; announcing = false; pileView = null; bars = null; prevHand = []; prevDraw = -1; lastCombo = ''; lastEv = null; lastSynN = 0; }
  const r = run; if (note) { pushToast(note); note = ''; } if (!r?.msg) shownMsg = ''; // le notifiche sono popup (non fanno parte del layout)
  if (!r || (!started && r.phase !== 'over')) {
    lastScr = 'menu'; app.innerHTML = `<div class="menu"><div class="mfx" aria-hidden="true">${Array.from({ length: 28 }, () => `<i style="--x:${Math.round(Math.random() * 100)}%;--s:${(0.5 + Math.random() * 1.4).toFixed(2)};--d:${(7 + Math.random() * 9).toFixed(1)}s;--w:-${(Math.random() * 14).toFixed(1)}s"></i>`).join('')}</div><div class="mcards" aria-hidden="true"><span style="--r:-14deg;--x:-84px">👊</span><span style="--r:0deg;--x:0px;--y:-10px">🛡️</span><span style="--r:14deg;--x:84px">⚡</span></div><div class="mlogo">COMB<span class="inf">∞</span></div>${best > 0 ? `<div class="mbest">🏆 Record: <b>${best}</b> ${best === 1 ? 'arena superata' : 'arene superate'}</div>` : ''}${CUSTOM ? `<p class="mcustom"><span class="edtag">Dati personalizzati (Editor) attivi</span></p>` : ''}<div class="mbtns">${r ? `<button class="mbtn pri" style="--i:0" data-a="cont"><span class="mi">▶</span><span>Continua run (arena ${r.arena})</span></button>` : ''}<button class="mbtn ${r ? '' : 'pri'}" style="--i:1" data-a="new"><span class="mi">⚔</span><span>Nuova run</span></button>${SCENARIO ? '' : '<button class="mbtn" style="--i:2" data-a="tutorial"><span class="mi">📘</span><span>Tutorial</span></button>'}<button class="mbtn" style="--i:3" data-a="editor"><span class="mi">🛠</span><span>Editor</span></button><button class="mbtn" style="--i:4" data-a="scenarios"><span class="mi">🌐</span><span>Scenari</span>${SCENARIO ? `<small data-notr style="opacity:.7;font-size:12px;margin-left:6px">${SCENARIO.meta.name.replace(/[<>&"]/g, '')}</small>` : ''}</button><button class="mbtn" style="--i:5" data-a="set"><span class="mi">⚙</span><span>Impostazioni</span></button></div><div class="langrow">${LANGS.map(l => `<button class="${l.code === LANG ? 'on' : ''}" data-a="lang" data-id="${l.code}" data-notr>${l.name}</button>`).join('')}</div></div>`; fitLogo(); return;
  }
  if (r.phase === 'over' && !finalView) { lastScr = 'over'; if (!tutActive()) { const sc = runScore(r); if (saveBest(sc, localStorage)) { best = sc; newBest = true; } } app.innerHTML = `<div class="overscr"><div class="logo" style="font-size:36px">${r.ended ? 'VITTORIA' : 'SCONFITTA'}</div><div class="item"><div class="big">${r.ended ? '🏆' : '💀'}</div>Arene superate: <b>${r.arena - 1}</b><small>${r.ended ? 'Hai sconfitto tutti gli avversari: il viaggio è concluso.' : 'Regola provvisoria: la sconfitta termina la run.'}</small></div>${(() => { const df = r.ended ? null : defeatOf(r); return df ? `<div class="defeatnote"><h3>${esc(df.title)}</h3>${df.paras.map(x => `<p class="tale">${nmTxt(x)}</p>`).join('')}</div>` : ''; })()}<div class="mbest" style="margin-top:12px">🏆 ${newBest ? 'Nuovo record!' : 'Record'}: <b>${best}</b></div><br><button class="pri" data-a="new" style="width:100%">Nuova run</button><br><br><button data-a="menu" style="width:100%">🏠 Menu principale</button></div>`; return; }
  if (r.phase === 'combat' || finalView) {
    lastScr = 'combat';
    const c = finalView ?? r.combat!, php = finalView ? finalHp : r.hp, e = c.enemy, n = c.hand.length, busy = c.phase !== 'player', me = maxEnergy(r), ev = c.ev;
    const reqOk = (mv: Move) => { const q = mv.effect.req; return !q || ((q.hpBelow === undefined || php / maxHp(r) < q.hpBelow) && (q.minTurn === undefined || c.turn >= q.minTurn)); };
    const ico = (p: Placed) => (p.mv ? customImg('card-' + p.mv) : p.src.startsWith('enemy:') ? customImg('enemycard-' + p.src.slice(6)) : undefined) ?? ART.emoji[p.icon] ?? ICON[p.src] ?? (p.dmg ? ART.kind.atk : ART.kind.def);
    // Carta schierata: stesso formato della carta in mano, con i valori attuali (combo incluse) e la durata residua.
    const pcard = (p: Placed, k: 'off' | 'def', extra = '', own = false) => {
      const m = p.mv ? MOVES[p.mv] : null;
      const lines = [k === 'off' ? `⚔️ Danni ${p.dmg}${p.hits > 1 ? '×' + p.hits : ''}` : `🛡️ Guardia ${p.block}`, k === 'def' ? `⏳ ${p.ttl < 0 ? 'Finché abbattuta' : (p.ttl > 1 ? `${p.ttl} turni` : '1 turno')}` : '', p.tag ?? ''].filter(Boolean); // versione compatta: gli altri effetti stanno nella scheda completa (passaggio del mouse)
      return `<div class="card ${m ? kind(m) : k === 'off' ? 'atk' : 'def'} ${m ? '' : 'foe'} ${extra} ${p.id === c.fresh || c.freshAll?.includes(p.id!) ? 'new' : ''} ${own && p.id === fsel ? 'fsel' : ''}" data-pc="${p.id}"${own && !busy && !finalView && !p.cl && ((actionOn(r, 'recall') && p.uid) || (actionOn(r, 'reorder') && p.cx && p.t === c.turn)) ? ` data-drag="field:${p.id}"${actionOn(r, 'reorder') && p.cx && p.t === c.turn ? ' data-mv="1"' : ''}` : ''}>${m ? `<span class="cost">${m.cost}</span>` : ''}<div class="nm">${p.name}</div><div class="art">${ico(p)}${m ? catBadge(m) : ''}${p.trg ? '<span class="trgb">🔔</span>' : ''}</div><div class="efs">${lines.map(l => `<div class="ef">${l}</div>`).join('')}</div><div class="src">${m ? (m.source === 'base' ? 'Base' : EQUIPMENT[m.source].name) : 'Nemico'}</div></div>`;
    };
    const rw = (a: Placed[], k: 'off' | 'def', who: 'f' | 'm', fl = false) => `<div class="rowf ${k} own-${who} ${a.length > 3 ? 'rt' : ''} ${fl ? 'flash' : ''}"><i>${k === 'off' ? 'OFFESA' : 'DIFESA'}</i>${a.map(p => pcard(p, k, '', who === 'm')).join('')}</div>`;
    const sh = (a: Placed[]) => a.reduce((s, p) => s + p.block, 0);
    const evh = ev ? `<div class="evw ${ev.by}"><div class="evc">${pcard(ev.card, 'off')}</div><div class="evt">${ev.absorbed ? `<div class="evn blk" data-n="${ev.absorbed}">🛡️ −${ev.absorbed}</div>` : ''}${ev.dmg ? `<div class="evn dmg" data-n="${ev.dmg}">💥 −${ev.dmg}</div>` : ''}${!ev.dmg && !ev.absorbed ? '<div class="evn blk">0</div>' : ''}</div></div>` : '';
    const em = (ids: string[], n: number) => `<div class="eqcol">${ids.map(id => `<div class="em" data-eq="${id}"><span>${ICON[id]}</span><small>${EQUIPMENT[id].name.split(' ')[0]}</small></div>`).join('')}${Array.from({ length: Math.max(0, n - ids.length) }, () => '<div class="em empty"><span>＋</span></div>').join('')}</div>`;
    const eqh = em(r.equipped, r.slots), eqf = em(e.gear ?? [], slotsFor(r.arena));
    const view: 'me' | 'foe' = c.phase === 'enemy' ? 'foe' : 'me', fromView = boardView ?? view; if (fromView !== view) flipAt = Date.now(); boardView = view; // al cambio turno si parte dalla vista precedente e poi si anima verso la nuova
    if (!finalView) { if (!lastTurn) lastTurn = c.turn; else if (c.turn > lastTurn) { lastTurn = c.turn; if (c.phase === 'player' && !document.body.classList.contains('calm')) { announcing = true; announceTurn = c.turn; } } } // nuovo turno del giocatore: targhetta al centro
    const to = { me: php / maxHp(r) * 100, foe: e.hp / e.maxHp * 100 }, bar0 = bars ?? to; bars = to;
    const side = (mine: boolean, hp: number, mx: number, shield: number, dmg: number, face: string, label: string, name: string, from: number, eqh = '') => `<div class="side ${mine ? 'me' : 'foe'} ${dmg ? 'hit' : ''}${hp > 0 && hp / mx < CONFIG.woundedBelow ? ' crit' : ''}" title="${name}">${dmg ? `<span class="pop">-${dmg}</span>` : ''}<div class="sidetop"><div class="vbar"><i class="${hp / mx < .25 ? 'low' : hp / mx < .5 ? 'mid' : ''}" data-to="${Math.max(0, hp / mx * 100)}" style="height:${from}%"></i></div>${eqh}</div><div class="face">${face}</div><div class="nameplate">${name}</div><b>${hp}<small>/${mx}</small></b><div class="sh">🛡️ ${shield}</div><small>${label}</small></div>`;
    app.innerHTML = `${head(r)}<div class="field" data-zone="field">${evh}<div class="arena">
      ${side(true, php, maxHp(r), c.block + sh(c.field.def), pop.p, heroImg(), `Turno ${c.turn}`, heroName(), bar0.me, eqh)}
      <div class="board v-${fromView}">${rw(c.foeField.def, 'def', 'f', ev?.by === 'me' && ev.absorbed > 0)}${rw(c.foeField.off, 'off', 'f')}
      <div class="mat">${busy ? `<div class="matr"><span class="mturn${announcing ? ' wait' : ''}">Turno ${c.turn}</span><div class="mctr"><small>${c.phase === 'resolve' ? 'Attacchi in corso…' : 'Turno avversario…'}</small><span class="back">${'🂠'.repeat(c.queue.length)}</span></div><span></span></div><div class="combo">&nbsp;</div>` : `<div class="matr"><span class="mturn${announcing ? ' wait' : ''}">Turno ${c.turn}</span><div class="mctr">${c.draw.length === 0 && c.discard.length ? `<button class="mercy ${c.energy < CONFIG.discardDrawCost || c.hand.length >= maxHandOf(r) ? '' : 'blink'}" data-a="ddraw" title="Rimescola gli scarti nel mazzo e pesca 1 carta" ${c.energy < CONFIG.discardDrawCost || c.hand.length >= maxHandOf(r) ? 'disabled' : ''}>♻ ${CONFIG.discardDrawCost}⚡</button>` : ''}<button class="mercy" data-a="mercy" ${c.mercy ? 'disabled' : ''}>🙏 Pietà${c.mercy ? ' (usata)' : ''}</button><button class="pri end" data-a="end">${settings.timer ? '<i class="tfill" style="width:${Math.max(0, Math.min(1, tLeft / (TLIM[settings.tmode] * 1000))) * 100}%"></i>' : ''}<span>Fine turno ⚔</span>${settings.timer ? '<b class="tsec"></b>' : ''}</button></div><div class="pips" data-e="${c.energy}" data-m="${me}" title="Clicca per cambiare visualizzazione">${energyView(c.energy, me)}</div></div><div class="combo">${c.combo ? '🔥 ' + c.combo : '&nbsp;'}</div>`}</div>
      ${rw(c.field.off, 'off', 'm')}${rw(c.field.def, 'def', 'm', ev?.by === 'foe' && ev.absorbed > 0)}</div>
      ${side(false, e.hp, e.maxHp, sh(c.foeField.def), pop.e, foeArt(e.art, e.tier, e.id), `${(wins(r, r.region ?? '') % CONFIG.matchesPerIsland) + 1}/${CONFIG.matchesPerIsland}`, e.name, bar0.foe, eqf)}
    </div></div>
    <div class="handrow" data-zone="hand"><div class="hand">${c.hand.map((u, i) => card(u, { cls: busy ? 'off' : (() => { const ci = cardInfo(r, u); return ci.playable && reqOk(MOVES[moveOf(u)]) ? (ci.boosted ? 'rdy bst' : 'rdy') : 'off lck'; })(), cost: effCost(c, u), badge: busy ? '' : badge(c, u), attr: `data-drag="${u}" style="--i:${i};--n:${n}"` })).join('')}</div><div class="pile disc ${!busy && actionOn(r, 'retrieve') ? 'buy' : ''}" data-a="pile" data-id="discard" title="${!busy && actionOn(r, 'retrieve') ? `Carte già giocate · puoi recuperarne una (${CONFIG.actions.retrieve.cost}⚡)` : 'Carte già giocate'}"><b>${c.discard.length}</b><small>Scarti</small></div><div class="pile draw ${c.draw.length ? '' : 'empty'}" data-a="pile" data-id="draw" title="Carte rimaste nel mazzo"><b>${c.draw.length}</b><small>Mazzo</small></div>${c.phase === 'player' && (c.mods?.combos ?? 0) > 0 ? `<div class="cbd" title="Hai fatto una combo: peschi +${CONFIG.comboDraw} carta al prossimo turno">🂠 +${CONFIG.comboDraw} al prossimo turno</div>` : ''}</div>`;
    if (fromView !== view) { const bd = app.querySelector('.board') as HTMLElement | null; if (bd) { void bd.offsetHeight; requestAnimationFrame(() => requestAnimationFrame(() => { bd.classList.remove('v-' + fromView); bd.classList.add('v-' + view); })); } }
    if (fsel !== null) { if (c.phase !== 'player' || finalView) fsel = null; else fieldBar(r, c); }
    if (announceTurn) { const n = announceTurn; announceTurn = 0; turnBanner(n); }
    const pr = (app.querySelector('.pile.draw') as HTMLElement).getBoundingClientRect(); let dealt = 0; // animazione di pesca: le carte nuove arrivano dal mazzo
    app.querySelectorAll<HTMLElement>('.hand .card').forEach(el => { if (prevHand.includes(el.dataset.drag!)) return; const q = el.getBoundingClientRect(); el.style.setProperty('--dx', pr.left + pr.width / 2 - q.left - q.width / 2 + 'px'); el.style.setProperty('--dy', pr.top + pr.height / 2 - q.top - q.height / 2 + 'px'); el.style.animationDelay = dealt * 110 + 'ms'; setTimeout(() => sfx('deal'), dealt * 110); dealt++; el.classList.add('dealt'); });
    prevHand = [...c.hand];
    if (prevDraw > 0 && c.draw.length === 0) deckEmptyAlert(); prevDraw = c.draw.length; // il mazzo è appena finito: avviso
    if (directHit) { directHit = false; const tg = app.querySelector('.side.foe .face') as HTMLElement | null; if (tg) { const q = tg.getBoundingClientRect(); burst('hit', q.left + q.width / 2, q.top + q.height / 2); } document.body.classList.add('shake'); setTimeout(() => document.body.classList.remove('shake'), 380); }
    const nws = Array.from(app.querySelectorAll<HTMLElement>('.rowf .card.new')), nw = nws[nws.length - 1] ?? null; for (const x of nws.slice(0, -1)) { const q = x.getBoundingClientRect(); burst((x.parentElement as HTMLElement).classList.contains('off') ? 'hit' : 'guard', q.left + q.width / 2, q.top + q.height / 2); } // più carte schierate insieme (Assalto autonomo)
 // carta appena schierata: impatto (offesa) o fortificazione (difesa)
    if (nw) { const q = nw.getBoundingClientRect(), off = (nw.parentElement as HTMLElement).classList.contains('off'); burst(off ? 'hit' : 'guard', q.left + q.width / 2, q.top + q.height / 2); sfx(off ? 'place' : 'fort');
      if (c.combo && c.combo !== lastCombo) { burst(c.tier === 2 ? 'fw' : 'combo', q.left + q.width / 2, q.top + q.height / 2); banner(c.combo, c.tier === 2); sfx('combo'); } }
    lastCombo = c.combo;
    if (c.syn && c.syn.n !== lastSynN) { banner(c.syn.text, false, '✨ SINERGIA'); sfx('combo'); } lastSynN = c.syn?.n ?? 0;
    if (ev && ev !== lastEv) { // attivazione a fine turno: impatto sul bersaglio, fortificazione sulla riga difensiva che assorbe
      app.querySelectorAll<HTMLElement>('.evn[data-n]').forEach(countUp); if (ev.dmg > 0) { document.body.classList.add('shake'); setTimeout(() => document.body.classList.remove('shake'), 380); }
      const tgt = app.querySelector(ev.by === 'me' ? '.side.foe .face' : '.side.me .face') as HTMLElement, rows = app.querySelectorAll<HTMLElement>('.rowf');
      if (ev.dmg > 0 || ev.absorbed === 0) { const q = tgt.getBoundingClientRect(); burst('hit', q.left + q.width / 2, q.top + q.height / 2); }
      if (ev.absorbed > 0) { const q = rows[ev.by === 'me' ? 0 : 3].getBoundingClientRect(); burst('guard', q.left + q.width / 2, q.top + q.height / 2); } }
    lastEv = ev;
    requestAnimationFrame(() => requestAnimationFrame(() => app.querySelectorAll<HTMLElement>('.vbar i').forEach(i => { i.style.height = i.dataset.to + '%'; })));
    const fd = app.querySelector('.field') as HTMLElement, mt = app.querySelector('.mat') as HTMLElement; fd.scrollTop = mt.offsetTop - fd.clientHeight / 2; // centra il campo sulla zona di scontro
    c.fresh = 0; c.freshAll = undefined; pop = { e: 0, p: 0 }; return;
  }
  if (r.phase === 'store' && r.needsMap) { drawMap(r); return; }
  const own = ownedCards(r); let body = '';
  const eqCard = (id: string, i: number) => { const e = EQUIPMENT[id], bn = [e.bonus.maxHp && `❤ +${e.bonus.maxHp} PV max`, e.bonus.dmg && `⚔️ +${e.bonus.dmg} danni`].filter(Boolean) as string[]; return `<div class="card eqc" data-eq="${id}" ${i >= 0 ? `data-drag="offer:eq:${i}"` : `data-drag="eqs:${id}"`}><div class="nm">${e.name}</div><div class="art">${ICON[id]}</div><div class="efs">${[...bn, ...(e.passives.length ? ['🔔 Passiva'] : []), ...e.moves.map(m => '🎴 ' + MOVES[m].name)].map(l => `<div class="ef">${l}</div>`).join('')}</div><div class="src">${i >= 0 ? 'Potenziamento · 1 slot' : '✔ Installato'}</div></div>`; };
  const slot = (x: string | null, f: (id: string, i: number) => string, i: number) => x ? f(x, i) : '<div class="soldx">Esaurita</div>';
  const go = `<button class="pri go" data-a="go" style="width:100%">⚔ Affronta arena ${r.arena}</button>`;
  const offer = (h: string, p: number, a = '', j = 0) => `<div class="offer">${h}<div class="ptag"${a ? ` data-a="${a}" data-id="${j}" role="button" title="Acquista"` : ''}>💰 ${p}</div></div>`;
  const rg = REGIONS[r.region ?? 'boxing'] ?? REGION_LIST[0], w = wins(r, rg.id), idx = w % CONFIG.matchesPerIsland, nme = rg.enemies[idx], pre = enemyFor(r.arena, rg.id, idx), boss = idx === CONFIG.matchesPerIsland - 1;
  const emv = (nme.moves?.length ? [...new Set(nme.moves)] : rg.enemyMoves).map(id => ENEMY_MOVES.find(x => x.id === id)?.name).filter(Boolean).join(', ');
  const tale = (nme.story ?? `${esc(nme.name)} ti aspetta a ${rg.name}.`).replace(/\{nome\}/g, heroName()), chap = islandIndex(rg.id) * CONFIG.matchesPerIsland + idx + 1;
  // Personaggio a livelli: sagoma + un livello per ogni equipaggiamento installato (stessa tela, sovrapposti nell'ordine di data/game.json)
  if (layersSeen.run !== r) layersSeen = { run: r, ids: new Set([...r.equipped, ...Array.from({ length: r.scars ?? 0 }, (_, i) => 'scar-' + (i + 1))]) };
  const eqOrder = Object.keys(EQUIPMENT).filter(id => r.equipped.includes(id)).sort((a, b) => layerZ(a) - layerZ(b)), withArt = eqOrder.filter(id => layerImg(id)), noArt = eqOrder.filter(id => !layerImg(id)), aid = (r.hero?.avatar ?? 'a0').startsWith('data:') ? 'default' : r.hero?.avatar ?? 'a0';
  const figHtml = `<div class="hfig${startHp(r) / maxHp(r) < CONFIG.woundedBelow ? ' crit' : ''}" title="${heroName()}${r.scars ? ` · cicatrici: ${r.scars}` : ''}"><div class="lyr body">${bodyImg(aid)}</div>${Array.from({ length: r.scars ?? 0 }, (_, i) => `<div class="lyr scar ${layersSeen.ids.has('scar-' + (i + 1)) ? '' : 'new'}" data-layer="scar-${i + 1}">${scarImg(i + 1)}</div>`).join('')}${withArt.map(id => `<div class="lyr ${layersSeen.ids.has(id) ? '' : 'new'}" data-layer="${id}">${layerImg(id)}</div>`).join('')}${noArt.length ? `<div class="hmiss">${noArt.map(id => `<span title="${EQUIPMENT[id].name}">${ICON[id]}</span>`).join('')}</div>` : ''}<div class="hfoot"><div class="hname">${heroName()}</div>${virtBars(r)}</div></div>`;
  r.equipped.forEach(id => layersSeen.ids.add(id)); for (let i = 1; i <= (r.scars ?? 0); i++) layersSeen.ids.add('scar-' + i);
  // Scelta di capitolo: finché non è fatta (e l'impostazione è attiva) si resta nella Storia, senza Store, Mazzo, Avanti o Mappa
  const pc = settings.story || tutActive() ? pendingChoice(r) : null; if (pc) tab = 'sto';
  const nm = (t: string) => t.replace(/\{nome\}/g, heroName()), dn = r.chapters?.[chapterKey(r)], dev = dn && CHOICES.find(e => e.id === dn.ev), dopt = dev?.options.find(o => o.id === dn!.opt);
  const chHtml = pc ? `<div class="chbox"><div class="chap">✦ Una scelta ti attende</div><h3>${pc.ev.title}</h3>${evParas(r, pc.ev).map(x => `<p class="tale">${nm(x)}</p>`).join('')}<div class="chlist">${pc.options.map(o => condOk(r, o.req) ? `<button class="chopt${o.req ? ' gated' : ''}" data-a="choose" data-id="${o.id}"><b>${o.req ? '✦ ' : ''}${o.label}</b><span class="chchips">${fxChips(r, scaledFx(r, o.fx))}</span></button>` : `<button class="chopt locked" disabled aria-disabled="true"><b>🔒 ${o.label}</b><span class="chlock">${o.lock ?? 'Questa strada ti è preclusa.'}</span></button>`).join('')}</div><small>Le tue scelte lasciano un segno su ciò che sei diventato.</small></div>`
    : dev && dopt ? `<div class="chbox done"><div class="chap">✦ La tua scelta · ${dev.title}</div><p class="chres"><b>${dopt.label}</b> ➜ ${nm(dopt.text)}</p><span class="chchips">${fxChips(r, dn!.fx ?? scaledFx(r, dopt.fx), dn!.gold)}</span><span class="chchips">${statChips(dn!.v, dn!.rk)}</span></div>` : '';
  const storyHtml = `<div class="storywrap">${figHtml}<div class="story"><div class="sbook"><div class="chap">Capitolo ${chap} · ${rg.name} · ${STYLES.find(x => x.id === (r.style ?? 'boxing'))?.name}</div><h3>${boss ? '⚔ ' : ''}${esc(nme.name)}</h3><p class="tale">${tale}</p></div>${chHtml}
    <div class="sbox foe${boss ? ' boss' : ''}"><div class="sface">${foeArt(rg.id, rg.level, nme.id)}</div><div><b>${boss ? 'BOSS · ' : ''}${esc(nme.name)}</b><br><small>${rg.level} · partita ${idx + 1}/${CONFIG.matchesPerIsland} · ❤ ${pre.maxHp}</small><br><small>Mosse: ${emv}</small></div></div></div></div>`;
  const healRow = r.wounded ? `<div class="energyrow"><b>🩹 Ferite gravi: parti all'${Math.round(CONFIG.woundedStart * 100)}% dei PV</b><button class="ebtn" data-a="heal">Cura <span class="price">💰${CONFIG.healCost}</span></button></div>` : '';
  const rerollBtn = `<div class="srow"><button class="ebtn rrbtn" data-a="reroll">Ricarica Store <span class="price">💰${CONFIG.rerollCost}</span></button>${healRow}</div>`;
  const back = (k: 'eq' | 'mv', p: number) => `<div class="offer"><div class="card back" data-drag="offer:${k}:2"><div class="bk">?<span class="pd"></span></div></div><div class="ptag mys" data-a="${k === 'eq' ? 'offerEq' : 'offerMv'}" data-id="2" role="button" title="Acquista">🎁 ${p}</div></div>`;
  const en = maxEnergy(r), energy = `<div class="energyrow"><b>⚡ ENERGIA ${en}/${CONFIG.maxEnergy}</b><div class="eticks">${Array.from({ length: CONFIG.maxEnergy }, (_, i) => `<div class="tick ${i < en ? 'fill' : ''}"></div>`).join('')}</div>${en >= CONFIG.maxEnergy ? '<small>✔ MAX</small>' : `<button class="ebtn" data-a="buyEn">+1 <span class="price">💰${energyPrice(r)}</span></button>`}</div>`;
  const store = `<div class="store"><div class="sl">${rerollBtn}<div class="og6">
    <div class="og"><small class="lbl">⚙ POTENZIAMENTI</small><div class="offers">${r.offers.eq.map((x, i) => i === 2 && x ? back('eq', r.offers.eqPrice) : slot(x, (id, j) => offer(eqCard(id, j), EQUIPMENT[id].price, 'offerEq', j), i)).join('')}</div></div>
    <div class="og"><small class="lbl">✦ MOSSE</small><div class="offers">${r.offers.mv.map((x, i) => i === 2 && x ? back('mv', r.offers.mvPrice) : slot(x, (id, j) => offer(card('buy:' + id, { attr: `data-drag="offer:mv:${j}"` }), MOVES[id].price, 'offerMv', j), i)).join('')}</div></div></div>
    <div class="eqline"><div class="eqleft"><div class="zone dz" data-zone="eqbar"><div class="eqwrap"><b>Equipaggiamento ${r.equipped.length}/${r.slots}</b><small> · ⬆ trascina qui un potenziamento</small><div class="eqrow">${r.equipped.map(id => eqCard(id, -1)).join('')}${Array.from({ length: Math.max(0, r.slots - r.equipped.length) }, () => '<div class="ph">slot libero</div>').join('')}</div></div></div>
    <div class="zone dz sellz" data-zone="sell"><div><b>💰 Vendita</b> <small>Trascina qui un equipaggiamento (50%)</small></div></div></div>
    <div class="zone dz deckz" data-zone="deck"><div class="card back"><div class="bk">${r.deck.length}<span class="pd"></span></div></div><b>Mazzo ${r.deck.length}/${maxDeckOf(r)}</b><small>⬆ trascina qui una mossa</small></div></div>${energy}</div></div>`;
  if (tab === 'me') {
    const srcRank = (mv: string) => { const sc = MOVES[mv]?.source ?? 'base'; if (sc === 'base') return -1; const i = r.equipped.indexOf(sc); return i >= 0 ? i : 1000 + Math.max(0, Object.keys(EQUIPMENT).indexOf(sc)); }; // carte base per prime, poi un gruppo per ogni equipaggiamento (nell'ordine in cui è installato)
    const inn = own.filter(c => r.deck.includes(c.uid)).sort((a, b) => srcRank(a.move) - srcRank(b.move) || MOVES[a.move].cost - MOVES[b.move].cost || MOVES[a.move].name.localeCompare(MOVES[b.move].name)), out = own.filter(c => !r.deck.includes(c.uid));
    const cs = (l: typeof own) => l.map(c => card(c.uid, { attr: `data-drag="${c.uid}"`, sell: cardValue(r, c.uid) })).join('');
    body = `<div class="zone sellz" data-zone="sell"><b>🗑 Vendita</b> · trascina qui una carta per venderla (nel mazzo ne restano almeno ${CONFIG.minDeck})</div>
    <h3>Mazzo attivo ${inn.length}/${maxDeckOf(r)}</h3><small class="deskhint">Trascina (o tocca) le carte tra le due aree.</small><small class="phonehint">Tocca una carta per spostarla; tienila premuta per venderla o toglierla dal mazzo.</small><div class="zone" data-zone="in"><div class="cards">${cs(inn)}</div></div>
    <h3>Fuori dal mazzo (${out.length})</h3><div class="zone" data-zone="out"><div class="cards">${cs(out)}</div></div>`;
  }
  flushMsg(r);
  const prevScr = lastScr, ent = enter('t:' + tab), TABS = ['sto', 'st', 'sk', 'me'], paneCls = ent + (ent && prevScr.startsWith('t:') ? (TABS.indexOf(tab) > TABS.indexOf(prevScr.slice(2)) ? ' slr' : ' sll') : ''); // passando da una scheda all'altra la scheda scorre di lato
  app.innerHTML = `${head(r)}<div class="tabs">${(['sto', 'st', 'sk', 'me'] as const).map((k, i) => `<button class="${tab === k ? 'on' : ''}" data-a="tab" data-id="${k}" ${pc && k !== 'sto' ? 'aria-disabled="true" data-locked="1"' : ''}>${['📖 Storia', '🛒 Store', '🔓 Abilità', '🎴 Mazzo'][i]}</button>`).join('')}</div><div class="pane${paneCls}">${r.god && (tab === 'st' || tab === 'me') ? '<button class="godbtn" data-a="godshop">🎁 God mode · Aggiungi carta</button>' : ''}${tab === 'st' ? store : tab === 'sto' ? storyHtml : tab === 'sk' ? skillTree(r) : body}</div><div class="actbar">${tab === 'me' ? go : `<button class="pri go" data-a="next" ${pc ? 'aria-disabled="true" data-locked="1"' : ''}>Avanti ➜</button>`}<button data-a="openmap" ${pc ? 'aria-disabled="true" data-locked="1"' : ''}>🗺 Mappa</button></div>`;
  if (tab === 'st') { const en2 = maxEnergy(r); if (prevEn >= 0 && en2 > prevEn) { const tk = app.querySelectorAll<HTMLElement>('.tick')[en2 - 1]; if (tk) { tk.classList.add('gain'); const q = tk.getBoundingClientRect(); burst('combo', q.left + q.width / 2, q.top + q.height / 2); sfx('energy'); } } prevEn = en2; }
}
// ---- Slot machine per le carte misteriose: scorrono carte a caso, FERMA rallenta e atterra sulla carta sbloccata ----
const eqFace = (id: string) => { const e = EQUIPMENT[id], bn = [e.bonus.maxHp && `❤ +${e.bonus.maxHp} PV max`, e.bonus.dmg && `⚔️ +${e.bonus.dmg} danni`].filter(Boolean) as string[]; return `<div class="card eqc"><div class="nm">${e.name}</div><div class="art">${ICON[e.id]}</div><div class="efs">${[...bn, ...(e.passives.length ? ['🔔 Passiva'] : []), ...e.moves.map(m => '🎴 ' + MOVES[m].name)].map(l => `<div class="ef">${l}</div>`).join('')}</div><div class="src">Potenziamento</div></div>`; };
type L = (n: string, i: string) => string;
/** Racconto di come si ottiene una carta: dipende dalla natura dell'oggetto (un oggetto si trova o si costruisce, uno stile si impara, un potenziamento del corpo si risveglia...). */
const LORE_EQ: Record<string, L[]> = {
  gear: [(n, i) => `Tra i resti di un vecchio scontro a ${i} trovi ${n}.`, (n, i) => `Un mercante misterioso di ${i} ti cede ${n} senza dire una parola.`, (n, i) => `Con rottami raccolti a ${i} e l'aiuto di un fabbro riesci a costruirti ${n}.`, (n, i) => `Un veterano di ${i} ti consegna ${n}: «Ti servirà più di quanto pensi».`],
  implant: [(n, i) => `Un tecnico clandestino di ${i} ti installa ${n} dopo una notte di operazione.`, (n, i) => `Assembli ${n} da solo, pezzo per pezzo, con componenti recuperati a ${i}.`, (n, i) => `Un vecchio ingegnere di ${i} ti regala il prototipo di ${n}: «Provalo, se hai coraggio».`],
  body: [(n, i) => `Dopo giorni di allenamento estremo a ${i}, il tuo corpo si adatta: ${n} si risveglia in te.`, (n, i) => `Un anziano di ${i} ti insegna a respirare in un modo nuovo, e ${n} prende forma.`, (n, i) => `Una ferita quasi mortale a ${i} sveglia qualcosa dentro di te: ${n}.`],
  style: [(n, i) => `Un maestro di ${i} ti insegna ${n}, ripetendo i movimenti finché non diventano tuoi.`, (n, i) => `Dopo mille ore di sparring a ${i}, ${n} diventa il tuo stile.`, (n, i) => `Osservando un vecchio campione di ${i} capisci come funziona ${n}, e lo fai tuo.`],
  arcane: [(n, i) => `Tra le rovine di ${i} trovi ${n}, che pulsa di un potere antico.`, (n, i) => `Una figura incappucciata di ${i} ti offre ${n}: il prezzo, dice, lo scoprirai dopo.`, (n, i) => `Un luogo sacro di ${i} ti concede ${n}, come premio per aver resistito.`],
};
const LORE_MV: L[] = [(n, i) => `Osservando i combattenti di ${i} impari una nuova tecnica: «${n}».`, (n, i) => `Un maestro errante di ${i} ti mostra il segreto di «${n}», e tu lo fai tuo.`, (n, i) => `Dopo un duello a ${i}, il tuo corpo ricorda da solo «${n}».`, (n, i) => `Notti intere di pratica a ${i}: finalmente «${n}» ti riesce alla perfezione.`];
const STYLE_LORE: Record<string, string> = {
  boxing: 'Nel retro di una vecchia palestra, il suono dei sacchi ti ha insegnato il ritmo: guardia alta, pugni corti e tanta pazienza.',
  taekwondo: 'Anni in una scuola di quartiere ti hanno reso leggero: i tuoi calci arrivano prima che l\'avversario finisca di respirare.',
  jujitsu: 'Un vecchio maestro ti ha insegnato che la forza altrui si può usare: prese, proiezioni e leve sono il tuo linguaggio.',
};
function loreOf(kind: 'eq' | 'mv' | 'mercy', id: string) {
  if (kind === 'mercy') return id === 'ok' ? '«Vattene, finché puoi.» Il tuo avversario abbassa la guardia e ti lascia andare, ma prima ti alleggerisce la borsa: i tuoi soldi si dimezzano. Tornerai alla storia per riprovare il duello.' : '«Non ci sono scorciatoie.» Il tuo avversario scuote la testa e il duello continua: la tua supplica ti è costata il turno.';
  const rg = REGIONS[run?.region ?? 'boxing'] ?? REGION_LIST[0], name = kind === 'eq' ? EQUIPMENT[id].name : MOVES[id].name, k = kind === 'eq' ? LORE_EQ[EQUIPMENT[id].kind] ?? LORE_EQ.gear : LORE_MV;
  return k[(id.length + name.length) % k.length](name, rg.name);
}
/** Slot machine. Con `intro` (pietà) la slot parte ferma: "Gira" esegue l'azione e restituisce l'esito, "Annulla" chiude il riquadro senza conseguenze. */
function slotMachine(kind: 'eq' | 'mv' | 'mercy', id: string, intro?: () => string | null) {
  const arenaIds = new Set(run ? arenaEquipment(run).map(e => e.id) : Object.keys(EQUIPMENT)), pool = kind === 'eq' ? (run ? arenaEquipment(run).map(e => e.id) : Object.keys(EQUIPMENT)) : kind === 'mv' ? Object.values(MOVES).filter(m => m.price > 0 && arenaIds.has(m.source)).map(m => m.id) : ['ok', 'no'], face = (x: string) => kind === 'eq' ? eqFace(x) : kind === 'mv' ? card('buy:' + x) : `<div class="card mercy ${x}"><div class="nm">${x === 'ok' ? 'Risparmiato' : 'Nessuna pietà'}</div><div class="art">${x === 'ok' ? '🕊️' : '💀'}</div></div>`;
  if (kind !== 'mercy' && !pool.includes(id)) pool.push(id); const N = 10, fin = 6, L = pool.length, st = [7, 5, 3, 1].find(q => { let a = q, b = L; while (b) [a, b] = [b, a % b]; return a === 1; })!, base = Array.from({ length: N }, (_, i) => i === fin ? id : pool[(i * st + 3) % L]);
  const ov = document.createElement('div'); ov.className = 'slotov';
  ov.innerHTML = `<div class="slotbox"><h2>${kind === 'mercy' ? (intro ? '🙏 Chiedere pietà?' : '🙏 Il destino decide…') : '🎰 Carta misteriosa'}</h2><div class="slotrow"><div class="reelwin"><div class="reel">${[0, 1, 2].map(() => base.map(x => `<div class="ritem">${intro ? '<div class="card back"><div class="bk">?</div></div>' : face(x)}</div>`).join('')).join('')}</div><div class="reelframe"></div></div><div class="slotlore"><h3>${kind === 'mercy' ? '📜 L\'esito' : '📜 Come l\'hai ottenuta'}</h3><p></p></div></div>${intro ? `<small class="mhint">Se vieni risparmiato perdi metà delle monete e rifai il duello; altrimenti perdi il turno. Si può chiedere una sola volta per duello.</small>` : ''}<div class="slbtns"><button class="pri" id="slb">${intro ? '🎰 Gira' : '⏹ FERMA'}</button>${intro ? '<button id="slc">✖ Annulla</button>' : ''}</div></div>`; document.body.appendChild(ov);
  const reel = ov.querySelector('.reel') as HTMLElement, win = ov.querySelector('.reelwin') as HTMLElement, btn = ov.querySelector('#slb') as HTMLButtonElement, title = ov.querySelector('h2') as HTMLElement;
  let y = 0, stopping = false, from = 0, to = 0, t0 = 0, last = performance.now(), lastIdx = -1;
  const finish = () => { const lore = ov.querySelector('.slotlore') as HTMLElement; (lore.querySelector('p') as HTMLElement).textContent = loreOf(kind, id); lore.classList.add('show'); title.textContent = kind === 'mercy' ? (id === 'ok' ? '🕊️ Sei stato risparmiato!' : '💀 Nessuna pietà!') : `✨ ${kind === 'eq' ? EQUIPMENT[id].name : MOVES[id].name} sbloccata!`; sfx(id === 'no' ? 'lose' : 'win'); const q = win.getBoundingClientRect(); burst('combo', q.left + q.width / 2, q.top + q.height / 2); btn.textContent = 'Continua'; btn.disabled = false; btn.onclick = () => { ov.remove(); afterReveal(kind, id); }; };
  const frame = (now: number) => {
    const H = win.clientHeight, T = N * H; if (!ov.isConnected) return;
    if (!stopping) y += 1600 * (now - last) / 1000; else { const p = Math.min(1, (now - t0) / 2600); y = from + (to - from) * (1 - (1 - p) ** 3); if (p >= 1) { reel.style.transform = `translateY(${-(to % T)}px)`; finish(); return; } }
    last = now; reel.style.transform = `translateY(${-(y % T)}px)`; const idx = Math.floor(y / H); if (idx !== lastIdx) { lastIdx = idx; sfx('click'); } requestAnimationFrame(frame);
  };
  const stop = () => { const H = win.clientHeight, T = N * H; stopping = true; from = y; to = y + ((fin * H - (y % T) + T) % T) + 2 * T; t0 = performance.now(); btn.disabled = true; };
  if (!intro) { btn.onclick = stop; requestAnimationFrame(frame); return; }
  mercyIdle = true; (ov.querySelector('#slc') as HTMLElement).onclick = () => { mercyIdle = false; ov.remove(); timerSync(); }; // annulla: si torna alla partita (il tempo non si è mai fermato)
  btn.onclick = () => { // gira: solo ora si decide l'esito (e si consuma la richiesta di pietà)
    mercyIdle = false; const res = intro(); if (res === null) { ov.remove(); return; } id = res;
    reel.querySelectorAll('.ritem').forEach((it, k) => { it.innerHTML = face(k % N === fin ? id : base[k % N]); }); // da carte coperte a facce vere, con l'esito già al posto giusto
    title.textContent = '🙏 Il destino decide…'; ov.querySelector('.mhint')?.remove(); ov.querySelector('#slc')?.remove(); btn.textContent = '⏹ FERMA'; btn.onclick = stop; last = performance.now(); requestAnimationFrame(frame);
  };
}
function afterReveal(kind: 'eq' | 'mv' | 'mercy', id: string) {
  if (kind === 'mercy') { render(); return; } // chiusa la slot machine: se non c'è slot si sceglie, altrimenti la carta vola al suo posto
  if (run?.pending) { choiceModal(); return; }
  flyTo(kind === 'eq' ? eqFace(id) : card('buy:' + id), kind === 'eq' ? '[data-zone="eqbar"]' : '[data-zone="deck"]');
}
function flyTo(html: string, sel: string) {
  const tgt = document.querySelector(sel) as HTMLElement | null; if (!tgt) return;
  const el = document.createElement('div'); el.className = 'flyc'; el.innerHTML = html; document.body.appendChild(el);
  const q = tgt.getBoundingClientRect(), dx = q.left + q.width / 2 - innerWidth / 2, dy = q.top + q.height / 2 - innerHeight / 2;
  const a = el.animate([{ transform: 'translate(-50%,-50%) scale(1)', opacity: 1 }, { transform: `translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px)) scale(.25)`, opacity: .9 }], { duration: 800, easing: 'cubic-bezier(.6,0,.4,1)' });
  a.onfinish = () => { el.remove(); burst('guard', q.left + q.width / 2, q.top + q.height / 2); sfx('fort'); };
}
function choiceModal() { // nessuno slot libero: sostituire un equipaggiamento (venduto al 50%) oppure scartare la nuova carta (+50% del suo valore)
  const p = run?.pending; if (!p || document.querySelector('.slotov')) return;
  const ov = document.createElement('div'); ov.className = 'slotov choiceov';
  ov.innerHTML = `<div class="slotbox"><h2>Nessuno slot libero</h2><div class="chrow">${eqFace(p.id)}<div class="chopts"><small>Sostituisci un equipaggiamento (venduto al 50%) oppure scarta la nuova carta:</small>${run!.equipped.map(e => `<button data-rep="${e}">${ICON[e]} ${EQUIPMENT[e].name} <span class="price">+💰${Math.floor(run!.paid[e] * CONFIG.sellRatio)}</span></button>`).join('')}<button class="pri" data-dis="1">🗑 Scarta · +💰${Math.floor(EQUIPMENT[p.id].price * CONFIG.sellRatio)}</button></div></div></div>`; document.body.appendChild(ov);
  ov.onclick = ev => {
    const b = (ev.target as HTMLElement).closest('button') as HTMLElement | null; if (!b || !run) return; const g0 = run.gold, id = p.id;
    const err = b.dataset.rep ? resolvePending(run, 'replace', b.dataset.rep) : resolvePending(run, 'discard'); if (err) { note = err; render(); return; }
    ov.remove(); persist(run); if (run.gold !== g0 && !settings.god) coinFx(g0, run.gold); render(); if (b.dataset.rep) flyTo(eqFace(id), '[data-zone="eqbar"]');
  };
}
const GOD = 9999999;
const UIA = ['skpick', 'virt', 'closeVirt', 'epiClose', 'godshop', 'godclose', 'godcat', 'godadd', 'editor', 'scenarios', 'lang', 'closeChoice', 'story', 'pile', 'closePile', 'god', 'sail', 'timer', 'tmode', 'theme', 'skipvs', 'set', 'closeSet', 'speed', 'calm', 'music', 'sfx', 'menu', 'abandon', 'tuning'];
/** Animazione al centro dello schermo: l'oro scende (o sale) dal valore precedente a quello nuovo. */
function coinFx(a: number, b: number) {
  const d = document.createElement('div'), diff = b - a; d.className = 'coinfx'; d.innerHTML = `<div class="cf-n">💰 <span>${a}</span></div><div class="cf-d ${diff < 0 ? 'neg' : 'pos'}">${diff > 0 ? '+' : ''}${diff}</div>`; document.body.appendChild(d); sfx('coin');
  const sp = d.querySelector('span')!, t0 = performance.now(); const step = (t: number) => { const p = Math.min(1, (t - t0 - 250) / 700); sp.textContent = String(Math.round(a + diff * Math.max(0, p))); if (p < 1) requestAnimationFrame(step); }; requestAnimationFrame(step);
  setTimeout(() => d.remove(), 1700);
}
const AUD = [['music', 'mv', '🎵', '🔇', 'Musica'], ['sfx', 'sv', '🔊', '🔈', 'Effetti sonori']] as const;
const modal = () => `<div class="modal"><div class="mbox"><h2>⚙ Impostazioni</h2><b>🌐 Lingua</b><div class="seg" style="grid-template-columns:repeat(${LANGS.length},1fr)">${LANGS.map(l => `<button class="${l.code === LANG ? 'on' : ''}" data-a="lang" data-id="${l.code}" data-notr>${l.name}</button>`).join('')}</div><b>Velocità animazioni</b><div class="seg">${LABELS.map((l, i) => `<button class="${settings.speed === i ? 'on' : ''}" data-a="speed" data-id="${i}">${l}</button>`).join('')}</div><button class="${settings.calm ? 'on' : ''}" data-a="calm">${settings.calm ? '☑' : '☐'} Riduci animazioni</button>${AUD.map(([k, v, on, off, l]) => `<div class="arow ${settings[k] ? '' : 'off'}"><button class="tgl ${settings[k] ? 'on' : ''}" data-a="${k}" title="${l}">${settings[k] ? on : off}</button><label class="vol"><span>${l} <b class="vv">${Math.round(settings[v] * 100)}%</b></span><input type="range" min="0" max="100" value="${Math.round(settings[v] * 100)}" style="--v:${Math.round(settings[v] * 100)}%" data-vol="${v}"></label></div>`).join('')}<button class="${settings.god ? 'on' : ''}" data-a="god">🛠 God mode: ${settings.god ? 'ON' : 'OFF'}</button><button class="${tuningOn() ? 'on' : ''}" data-a="tuning">⚖️ Modalità bilanciamento: ${tuningOn() ? 'ON' : 'OFF'}</button><button class="${settings.story ? 'on' : ''}" data-a="story">${settings.story ? '☑' : '☐'} Scelte di capitolo (Storia)</button><button class="${settings.timer ? 'on' : ''}" data-a="timer">${settings.timer ? '⏱' : '⏸'} Timer di turno</button><div class="seg3">${['Veloce · 10s', 'Standard · 30s', 'Lento · 1 min'].map((l, i) => `<button class="${settings.tmode === i ? 'on' : ''}" data-a="tmode" data-id="${i}" ${settings.timer ? '' : 'disabled'}>${l}</button>`).join('')}</div>${started && run ? `<button data-a="menu">🏠 Torna al menu principale</button><button data-a="abandon">${sure ? '⚠ Tocca ancora per confermare' : '🗑 Abbandona la run'}</button>` : ''}<button class="pri" data-a="closeSet">Chiudi</button><small>La run viene salvata automaticamente: dal menu puoi riprenderla.</small></div></div>`;
/** Popup dell'esito di una scelta di capitolo: scelta fatta, cosa succede e ricompense/effetti ottenuti. */
function chapterPopup() {
  const c = choicePop!, r = run!, hasBoon = !!(c.fx.block || c.fx.energy || c.fx.draw || c.fx.foeHp || c.fx.hp);
  return `<div class="modal chpopm"><div class="mbox chpop"><div class="chap">✦ Scelta fatta</div><h2>${c.title}</h2><p class="chsel">${c.label}</p><p class="chtxt">${nmTxt(c.text)}</p><div class="chpopfx"><small>Ricompense ed effetti</small><span class="chchips">${fxChips(r, c.fx, c.gold)}</span>${hasBoon ? '<small>I bonus e i malus valgono per il prossimo duello.</small>' : ''}</div>${statChips(c.v, c.rk) ? `<div class="chpopfx vfx"><small>Il tuo cammino</small><span class="chchips">${statChips(c.v, c.rk)}</span></div>` : ''}<button class="pri" data-a="closeChoice">Continua</button></div></div>`;
}
const nmTxt = (t: string) => t.replace(/\{nome\}/g, heroName());
/** God mode: elenco di tutte le carte, con filtro per categoria e ricerca, per aggiungerne una al mazzo gratis. */
const godShop: { open: boolean; cat: '' | typeof CATS[number]; q: string; msg: string } = { open: false, cat: '', q: '', msg: '' };
function godList() {
  const q = godShop.q.trim().toLowerCase(), rows = Object.values(MOVES).filter(m => (!godShop.cat || m.cat === godShop.cat) && (!q || m.name.toLowerCase().includes(q) || m.id.toLowerCase().includes(q) || m.desc.toLowerCase().includes(q)));
  return rows.length ? rows.map(m => { const own = !!run?.bought.includes(m.id); return `<div class="grow"><span class="catb static ${m.cat}" title="${catLabel(m.cat)}">${CAT_INFO[m.cat].icon}</span><div class="gi"><b>${m.name}</b> <small>⚡${m.cost} · ${m.source === 'base' ? 'Base' : EQUIPMENT[m.source].name}</small><div class="gd">${effectLines(m.effect).map(l => `<span>${l}</span>`).join(' · ')}</div></div><button data-a="godadd" data-id="${m.id}" ${own ? 'disabled' : ''}>${own ? '✓ Posseduta' : '+ Aggiungi'}</button></div>`; }).join('') : '<small>Nessuna carta trovata.</small>';
}
const godModal = () => `<div class="modal"><div class="mbox godbox"><h2>God mode · Carte</h2><div class="godchips"><button data-a="godcat" data-id="" class="${godShop.cat ? '' : 'on'}">Tutte</button>${CATS.map(c => `<button data-a="godcat" data-id="${c}" class="${godShop.cat === c ? 'on' : ''}">${catLabel(c)}</button>`).join('')}</div><input id="godq" class="nmin" placeholder="Cerca per nome o effetto…" value="${godShop.q.replace(/"/g, '&quot;')}" autocomplete="off"><div id="godlist" class="godlist">${godList()}</div>${godShop.msg ? `<small class="godmsg">${godShop.msg}</small>` : ''}<button class="pri" data-a="godclose">Chiudi</button></div></div>`;
function pileModal() { // mazzo (ordine nascosto) o scarti (carte già giocate), raggruppati per carta
  const c = run!.combat!, d = pileView === 'draw', src = d ? c.draw : c.discard, g = new Map<string, { uid: string; n: number }>();
  src.forEach(u => { const k = moveOf(u), e = g.get(k); if (e) e.n++; else g.set(k, { uid: u, n: 1 }); });
  const list = [...g.values()].sort((x, y) => MOVES[moveOf(x.uid)].name.localeCompare(MOVES[moveOf(y.uid)].name)), canRet = !d && actionOn(run!, 'retrieve') && c.phase === 'player';
  return `<div class="modal pilem"><div class="mbox pilebox"><h2>${d ? '🂠 Carte rimaste nel mazzo' : '🗑 Carte già giocate'} <span>(${src.length})</span></h2><small>${d ? 'Ordine di pesca nascosto: sono elencate per nome.' : `Quando il mazzo finisce, ${CONFIG.discardDrawCost}⚡ le rimescolano nel mazzo e pescano 1 carta.`}</small>${canRet ? `<small class="rbhint">♻ Recupera una carta in mano: ${CONFIG.actions.retrieve.cost}⚡ ciascuna (hai ${c.energy}⚡).</small>` : ''}${list.length ? `<div class="cards pilecards">${list.map(x => { const k = card(x.uid, { badge: x.n > 1 ? '×' + x.n : '' }); if (!canRet) return k; const er = retrieveErr(run!, x.uid); return `<div class="rbuy">${k}<button class="pri" data-a="retrieve" data-id="${x.uid}" ${er ? 'disabled' : ''} title="${esc(er ?? 'Recupera in mano')}">♻ ${CONFIG.actions.retrieve.cost}⚡</button></div>`; }).join('')}</div>` : `<p class="pileempty">${d ? 'Il mazzo è vuoto.' : 'Nessuna carta negli scarti.'}</p>`}<button class="pri" data-a="closePile">Chiudi</button></div></div>`;
}
function ui(a: string, id: string) {
  if (a === 'scenarios') { openScenarios(); return; }
  if (a === 'lang') { setLang(id); return; } if (a === 'editor') { editorOpen = true; document.body.classList.add('editing'); openEditor(app, () => { editorOpen = false; document.body.classList.remove('editing'); render(); }); return; }
  if (a === 'closeChoice') choicePop = null; else if (a === 'pile') pileView = id as typeof pileView; else if (a === 'closePile') pileView = null;
  else if (a === 'godshop') { godShop.open = true; godShop.msg = ''; } else if (a === 'godclose') godShop.open = false; else if (a === 'godcat') godShop.cat = (id ?? '') as typeof godShop.cat; else if (a === 'godadd' && run) { const ge = godGiveCard(run, id!); godShop.msg = ge ?? `✓ ${MOVES[id!].name} aggiunta al mazzo`; if (!ge) persist(run); }
  else if (a === 'skpick') skSel = id; else if (a === 'virt') virtOpen = true; else if (a === 'closeVirt') virtOpen = false; else if (a === 'epiClose') { if (run) { finishRun(run); persist(run); } }
  else if (a === 'set') settingsOpen = true; else if (a === 'closeSet') { settingsOpen = false; sure = false; }
  else if (a === 'story') settings.story = !settings.story;
  else if (a === 'tuning') toggleTuning();
  else if (a === 'speed') settings.speed = +id; else if (a === 'theme') settings.theme = id; else if (a === 'timer') { settings.timer = !settings.timer; tTurn = -1; } else if (a === 'tmode') { settings.tmode = +id; tTurn = -1; } else if (a === 'skipvs') vs = null; else if (a === 'god') { settings.god = !settings.god; if (!settings.god && run) { run.god = false; run.gold = 100; } } else if (a === 'sail') { sail(); return; } else if (a === 'calm') settings.calm = !settings.calm; else if (a === 'music' || a === 'sfx') { settings[a] = !settings[a]; audioCfg(settings.music, settings.sfx, settings.mv, settings.sv); }
  else if (a === 'menu') { newBest = false; if (run?.phase === 'over') { run = null; clearRun(localStorage); } started = false; settingsOpen = false; sure = false; }
  else if (a === 'abandon') { if (!sure) sure = true; else { if (run && !tutActive()) { const sc = runScore(run); if (saveBest(sc, localStorage)) best = sc; } run = null; clearRun(localStorage); started = false; settingsOpen = false; sure = false; } }
  try { localStorage.setItem(SET_KEY, JSON.stringify(settings)); } catch { /* ignora */ }
  render();
}
function act(a: string, id = '') {
  if (sailing) return;
  if (UIA.includes(a)) { ui(a, id); return; }
  let err: Err = null; note = '';
  if (a === 'new') { newBest = false; creating = true; draft = { name: run?.hero?.name ?? '', av: run?.hero?.avatar ?? 'a0', style: run?.style ?? 'boxing' }; }
  else if (a === 'startrun') { run = newRun(); run.hero = { name: draft.name.trim() || tr('Protagonista'), avatar: draft.av }; setStyle(run, draft.style); started = true; tab = 'sto'; mapSel = null; creating = false; }
  else if (a === 'avatar') draft.av = id; else if (a === 'style') draft.style = id; else if (a === 'cancelnew') creating = false; else if (a === 'cont') started = true; else if (a === 'tutorial') startTutorial();
  else if (run) {
    const mys = a === 'offerEq' && +id === 2 ? run.offers.eq[2] : a === 'offerMv' && +id === 2 ? run.offers.mv[2] : null, g0 = run.gold, e0 = run.combat?.enemy.hp ?? 0, p0 = run.hp;
    if (settings.story && !tutActive() && pendingChoice(run) && (a === 'next' || a === 'openmap' || a === 'go' || (a === 'tab' && id !== 'sto'))) { err = 'Prima devi prendere una decisione: fai la tua scelta nella Storia.'; flashChoice = true; }
    else if (a === 'choose') { const p0 = pendingChoice(run), o0 = p0?.options.find(x => x.id === id); err = makeChoice(run, id); if (!err && p0 && o0) { const fx = run.chapters![p0.key].fx ?? o0.fx; choicePop = { title: p0.ev.title, label: o0.label, text: o0.text, fx, gold: run.chapters![p0.key].gold, v: run.chapters![p0.key].v, rk: run.chapters![p0.key].rk }; sfx('win'); } }
    else if (a === 'tab') tab = id as typeof tab; else if (a === 'next') tab = tab === 'sto' ? 'st' : tab === 'st' ? 'sk' : 'me'; else if (a === 'region') { if (unlocked(run).includes(id)) mapSel = id; else err = '🔒 Isola bloccata: vinci le 5 partite dell\'isola precedente.'; } else if (a === 'openmap') err = openMap(run);
    else if (a === 'mercy') { const c = run.combat; if (c?.mercy) err = 'Hai già chiesto pietà in questo duello.'; else if (c?.phase !== 'player') err = 'Non è il tuo turno.'; else slotMachine('mercy', '', () => { const res = askMercy(run!); if (res.err) { note = res.err; render(); return null; } persist(run!); return res.spared ? 'ok' : 'no'; }); } else if (a === 'sellcard') err = sellCard(run, id); else if (a === 'heal') err = healRun(run); else if (a === 'ddraw') { err = drawDiscard(run); if (!err) sfx('shuffle'); } else if (a === 'enter') { err = chooseRegion(run, mapSel ?? ''); if (!err) { tab = 'sto'; mapSel = null; } } else if (a === 'buyE') err = buyEquipment(run, id); else if (a === 'sellE') err = sellEquipment(run, id);
    else if (a === 'buyM') err = buyMove(run, id); else if (a === 'buyEn') err = buyEnergy(run); else if (a === 'reroll') err = rerollOffers(run); else if (a === 'offerEq') err = buyOfferEq(run, +id); else if (a === 'offerMv') err = buyOfferMv(run, +id); else if (a === 'hint') err = id; else if (a === 'sellM') err = sellMove(run, id); else if (a === 'deck') err = toggleDeck(run, id);
    else if (a === 'buyskill') { err = buySkill(run, id, settings.story); if (!err) sfx('coin'); }
    else if (a === 'recall') { const [rid, rat] = id.split(':'); err = recallCard(run, +rid, rat === undefined ? undefined : +rat); if (!err) { fsel = null; sfx('click'); } } else if (a === 'moveto') { const [i, b] = id.split(':'); err = moveCardTo(run, +i, +b); if (!err) sfx('deal'); } else if (a === 'mvL' || a === 'mvR') { err = moveCard(run, +id, a === 'mvL' ? -1 : 1); if (!err) sfx('deal'); } else if (a === 'retrieve') { err = retrieveCard(run, id); if (!err) { pileView = null; sfx('deal'); } } else if (a === 'introOk') err = dismissIntro(run);
    else if (a === 'go') { if (!tutActive()) snapshotRun(run); err = beginArena(run); } else if (a === 'play') err = playCard(run, id); else if (a === 'end') { fsel = null; err = endTurn(run); }
    if (!['tab', 'next', 'play', 'end'].includes(a)) run.msg = '';
    if (!err && (a === 'recall' || a === 'play') && run.combat && e0 - run.combat.enemy.hp > 0) { pop.e = e0 - run.combat.enemy.hp; directHit = true; sfx('hit'); } // danni diretti (es. Lama boomerang ripresa in mano): il nemico mostra il popup
    if (!err) { if (a === 'end') sfx('turn'); if (run.gold !== g0 && !settings.god) coinFx(g0, run.gold); if (mys) slotMachine(a === 'offerEq' ? 'eq' : 'mv', mys);
      if (a === 'go') { const en = run.combat!.enemy, o = { tier: en.tier, art: en.art, id: en.id, name: en.name, hp: en.maxHp, lv: run.arena }; vs = o; sfx('hit'); setTimeout(() => { if (vs === o) { vs = null; render(); } }, 2600); } }
  }
  note = err ?? ''; if (run) persist(run); if (tutActive()) tutPatchCombat(); render();
  if (a === 'reroll' && !err) { sfx('shuffle'); app.querySelectorAll('.store .offers').forEach(row => Array.from(row.children).forEach((el, i) => { (el as HTMLElement).style.setProperty('--i', String(i)); el.classList.add('rr'); })); } // le offerte rinnovate entrano a ventaglio
  if (a === 'play' && err === 'Energia insufficiente.') { sfx('warn'); const pe = app.querySelector('.pips') as HTMLElement | null; if (pe) { pe.classList.add('lowen'); setTimeout(() => pe.classList.remove('lowen'), 1000); } } // energia insufficiente: lampeggia l'energia residua
  if (flashChoice) { flashChoice = false; sfx('warn'); const bx = app.querySelector('.chbox') as HTMLElement | null; bx?.classList.add('flash'); bx?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
}
/** Clic su una propria carta schierata: la seleziona e mostra le azioni sbloccate (↩ riprendi in mano, ◀ ▶ riordina). */
let noClick = 0; // un trascinamento di una carta del campo non deve contare anche come clic (selezione)
function fieldPick(t: HTMLElement): boolean {
  if (Date.now() - noClick < 400 && t.closest('.rowf.own-m [data-pc]')) return true;
  const el = t.closest('.rowf.own-m [data-pc]') as HTMLElement | null, c = run?.combat; if (!el || !run || !c || c.phase !== 'player' || finalView || sailing) return false;
  const id = +el.dataset.pc!, p = [...c.field.off, ...c.field.def].find(x => x.id === id); if (!p) return false;
  if (!((actionOn(run, 'recall') && !!p.uid && !p.cl) || (actionOn(run, 'reorder') && !!p.cx && p.t === c.turn))) return false;
  fsel = fsel === id ? null : id; sfx('click'); render(); return true;
}
/** Barra delle azioni sopra la carta selezionata (posizionata dopo il disegno, così non viene tagliata dalla riga). */
function fieldBar(r: Run, c: Combat) {
  const el = app.querySelector(`.rowf.own-m [data-pc="${fsel}"]`) as HTMLElement | null, f = [...c.field.off, ...c.field.def].find(p => p.id === fsel); if (!el || !f) { fsel = null; return; }
  const btns: string[] = [], add = (a: string, glyph: string, err: Err, title: string) => btns.push(`<button class="pab" data-a="${a}" data-id="${f.id}" title="${esc(err ?? title)}" ${err ? 'disabled' : ''}>${glyph}</button>`);
  if (actionOn(r, 'recall') && f.uid && !f.cl) add('recall', '↩', recallErr(r, f.id!), 'Rimetti in mano');
  if (actionOn(r, 'reorder') && f.cx && f.t === c.turn) { add('mvL', '◀', moveErr(r, f.id!, -1), 'Sposta a sinistra'); add('mvR', '▶', moveErr(r, f.id!, 1), 'Sposta a destra'); }
  if (!btns.length) { fsel = null; return; }
  const q = el.getBoundingClientRect(), up = q.top > 56, bar = document.createElement('div'); bar.className = 'pact'; bar.dataset.up = up ? '1' : ''; bar.innerHTML = btns.join('');
  bar.style.left = q.left + q.width / 2 + 'px'; bar.style.top = (up ? q.top - 6 : q.bottom + 6) + 'px'; app.appendChild(bar);
}
/** Scheda Abilità: skill tree a nodi collegati (config.skills: colonna/riga e abilità che sbloccano ogni nodo, ne basta una). Si compra con le monete e, con le scelte di Storia attive, servono minimi di Onore/Fama/Ambizione. */
let skSel: string | null = null;
function skillTree(r: Run) {
  const defs = skillDefs(), branches = (CONFIG as unknown as { skillBranches?: { id: string; icon: string; name: string }[] }).skillBranches ?? [], story = settings.story;
  if (!defs.length) return '<div class="skills"></div>';
  const cols = Math.max(branches.length, ...defs.map(x => (x.pos?.x ?? 0) + 1)), rows = Math.max(...defs.map(x => (x.pos?.y ?? 0) + 1)), pos = (x: (typeof defs)[number]) => ({ x: ((x.pos?.x ?? 0) + .5) / cols * 100, y: ((x.pos?.y ?? 0) + .5) / rows * 100 });
  const state = (x: (typeof defs)[number]) => hasSkill(r, x.id) ? 'own' : !skillReady(r, x) ? 'lock' : skillErr(r, x.id, story) ? 'open' : 'buy';
  if (!skSel || !defs.some(x => x.id === skSel)) skSel = (defs.find(x => state(x) === 'buy') ?? defs[0]).id;
  const lines = defs.flatMap(x => needsOf(x).map(n => defs.find(k => k.id === n)).filter((k): k is (typeof defs)[number] => !!k).map(k => { const a = pos(k), b = pos(x), on = hasSkill(r, k.id) && hasSkill(r, x.id), nx = hasSkill(r, k.id) && !hasSkill(r, x.id); return `<line class="${on ? 'on' : nx ? 'nx' : ''}" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/>`; })).sort((p, q) => +p.includes('class="on"') - +q.includes('class="on"')).join('');
  const nodes = defs.map(x => { const p = pos(x), st = state(x); return `<button class="skn ${st}${skSel === x.id ? ' sel' : ''}" style="left:${p.x}%;top:${p.y}%" data-a="skpick" data-id="${x.id}"><span class="skic">${st === 'lock' ? '🔒' : x.icon}</span><span class="sknm">${esc(x.name)}</span><span class="skco">${st === 'own' ? '✔' : '💰 ' + (r.god ? 0 : x.cost)}</span></button>`; }).join('');
  const sel = defs.find(x => x.id === skSel)!, ss = state(sel), err = skillErr(r, sel.id, story), pre = needsOf(sel).map(id => defs.find(k => k.id === id)?.name).filter(Boolean) as string[];
  const reqs = story ? VIRT_IDS.filter(v => (sel.req?.[v] ?? 0) > 0).map(v => { const d = virtDef(v), bad = ss !== 'own' && !r.god && virtOf(r, v) < sel.req![v]!; return `<i class="${bad ? 'neg' : 'okq'}" style="--vc:${d.color}">${d.icon} ${d.name} ≥ ${sel.req![v]}</i>`; }).join('') : '';
  return `<div class="skills"><p class="skhint">Compra nuove abilità con le monete.${story ? ' Servono anche un minimo di Onore, Fama e Ambizione.' : ''} Tocca un nodo per i dettagli.</p>
    <div class="skheads" style="--cols:${cols}">${branches.map(b => `<b>${b.icon} ${esc(b.name)}</b>`).join('')}</div>
    <div class="sktree" style="--cols:${cols};--rows:${rows}"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${lines}</svg>${nodes}</div>
    <div class="skdet ${ss}"><div class="skic">${sel.icon}</div><div class="skb2"><b>${esc(sel.name)}</b><small>${esc(sel.desc)}</small>${ss === 'lock' ? `<small class="skneed">🔒 ${pre.length > 1 ? 'Prima serve una di queste' : 'Prima serve'}: ${esc(pre.join(' · '))}</small>` : ''}<span class="skreq">${reqs}</span></div>${ss === 'own' ? '<span class="skown">✔ Acquistata</span>' : `<button class="${err ? '' : 'pri'}" data-a="buyskill" data-id="${sel.id}" ${err ? 'aria-disabled="true"' : ''}>💰 ${r.god ? 0 : sel.cost}</button>`}</div></div>`;
}
/** Popup mostrato all'acquisto di un'abilità che sblocca una nuova azione (testi, costi e requisiti si cambiano dall'Editor). */
function introModal() {
  const items = (run!.intro ?? []).filter(id => CONFIG.actions[id as keyof typeof CONFIG.actions]).map(id => {
    const a = CONFIG.actions[id as keyof typeof CONFIG.actions], rules = `${a.cost ? `Costo: ${a.cost}⚡ · ` : ''}${a.perTurn ? `al massimo ${a.perTurn} ${a.perTurn === 1 ? 'volta' : 'volte'} per turno` : 'nessun limite per turno'}`;
    return `<div class="introit"><div class="introic">${a.icon}</div><h2>${esc(a.name)}</h2><p>${esc(a.desc)}</p><small>${rules}</small></div>`;
  }).join('');
  return `<div class="modal introm"><div class="mbox introbox"><div class="introtag">🔓 Nuova meccanica sbloccata</div>${items}<button class="pri" data-a="introOk">Ho capito</button></div></div>`;
}
/** Carte decorative del menu: al clic la carta gira come una moneta, rimbalza e lancia scintille. */
function popMenuCard(c: HTMLElement) {
  c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop'); sfx('click');
  for (let i = 0; i < 8; i++) { const s = document.createElement('i'), a = (i / 8) * Math.PI * 2 + Math.random() * 0.5, d = 46 + Math.random() * 30; s.className = 'spk'; s.textContent = i % 2 ? '✦' : '✨'; s.style.setProperty('--dx', Math.round(Math.cos(a) * d) + 'px'); s.style.setProperty('--dy', Math.round(Math.sin(a) * d) + 'px'); c.appendChild(s); setTimeout(() => s.remove(), 800); }
  setTimeout(() => c.classList.remove('pop'), 950);
}
app.addEventListener('click', ev => { const mc = (ev.target as HTMLElement).closest('.mcards span') as HTMLElement | null; if (mc) { popMenuCard(mc); return; } const b = (ev.target as HTMLElement).closest('button[data-a], g[data-a], .pile[data-a], .hvirt[data-a], .ptag[data-a]') as HTMLButtonElement | null; if (b && !b.disabled) { sfx('click'); act(b.dataset.a!, b.dataset.id); } else if (fieldPick(ev.target as HTMLElement)) { /* carta del campo selezionata */ } else if ((ev.target as HTMLElement).classList.contains('pilem')) act('closePile'); else if ((ev.target as HTMLElement).classList.contains('chpopm')) act('closeChoice'); });
// ---- Drag & drop (pointer events: mouse + touch) ----
let el: HTMLElement | null = null, sx = 0, sy = 0, moved = false, ph: HTMLElement | null = null;
/** Durante il trascinamento la carta passa a position:fixed (con segnaposto): non viene più tagliata dai contenitori con overflow. */
function lift(c: HTMLElement) { const q = c.getBoundingClientRect(); ph = document.createElement('div'); ph.style.cssText = `width:${q.width}px;height:${q.height}px;flex:none;margin:${getComputedStyle(c).margin}`; c.before(ph); Object.assign(c.style, { position: 'fixed', left: q.left + 'px', top: q.top + 'px', width: q.width + 'px', height: q.height + 'px', margin: '0', zIndex: '300' });
  const q2 = c.getBoundingClientRect(), ox = q2.left - q.left, oy = q2.top - q.top; if (Math.abs(ox) > 0.5 || Math.abs(oy) > 0.5) Object.assign(c.style, { left: q.left - ox + 'px', top: q.top - oy + 'px' }); // se un contenitore è trasformato/animato, position:fixed è relativo a lui: si compensa lo scarto
}
function markTarget(c: HTMLElement) { const u = c.dataset.drag ?? ''; if (u.startsWith('field:') && actionOn(run!, 'recall') && (c.dataset.drag ?? '').length) document.querySelector('.handrow')?.classList.add('target'); if (u.startsWith('offer:')) document.querySelector(`[data-zone="${u.split(':')[1] === 'eq' ? 'eqbar' : 'deck'}"]`)?.classList.add('target'); } // evidenzia dove trascinare la carta da acquistare
function clearTargets() { document.querySelectorAll('.target').forEach(z => z.classList.remove('target')); }
function unlift(c: HTMLElement) { ph?.remove(); ph = null; ['position', 'left', 'top', 'width', 'height', 'margin', 'z-index'].forEach(p => c.style.removeProperty(p)); }
const zoneAt = (ev: PointerEvent) => document.elementsFromPoint(ev.clientX, ev.clientY).filter(n => !(el && el.contains(n)) && n !== ph).map(e => e.closest('[data-zone]')).find(Boolean) as HTMLElement | undefined;
const clearHot = () => document.querySelectorAll('.hot').forEach(z => z.classList.remove('hot'));
/** Trascinamento di una carta del campo: il segnaposto (ph) diventa lo "spazio" che si sposta lungo la riga e le altre carte scorrono con un'animazione per fargli posto. */
const overRow = (ev: PointerEvent, row: HTMLElement) => document.elementsFromPoint(ev.clientX, ev.clientY).filter(n => !(el && el.contains(n)) && n !== ph).some(n => n === row || n.closest('.rowf') === row);
/** id della prossima carta riordinabile dopo l'elemento (0 = nessuna): è "davanti a chi" finirebbe la carta. */
function nextHead(from: Element): number { let n = from.nextElementSibling as HTMLElement | null; while (n) { if (n !== el && n.dataset.mv && n.dataset.pc) return +n.dataset.pc; n = n.nextElementSibling as HTMLElement | null; } return 0; }
/** Esegue uno spostamento nel DOM della riga animando (FLIP) le carte che cambiano posizione. */
function flip(row: HTMLElement, mutate: () => void) {
  const cs = (Array.from(row.children) as HTMLElement[]).filter(n => n !== el && n !== ph), from = new Map(cs.map(n => [n, n.getBoundingClientRect()]));
  mutate();
  for (const n of cs) { const a = from.get(n)!, b = n.getBoundingClientRect(), dx = a.left - b.left, dy = a.top - b.top; if (Math.abs(dx) > 1 || Math.abs(dy) > 1) n.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'translate(0,0)' }], { duration: 170, easing: 'cubic-bezier(.2,.8,.3,1)' }); }
}
function slotHome(row: HTMLElement) { if (ph && el && ph.nextElementSibling !== el) flip(row, () => row.insertBefore(ph!, el)); }
function slotFollow(ev: PointerEvent) {
  const row = ph?.parentElement as HTMLElement | null; if (!row || !ph || !el?.dataset.mv) return;
  if (!overRow(ev, row)) { slotHome(row); return; }
  ph.classList.add('phslot'); const r = ph.getBoundingClientRect(), x = ev.clientX; if (x >= r.left && x <= r.right) return;
  const cs = (Array.from(row.querySelectorAll<HTMLElement>('[data-pc][data-mv]'))).filter(n => n !== el), i = cs.findIndex(n => !!(ph!.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_FOLLOWING)), left = i < 0 ? cs : cs.slice(0, i), right = i < 0 ? [] : cs.slice(i);
  const mid = (n: HTMLElement) => { const q = n.getBoundingClientRect(); return q.left + q.width / 2; };
  if (x < r.left) { const t = left.find(n => mid(n) > x); if (t) flip(row, () => row.insertBefore(ph!, t)); }
  else { const k = right.map(mid).filter(c => c < x).length - 1; if (k >= 0) { const nx = right[k + 1]; flip(row, () => nx ? row.insertBefore(ph!, nx) : row.appendChild(ph!)); } }
}
/** Punto della mano più vicino al rilascio: indice in cui inserire la carta. */
function handAt(ev: PointerEvent) {
  const cs = Array.from(app.querySelectorAll<HTMLElement>('.hand .card'));
  let at = 0; cs.forEach((n, i) => { const q = n.getBoundingClientRect(); if (ev.clientX > q.left + q.width / 2) at = i + 1; });
  return { at };
}
function showIns(ev: PointerEvent) {
  const u = el?.dataset.drag ?? ''; if (!u.startsWith('field:')) return;
  const row = ph?.parentElement as HTMLElement | null;
  if (zoneAt(ev)?.dataset.zone === 'hand') { if (row) slotHome(row); return; } // sulla mano nessun segnalino: la carta finisce nel punto in cui la lasci
  slotFollow(ev);
}
/** Alla fine del trascinamento di una carta del campo lungo la sua riga: davanti a quale carta va messa (null = nessuna modifica). */
function fieldDrop(ev: PointerEvent): { before: number } | null {
  const row = ph?.parentElement as HTMLElement | null; if (!row || !ph || !el?.dataset.mv || !overRow(ev, row)) return null;
  const b = nextHead(ph); return b === nextHead(el) ? null : { before: b };
}

const phone = () => matchMedia('(max-width:640px)').matches;
let hold = 0, grabbed = false, held = false, dbar: HTMLElement | null = null, fullEl: HTMLElement | null = null;
const needHold = (c: HTMLElement) => phone() && !c.closest('.hand') && !c.closest('.rowf'); // mazzo ed equipaggiamenti: si trascina solo dopo una pressione lunga (altrimenti il dito scorre la pagina)
function hideFull() { fullEl?.remove(); fullEl = null; }
function showFull(c: HTMLElement) { // pressione lunga su una carta della mano: formato completo
  hideFull(); const k = c.cloneNode(true) as HTMLElement; k.className = k.className.replace(/\b(dealt|rdy|bst|drag|grab|off)\b/g, '').replace(/\s+/g, ' ').trim(); k.removeAttribute('data-drag'); k.removeAttribute('style');
  const w = document.createElement('div'); w.className = 'fullprev'; w.style.setProperty('--cw', 'min(58vw,230px)'); w.appendChild(k); document.body.appendChild(w); fullEl = w;
}
function showDropBar(c: HTMLElement) { // icone in basso dove trascinare la carta tenuta premuta
  const u = c.dataset.drag ?? '', inDeck = !!run?.deck.includes(u);
  const b = (z: string, ic: string, t: string) => `<div class="dbtn" data-zone="${z}"><span>${ic}</span><b>${t}</b></div>`;
  dbar = document.createElement('div'); dbar.className = 'dbar';
  dbar.innerHTML = u.startsWith('eqs:') ? b('sell', '💰', 'Vendi') : b('sell', '🗑', 'Vendi') + (inDeck ? b('out', '📤', 'Fuori dal mazzo') : b('in', '📥', 'Nel mazzo'));
  document.body.appendChild(dbar);
}
function endHold() { clearTimeout(hold); grabbed = false; held = false; hideFull(); dbar?.remove(); dbar = null; }
function grab(c: HTMLElement) { grabbed = true; lift(c); markTarget(c); c.classList.add('drag', 'grab'); c.style.transform = 'scale(1.08)'; showDropBar(c); navigator.vibrate?.(14); }
document.addEventListener('touchmove', e => { if (grabbed && e.cancelable) e.preventDefault(); }, { passive: false }); // dopo la pressione lunga il dito trascina la carta e non scorre la pagina
app.addEventListener('contextmenu', ev => { if (phone() && (ev.target as HTMLElement).closest('.card')) ev.preventDefault(); });
app.addEventListener('pointerdown', ev => {
  const c = (ev.target as HTMLElement).closest('[data-drag]') as HTMLElement | null; if (!c) return;
  if (phone() && (c.dataset.drag ?? '').startsWith('offer:')) return; // su telefono si compra toccando la targhetta del prezzo
  el = c; sx = ev.clientX; sy = ev.clientY; moved = false; endHold(); c.setPointerCapture(ev.pointerId);
  if (phone()) hold = window.setTimeout(() => { if (!el || moved) return; if (needHold(el)) grab(el); else if (!(el.dataset.drag ?? '').startsWith('field:')) { held = true; showFull(el); } }, 380);
});
app.addEventListener('pointermove', ev => {
  if (!el) return; const dx = ev.clientX - sx, dy = ev.clientY - sy;
  if (needHold(el) && !grabbed) { if (Math.hypot(dx, dy) > 10) clearTimeout(hold); return; } // senza pressione lunga il movimento è solo scorrimento
  if (!moved && Math.hypot(dx, dy) < 8) return;
  if (!moved) { clearTimeout(hold); hideFull(); hideTip(); if (!grabbed) { lift(el); markTarget(el); } if (!dbar && !phone() && tab === 'me' && run?.phase === 'store' && !/^(field|offer|eqs):/.test(el.dataset.drag ?? '')) showDropBar(el); } moved = true; el.classList.add('drag'); el.style.transform = `translate(${dx}px,${dy}px) scale(1.15)`; clearHot(); zoneAt(ev)?.classList.add('hot'); showIns(ev);
});
const endDrag = (ev: PointerEvent, cancel: boolean) => {
  if (!el) return; const c = el, uid = c.dataset.drag!, z = cancel ? undefined : zoneAt(ev)?.dataset.zone, ins = uid.startsWith('field:') && !cancel && moved ? fieldDrop(ev) : null, at = uid.startsWith('field:') && z === 'hand' ? handAt(ev).at : 0; el = null; clearHot(); const wasGrab = grabbed || held; endHold();
  c.classList.remove('drag', 'grab'); c.style.transform = ''; unlift(c); clearTargets(); if (!run) return;
  if (uid.startsWith('field:')) { // carta del proprio campo: trascinata sulla mano = riprendi in mano; trascinata lungo la sua riga = riordina (il semplice tocco la seleziona, vedi fieldPick)
    if (!moved || cancel) return; noClick = Date.now(); const id = +uid.slice(6); if (z === 'hand') act('recall', `${id}:${at}`); else if (ins) act('moveto', `${id}:${ins.before}`); return;
  }
  if (uid.startsWith('offer:')) { // acquisto solo con drag & drop: potenziamenti -> barra equipaggiamenti, mosse -> mazzo
    const [, k, i] = uid.split(':'); if (z === (k === 'eq' ? 'eqbar' : 'deck')) act(k === 'eq' ? 'offerEq' : 'offerMv', i);
    else if (!cancel) act('hint', k === 'eq' ? 'Trascina il potenziamento sulla barra equipaggiamenti.' : 'Trascina la mossa sul mazzo.'); return;
  }
  if (uid.startsWith('eqs:')) { if (z === 'sell') act('sellE', uid.slice(4)); else if (moved && !cancel) act('hint', 'Trascina la carta sulla zona vendita per venderla.'); return; } // vendita equipaggiamento
  if (z === 'sell' && run.phase === 'store') { act('sellcard', uid); return; }
  const inDeck = run.deck.includes(uid);
  if (!moved && !cancel) { if (!wasGrab) act(run.phase === 'combat' ? 'play' : 'deck', uid); return; } // tap = scorciatoia (non dopo una pressione lunga)
  if (z === 'field' && run.phase === 'combat') act('play', uid);
  else if ((z === 'in' && !inDeck) || (z === 'out' && inDeck)) act('deck', uid);
};
app.addEventListener('pointerup', ev => endDrag(ev, false)); app.addEventListener('pointercancel', ev => endDrag(ev, true));
// ---- Scheda estesa dell'equipaggiamento (hover con il mouse, tocco su touch) ----
const tip = document.createElement('div'); tip.id = 'tip'; document.body.appendChild(tip);
const mvLine = (m: string) => { const x = MOVES[m]; return `<div class="tm"><b>${x.name}</b> <span class="tc">⚡${x.cost}</span><br><small>${effectLines(x.effect).join(' · ')}</small></div>`; };
const eqFull = (id: string) => { const e = EQUIPMENT[id], bn = [e.bonus.maxHp && `❤ +${e.bonus.maxHp} PV max`, e.bonus.dmg && `⚔️ +${e.bonus.dmg} danni a ogni attacco`].filter(Boolean).join('<br>');
  return `<div class="th">${ICON[id]} <b>${e.name}</b></div><small>${e.desc}</small>${bn ? `<div class="tm">${bn}</div>` : ''}${e.passives.length ? `<div class="tl">PASSIVA</div>${e.passives.map(t => `<div class="tm">${passiveLines(t).map(l => `<div>${l}</div>`).join('')}</div>`).join('')}` : ''}<div class="tl">MOSSE SBLOCCATE</div>${e.moves.map(mvLine).join('')}<div class="tl">MOSSA AVANZATA</div>${e.advanced.map(mvLine).join('')}<div class="tl">PREZZO BASE 💰${e.price}</div>`; };
function showTip(el: HTMLElement, html = eqFull(el.dataset.eq!)) {
  tip.innerHTML = html; tip.style.display = 'block';
  const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight, x = r.left < innerWidth / 2 ? r.right + 8 : r.left - w - 8;
  tip.style.left = Math.max(4, Math.min(innerWidth - w - 4, x)) + 'px'; tip.style.top = Math.max(4, Math.min(innerHeight - h - 4, r.top - 10)) + 'px';
}
const hideTip = () => { tip.style.display = 'none'; };
/** Scheda completa di una carta schierata (la carta sul campo è compatta): carta con tutti gli effetti + valori attuali. */
function placedFull(p: Placed): string {
  const m = p.mv ? MOVES[p.mv] : null, now = [p.dmg ? `⚔️ Danni ${p.dmg}${p.hits > 1 ? '×' + p.hits : ''}` : '', p.block ? `🛡️ Guardia ${p.block}` : '', p.block ? `⏳ ${p.ttl < 0 ? 'Finché abbattuta' : (p.ttl > 1 ? `${p.ttl} turni` : '1 turno')}` : '', p.tag ?? ''].filter(Boolean);
  return m ? `<div class="tipcard" style="--cw:160px">${card('buy:' + m.id)}</div>${now.length ? `<div class="tl">IN CAMPO</div><div class="tm">${now.map(l => `<div>${l}</div>`).join('')}</div>` : ''}` : `<div class="tl">${p.name}</div><div class="tm">${[...now, p.fx ?? ''].filter(Boolean).map(l => `<div>${l}</div>`).join('')}</div>`;
}
const placedById = (id: number): Placed | null => { const c = run?.combat; return c ? [...c.field.off, ...c.field.def, ...c.foeField.off, ...c.foeField.def].find(p => p.id === id) ?? null : null; };
/** Suggerimento per equipaggiamenti ([data-eq]) e carte schierate ([data-pc]). */
function tipFor(ev: Event) { if (el) return; /* durante un trascinamento niente popup */ const t = ev.target as HTMLElement, eq = t.closest('[data-eq]') as HTMLElement | null, pc = t.closest('[data-pc]') as HTMLElement | null; const hc = t.closest('.hand .card.bst') as HTMLElement | null, why = hc && run && matchMedia('(hover: hover)').matches ? cardInfo(run, hc.dataset.drag!).why : [];
  if (why.length) showTip(hc!, `<div class="tl">EFFETTO SBLOCCATO</div>${why.map(l => `<div class="tm">${l}</div>`).join('')}`); else if (eq) showTip(eq); else if (pc) { const p = placedById(+pc.dataset.pc!); if (p) showTip(pc, placedFull(p)); else hideTip(); } else hideTip(); }
app.addEventListener('mouseover', tipFor);
app.addEventListener('input', ev => { const t = ev.target as HTMLInputElement; if (t.id === 'godq') { godShop.q = t.value; const l = document.getElementById('godlist'); if (l) l.innerHTML = godList(); } }); // la ricerca aggiorna solo l'elenco (il campo mantiene il focus)
app.addEventListener('mouseleave', hideTip);
app.addEventListener('click', ev => {
  const p = (ev.target as HTMLElement).closest('.pips') as HTMLElement | null; if (!p) return;
  boltView = !boltView; try { localStorage.setItem(PIPS_KEY, boltView ? '1' : '0'); } catch { /* storage non disponibile */ }
  p.innerHTML = energyView(+p.dataset.e!, +p.dataset.m!);
});
app.addEventListener('mouseover', ev => { // suono al passaggio del cursore su una carta della mano
  const c = (ev.target as HTMLElement).closest('.hand .card') as HTMLElement | null; if (!c || c.contains(ev.relatedTarget as Node | null) || el || c.classList.contains('off')) return; sfx('hover');
});
app.addEventListener('click', tipFor);
app.addEventListener('input', ev => { // cursori volume
  const el = ev.target as HTMLInputElement, k = el.dataset.vol as 'mv' | 'sv' | undefined; if (el.id === 'nm') { draft.name = el.value; const np = app.querySelector('.nameplate.big'); if (np) np.textContent = el.value || 'Protagonista'; return; }
  if (!k) return; settings[k] = +el.value / 100; el.style.setProperty('--v', el.value + '%'); const vv = el.closest('.vol')?.querySelector('.vv'); if (vv) vv.textContent = el.value + '%';
  audioCfg(settings.music, settings.sfx, settings.mv, settings.sv); try { localStorage.setItem(SET_KEY, JSON.stringify(settings)); } catch { /* ignora */ } if (k === 'sv') sfx('click');
});
app.addEventListener('change', ev => { // foto profilo caricata: ritagliata e ridotta a 128x128
  const t = ev.target as HTMLInputElement, f = t.files?.[0]; if (t.id !== 'photo' || !f) return; const img = new Image(), url = URL.createObjectURL(f);
  img.onload = () => { const c = document.createElement('canvas'); c.width = c.height = 128; const s = Math.min(img.width, img.height); c.getContext('2d')!.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 128, 128); draft.av = c.toDataURL('image/jpeg', 0.8); URL.revokeObjectURL(url); render(); }; img.src = url;
});
addEventListener('keydown', ev => { if (run?.phase !== 'combat' || !started || settingsOpen || pileView) return; if (ev.key === ' ' || ev.key === 'Enter') { ev.preventDefault(); act('end'); } const u = run.combat?.hand[+ev.key - 1]; if (u) act('play', u); });
startLocalizer();
initDepth();
render();
