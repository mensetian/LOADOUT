// ---------------------------------------------------------------------------
// Sesiones de cardio
//
// Un entrenamiento de fuerza es series × peso × reps. Un cardio no: patineta,
// bici o correr no tienen "carga" comparable entre sesiones, y forzarlos al
// molde de la fuerza solo ensuciaría el tonelaje y los récords. Por eso viven
// en su propia lista, con los tres únicos datos que sí sirven a largo plazo:
//   - duración: lo mínimo imprescindible.
//   - esfuerzo percibido (RPE 1-10): más honesto que distancia o ritmo cuando
//     la actividad es irregular (un rato de trucos no es un ritmo constante).
//   - nota libre: lo que estabas practicando; es lo que querrás releer luego.
//
// Comparten el LOG y la constancia con las sesiones de fuerza (entrenar es
// entrenar), pero no tocan tonelaje, 1RM ni récords.
//
// Este archivo se carga ANTES que app.js, así que aquí solo se declaran cosas y
// se cablean eventos: nada de llamar en el arranque a funciones de app.js, que
// todavía no existen. Los repintados los dispara app.js vía updateDashboard().
// ---------------------------------------------------------------------------

const CARDIO_KEY = 'loadout-cardio-v1';
let cardio = [];
try { const raw = JSON.parse(localStorage.getItem(CARDIO_KEY) || '[]'); if (Array.isArray(raw)) cardio = raw; } catch {}
// atajo: lo viejo se pone en mayúscula al abrir la app; lo que llega por Drive a media sesión, al volver a abrirla.
cardio.forEach(c => { if (typeof c?.activity === 'string') c.activity = capText(c.activity); if (typeof c?.note === 'string') c.note = capText(c.note, false); });
const saveCardio = () => localStorage.setItem(CARDIO_KEY, JSON.stringify(cardio));

// Sugerencias de actividad: lo que ya registraste primero, y si aún no hay nada,
// unas pocas por defecto para no dejar el campo a ciegas.
function cardioActivities() {
  const used = [...new Set(cardio.map(c => (c.activity || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const defaults = t('cardio.defaults').split('|').map(s => s.trim());
  const seen = new Set(used.map(a => a.toLowerCase()));
  return [...used, ...defaults.filter(d => !seen.has(d.toLowerCase()))];
}

// Fusión por id para Drive/importar: igual que las sesiones, gana la más
// reciente y nunca se pierde una entrada que solo exista en un lado.
function mergeCardio(local, remote) {
  const byId = new Map();
  for (const c of [...(remote || []), ...(local || [])]) {
    if (!c?.id) continue;
    const prev = byId.get(c.id);
    if (!prev || (c.updatedAt || '') >= (prev.updatedAt || '')) byId.set(c.id, c);
  }
  return [...byId.values()].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
}

// --- Formulario -------------------------------------------------------------
let editingCardioId = null;   // null = alta nueva; un id = estás editando esa
let cardioRpe = 0;            // 0 = sin elegir todavía

let cardioOther = false;       // «+ Otra» abierto: la actividad se escribe a mano
// Etiqueta del tramo, para que el número signifique algo sin tener que aprenderlo.
function rpeLabel(v) {
  if (!v) return t('cardio.rpeNone');
  const band = v <= 2 ? 'easy' : v <= 4 ? 'light' : v <= 6 ? 'moderate' : v <= 8 ? 'hard' : 'max';
  return `${v}/10 · ${t('cardio.rpe.' + band)}`;
}

// Esfuerzo en 5 barras que crecen. cardioRpe guarda el valor real (1-10): una salida
// vieja con 7 marca la barra 4 y, si no la tocas, se guarda 7.
function renderRpeScale() {
  const root = document.querySelector('#cardioRpe');
  if (!root) return;
  const band = rpeBand(cardioRpe), names = ['easy', 'light', 'moderate', 'hard', 'max'];
  root.innerHTML = RPE_BAND_VALUES.map((v, i) =>
    `<button type="button" class="rpe-bar${i < band ? ' is-on' : ''}" style="--i:${i}" data-band="${i + 1}" aria-pressed="${i + 1 === band}"><i></i><span>${escapeHtml(t('cardio.rpe.' + names[i]))}</span></button>`).join('');
  root.querySelectorAll('.rpe-bar').forEach(b => b.onclick = () => {
    // Tocar la marcada la desmarca: el esfuerzo es opcional.
    const n = Number(b.dataset.band);
    cardioRpe = n === rpeBand(cardioRpe) ? 0 : RPE_BAND_VALUES[n - 1];
    renderRpeScale();
  });
  document.querySelector('#cardioRpeLabel').textContent = rpeLabel(cardioRpe);
}

function resetCardioForm() {
  editingCardioId = null;
  cardioRpe = 0;
  cardioOther = false;
  document.querySelector('#cardioActivity').value = '';
  document.querySelector('#cardioMinutes').value = '';
  document.querySelector('#cardioNote').value = '';
  document.querySelector('#cardioDate').value = todayKey();
  document.querySelector('#cardioMore').open = false;
  renderCardioForm();
}

// Chips de actividad: las 3 más usadas, o las 3 primeras sugeridas sin historial.
const cardioChipNames = () => { const top = topActivities(cardio, 3); return top.length ? top : t('cardio.defaults').split('|').map(x => x.trim()).slice(0, 3); };
function renderActivityChips() {
  const root = document.querySelector('#cardioChips'), input = document.querySelector('#cardioActivity');
  const names = cardioChipNames(), val = input.value.trim().toLowerCase();
  const match = cardioOther ? null : names.find(n => n.toLowerCase() === val);
  if (!match && val) cardioOther = true;   // al editar una actividad que no está entre los chips
  root.innerHTML = names.map(n => `<button type="button" class="cf-chip" aria-pressed="${n === match}">${escapeHtml(n)}</button>`).join('')
    + `<button type="button" class="cf-chip is-other" aria-pressed="${cardioOther}">${t('cardio.other')}</button>`;
  root.querySelectorAll('.cf-chip').forEach(b => b.onclick = () => {
    if (b.classList.contains('is-other')) {
      if (!cardioOther) { cardioOther = true; input.value = ''; }
      renderCardioForm(); input.focus(); return;
    }
    cardioOther = false; input.value = b.textContent;
    if (!editingCardioId) document.querySelector('#cardioMinutes').value = lastMinutesFor(cardio, b.textContent);
    renderCardioForm();
  });
  document.querySelector('#cardioOtherWrap').hidden = !cardioOther;
}
function renderQuickMinutes() {
  const root = document.querySelector('#cardioQuick'), cur = Number(document.querySelector('#cardioMinutes').value);
  root.innerHTML = t('cardio.quick').split('|').map((l, i) => { const v = (i + 1) * 30;
    return `<button type="button" class="cf-q" data-min="${v}" aria-pressed="${v === cur}">${escapeHtml(l)}</button>`; }).join('');
  root.querySelectorAll('.cf-q').forEach(b => b.onclick = () => { document.querySelector('#cardioMinutes').value = b.dataset.min; paintCardioLive(); });
}
// «Fecha: hoy · + Nota» plegado en una fila.
function paintCardioMore() {
  const d = document.querySelector('#cardioDate').value, note = document.querySelector('#cardioNote').value.trim();
  const day = !d || d === todayKey() ? t('cardio.today') : dateShort(d);
  document.querySelector('#cardioMoreLabel').textContent = `${t('cardio.when', { d: day })} · ${note ? t('cardio.hasNote') : t('cardio.addNote')}`;
}
// Lo que cambia al tocar: el texto del botón, los atajos marcados y la fila plegada.
function paintCardioLive() {
  const act = document.querySelector('#cardioActivity').value.trim(), n = Math.round(num(document.querySelector('#cardioMinutes').value));
  document.querySelector('#cardioSave').textContent = editingCardioId ? t('cardio.update')
    : act && n > 0 ? t('cardio.saveWhat', { n, activity: act.toLocaleLowerCase(dateLocale()) }) : t('cardio.save');
  document.querySelectorAll('#cardioQuick .cf-q').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.min) === n)));
  paintCardioMore();
}

// El formulario es el mismo para crear y para editar; solo cambian los rótulos.
function renderCardioForm() {
  const editing = !!editingCardioId;
  document.querySelector('#cardioCancel').hidden = !editing;
  document.querySelector('#cardioFormTitle').textContent = t(editing ? 'cardio.editing' : 'cardio.new');
  const dateField = document.querySelector('#cardioDate');
  if (!dateField.value) dateField.value = todayKey();   // primera pintada: hoy
  // Alta nueva: arranca en la actividad más usada con los minutos de su última salida.
  const input = document.querySelector('#cardioActivity'), mins = document.querySelector('#cardioMinutes');
  if (!editing && !cardioOther && !input.value.trim()) input.value = cardioChipNames()[0] || '';
  if (!editing && !mins.value && input.value.trim()) mins.value = lastMinutesFor(cardio, input.value);
  renderActivityChips();
  renderQuickMinutes();
  renderRpeScale();
  paintCardioLive();
}

// Confeti desde el botón al guardar (~24 papelitos con Web Animations; nada con movimiento reducido).
function cardioConfetti(from) {
  if (reducedMotion() || !from?.getBoundingClientRect || !document.body.animate) return;
  const r = from.getBoundingClientRect(), cols = ['var(--ok)', 'var(--hot)', 'var(--gold)', 'var(--ink)'];
  for (let i = 0; i < 24; i++) {
    const p = document.createElement('i'); p.className = 'confetti';
    p.style.cssText = `left:${r.left + r.width / 2}px;top:${r.top + r.height / 2}px;background:${cols[i % 4]}`;
    document.body.append(p);
    const a = Math.PI * (1 + Math.random()), d = 80 + Math.random() * 140;
    p.animate([{ transform: 'translate(-50%,-50%) rotate(0)', opacity: 1 },
      { transform: `translate(${Math.cos(a) * d}px,${Math.sin(a) * d + 120}px) rotate(${Math.random() * 720 - 360}deg)`, opacity: 0 }],
      { duration: 900 + Math.random() * 500, easing: 'cubic-bezier(.2,.7,.4,1)' }).onfinish = () => p.remove();
  }
}

async function saveCardioEntry() {
  const activity = document.querySelector('#cardioActivity').value.trim();
  const minutes = Math.round(num(document.querySelector('#cardioMinutes').value));
  const note = document.querySelector('#cardioNote').value.trim();
  const date = document.querySelector('#cardioDate').value || todayKey();
  if (!activity) { await showAlert(t('cardio.needActivity')); return; }
  if (!minutes || minutes <= 0) { await showAlert(t('cardio.needMinutes')); return; }

  const entry = {
    id: editingCardioId || crypto.randomUUID(),
    date, activity, minutes,
    rpe: cardioRpe || null,
    note,
    updatedAt: new Date().toISOString(),
  };
  const wasEditing = !!editingCardioId;
  const index = cardio.findIndex(c => c.id === entry.id);
  if (index >= 0) cardio[index] = entry; else cardio.push(entry);
  saveCardio();
  if (wasEditing) closeCardioEdit(); else resetCardioForm();
  updateDashboard();
  window.driveAutoSync?.();
  if (wasEditing) { showToast(t('cardio.saved', { activity, n: minutes })); flashCardio(entry.id); }
  else { showToast(t('cardio.savedFun', { activity: activity.toLocaleLowerCase(dateLocale()), n: minutes })); cardioConfetti(document.querySelector('#cardioSave')); }
}

function editCardio(id) {
  const c = cardio.find(x => x.id === id);
  if (!c) return;
  editingCardioId = c.id;
  cardioRpe = c.rpe || 0;
  cardioOther = false;
  document.querySelector('#cardioActivity').value = c.activity || '';
  document.querySelector('#cardioMinutes').value = c.minutes || '';
  document.querySelector('#cardioNote').value = c.note || '';
  document.querySelector('#cardioDate').value = c.date || todayKey();
  renderCardioForm();
  // Se pide desde Calendario o desde la lista: se abre como vista propia (openCardioEdit
  // en app.js) y guardar o cancelar vuelve a donde estabas.
  openCardioEdit(c.id);
}

// El formulario es alto: se muestra desde su título, justo debajo de la cabecera fija
// (centrarlo dejaba el título escondido detrás de ella).
function scrollToCardioForm() {
  const panel = document.querySelector('#cardioPanel'), head = document.querySelector('#sessionHead');
  const top = panel.getBoundingClientRect().top + window.scrollY - (head?.offsetHeight || 0) - 8;
  window.scrollTo({ top: Math.max(0, top), behavior: 'instant' });
}

async function deleteCardio(id) {
  const c = cardio.find(x => x.id === id);
  if (!c) return;
  if (!(await showConfirm(t('cardio.deleteConfirm', { activity: c.activity }), { danger: true, okText: t('cardio.deleteOk') }))) return;
  window.markDeleted?.(id); // deja constancia para que la fusión no la reviva
  cardio = cardio.filter(x => x.id !== id);
  saveCardio();
  if (editingCardioId === id) closeCardioEdit();
  updateDashboard();
  window.driveAutoSync?.();
}

// --- Conmutador fuerza / cardio ---------------------------------------------
let captureMode = 'strength';
function setCaptureMode(mode) {
  captureMode = mode === 'cardio' ? 'cardio' : 'strength';
  document.querySelector('#strengthPanel').hidden = captureMode !== 'strength';
  document.querySelector('#cardioPanel').hidden = captureMode !== 'cardio';
  document.querySelectorAll('#modeSwitch [data-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === captureMode)));
  // El botón "Finalizar sesión" y el resumen en vivo son de fuerza: estorban en cardio.
  paintSessionChrome();
  paintRoutineHead(); syncChrome();
  if (captureMode === 'cardio') closeRoutineSheet();
}

// --- Ficha para el LOG ------------------------------------------------------
// Misma forma que una sesión de fuerza para que la lista se lea homogénea, pero
// con sus propios datos y un distintivo de color.
function cardioCardHtml(c, open = false) {
  const meta = [dateFmt(c.date), t('cardio.minutes', { n: c.minutes })].join(' · ');
  const note = c.note ? `<div class="history-move"><span>${escapeHtml(c.note)}</span></div>` : '';
  const rpe = c.rpe ? `<div class="history-move"><span>${t('cardio.effort')}</span><small>${escapeHtml(rpeLabel(c.rpe))}</small></div>` : '';
  const body = note || rpe
    ? `<div class="history-moves">${rpe}${note}</div>`
    : `<div class="history-moves"><div class="history-move"><span>${t('cardio.noDetail')}</span></div></div>`;
  return `<details class="history-session is-cardio" data-cardio="${escapeHtml(c.id)}"${open ? ' open' : ''}>`
    + `<summary><div class="hs-id"><h4>${escapeHtml(c.activity)}</h4><time>${escapeHtml(meta)}</time></div>`
    + `<span class="hs-vol hs-cardio">${t('cardio.tag')}</span></summary>`
    + body
    + `<div class="hs-actions"><button class="secondary-button edit-cardio" data-id="${escapeHtml(c.id)}">${t('history.edit')}</button>`
    + `<button class="secondary-button danger-btn del-cardio" data-id="${escapeHtml(c.id)}">${t('cardio.delete')}</button></div></details>`;
}

// Los botones del LOG se recablean en cada repintado (el HTML se reescribe entero).
function wireCardioHistory(root = document) {
  root.querySelectorAll('.edit-cardio').forEach(b => b.onclick = () => editCardio(b.dataset.id));
  root.querySelectorAll('.del-cardio').forEach(b => b.onclick = () => deleteCardio(b.dataset.id));
}

// --- Estadísticas -----------------------------------------------------------
function cardioStats() {
  const minutes = cardio.reduce((tot, c) => tot + (c.minutes || 0), 0);
  const withRpe = cardio.filter(c => c.rpe);
  const week = cardio.filter(c => { const d = daysAgo(c.date); return d >= 0 && d <= 6; });
  return {
    count: cardio.length,
    minutes,
    weekMinutes: week.reduce((tot, c) => tot + (c.minutes || 0), 0),
    avgRpe: withRpe.length ? Math.round(withRpe.reduce((tot, c) => tot + c.rpe, 0) / withRpe.length * 10) / 10 : null,
    top: topCardioActivity(),
  };
}
function topCardioActivity() {
  const freq = new Map(), label = new Map();
  cardio.forEach(c => {
    const key = (c.activity || '').trim().toLowerCase();
    if (!key) return;
    freq.set(key, (freq.get(key) || 0) + (c.minutes || 0));
    if (!label.has(key)) label.set(key, c.activity.trim());
  });
  let best = null, top = 0;
  freq.forEach((mins, key) => { if (mins > top) { top = mins; best = key; } });
  return best ? { name: label.get(best), minutes: top } : null;
}

// --- Inicio de cardio: funciones puras (probadas en tests.js) ---------------
// Minutos acumulados por fecha ascendente; varias salidas el mismo día suman en un punto.
function cardioCurve(list) {
  const byDate = new Map(); let count = 0;
  for (const c of list || []) { const m = Number(c?.minutes) || 0; if (!c?.date || !(m > 0)) continue;
    byDate.set(c.date, (byDate.get(c.date) || 0) + m); count++; }
  const dates = [...byDate.keys()].sort(); let acc = 0;
  const points = dates.map(date => ({ date, min: (acc += byDate.get(date)) }));
  return { points, minutes: acc, count, since: dates[0] || null };
}
// Salidas por mes: los últimos n meses hasta el de now, con 0 donde no hubo.
function cardioMonths(list, n = 6, now = new Date()) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) { const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    out.push({ month: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, count: 0 }); }
  const idx = new Map(out.map((o, i) => [o.month, i]));
  for (const c of list || []) { const i = idx.get((c?.date || '').slice(0, 7)); if (i != null) out[i].count++; }
  return out;
}
// Actividades por cantidad de salidas (sin mayúsculas); empate → la más reciente. Grafía de la más reciente.
function topActivities(list, n = 3) {
  const map = new Map();
  for (const c of list || []) { const name = (c?.activity || '').trim(), key = name.toLowerCase(); if (!key) continue;
    const e = map.get(key) || { n: 0, last: '', name };
    e.n++; if ((c.date || '') >= e.last) { e.last = c.date || ''; e.name = name; } map.set(key, e); }
  return [...map.values()].sort((a, b) => b.n - a.n || b.last.localeCompare(a.last)).slice(0, n).map(e => e.name);
}
// Minutos de la última salida de esa actividad; 60 si no hay.
function lastMinutesFor(list, activity) {
  const key = (activity || '').trim().toLowerCase();
  const last = (list || []).filter(c => (c?.activity || '').trim().toLowerCase() === key && c.minutes > 0)
    .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.updatedAt || '').localeCompare(a.updatedAt || ''))[0];
  return last ? last.minutes : 60;
}
// Esfuerzo en 5 barras sobre la escala 1-10: cada barra guarda su valor par.
const RPE_BAND_VALUES = [2, 4, 6, 8, 10];
const rpeBand = v => v ? Math.ceil(v / 2) : 0;

// Panel propio dentro de MÉTRICAS: el cardio no se mide en kilos, así que no
// cabe en el gráfico de fuerza.
function renderCardioStats() {
  const root = document.querySelector('#cardioStats');
  if (!root) return;
  if (!cardio.length) { root.innerHTML = `<p class="no-data">${t('cardio.noStats')}</p>`; return; }
  const s = cardioStats();
  const nf = n => n.toLocaleString(dateLocale());
  const tiles = [
    [t('cardio.stat.count'), nf(s.count)],
    [t('cardio.stat.minutes'), t('cardio.minutes', { n: nf(s.minutes) })],
    [t('cardio.stat.week'), t('cardio.minutes', { n: nf(s.weekMinutes) })],
    [t('cardio.stat.avgRpe'), s.avgRpe == null ? '—' : `${s.avgRpe}/10`],
    [t('cardio.stat.top'), s.top ? `${s.top.name} · ${t('cardio.minutes', { n: nf(s.top.minutes) })}` : '—'],
  ];
  root.innerHTML = tiles.map(([label, value]) =>
    `<article class="progress-stat"><span>${escapeHtml(label)}</span><strong>${escapeHtml(String(value))}</strong></article>`).join('');
}

// Llamado por app.js en cada updateDashboard().
function renderCardio() {
  renderCardioForm();
  renderCardioStats();
  renderCardioHome();
}

// --- Inicio de cardio: póster, por mes y últimas salidas ----------------------
let cardioDrawn = false, cardioRO = null, cardioPosterCurve = null;
function renderCardioHome() {
  const box = document.querySelector('#homeCardioPoster'), lists = document.querySelector('#cardioLists');
  if (!box || !lists) return;
  const curve = cardioCurve(cardio);
  cardioRO?.disconnect();
  if (!curve.count) {
    cardioPosterCurve = null;
    box.innerHTML = `<p class="hc-empty">${t('home.cardioEmpty')}</p>`; lists.innerHTML = ''; return;
  }
  cardioPosterCurve = curve.points.length >= 2 ? curve : null;
  const big = curve.minutes < 60 ? `${curve.minutes}<small> min</small>` : `${Math.round(curve.minutes / 60)}<small> h</small>`;
  const sinceD = new Date(curve.since + 'T12:00');
  const m = sinceD.toLocaleDateString(dateLocale(), sinceD.getFullYear() === new Date().getFullYear() ? { month: 'long' } : { month: 'long', year: 'numeric' });
  const skate = /patin|skate/i.test(topActivities(cardio, 1)[0] || '');
  const sub = t((skate ? 'home.cardioSince' : 'home.cardioSinceAny') + (curve.count === 1 ? '1' : ''), { m: escapeHtml(m), n: curve.count });
  box.innerHTML = `<div class="home-poster is-cardio${cardioPosterCurve ? '' : ' is-flat'}"><svg class="hp-svg" aria-hidden="true"></svg>`
    + `<span class="hp-ov"><span class="hp-txt"><span class="hp-big">${big}</span><span class="hp-sub">${sub}</span></span></span></div>`;
  const svg = box.querySelector('.hp-svg');
  cardioRO = new ResizeObserver(() => drawPoster(svg, cardioPosterCurve, { val: 'min', cardio: true })); cardioRO.observe(svg);
  // Por mes: barras de los últimos 6 meses; últimas salidas: las 5 más recientes.
  const months = cardioMonths(cardio, 6), top = Math.max(1, ...months.map(x => x.count));
  const bars = months.map(x => `<div class="cm-col"><b>${x.count || ''}</b><i style="--h:${x.count / top}"></i><span>${escapeHtml(monthShort(x.month + '-01'))}</span></div>`).join('');
  const last = [...cardio].sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.updatedAt || '').localeCompare(a.updatedAt || '')).slice(0, 5);
  lists.innerHTML = `<h2 class="home-h">${t('home.cardioMonths')}</h2><div class="cm-bars">${bars}</div>`
    + `<h2 class="home-h">${t('home.cardioLast')}</h2><div class="history-list cm-last">${last.map(c => cardioCardHtml(c)).join('')}</div>`;
  wireCardioHistory(lists);
}

// --- Autocompletado de la actividad -----------------------------------------
// El mismo panel propio que el nombre del movimiento, no un <datalist> nativo:
// su estilo lo pone el sistema operativo y desentonaba con el resto de la app.
function renderActivityAc() {
  const input = document.querySelector('#cardioActivity');
  const panel = document.querySelector('#cardioActivityPanel');
  const term = input.value.trim().toLowerCase();
  const items = cardioActivities().filter(a => a.toLowerCase().includes(term)).slice(0, 8);
  // Con la única coincidencia ya escrita entera el panel no aporta nada.
  if (!items.length || (items.length === 1 && items[0].toLowerCase() === term)) return closeActivityAc();
  panel.innerHTML = items.map(a => `<button type="button" class="ac-option" role="option">${escapeHtml(a)}</button>`).join('');
  panel.querySelectorAll('.ac-option').forEach(b => b.onclick = () => { input.value = b.textContent; closeActivityAc(); paintCardioLive(); });
  panel.hidden = false;
  input.setAttribute('aria-expanded', 'true');
}
function closeActivityAc() {
  document.querySelector('#cardioActivityPanel').hidden = true;
  document.querySelector('#cardioActivity').setAttribute('aria-expanded', 'false');
}

// --- Cableado (seguro en el arranque: no llama a nada de app.js) ------------
const cardioActivityInput = document.querySelector('#cardioActivity');
cardioActivityInput.oninput = () => { renderActivityAc(); paintCardioLive(); };
cardioActivityInput.onfocus = renderActivityAc;
// El cierre se retrasa: sin margen, el blur mata el panel antes del click.
cardioActivityInput.onblur = () => setTimeout(closeActivityAc, 150);
cardioActivityInput.onkeydown = e => { if (e.key === 'Escape') closeActivityAc(); };
document.querySelector('#cardioSave').onclick = saveCardioEntry;
document.querySelector('#cardioCancel').onclick = () => closeCardioEdit(); // vive en app.js, que carga después

// Minutos: − / + de a 10 (mínimo 5); escribir a mano también repinta el botón.
const stepMinutes = d => { const f = document.querySelector('#cardioMinutes'); f.value = Math.max(5, Math.round(num(f.value) || 0) + d); paintCardioLive(); };
document.querySelector('#cardioMinus').onclick = () => stepMinutes(-10);
document.querySelector('#cardioPlus').onclick = () => stepMinutes(10);
document.querySelector('#cardioMinutes').oninput = paintCardioLive;
document.querySelector('#cardioDate').onchange = paintCardioMore;
document.querySelector('#cardioNote').oninput = paintCardioMore;

// Interruptor «Fuerza | Cardio» del inicio: se toca o se desliza (≥ 30 px).
(() => {
  const sw = document.querySelector('#modeSwitch'); if (!sw) return;
  let x0 = null, swiped = false;
  sw.addEventListener('pointerdown', e => { x0 = e.clientX; swiped = false; });
  sw.addEventListener('pointerup', e => {
    if (x0 == null) return; const dx = e.clientX - x0; x0 = null;
    if (Math.abs(dx) >= 30) { swiped = true; setCaptureMode(dx > 0 ? 'cardio' : 'strength'); }
  });
  sw.addEventListener('click', e => {
    if (swiped) { swiped = false; return; }
    const b = e.target.closest('[data-mode]'); if (b) setCaptureMode(b.dataset.mode);
  });
})();

// Al volver de editar, la salida cambiada destella en la lista donde la tocaste.
function flashCardio(id) {
  document.querySelectorAll(`[data-cardio="${CSS.escape(id)}"]`).forEach(el => {
    el.classList.remove('is-flash'); void el.offsetWidth; el.classList.add('is-flash');
  });
}
