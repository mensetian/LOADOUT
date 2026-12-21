const $ = (s, p = document) => p.querySelector(s);
const $$ = (s, p = document) => [...p.querySelectorAll(s)];

// --- Diálogos con estilo (reemplazan alert/confirm nativos) ---
function openDialog(message, {okText='Aceptar', cancelText=null, danger=false, html=null} = {}) {
  return new Promise(resolve => {
    const overlay=$('#modalOverlay'), okBtn=$('#modalOk'), cancelBtn=$('#modalCancel');
    if (html) $('#modalMessage').innerHTML = html; else $('#modalMessage').textContent = message;
    okBtn.textContent = okText; okBtn.classList.toggle('is-danger', danger); okBtn.disabled = false;
    cancelBtn.hidden = !cancelText; if (cancelText) cancelBtn.textContent = cancelText;
    overlay.hidden = false; document.body.classList.add('modal-open');
    const cleanup = result => {
      overlay.hidden = true; document.body.classList.remove('modal-open');
      okBtn.onclick = null; cancelBtn.onclick = null; overlay.onclick = null;
      document.removeEventListener('keydown', onKey); resolve(result);
    };
    const onKey = e => { if (e.key === 'Escape') cleanup(false); };
    okBtn.onclick = () => cleanup(true);
    cancelBtn.onclick = () => cleanup(false);
    overlay.onclick = e => { if (e.target === overlay) cleanup(false); };
    document.addEventListener('keydown', onKey);
    (cancelText && danger ? cancelBtn : okBtn).focus();
  });
}
function showAlert(message) { return openDialog(message); }
// Avisos que no piden nada: una franja abajo que se va sola. Antes cada
// "guardado" era un modal que había que cerrar con otro toque; los modales
// quedan para lo que exige decidir (confirmaciones y errores).
let toastTimer = null, toastHasAction = false;
function showToast(message, { action = null, onAction = null, ms = 3000 } = {}) {
  const el = $('#toast'), btn = $('#toastAction'), msg = $('#toastMsg');
  clearTimeout(toastTimer);
  msg.textContent = message;
  toastHasAction = !!action;
  btn.hidden = !action; btn.textContent = action || '';
  btn.onclick = action ? () => { hideToast(); onAction?.(); } : null;
  el.hidden = false; el.classList.remove('is-in'); void el.offsetWidth; el.classList.add('is-in');
  toastTimer = setTimeout(hideToast, ms);
}
function hideToast() {
  const el = $('#toast'); if (!el || el.hidden) return;
  clearTimeout(toastTimer); toastHasAction = false;
  el.classList.remove('is-in');
  toastTimer = setTimeout(() => { el.hidden = true; }, 200); // deja terminar la salida
}
function showConfirm(message, opts = {}) { return openDialog(message, { okText: t('modal.confirm'), cancelText: t('modal.cancel'), ...opts }); }
const KEY = 'gymlog-sessions-v1';
const DRAFT_KEY = 'loadout-draft-v1';
let sessions = JSON.parse(localStorage.getItem(KEY) || '[]');
// atajo: lo viejo se pone en mayúscula al abrir la app; lo que llega por Drive a media sesión, al volver a abrirla.
sessions.forEach(capSession);
let activeSession = null;
let restoring = false; // evita reescribir el borrador mientras se pinta la sesión

// --- Dos documentos, dos listas --------------------------------------------
// CAPTURAR anota el entrenamiento de hoy; EDITAR corrige uno ya guardado. Antes
// compartían pantalla, variable y borrador, y "en cuál estoy" se deducía de si
// el id ya existía en el historial: un modo invisible que sobrevivía al cierre
// de la app y terminaba guardando el entrenamiento de hoy sobre el de otro día.
// Ahora son dos listas distintas y `editingSession` dice cuál se está tocando.
let editingSession = null;              // copia de la sesión guardada que se edita (solo en memoria)
const listEl = () => document.querySelector('#exerciseList');
const cards = () => $$('.exercise-card', listEl());
const emptyEl = () => document.querySelector('#sessionEmpty');
const save = () => localStorage.setItem(KEY, JSON.stringify(sessions));

// --- Borrados (lápidas) -----------------------------------------------------
// La fusión une por id, así que borrar y ya está no basta: el otro dispositivo
// aún la tiene y la siguiente fusión la revive. Por eso un borrado deja una
// "lápida" ({id: cuándo}) que sí viaja a Drive y dice "esto ya no existe".
//
// Si la entrada se editó DESPUÉS de la lápida, gana la edición: así volver a
// crear algo con el mismo id nunca queda enterrado por un borrado viejo.
const DELETED_KEY = 'loadout-deleted-v1';
const DELETED_TTL_DAYS = 180; // pasado ese plazo la lápida ya cumplió su función
let deletedIds = {};
try {
  const raw = JSON.parse(localStorage.getItem(DELETED_KEY) || '{}');
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) deletedIds = raw;
} catch {}
const saveDeleted = () => localStorage.setItem(DELETED_KEY, JSON.stringify(deletedIds));

function markDeleted(...ids) {
  const now = new Date().toISOString();
  for (const id of ids) if (id) deletedIds[id] = now;
  saveDeleted();
}

// Une dos juegos de lápidas quedándose con la marca más reciente de cada id, y
// descarta las que ya son demasiado viejas para que el archivo no crezca sin fin.
function mergeDeleted(local = {}, remote = {}) {
  const limit = new Date(Date.now() - DELETED_TTL_DAYS * 86400000).toISOString();
  const out = {};
  for (const [id, at] of [...Object.entries(remote), ...Object.entries(local)]) {
    if (typeof at !== 'string' || at < limit) continue;
    if (!out[id] || at > out[id]) out[id] = at;
  }
  return out;
}

// Quita de una lista lo que tenga una lápida posterior a su última edición.
function applyDeleted(list, stampOf, tombs = deletedIds) {
  return (list || []).filter(x => {
    const at = x?.id && tombs[x.id];
    return !at || stampOf(x) > at;
  });
}
// Lee un número aceptando coma o punto como separador decimal (teclados/locales ES).
const num = v => { const n = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };

// --- Unidades de carga (kg / lb) --------------------------------------------
// Internamente TODO se guarda en kilos, siempre. La unidad solo cambia lo que se
// muestra y lo que se teclea, así cambiarla no reescribe ni falsea el historial.
const UNIT_KEY = 'loadout-unit';
const LB_PER_KG = 2.2046226218;
const unit = () => localStorage.getItem(UNIT_KEY) === 'lb' ? 'lb' : 'kg';
const toUnit = (kg, u) => u === 'lb' ? Math.round(kg * LB_PER_KG * 10) / 10 : kg;
const fromUnit = (v, u) => u === 'lb' ? Math.round(v / LB_PER_KG * 1000) / 1000 : v;
const toDisplay = kg => toUnit(kg, unit());
const fromDisplay = v => fromUnit(v, unit());
// Etiqueta de la unidad; `showW` formatea una carga en kg lista para pintar.
const unitLabel = () => unit();
const showW = kg => `${toDisplay(kg)} ${unitLabel()}`;

// --- Plantillas de rutina ---------------------------------------------------
// Una plantilla es un plan fijo (día A/B/C): nombre + movimientos con sus series
// objetivo. Vive aparte del historial: las sesiones son lo que hiciste, las
// plantillas lo que piensas hacer.
const TEMPLATES_KEY = 'loadout-templates-v1';
let templates = [];
try { const raw = JSON.parse(localStorage.getItem(TEMPLATES_KEY) || '[]'); if (Array.isArray(raw)) templates = raw; } catch {}
templates.forEach(capSession);
const saveTemplates = () => localStorage.setItem(TEMPLATES_KEY, JSON.stringify(templates));
function makeTemplate(name, exercises) {
  return { id: crypto.randomUUID(), name, exercises, updatedAt: new Date().toISOString() };
}
// Las plantillas también se fusionan por id al sincronizar; gana la más reciente.
function mergeTemplates(local, remote) {
  const byId = new Map();
  for (const x of [...(remote || []), ...(local || [])]) {
    if (!x?.id) continue;
    const prev = byId.get(x.id);
    if (!prev || (x.updatedAt || '') >= (prev.updatedAt || '')) byId.set(x.id, x);
  }
  return [...byId.values()].sort((a, b) => (a.name || '').localeCompare(b.name || ''));
}

// --- Borrador de la sesión en curso -----------------------------------------
// Guarda todo lo tecleado (aunque esté a medias) para no perderlo al recargar.
function collectDraft() {
  const exercises = cards().map(card => ({
    name: $('.exercise-name', card).value,
    sets: $$('.set-row', card).map(r => {
      const set = { weight: $('.set-weight', r).value, reps: $('.set-reps', r).value };
      if (r.dataset.targetWeight != null) set.targetWeight = num(r.dataset.targetWeight);
      if (r.dataset.targetReps != null) set.targetReps = num(r.dataset.targetReps);
      if (r.dataset.targetFor) set.targetFor = r.dataset.targetFor;
      return set;
    }),
  }));
  // `_draft` marca que los pesos son texto tal cual se tecleó (no kg), y `_unit`
  // en qué unidad se escribieron, para reinterpretarlos bien al restaurar.
  return { ...activeSession, name: $('#sessionName').value, date: $('#sessionDate').value || activeSession?.date, exercises, _draft: true, _unit: unit() };
}
function draftHasContent(d) { return !!d && Array.isArray(d.exercises) && d.exercises.some(e => (e.name || '').trim() || e.sets?.some(s => s.weight || s.reps)); }
function saveDraft() {
  if (restoring || editingSession || !activeSession) return; // editar nunca toca el borrador de hoy
  localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...collectDraft(), _savedAt: new Date().toISOString() }));
  renderLiveSummary();
  window.driveDraftChanged?.(); // sube el entrenamiento en curso, sin esperar al final
}
function clearDraft() { localStorage.removeItem(DRAFT_KEY); }
const readDraft = () => { try { return capSession(JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null')); } catch { return null; } };
// ¿Hay un entrenamiento abierto ahora mismo en pantalla? Lo consulta la fusión
// antes de reiniciar la captura, para no borrar series a medio anotar.
// Haber elegido otro día también es trabajo en curso, aunque todavía no haya
// series: el orden natural es fecha primero, y una sincronización que caía al
// volver del selector de fecha reiniciaba la sesión y la devolvía a hoy.
const draftInProgress = () => { try { return !!activeSession && (!!activeSession._datePicked || draftHasContent(collectDraft())); } catch { return false; } };

// Reconcilia el entrenamiento en curso con el que venga de Drive. Regla dura:
// nunca pisa trabajo que esté abierto aquí; solo rellena cuando este dispositivo
// no tiene nada a medias. Devuelve true si cambió algo.
// Un borrador cuyo id ya está en el historial no es trabajo a medias: es una
// sesión terminada de la que quedó una copia dando vueltas.
// `resumed` son los ids de los borradores con que se retomó: al terminarla en un
// dispositivo, la copia que quedó en el otro también es historia.
const yaGuardada = d => !!d?.id && sessions.some(s => s.id === d.id || s.resumed?.includes(d.id));
function syncDraft(remote) {
  const local = readDraft();
  // Se terminó en otro dispositivo: el borrador de aquí ya es historia.
  if (yaGuardada(local)) {
    clearDraft();
    if (activeSession?.id === local.id) { activeSession = makeSession(); renderActiveSession(); }
    return true;
  }
  // El respaldo remoto sigue trayendo el borrador de una sesión que YA se
  // terminó: es un eco, no trabajo pendiente. Antes se restauraba tal cual y la
  // app pedía terminar un entrenamiento que estaba guardado desde hacía días.
  // (La subida que viene detrás de la fusión deja el remoto sin borrador.)
  if (yaGuardada(remote)) return false;
  if (!draftHasContent(remote) || draftHasContent(local)) return false;
  if (local?._savedAt && remote._savedAt && remote._savedAt <= local._savedAt) return false;
  localStorage.setItem(DRAFT_KEY, JSON.stringify(remote));
  activeSession = capSession(remote);
  renderActiveSession();
  return true;
}
// --- Retomar una sesión finalizada ------------------------------------------
// Vuelve a CAPTURAR como un borrador nuevo con `_resumes` = id de la guardada. La
// guardada no se toca hasta finalizar otra vez, y ahí se actualiza esa misma: si
// lo dejas a medias no se pierde nada.
// Al finalizar se tiran las series que no hiciste, así que además se guarda el
// borrador entero de ese momento: retomar devuelve también lo que faltaba.
const FINISHED_KEY = 'loadout-last-finished';
const readFinished = () => { try { return JSON.parse(localStorage.getItem(FINISHED_KEY) || 'null'); } catch { return null; } };
const RESUME_MS = 12 * 3600e3;
// Las de hoy; o la que terminaste hace menos de 12 h, si ya pasó la medianoche.
const canResume = (s, now = Date.now()) => !!s && (s.date === todayKey() || (!!s.endedAt && now - new Date(s.endedAt) < RESUME_MS));
// Sin esa copia (otro dispositivo, o la editaste después) se arma desde lo guardado.
// Las horas de cada serie no se guardan: se ponen pasos de hasta una hora que suman
// lo que duró, para que el reloj siga desde ahí.
function draftFromSaved(s) {
  const d = JSON.parse(JSON.stringify(s));
  if (s.durationSec && s.endedAt) {
    const end = new Date(s.endedAt).getTime(), ts = [end];
    for (let left = s.durationSec * 1000; left > 0; left -= GAP_MS) ts.push(ts.at(-1) - Math.min(left, GAP_MS));
    d._times = ts.reverse();
  }
  return d;
}
async function resumeSession(id) {
  const s = sessions.find(x => x.id === id); if (!canResume(s)) return;
  if (activeSession?._resumes !== id || !cards().length) {
    if (draftHasContent(collectDraft()) && !(await showConfirm(t('resume.confirm'), { danger: true, okText: t('resume.confirmOk') }))) return;
    const f = readFinished();
    const base = f?.id === s.id && f.stamp === s.updatedAt ? f.draft : draftFromSaved(s);
    activeSession = { ...base, id: crypto.randomUUID(), _resumes: s.id, resumed: s.resumed };
    if (captureMode === 'cardio') setCaptureMode('strength');
    renderActiveSession(); openOnly(cards().find(c => !c.classList.contains('is-ready')) || null); saveDraft();
  }
  navReset('session'); navShow();
}
// Cargar otra rutina, o empezar de cero, sobre una retomada no puede terminar
// pisando la guardada: pasa a ser una sesión nueva.
function leaveResumed() {
  if (!activeSession?._resumes) return;
  activeSession = makeSession(); $('#sessionDate').value = activeSession.date; paintSessionChrome();
}
// ¿Se está entrenando ahora? Hoy, o una retomada que cruzó la medianoche.
const isLive = () => !!activeSession && !activeSession._datePicked && (activeSession.date === todayKey() || !!activeSession._resumes);
// El id del historial que NO sirve de "última vez": el de la sesión que se anota.
const ownId = () => activeSession?._resumes || activeSession?.id;
// Un formateador por idioma: el calendario lo llama una vez por celda.
const dateFmtCache = {};
const dateFmt = d => (dateFmtCache[dateLocale()] ||= new Intl.DateTimeFormat(dateLocale(), {day:'numeric', month:'short', year:'numeric'})).format(new Date(d+'T12:00'));
// Sin año: la referencia de la tarjeta es de hace días o semanas, nunca de otro año.
// Con día de la semana: "MIÉ 23 SEPT". Es lo que se busca en la franja semanal.
const dateWeekday = d => new Intl.DateTimeFormat(dateLocale(), {weekday:'short', day:'numeric', month:'short'})
  .format(new Date(d+'T12:00')).replace(/,/g,'').replace(' de ', ' ').toUpperCase();
const dateWeekdayLong = d => new Intl.DateTimeFormat(dateLocale(), {weekday:'long', day:'numeric', month:'short'})
  .format(new Date(d+'T12:00')).replace(/,/g,'').replace(' de ', ' ');
const dateShort = d => new Intl.DateTimeFormat(dateLocale(), {day:'numeric', month:'short'})
  .format(new Date(d+'T12:00')).replace(' de ', ' '); // "24 de ago" -> "24 ago"
// Fecha local (no UTC): con toISOString por la noche saltaba al día siguiente.
const keyOf = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const todayKey = () => keyOf(new Date());

function makeSession() { return { id: crypto.randomUUID(), date: todayKey(), name: '', exercises: [] }; }
function exerciseNames() { return [...new Set(sessions.flatMap(s=>s.exercises.map(e=>e.name.trim())).filter(Boolean))].sort((a,b)=>a.localeCompare(b)); }
function refreshDatalists() { $('#exerciseNames').innerHTML=exerciseNames().map(n=>`<option value="${escapeHtml(n)}">`).join(''); }

// --- Selector de rutina -----------------------------------------------------
// Una rutina por nombre, con la fecha en que la hiciste por última vez.
function routineSummaries() {
  const map = new Map();
  [...sessions].sort((a,b)=>b.date.localeCompare(a.date)).forEach(s=>{
    const name=(s.name||'').trim(); if(!name) return;
    const key=name.toLowerCase();
    if(!map.has(key)) map.set(key,{name, date:s.date, moves:s.exercises.length, times:0});
    map.get(key).times++;
  });
  return [...map.values()].sort((a,b)=>b.date.localeCompare(a.date));
}
function daysAgoLabel(dateKey) {
  const days=Math.round((new Date(todayKey()+'T12:00')-new Date(dateKey+'T12:00'))/86400000);
  if(days<=0) return t('routine.today');
  if(days===1) return t('routine.yesterday');
  if(days<7) return t('routine.daysAgo',{n:days});
  if(days<14) return t('routine.weekAgo');
  if(days<31) return t('routine.weeksAgo',{n:Math.floor(days/7)});
  const months=Math.floor(days/30);
  return months===1 ? t('routine.monthAgo') : t('routine.monthsAgo',{n:months});
}
// Una rutina es una sola cosa. Puede estar fijada (📌), y entonces sus
// movimientos son un plan que tú decides y que no cambia solo; si no lo está,
// se deduce de la última vez que la entrenaste. Antes eran dos listas
// separadas —PLANTILLAS y RECIENTES— con dos botones distintos de "cargar", y
// desde fuera nadie distinguía cuál usar: el resultado era el mismo casi
// siempre. Fijar es ahora una propiedad de la rutina, no otro tipo de objeto.
const planFor = name => templates.find(x=>(x.name||'').trim().toLowerCase()===(name||'').trim().toLowerCase());
// Fusiona lo planeado con lo entrenado en una lista sola, sin repetir nombres.
// Tener plan guardado ya distingue una rutina de un nombre suelto del historial:
// por eso van primero y no hace falta marcarlas con nada. Hubo una chincheta
// para esto y sobraba — el pin apagado parecía un botón roto, y cobraba ruido
// en cada fila por una acción que se usa una vez al mes.
function routineEntries() {
  const byKey=new Map();
  for (const tpl of templates) {
    const name=(tpl.name||'').trim(); if(!name) continue;
    byKey.set(name.toLowerCase(), {name, planned:true, tplId:tpl.id, moves:(tpl.exercises||[]).length});
  }
  for (const r of routineSummaries()) {
    const key=r.name.toLowerCase(); const prev=byKey.get(key);
    if(prev) Object.assign(prev, {date:r.date, times:r.times});
    else byKey.set(key, {...r, planned:false});
  }
  return [...byKey.values()]
    .sort((a,b)=> (b.planned-a.planned) || (b.date||'').localeCompare(a.date||'') || a.name.localeCompare(b.name));
}
// El detalle dice cuántos movimientos tiene y cuándo la hiciste. Sin plan, no
// hay número de movimientos que prometer: solo lo que quedó registrado.
function routineMeta(r) {
  const when = r.date ? daysAgoLabel(r.date) : '';
  if(!r.planned) return when ? `${when} · ${r.moves} ${t('routine.moves')} · ${r.times} ${r.times===1?t('routine.time'):t('routine.times')}` : '';
  const moves=`${r.moves} ${t('routine.moves')}`;
  return when ? `${moves} · ${when}` : `${moves} · ${t('routine.neverTrained')}`;
}
function renderRoutinePanel() {
  const items=routineEntries(), panel=$('#routinePanel');
  if(!items.length){ panel.innerHTML=`<p class="routine-empty">${t('routine.empty.none')}</p>`; return; }
  // Mismos grupos que «Antes de empezar»: primero las plantillas, después las recientes.
  const opt=r=>`<button type="button" class="routine-option" data-name="${escapeHtml(r.name)}"><span class="routine-option-name">${escapeHtml(r.name)}</span><span class="routine-option-meta">${routineMeta(r)}</span></button>`;
  const group=(key,list)=>list.length?`<p class="home-lab">${t(key)}</p>${list.map(opt).join('')}`:'';
  panel.innerHTML=group('home.plans',items.filter(r=>r.planned))+group('home.recent',items.filter(r=>!r.planned));
  $$('.routine-option',panel).forEach(b=>b.onclick=()=>openRoutine(b.dataset.name));
}
// «Te toca»: de las rutinas con 3+ sesiones, la que hace más días que no haces
// (sin contar la de hoy ni las abandonadas hace más de 6 semanas). Empate: la
// plantilla, después por nombre. Sin candidatas, null y la tarjeta no sale.
const NEXT_MIN_TIMES = 3, NEXT_MAX_DAYS = 42;
function nextRoutine(entries, today = todayKey()) {
  const days = d => Math.round((new Date(today + 'T12:00') - new Date(d + 'T12:00')) / 864e5);
  return (entries || []).filter(r => r.name && r.date && (r.times || 0) >= NEXT_MIN_TIMES)
    .map(r => ({ ...r, days: days(r.date) })).filter(r => r.days > 0 && r.days <= NEXT_MAX_DAYS)
    .sort((a, b) => (b.days - a.days) || ((b.planned ? 1 : 0) - (a.planned ? 1 : 0)) || a.name.localeCompare(b.name))[0] || null;
}
// ¿Con una rep más en tu mejor serie de la última vez batirías el récord del
// movimiento? Con carga se mide en e1RM; sin carga, en reps (como personalRecords).
function recordInReach(name, list = sessions) {
  const key = exKey(name); if (!key) return false;
  const hist = [...(list || [])].filter(s => s?.date).sort((a, b) => a.date.localeCompare(b.date))
    .flatMap(s => (s.exercises || []).filter(e => exKey(e.name) === key && e.sets?.length));
  const last = hist.at(-1); if (!last) return false;
  const loaded = last.sets.some(x => x.weight > 0);
  const score = x => loaded ? (x.weight > 0 ? e1rm(x) : 0) : (x.reps || 0);
  const best = last.sets.reduce((b, x) => score(x) > (b ? score(b) : 0) ? x : b, null); if (!best) return false;
  const record = Math.max(0, ...hist.filter(e => e.sets.some(x => x.weight > 0) === loaded).flatMap(e => e.sets.map(score)));
  return score({ ...best, reps: (best.reps || 0) + 1 }) > record;
}
const routineMoves = name => ((planFor(name)?.exercises) || lastSessionByRoutine(name)?.exercises || []).map(e => (e.name || '').trim()).filter(Boolean);
// «Antes de empezar», debajo del póster: la tarjeta «Te toca» y chips con el
// resto (plantillas y las 5 recientes; las demás, en «Ver todas las rutinas»).
const HOME_RECENT = 5;
function renderHome() {
  const box = $('#homeNext'); if (!box) return;
  const entries = routineEntries(), next = nextRoutine(entries);
  // Ya entrenaste: lo de hoy toma el lugar de la tarjeta grande (y del póster, por
  // CSS) y «Te toca» queda en una línea. Pasada la medianoche sigue hasta las 4.
  const today = [...sessions].filter(s => s.date === todayKey() || (new Date().getHours() < 4 && canResume(s)))
    .sort((a, b) => b.date.localeCompare(a.date) || (b.updatedAt || '').localeCompare(a.updatedAt || ''))[0];
  const plans = entries.filter(r => r.planned), recent = entries.filter(r => !r.planned).slice(0, HOME_RECENT);
  const nextKey = next?.name.toLowerCase();
  const others = [...plans, ...recent].filter(r => r.name.toLowerCase() !== nextKey && r.name.toLowerCase() !== today?.name.trim().toLowerCase());
  document.body.classList.toggle('trained-today', !!today);
  let html = '';
  if (today) {
    const m = summaryOf(today);
    const pills = [today.durationSec ? fmtDur(today.durationSec) : '', setsLabel(m.sets), m.prs.length ? `★ ${countLabel('home.prs', m.prs.length)}` : ''].filter(Boolean);
    html += `<article class="home-next is-done"><p class="hn-k">✓ ${t(today.date === todayKey() ? 'home.doneToday' : 'home.doneLast')}</p><h2 class="hn-name">${escapeHtml((today.name || '').trim() || t('history.unnamed'))}</h2>`
      + `<div class="hn-pills">${pills.map(p => `<span>${escapeHtml(p)}</span>`).join('')}</div><div class="hn-two"><button type="button" data-act="summary">${t('home.seeSummary')}</button><button type="button" data-act="resume">${t('resume.short')}</button></div></article>`
      + (next ? `<div class="home-mini"><div><small>${t('home.nextUp')}</small><b>${escapeHtml(next.name)}</b></div><button type="button" data-name="${escapeHtml(next.name)}">${t('home.start')}</button></div>` : '');
  } else if (next) {
    const moves = routineMoves(next.name), reach = moves.filter(m => recordInReach(m)).length, up = moves.filter(m => progressionFor(m)).length;
    const pills = moves.slice(0, 5).map(m => `<span>${escapeHtml(m)}</span>`).join('') + (moves.length > 5 ? `<span>+${moves.length - 5}</span>` : '');
    const hints = [reach ? t(reach === 1 ? 'home.reach1' : 'home.reach', { n: reach }) : '', up ? t(up === 1 ? 'home.up1' : 'home.up', { n: up }) : ''].filter(Boolean);
    html += `<article class="home-next"><p class="hn-k">${t(next.days === 1 ? 'home.due1' : 'home.due', { n: next.days })}</p><h2 class="hn-name">${escapeHtml(next.name)}</h2>`
      + (pills ? `<div class="hn-pills">${pills}</div>` : '') + (hints.length ? `<p class="hn-hint">${hints.map(h => `<span>${h}</span>`).join('')}</p>` : '')
      + `<button type="button" class="hn-go" data-name="${escapeHtml(next.name)}">${t('home.start')} <span aria-hidden="true">›</span></button></article>`;
  }
  const chip = (cls, attrs, b, s) => `<button type="button" class="home-chip${cls}" ${attrs}><b>${b}</b><span>${s}</span></button>`;
  const chips = others.map(r => chip('', `data-name="${escapeHtml(r.name)}"`, escapeHtml(r.name), r.date ? daysAgoLabel(r.date) : t('routine.neverTrained'))).join('')
    + chip(' is-free', 'data-act="free"', t('home.libre'), t('home.libreSub'));
  html += `<h2 class="home-h">${t(next ? 'home.other' : 'home.pick')}</h2><div class="home-chips">${chips}</div>`
    + (entries.length ? `<button type="button" class="home-all" data-act="all">${t('home.all')}</button>` : '');
  box.innerHTML = html;
  $$('[data-name]', box).forEach(b => b.onclick = () => openRoutine(b.dataset.name));
  $$('[data-act]', box).forEach(b => b.onclick = () => { const a = b.dataset.act;
    if (a === 'free') addFresh(); else if (a === 'summary') openSummary(today.id, !!planFor(today.name) && routineChanged(today)); else if (a === 'resume') resumeSession(today.id); else openRoutineSheet('pick'); });
  // Sin rutinas, la ayuda de primeros pasos ocupa el lugar de los chips (el cardio va por el interruptor).
  box.hidden = !entries.length && !today;
  const ob = $('#onboarding'); if (ob) ob.hidden = !box.hidden;
  const free = $('#homeFree'); if (free) free.hidden = !box.hidden;
}
// Abrir una rutina carga sus movimientos, venga el plan de estar guardado o de
// la última sesión. Un solo gesto, un solo resultado: por eso desapareció el
// botón "Cargar rutina anterior", que hacía justo esto pero por otro camino.
async function openRoutine(name) {
  const tpl=planFor(name);
  if(tpl) return applyTemplate(tpl.id);
  const prev=lastSessionByRoutine(name);
  closeRoutineSheet();
  if(!prev){ pickRoutine(name); return; }
  if(listEl().children.length && !(await showConfirm(t('routine.loadConfirm'), {danger:true, okText:t('routine.loadOk')}))) return;
  leaveResumed(); $('#sessionName').value=name; if(activeSession) activeSession.name=name; paintRoutineHead();
  listEl().innerHTML=''; if(emptyEl()) emptyEl().hidden=true;
  // Se cargan colapsados: solo trabajas uno a la vez, lo abres cuando te toca.
  // La rutina pone la estructura (qué movimientos, cuántas series); los números
  // salen de tu ÚLTIMA vez con cada movimiento, aunque fuera en otra rutina.
  // Antes salían de la última vez que hiciste ESTA rutina, y la columna ANT.
  // (la última vez real) mostraba otra cosa que lo que estampaba el toque.
  prev.exercises.forEach(e=>{
    const last=getLastExercise(e.name);
    addExercise({name:e.name, sets:e.sets.map((s,i)=>{
      const ref=last?.sets?.[i] ?? last?.sets?.at(-1) ?? s;
      return {targetWeight:ref.weight, targetReps:ref.reps, targetFor:exKey(e.name)};
    })});
  });
  openFirstPending();
  if(!listEl().children.length)if(emptyEl()) emptyEl().hidden=false;
  saveDraft();
}
function pickRoutine(name) {
  $('#sessionName').value=name;
  if(activeSession) activeSession.name=name;
  closeRoutineSheet(); paintRoutineHead(); saveDraft();
}
// Hoja de rutina: un <dialog> con un paso a la vez. Antes un solo campo buscaba y
// creaba, y nada decía que lo escrito era una rutina nueva.
//   pick: la lista y «Crear rutina nueva» · new: solo el nombre
//   acts: con la sesión empezada, cambiarle el nombre o elegir otra · rename
let sheetStep = 'pick';
function showSheetStep(step) {
  sheetStep = step;
  const name = $('#sessionName').value.trim(), naming = step === 'new' || step === 'rename', input = $('#routineNewName');
  $('#sheetTitle').textContent = step === 'acts' ? (name || t('head.pickRoutine')) : t({ pick: 'sheet.pick', new: 'sheet.new', rename: 'sheet.rename' }[step]);
  $('#sheetPick').hidden = step !== 'pick'; $('#sheetActs').hidden = step !== 'acts'; $('#sheetName').hidden = !naming;
  if (step === 'pick') renderRoutinePanel();
  if (naming) { input.value = step === 'rename' ? name : ''; paintSheetName(); input.focus(); } else $('#routineSheet').focus();
}
// El botón dice qué va a pasar con lo escrito; si ya existe, la abre en vez de duplicarla.
const knownRoutine = n => routineEntries().find(r => r.name.toLowerCase() === n.trim().toLowerCase());
function paintSheetName() {
  const n = $('#routineNewName').value.trim(), old = sheetStep === 'new' && n && knownRoutine(n);
  $('#routineNameOk').disabled = !n;
  $('#routineNameOk').textContent = sheetStep === 'rename' ? t('sheet.saveName') : !n ? t('home.start') : t(old ? 'sheet.open' : 'sheet.start', { name: old ? old.name : n });
  $('#routineNameHint').hidden = !old;
}
async function createRoutine(name) {
  const old = knownRoutine(name); if (old) return openRoutine(old.name);
  closeRoutineSheet();
  if (cards().length && !(await showConfirm(t('sheet.newConfirm', { name }), { danger: true, okText: t('routine.loadOk') }))) return;
  leaveResumed(); listEl().innerHTML = ''; $('#sessionName').value = name; activeSession.name = name; paintRoutineHead();
  addFresh();
  const f = $('.exercise-name', cards()[0]); f.placeholder = t('sheet.firstMove'); f.focus();
  $('.ac-panel', cards()[0]).hidden = true; // la lista tapaba la tarjeta: sale al escribir
}
function openRoutineSheet(step) {
  const d=$('#routineSheet'); if(!d) return;
  if(!d.open) d.showModal();
  showSheetStep(typeof step === 'string' ? step : cards().length ? 'acts' : 'pick');
}
// El teclado del teléfono tapa lo que está pegado abajo: la hoja sube con él.
function liftSheet() {
  const v = window.visualViewport, d = $('#routineSheet'); if (!v || !d?.open) return;
  const kb = Math.max(0, innerHeight - v.height - v.offsetTop);
  d.style.marginBottom = kb ? `${kb}px` : ''; d.style.maxHeight = kb ? `${v.height - 12}px` : '';
}
window.visualViewport?.addEventListener('resize', liftSheet); window.visualViewport?.addEventListener('scroll', liftSheet);
function closeRoutineSheet() { const d=$('#routineSheet'); if(d?.open) d.close(); }
function paintRoutineHead() {
  const el=$('#routineOpenLabel'); if(!el) return;
  const name=$('#sessionName').value.trim();
  const cardio=captureMode==='cardio';
  el.textContent = cardio ? t('head.cardio') : (name || t('head.pickRoutine'));
  // En cardio no hay rutina que elegir: el título queda quieto y al lado va la vuelta a fuerza.
  $('#routineOpen').disabled=cardio; $('#routineOpenArrow').hidden=cardio;
  // «Volver a fuerza» solo con una sesión de fuerza a medias; en el inicio manda el interruptor.
  $('#backStrength').hidden=!(cardio && cards().length); $('#moreCardio').hidden=cardio; $('#moreSaveRoutine').hidden=cardio;
}
// Cuenta de la cabecera: filas de todas las tarjetas, las que ya tienen reps y
// el tonelaje tecleado (en la unidad que se ve, como el resumen en vivo).
function headStats(list) {
  let done=0, total=0, vol=0;
  list.forEach(card=>$$('.set-row',card).forEach(r=>{
    total++;
    const w=num($('.set-weight',r).value)||0, reps=num($('.set-reps',r).value)||0;
    if(reps) done++;
    vol+=w*reps;
  }));
  return {done,total,vol};
}
// Clases del cuerpo que deciden qué se ve alrededor de Entrenar.
function syncChrome() {
  const onSession=!!$('#sessionView.active');
  document.body.classList.toggle('on-summary', !!$('#summaryView.active'));
  document.body.classList.toggle('on-capture', onSession && captureMode!=='cardio' && !editingSession);
  document.body.classList.toggle('has-moves', cards().length>0);
  document.body.classList.toggle('on-entrenar', onSession && !editingSession);
  // Inicio: Entrenar sin movimientos, en fuerza o en cardio; is-cardio tiñe y cambia el contenido.
  document.body.classList.toggle('on-home', onSession && !editingSession && !cards().length);
  document.body.classList.toggle('is-cardio', captureMode==='cardio');
  if(!cards().length) renderHome();
  // La barra de abajo: en Entrenar fuerza con movimientos, o donde sea si corre un descanso.
  const running=document.body.classList.contains('rest-running');
  document.body.classList.toggle('has-restbar', !editingSession && (running || (document.body.classList.contains('on-capture') && cards().length>0)));
}
// Cargar una plantilla llena la sesión con sus movimientos colapsados y sus
// pesos previstos como marca a superar, igual que "cargar rutina anterior".
async function applyTemplate(id) {
  const tpl=templates.find(x=>x.id===id); if(!tpl) return;
  closeRoutineSheet();
  if(listEl().children.length && !(await showConfirm(t('routine.loadConfirm'), {danger:true, okText:t('routine.loadOk')}))) return;
  leaveResumed(); $('#sessionName').value=tpl.name; if(activeSession) activeSession.name=tpl.name; paintRoutineHead();
  listEl().innerHTML=''; if(emptyEl()) emptyEl().hidden=true;
  // El plan aporta solo estructura: qué movimientos, cuántas series, cuántas
  // reps. El peso a superar sale siempre de la última sesión.
  (tpl.exercises||[]).forEach(e=>{
    const last=getLastExercise(e.name);
    addExercise({name:e.name, sets:(e.sets||[]).map((s,i)=>{
      const set={targetFor:exKey(e.name)};
      // Si el plan trae más series que tu última vez, las de más repiten tu
      // última carga: una serie planeada sin peso no sugiere nada útil.
      const w = (last?.sets?.[i] ?? last?.sets?.at(-1))?.weight;
      if (w != null) set.targetWeight = w;
      const reps = last?.sets?.[i]?.reps ?? s.reps;
      if (reps != null) set.targetReps = reps;
      return set;
    })});
  });
  openFirstPending();
  if(!listEl().children.length) if(emptyEl()) emptyEl().hidden=false;
  saveDraft();
}
// Guardar el plan de una rutina a partir de lo que hay en pantalla. Ya no hay
// botón para esto en CAPTURAR: crear y editar planes vive en la pestaña
// RUTINAS, porque mientras anotas lo de hoy no estás pensando en el plan.
function saveRoutinePlan(name, exercises) {
  const existing=planFor(name);
  if(existing) Object.assign(existing, {name:name.trim(), exercises, updatedAt:new Date().toISOString()});
  else templates.push(makeTemplate(name.trim(), exercises));
  saveTemplates(); window.renderConfig?.(); window.renderRoutines?.(); window.driveAutoSync?.();
}
// --- Lo de hoy como rutina --------------------------------------------------
// Entrenando se ajusta la rutina (otro orden, un movimiento nuevo, una serie de
// más) y eso es justo lo que conviene guardar. No hay botón fijo en CAPTURAR:
// se ofrece al finalizar, y solo si cambió algo.
// Un entrenamiento hecho plan: movimientos, orden, series y reps. Sin peso.
const planFromSession = exercises => (exercises || [])
  .map(e => ({ name: (e.name || '').trim(), sets: (e.sets || []).filter(s => s.reps).map(s => ({ reps: s.reps })) }))
  .filter(e => e.name && e.sets.length);
// Misma estructura = mismos movimientos, en el mismo orden, con las mismas
// series. Las reps no cuentan: cambian casi siempre, y el aviso saldría en cada
// sesión.
const sameStructure = (a, b) => a.length === b.length
  && a.every((e, i) => exKey(e.name) === exKey(b[i].name) && e.sets.length === (b[i].sets || []).length);
// ¿Lo de hoy difiere de la rutina? Se compara con su plan o, si no tiene, con
// la vez anterior que la hiciste. Una rutina sin nada con qué comparar no avisa:
// para crearla está "Crear plan" en RUTINAS.
function routineChanged(entry) {
  const name = (entry.name || '').trim(); if (!name) return false;
  const plan = planFor(name);
  const base = plan ? plan.exercises : planFromSession(lastSessionByRoutine(name)?.exercises);
  if (!base?.length) return false;
  return !sameStructure(planFromSession(entry.exercises), base);
}
// Lo que hay en pantalla a mitad del entrenamiento, hecho plan. Las series que
// todavía no hiciste cuentan con las reps propuestas: la rutina es lo que
// tienes armado, no solo lo terminado.
// atajo: un movimiento sin reps escritas ni propuestas (recién agregado, nunca
// hecho) no entra; si molesta, guardarlo con una serie vacía.
const planFromScreen = list => list
  .map(card => ({ name: $('.exercise-name', card).value.trim(),
    sets: $$('.set-row', card).map(r => ({ reps: num($('.set-reps', r).value) || num(r.dataset.targetReps) })).filter(s => s.reps) }))
  .filter(e => e.name && e.sets.length);
// De un toque: el nombre viene puesto y debajo están tus rutinas. Tocar una la
// reemplaza aunque hoy se llame distinto; escribir el nombre de una que existe
// también ("Reemplazar <nombre>"). Reemplazar se deshace. Devuelve el nombre
// guardado, o null si se canceló.
async function saveAsRoutine(name, exercises, { onUndo } = {}) {
  if (!exercises.length) { await showAlert(t('routines.nothingToSave')); return null; }
  const plans = templates.filter(x => (x.name || '').trim());
  const opt = p => `<button type="button" class="routine-option" data-name="${escapeHtml(p.name)}"><span class="routine-option-name">${escapeHtml(p.name)}</span>`
    + `<span class="routine-option-meta">${(p.exercises || []).map(e => escapeHtml(e.name)).join(' · ')}</span></button>`;
  const html = `<span class="save-routine"><span class="save-routine-title">${escapeHtml(t('routines.saveAsTitle'))}</span>`
    + `<input id="saveRoutineName" autocomplete="off" value="${escapeHtml(name || '')}" placeholder="${escapeHtml(t('routines.namePlaceholder'))}"/>`
    + `<small id="saveRoutineHint"></small>`
    + (plans.length ? `<span class="save-routine-lab">${escapeHtml(t('routines.replaceOne'))}</span><span class="save-routine-list">${plans.map(opt).join('')}</span>` : '')
    + `</span>`;
  const done = openDialog('', { html, okText: '', cancelText: t('modal.cancel') });
  const input = $('#saveRoutineName'), ok = $('#modalOk'), hint = $('#saveRoutineHint');
  const paint = () => {
    const n = input.value.trim(), clash = n && planFor(n);
    ok.textContent = clash ? t('routines.replaceOk', { name: clash.name }) : t('routines.saveNewOk');
    ok.disabled = !n;
    hint.textContent = t(clash ? 'routines.replaceHint' : 'routines.newHint');
  };
  input.oninput = paint;
  input.onkeydown = e => { if (e.key === 'Enter' && input.value.trim()) { e.preventDefault(); ok.click(); } };
  $$('.save-routine-list .routine-option').forEach(b => b.onclick = () => { input.value = b.dataset.name; ok.click(); });
  paint();
  if (!(await done)) return null;
  const typed = input.value.trim(); if (!typed) return null;
  const old = planFor(typed);
  const saved = old?.name || typed; // reemplazar no la renombra: "pecho" sigue siendo "Pecho"
  const before = old?.exercises;
  saveRoutinePlan(saved, exercises);
  if (before) showToast(t('routines.updatedToast', { name: saved }), { action: t('toast.undo'), ms: 5000, onAction: () => { saveRoutinePlan(saved, before); onUndo?.(); } });
  else showToast(t('routines.savedToast', { name: saved }));
  return saved;
}
// Desde ⋯ a mitad del entrenamiento: lo guardado pasa a ser la rutina de hoy,
// así al finalizar no avisa "cambiaste X" por algo que ya guardaste.
async function saveScreenAsRoutine() {
  const was = $('#sessionName').value.trim();
  const rename = n => { $('#sessionName').value = n; if (activeSession) activeSession.name = n; paintRoutineHead(); saveDraft(); };
  const saved = await saveAsRoutine(was, planFromScreen(cards()), { onUndo: () => rename(was) });
  if (saved) rename(saved);
}
// --- Primer arranque --------------------------------------------------------
// Una app de registro vacía no explica nada por sí sola: hasta que haya algo
// guardado, la pantalla vacía enseña los tres pasos y ofrece un plan de ejemplo.
function exampleTemplateSeed() {
  const reps=(r,n=3)=>Array.from({length:n},()=>({reps:r}));
  return { name:t('example.name'), exercises:[
    { name:t('example.squat'), sets:reps(5) },
    { name:t('example.bench'), sets:reps(5) },
    { name:t('example.row'),   sets:reps(8) },
  ]};
}
async function loadExampleRoutine() {
  const seed=exampleTemplateSeed();
  const tpl=makeTemplate(seed.name, seed.exercises);
  templates.push(tpl); saveTemplates();
  await applyTemplate(tpl.id);
  renderOnboarding(); window.renderConfig?.();
}
// La ayuda de primeros pasos vive ahora en «Antes de empezar»: la decide renderHome.
function renderOnboarding() { renderHome(); }
async function deleteTemplate(id) {
  const tpl=templates.find(x=>x.id===id); if(!tpl) return;
  if(!(await showConfirm(t('template.deleteConfirm',{name:tpl.name}), {danger:true, okText:t('template.deleteOk')}))) return;
  markDeleted(id);
  templates=templates.filter(x=>x.id!==id);
  saveTemplates(); window.renderConfig?.(); window.driveAutoSync?.();
}
// Clave con la que se reconoce un movimiento entre sesiones. Antes era el nombre
// exacto, y bastaba escribir "Curl mancuernas" en vez de "Curl con mancuernas"
// para que la app lo tratara como un ejercicio nuevo: sin referencia, sin ANT.,
// sin récord, y con la duda de siempre otra vez. Se ignoran acentos, plurales y
// palabras de relleno; lo demás se respeta, así "press banca" y "press banca
// inclinado" siguen siendo movimientos distintos.
const FILLER = new Set(['con','de','del','la','el','los','las','en','a','al','y','sobre','para','un','una','with','the','of']);
function exKey(name) {
  return String(name || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')   // fuera acentos
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')                        // guiones y signos
    .split(/\s+/)
    .filter(w => w && !FILLER.has(w))
    .map(w => w.length > 3 ? w.replace(/([^s])e?s$/, '$1') : w) // plural simple, sin tocar "press"
    .join(' ');
}
// Sesiones que pueden servir de "la última vez", de la más reciente a la más
// vieja. Dos detalles que antes fallaban: con dos sesiones el mismo día ganaba
// la primera que se guardó (ahora desempata la edición más reciente), y al
// anotar un día pasado la referencia salía de un entrenamiento POSTERIOR a ese
// día. La referencia es siempre lo anterior a la fecha que estás anotando.
// Con `upTo` (Progreso, Récords) se mira el historial guardado hasta ese día,
// sin depender de la sesión que se está anotando en Capturar.
function refSessions(upTo) {
  const skip = upTo ? null : ownId();
  upTo ||= activeSession?.date || todayKey();
  return sessions.filter(s => s.id !== skip && s.date <= upTo)
    .sort((a,b) => b.date.localeCompare(a.date) || (b.updatedAt||'').localeCompare(a.updatedAt||''));
}
function lastSessionByRoutine(name) { const key=name.trim().toLowerCase(); if(!key) return null; return refSessions().find(s=>(s.name||'').trim().toLowerCase()===key)||null; }
function getLastExercise(name) {
  const key = exKey(name); if (!key) return null;
  return refSessions().flatMap(s=>s.exercises.map(e=>({...e,date:s.date}))).find(e=>exKey(e.name)===key && e.sets?.length);
}
// Una serie sin carga (dominadas, fondos) se escribe "×12", no "0×12": el 0
// hacía leer un dato real como si faltara.
// Recibe el peso YA en la unidad de pantalla, no en kg.
const pairLabel = (w, reps) => w ? `${w}×${reps}` : `×${reps}`;
// Peso máximo histórico del ejercicio (kg). Es contexto, no objetivo: la marca
// a superar para sobrecarga progresiva es la última sesión, no el récord.
function maxWeightFor(name) {
  const key = exKey(name); if (!key) return 0;
  return Math.max(0, ...sessions.filter(s => s.id !== ownId()).flatMap(s => s.exercises.filter(e => exKey(e.name) === key)).flatMap(e => e.sets.map(x => x.weight)));
}
// --- Sobrecarga progresiva --------------------------------------------------
// Doble progresión, en su versión prudente: se propone subir SOLO cuando la
// carga ya está consolidada, no apenas se completa una vez. Las tres pruebas:
//   1. Las dos últimas sesiones del movimiento usaron la misma carga de trabajo
//      (la más alta). Si la última ya fue una subida, primero se consolida: así
//      nunca se proponen dos subidas seguidas.
//   2. En la última, con esa carga, ninguna serie perdió repeticiones frente a
//      la sesión anterior, y no hizo menos series.
//   3. Las series salieron parejas (ninguna cayó más de 1 rep por debajo de la
//      primera): 10·8·6 es llegar al fallo, no dominar la carga.
// Y no se propone si la última vez fue hace más de 3 semanas: tras un parón lo
// sensato es repetir, no subir.
// Con un rango de reps en ajustes (8–12, por ejemplo) la regla es otra, la de
// quien entrena por rango: basta UNA sesión en la que todas las series de
// trabajo llegaron al máximo, sin hacer menos series que la vez anterior, o
// dos sesiones seguidas iguales con la misma carga (estancado: `stall`). Sin
// rango, "consolidado" se adivina como arriba, y entonces 5·5·5 repetido
// también pedía subir. Sin carga sigue la regla de siempre: llegar al máximo
// en dominadas no dice nada de sumar reps.
// Solo AVISA que toca subir, no dice a cuánto: el salto depende de los discos y
// mancuernas de cada gimnasio y de cómo te sentís, y eso lo decide quien entrena.
// Devuelve la carga de trabajo (`w`, 0 si es sin carga) o null.
const PROGRESS_MAX_GAP_DAYS = 21;
// Días entre una sesión pasada y el día que estás anotando.
const gapDays = (date, upTo) => Math.round((new Date((upTo || activeSession?.date || todayKey()) + 'T12:00') - new Date(date + 'T12:00')) / 86400000);
// Rango de reps de la doble progresión (ajustes), guardado como "8-12". Se suman
// reps hasta el máximo; ahí toca subir el peso, y con el peso nuevo el mínimo es
// la meta. Sin rango (Auto) se usa la regla consolidada.
const REP_RANGE_KEY = 'loadout-rep-range';
function repRange() {
  const m = /^(\d+)-(\d+)$/.exec(localStorage.getItem(REP_RANGE_KEY) || '');
  return m && +m[1] < +m[2] ? { min: +m[1], max: +m[2] } : null;
}
function progressionFor(name, upTo) {
  const key = exKey(name); if (!key) return null;
  const hist = refSessions(upTo)
    .map(s => ({ date: s.date, e: s.exercises.find(e => exKey(e.name) === key && e.sets?.length) }))
    .filter(x => x.e).slice(0, 2);
  if (!hist.length) return null;
  const [last, before] = hist;
  if (gapDays(last.date, upTo) > PROGRESS_MAX_GAP_DAYS) return null;
  const top = e => Math.max(0, ...e.sets.filter(x => x.reps > 0).map(x => x.weight || 0));
  const w = top(last.e), goal = repRange()?.max || 0;
  const workAt = (e, kg) => e.sets.filter(x => (x.weight || 0) === kg).map(x => x.reps || 0);
  if (goal && w) {
    const now = workAt(last.e, w);
    if (!now.length) return null;
    if (Math.min(...now) < goal) {
      // Estancado: dos sesiones seguidas con la misma carga y sin sumar ni una
      // rep (todas al fallo, dentro del rango). Esperar al máximo ahí deja
      // semanas en 10·10·10; en el historial real, subir igual dejaba en 9–12,
      // no por debajo del mínimo. Bajo el mínimo (5·5·5) no se propone subir.
      if (!before || top(before.e) !== w || Math.min(...now) < repRange().min) return null;
      const prev = workAt(before.e, w), n = prev.length, sum = a => a.slice(0, n).reduce((t, r) => t + r, 0);
      if (now.length < n || sum(now) !== sum(prev)) return null;
      return { w, goal, reps: now, stall: true };
    }
    if (before && now.length < workAt(before.e, top(before.e)).length) return null;
    return { w, goal, reps: now };
  }
  if (!before || w !== top(before.e)) return null;
  const work = e => workAt(e, w);
  const now = work(last.e), prev = work(before.e);
  if (!now.length || now.length < prev.length) return null;
  if (now.some((r, i) => r < (prev[i] ?? prev.at(-1)))) return null;
  if (!now[0] || Math.min(...now) < now[0] - 1) return null;
  return { w, reps: now };
}
// Todo lo que la tarjeta necesita saber del historial de un movimiento.
const refFor = name => ({ last: getLastExercise(name), prog: progressionFor(name) });

// --- Hoy contra la última vez -----------------------------------------------
// La pregunta de cada sesión: ¿hice más que la última vez? Antes nada la
// contestaba: el ↑ solo hablaba al final de un ciclo y los récords solo miraban
// el peso, así que las sesiones de sumar reps (la mayoría) pasaban sin aviso, y
// 50×10 durante semanas no se veía. Se compara SOLO el trabajo: las series con
// el peso más alto del día (sin carga, todas), así el calentamiento y las de
// descarga no cuentan. La regla entra en una línea:
//   - mismo peso: reps de las primeras N series de trabajo, con N las de la
//     última vez (una serie de más no infla nada);
//   - más peso: superado al llegar a las mismas series, todas en el mínimo del
//     rango (sin rango, alcanza con completarlas);
//   - menos peso: no se compara, puede ser una semana de descarga a propósito.
// `done`: ya hiciste tantas series de trabajo como la última vez; antes de eso
// el resultado es "por ahora". Pesos en kg, solo series con reps. La tolerancia
// absorbe el redondeo de las libras (132.3 lb son 60.01 kg, no una subida).
const SAME_KG = 0.1;
function compareSets(prevSets, nowSets, range = repRange()) {
  const done = sets => sets.filter(x => (x.reps || 0) > 0);
  const top = sets => Math.max(0, ...sets.map(x => x.weight || 0));
  const work = (sets, w) => sets.filter(x => (x.weight || 0) > w - SAME_KG).map(x => x.reps);
  const ps = done(prevSets || []), ns = done(nowSets || []);
  const from = top(ps), to = top(ns), prev = work(ps, from), now = work(ns, to);
  if (!prev.length || !now.length) return null;
  const base = { from, to, done: now.length >= prev.length };
  if (Math.abs(to - from) < SAME_KG) {
    const n = Math.min(now.length, prev.length), sum = a => a.slice(0, n).reduce((t, r) => t + r, 0);
    const delta = sum(now) - sum(prev);
    return { ...base, kind: delta > 0 ? 'more' : delta < 0 ? 'less' : 'same', delta };
  }
  if (to < from) return { ...base, kind: 'lighter' };
  const floor = range?.min || 0;
  return { ...base, kind: 'heavier', floor, low: now.some(r => r < floor) };
}
// Lo anotado hoy en la tarjeta, en kg: solo las series con reps (las hechas).
const todaySets = card => $$('.set-row', card)
  .map(r => ({ weight: fromDisplay(num($('.set-weight', r).value)), reps: num($('.set-reps', r).value) }))
  .filter(s => s.reps > 0);
// La línea de estado de la tarjeta, que es la misma del aviso de subir: no suma
// ruido. Antes de anotar dice qué hace falta (superar por una rep, o que toca
// subir); mientras anotás, cómo vas contra la última vez. Quedar igual o por
// debajo se pinta neutro, nunca en rojo: un mal día no es un fracaso.
function paintStatus(card, ref) {
  const el = $('.lt-up', card), e = ref.last, p = ref.prog;
  let tone = 'win', head = '', tail = '', title = '';
  if (e) {
    // Más liviano solo se afirma con la tarjeta completa: antes puede ser el
    // calentamiento, y mientras tanto sigue a la vista el objetivo.
    const now = todaySets(card), c0 = now.length ? compareSets(e.sets, now) : null;
    const c = c0?.kind === 'lighter' && !card.classList.contains('is-ready') ? null : c0;
    const top = Math.max(0, ...e.sets.filter(x => x.reps > 0).map(x => x.weight || 0));
    title = t('status.why', { sets: e.sets.filter(x => x.reps > 0 && (x.weight || 0) > top - SAME_KG)
      .map(x => pairLabel(toDisplay(x.weight || 0), x.reps)).join(' · ') });
    const kg = () => `${Math.round(Math.abs(toDisplay(c.to) - toDisplay(c.from)) * 10) / 10} ${unitLabel()}`;
    if (gapDays(e.date) > PROGRESS_MAX_GAP_DAYS) {
      tone = 'even'; head = t('status.break'); tail = t('status.breakHow');
    } else if (c?.kind === 'more') {
      head = countLabel('status.more', c.delta); tail = t(c.done ? 'status.beaten' : 'status.sofar');
    } else if (c?.kind === 'same') {
      tone = 'even'; head = t('status.same'); tail = t(c.done ? 'status.sameDone' : 'status.sofar');
    } else if (c?.kind === 'less') {
      tone = 'low'; head = countLabel('status.less', -c.delta); tail = t(c.done ? 'status.lessDone' : 'status.sofar');
    } else if (c?.kind === 'heavier') {
      tone = c.low ? 'low' : c.done ? 'win' : 'even'; head = `+${kg()}`;
      tail = c.low ? t('status.underMin', { n: c.floor }) : c.done ? t('status.beaten')
        : c.floor ? t('status.keepMin', { n: c.floor }) : t('status.sofar');
    } else if (c?.kind === 'lighter') {
      tone = 'even'; head = `−${kg()}`; tail = t('status.lighter');
    } else if (p) {
      // Avisa que toca subir sin proponer un número; el ↑ de ANT. marca las
      // series que suben.
      head = t(p.stall ? 'exercise.progressStall' : p.w ? 'exercise.progressLoad' : 'exercise.progressReps'); tail = t('exercise.progressHow');
      title = t(p.stall ? 'exercise.progressWhyStall' : p.goal ? 'exercise.progressWhyGoal' : 'exercise.progressWhy', { n: p.goal });
    } else {
      tone = 'even'; head = t('status.target'); tail = t('status.targetHow');
    }
  }
  el.hidden = !head;
  el.dataset.tone = tone;
  el.innerHTML = head ? `<b>${escapeHtml(head)}</b> · ${escapeHtml(tail)}` : '';
  el.title = head ? title : '';
}
// Refresca las dos referencias de la tarjeta: la línea "última vez · récord" y
// la columna ANT. de cada serie (misma serie de la última sesión). La columna
// vive fuera del placeholder para que no desaparezca al escribir.
function updateLast(card) {
  const name = $('.exercise-name', card).value;
  const ref = refFor(name), e = ref.last, p = ref.prog;
  const pr = maxWeightFor(name);
  // Una sola línea que explica la columna ANT.: de cuándo son esos números. Las
  // series NO se repiten acá: ya están en ANT., alineadas con la fila que
  // anotás, y verlas dos veces confundía más de lo que ayudaba.
  $('.last-time', card).classList.toggle('is-empty', !e);
  $('.lt-when', card).innerHTML = e
    ? `${escapeHtml(t('exercise.lastLabel'))} · <b>${escapeHtml(daysAgoLabel(e.date))}</b> · ${escapeHtml(dateShort(e.date))}` : '';
  const prEl = $('.lt-pr', card);
  prEl.hidden = !pr;
  prEl.textContent = pr ? `★ ${showW(pr)}` : '';
  prEl.title = t('exercise.prTitle');
  const hint = $('.lt-hint', card);
  hint.hidden = !!e;
  hint.textContent = e ? '' : t('exercise.noLast');
  paintStatus(card, ref);
  // Sin serie anterior en esa posición, la columna muestra el objetivo de la
  // fila (heredado de la serie de arriba o de la plantilla) marcado con "→",
  // para que el plan siga a la vista sin meterse dentro del campo.
  $$('.set-row', card).forEach(r => paintSuggestion(card, r, ref));
  refreshDupes();
}
// Lo que la app propone para una serie, y lo MISMO que se escribe al aceptarla.
// Antes eran dos cosas: la columna ANT. mostraba tu última sesión y el toque
// estampaba el objetivo de la rutina, así que un mismo gesto daba números que
// no estaban a la vista. Manda lo que hiciste en esa serie la última vez; si ese
// día hubo menos series, el objetivo de la fila. Pesos en kg. Si toca subir, la
// serie de trabajo se marca (`up`) pero conserva sus números: la app no elige
// el peso nuevo.
// Pero si hoy ya cambiaste el peso en una serie de arriba, las de abajo que
// iban con ese mismo peso pasan al nuevo (`was` guarda el de antes): subiste de
// 60 a 62.5 en la primera y la segunda seguía ofreciendo 60, así que el toque
// estampaba un número que ya no vale. Solo se toca ESE peso: con 40 de
// calentamiento y 60 de trabajo, cambiar el calentamiento no mueve el trabajo.
// Las reps viajan con el peso: si arriba hiciste 62.5×10, las de abajo proponen
// 62.5×10, lo que acabás de demostrar con ese peso (antes seguían con las 12 de
// la última vez, o con el mínimo del rango, y había que corregirlas a mano).
// Mientras esa serie no tiene reps todavía, si el peso SUBE y hay rango, la
// meta es el piso (62.5×8), no las 12 que hiciste con 60.
function suggestionFor(card, r, ref = refFor($('.exercise-name', card).value)) {
  const rows = $$('.set-row', card), i = rows.indexOf(r);
  const moved = movedWeights(card, rows.slice(0, i), ref);
  const carry = sg => {
    const m = moved.get(sg.w), w = m?.w;
    if (!sg.w || w == null || w === sg.w) return sg;
    const floor = w > sg.w ? repRange()?.min : null;
    const reps = m.reps || (floor && sg.reps > floor ? floor : sg.reps);
    return { ...sg, w, reps, was: sg.w, wasReps: sg.reps, prev: false, up: false };
  };
  const s = ref.last?.sets?.[i];
  if (s) {
    const w = s.weight || 0, reps = s.reps || 0, p = ref.prog;
    // Solo se marcan las series de trabajo: el calentamiento y las de descarga
    // (más livianas) no son las que toca subir.
    return carry({ w, reps, prev: true, up: !!p && w === p.w });
  }
  const g = rowTarget(r, exKey($('.exercise-name', card).value));
  if (!g) return null;
  // Una serie de más que la rutina trae con tu carga de trabajo (objetivo
  // salido del historial) se marca igual que las demás.
  const p = ref.prog;
  return carry({ ...g, prev: false, up: !!p?.w && !!r.dataset.targetFor && g.w === p.w });
}
// Peso de antes → { w: el tecleado hoy, en kg; reps: las tecleadas en esa fila,
// 0 si todavía no }, según las filas dadas (en orden: la última que tocó un
// peso manda, y volver a teclear el de antes lo deshace).
// "El de antes" es lo que esa fila tenía propuesto sin arrastres: su serie de
// la última vez o, si no la hubo, su objetivo.
function movedWeights(card, rows, ref) {
  const map = new Map(), key = exKey($('.exercise-name', card).value);
  rows.forEach(r => {
    const typed = String($('.set-weight', r).value).trim();
    if (!typed) return;
    const s = ref.last?.sets?.[$$('.set-row', card).indexOf(r)];
    const was = s ? s.weight || 0 : rowTarget(r, key)?.w || 0;
    if (!was) return;
    // Comparado en la unidad en pantalla: en lb, 132.3 es el mismo 60 kg de
    // antes aunque al pasarlo a kg dé 60.01.
    map.set(was, { w: num(typed) === toDisplay(was) ? was : fromDisplay(num(typed)), reps: num($('.set-reps', r).value) });
  });
  return map;
}
// La columna ANT. es a la vez la referencia y el botón para usarla: mientras la
// serie está vacía se ve como algo que se toca; ya anotada, queda solo como dato.
function paintSuggestion(card, r, ref) {
  const sg = suggestionFor(card, r, ref), el = $('.set-prev', r);
  const empty = !String($('.set-weight', r).value).trim() && !String($('.set-reps', r).value).trim();
  el.classList.toggle('is-goal', !!sg && !sg.prev);
  el.classList.toggle('is-up', !!sg?.up);
  el.classList.toggle('is-action', !!sg && empty);
  el.disabled = !sg || !empty;
  // El corte invisible antes de × deja partir "132.3×8" en dos líneas en vez de
  // recortarlo: es el número que se va a escribir, tiene que leerse entero.
  // La flecha va DESPUÉS del número: "60×8 ↑" es "hiciste esto, toca subir";
  // delante se leía como "subí a 60×8".
  const mark = sg && !sg.prev ? '→ ' : '';
  el.textContent = sg ? mark + pairLabel(toDisplay(sg.w), sg.reps).replace('×', '​×') + (sg.up ? ' ↑' : '') : (ref.last ? '—' : '');
  // Con el peso arrastrado, la columna ya no muestra lo de la última vez: queda
  // en el título para no perderlo.
  el.title = sg?.was != null ? t('set.carried', { was: pairLabel(toDisplay(sg.was), sg.wasReps) }) : t('set.useSuggestion');
}
// Aceptar la sugerencia: solo rellena lo vacío, lo tecleado a mano siempre manda.
function applySuggestion(card, r) {
  const sg = suggestionFor(card, r); if (!sg) return;
  const wIn = $('.set-weight', r), rIn = $('.set-reps', r);
  if (!String(wIn.value).trim() && sg.w) wIn.value = toDisplay(sg.w); // 0 = corporal: no se estampa
  if (!String(rIn.value).trim() && sg.reps) rIn.value = sg.reps;
}
// Al nombrar a mano un movimiento que ya hiciste, la tarjeta toma las series
// que hiciste esa vez (vacías, con su sugerencia al lado): antes arrancaba
// siempre con una y había que acordarse de cuántas iban. Solo crece, y solo
// si no anotaste nada todavía. Se evalúa al elegir o dejar el nombre, no por
// tecla: escribiendo "Remo con barra" se pasa por "Remo" y crecería a destiempo.
function matchLastSetCount(card) {
  const key = exKey($('.exercise-name', card).value);
  if (!key || card.dataset.sizedFor === key) return;
  card.dataset.sizedFor = key;
  const rows = $$('.set-row', card);
  if (rows.some(r => String($('.set-weight', r).value).trim() || String($('.set-reps', r).value).trim())) return;
  const n = getLastExercise($('.exercise-name', card).value)?.sets?.length || 0;
  for (let i = rows.length; i < n; i++) addSet(card);
  updateLast(card);
}
// Avisa cuando el mismo movimiento quedó dos veces en la sesión: pasa al
// agregarlo a mano sin ver que la rutina ya lo traía más abajo, plegado.
function refreshDupes() {
  const list = cards();
  const seen = new Map();
  const keyOf = c => exKey($('.exercise-name', c).value);
  list.forEach(c => { const k = keyOf(c); if (k) seen.set(k, (seen.get(k) || 0) + 1); });
  list.forEach(c => {
    const k = keyOf(c), dup = !!k && seen.get(k) > 1;
    c.classList.toggle('is-dup', dup);
    // attr() lee del elemento del pseudo, así que el aviso va en los dos.
    const label = dup ? t('exercise.dup') : '';
    $('.last-time', c).dataset.dup = label;
    $('.exercise-summary', c).dataset.dup = label;
  });
}
// `values.weight`/`values.reps` llegan listos para pintar (ya en la unidad
// activa). `targetWeight` es la marca a superar y va SIEMPRE en kg: se guarda en
// el dataset para sobrevivir a una recarga y a un cambio de unidad.
function addSet(card, values = {}) {
  const node = $('#setTemplate').content.firstElementChild.cloneNode(true);
  const wIn = $('.set-weight',node), rIn = $('.set-reps',node);
  wIn.value = values.weight ?? ''; rIn.value = values.reps ?? '';
  if (values.targetWeight != null) node.dataset.targetWeight = values.targetWeight;
  if (values.targetReps != null) node.dataset.targetReps = values.targetReps;
  if (values.targetFor) node.dataset.targetFor = values.targetFor;
  // El placeholder lleva SOLO la unidad, nunca números. Con "60 kg" en gris
  // dentro del campo la gente creía que ya lo había escrito, o que dejarlo así
  // contaba. El objetivo vive fuera del campo (columna ANT.) y se estampa con
  // un toque en el número. El peso es opcional en toda serie: una serie sin
  // carga es solo eso, no hay "modo peso corporal" que adivinar.
  wIn.placeholder = unitLabel();
  rIn.placeholder = t('set.repsPlaceholder');
  $('.remove-set',node).title = t('set.removeTitle');
  // Serie hecha = serie con valores. Un toque en el nº estampa el objetivo
  // (placeholder o última sesión): "hice lo previsto" cuesta un solo gesto.
  // Solo rellena lo vacío — lo tecleado a mano siempre manda.
  // Una serie está hecha cuando tiene repeticiones: es la unidad de trabajo.
  // El peso acompaña cuando hay carga (y entonces se anota), pero no se exige.
  const syncFilled = () => {
    node.classList.toggle('is-filled', !!String(rIn.value).trim());
    refreshReady(card);
    if (!node.isConnected) return;
    const ref = refFor($('.exercise-name',card).value);
    paintSuggestion(card, node, ref); paintStatus(card, ref);
  };
  // El peso de una serie cambia lo que se propone en las de abajo.
  const repaintBelow = () => {
    if (!node.isConnected) return;
    const ref = refFor($('.exercise-name',card).value), rows = $$('.set-row',card);
    rows.slice(rows.indexOf(node) + 1).forEach(r => paintSuggestion(card, r, ref));
  };
  // Las reps también: viajan con el peso cambiado.
  wIn.addEventListener('input', () => { syncFilled(); repaintBelow(); }); rIn.addEventListener('input', () => { syncFilled(); repaintBelow(); });
  // La serie cuenta como hecha cuando aparece el ✓ (el primer dígito de las
  // reps), y ahí arranca el descanso. Antes se esperaba a salir del campo, pero
  // el teclado suele quedar abierto y el descanso no arrancaba; un segundo de
  // más tecleando "10" no cambia nada. Una vez por visita al campo y solo si la
  // serie estaba vacía: corregir unas reps ya anotadas no reinicia el descanso.
  let filledAtFocus = false;
  const noteFocus = () => { filledAtFocus = node.classList.contains('is-filled'); };
  wIn.addEventListener('focus', noteFocus); rIn.addEventListener('focus', noteFocus);
  rIn.addEventListener('input', () => {
    if (filledAtFocus || !node.classList.contains('is-filled')) return;
    filledAtFocus = true; onSetDone(node);
  });
  // El teclado numérico muestra "Siguiente" en el peso (salta a reps) y "Listo"
  // en las reps (cierra el teclado).
  wIn.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); rIn.focus(); } });
  rIn.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); rIn.blur(); } });
  // Dos lugares aceptan la sugerencia: el nº de serie y la propia columna ANT.,
  // que es donde está el número que se va a escribir.
  const accept = () => {
    const was = node.classList.contains('is-filled');
    applySuggestion(card, node); syncFilled(); repaintBelow(); saveDraft();
    if (!was && node.classList.contains('is-filled')) onSetDone(node);
  };
  // Tocar el ✓ desmarca la serie, con Deshacer: marcar era un toque y desmarcar
  // obligaba a borrar las reps a mano. Solo el nº: ANT. sobre una serie hecha
  // sigue sin hacer nada, para que un roce no borre lo anotado.
  const unmark = () => {
    const was = clearSet(node); syncFilled(); repaintBelow(); saveDraft();
    showToast(t('set.unmarked'), { action: t('toast.undo'), ms: 5000, onAction: () => {
      if (!node.isConnected) return;
      wIn.value = was.weight; rIn.value = was.reps; syncFilled(); repaintBelow(); saveDraft();
    }});
  };
  const numBtn = $('.set-number',node), prevBtn = $('.set-prev',node);
  numBtn.title = t('set.confirmTitle');
  numBtn.onclick = () => node.classList.contains('is-filled') ? unmark() : accept();
  prevBtn.onclick = accept;
  $('.set-rows',card).append(node); refreshSetNumbers(card); syncFilled();
  // Borrar sigue siendo instantáneo, pero una serie con datos se puede recuperar
  // unos segundos: la × está al lado de las reps y el dedo se equivoca.
  const afterRemove = () => { refreshSetNumbers(card); refreshReady(card); updateLast(card); saveDraft(); };
  $('.remove-set',node).onclick = () => {
    const box = node.parentElement, after = node.nextSibling;
    // Deslizando se ofrece Deshacer siempre: el dedo se resbala más que un toque.
    const hadData = String(wIn.value).trim() || String(rIn.value).trim() || node.dataset.swiped;
    delete node.dataset.swiped;
    node.remove(); afterRemove();
    if (hadData) showToast(t('set.removed'), { action: t('toast.undo'), ms: 5000, onAction: () => {
      box.insertBefore(node, after?.parentElement === box ? after : null); afterRemove();
    }});
  };
  bindSwipe(node);
}
// Vacía una serie y devuelve lo que tenía, para poder deshacerlo.
function clearSet(row) {
  const wIn = $('.set-weight', row), rIn = $('.set-reps', row);
  const was = { weight: wIn.value, reps: rIn.value };
  wIn.value = ''; rIn.value = '';
  return was;
}
// Deslizar una serie a la izquierda la borra por el mismo camino que la ×.
// El dedo arrastra la fila con freno: avanza al 65 % hasta el 40 % del ancho y al 30 % después,
// así se siente la pared. Borra si el dedo recorrió el 60 % del ancho (la fila llega a ~40 %).
function swipeOffset(dx, width) {
  const T = width * 0.4, raw = Math.min(0, dx) * 0.65;
  return raw < -T ? -T + (raw + T) * 0.3 : raw;
}
function swipeDecision(dx, dy, width) {
  if (Math.abs(dy) > Math.abs(dx)) return 'scroll';
  return dx <= -width * 0.6 ? 'delete' : 'cancel';
}
function bindSwipe(row) {
  let sx = 0, sy = 0, dx = 0, dy = 0, id = null, sliding = false, swallow = false, armed = false;
  const reset = () => { row.classList.remove('is-swiping', 'is-armed'); row.style.removeProperty('--sx'); id = null; sliding = false; armed = false; };
  // Pasar el punto se ve (rojo lleno, el tacho salta) y se siente (una vibración por cruce).
  const arm = on => {
    if (on === armed) return;
    armed = on; row.classList.toggle('is-armed', on);
    if (on && localStorage.getItem('loadout-vibrate') !== 'off') navigator.vibrate?.(15);
  };
  row.addEventListener('pointerdown', e => {
    // Solo en Entrenar: el editor de rutinas y el modo editar usan otras filas o listas.
    if (!row.closest('#exerciseList') || e.button > 0 || row.classList.contains('is-leaving')) return;
    id = e.pointerId; sx = e.clientX; sy = e.clientY; dx = dy = 0; sliding = false;
  });
  row.addEventListener('pointermove', e => {
    if (e.pointerId !== id) return;
    dx = e.clientX - sx; dy = e.clientY - sy;
    if (!sliding) {
      if (Math.hypot(dx, dy) < 8) return;                 // menos de 8 px es un toque
      if (Math.abs(dy) > Math.abs(dx) || dx > 0) { id = null; return; } // bajar la página
      sliding = true; row.classList.add('is-swiping');
      $('.swipe-back > span', row).textContent = t('swipe.delete');
      try { row.setPointerCapture(id); } catch {}
    }
    const w = row.getBoundingClientRect().width;
    row.style.setProperty('--sx', `${swipeOffset(dx, w)}px`);
    arm(swipeDecision(dx, dy, w) === 'delete');
  });
  const end = e => {
    if (e.pointerId !== id) return;
    const was = sliding, w = row.getBoundingClientRect().width;
    if (was && e.type === 'pointerup' && swipeDecision(dx, dy, w) === 'delete') { leave(); return; }
    reset();
    if (!was) return;
    swallow = true; setTimeout(() => { swallow = false; }, 400);
  };
  // Al soltar pasado el punto: la fila sale por la izquierda, el hueco se cierra y se borra
  // por el mismo camino que la × (con Deshacer). Los estilos se limpian antes, para que
  // Deshacer la devuelva entera.
  const leave = () => {
    id = null; sliding = false;
    row.classList.remove('is-swiping', 'is-armed'); row.classList.add('is-leaving');
    setTimeout(() => {
      row.style.height = `${row.offsetHeight}px`;
      requestAnimationFrame(() => row.classList.add('is-closing'));
      setTimeout(() => {
        row.classList.remove('is-leaving', 'is-closing'); row.removeAttribute('style');
        row.dataset.swiped = '1'; $('.remove-set', row).click();
      }, 180);
    }, 190);
  };
  row.addEventListener('pointerup', end); row.addEventListener('pointercancel', end);
  // Tras un deslizar el navegador manda un click al soltar: que no escriba en la serie.
  row.addEventListener('click', e => { if (swallow) { e.stopPropagation(); e.preventDefault(); swallow = false; } }, true);
}
const REORDER_HINT_KEY = 'loadout-reorder-hint';
// El aviso es uno solo para CAPTURAR y RUTINAS: aprendido el gesto en una, no
// hace falta repetirlo en la otra.
function hintReorderDone() { localStorage.setItem(REORDER_HINT_KEY, 'off'); $$('.reorder-hint').forEach(h => h.remove()); }
// En Entrenar la ayuda va dentro de la primera tarjeta abierta y se va con «Entendido».
const TIPS_KEY = 'loadout-tips-v1';
function paintCardTip(list) {
  $$('.card-tip', list).forEach(n => n.remove());
  if (localStorage.getItem(TIPS_KEY) === 'off') return;
  const card = $$('.exercise-card', list).find(c => !c.classList.contains('is-collapsed'));
  const at = card && $('.sets', card);
  if (!at) return;
  at.insertAdjacentHTML('afterend', `<div class="card-tip"><p>${t('tip.card')}</p><button type="button" class="tip-ok">${escapeHtml(t('tip.ok'))}</button></div>`);
  $('.tip-ok', card).addEventListener('click', e => { e.stopPropagation(); localStorage.setItem(TIPS_KEY, 'off'); $$('.card-tip').forEach(n => n.remove()); });
}
function paintReorderHint(list = $('#exerciseList')) {
  if (!list) return;
  if (list.id === 'exerciseList') { document.getElementById('exerciseListHint')?.remove(); paintCardTip(list); return; }
  const id = `${list.id}Hint`;
  document.getElementById(id)?.remove();
  if (localStorage.getItem(REORDER_HINT_KEY) === 'off') return;
  if ($$('.exercise-card.is-collapsed', list).length < 2) return;
  list.insertAdjacentHTML('beforebegin', `<p class="reorder-hint" id="${id}">${t('exercise.reorderHint')}</p>`);
}
// Reordenar sin asa: se mantiene presionada la tarjeta y se arrastra, el gesto
// de toda la vida para mover cosas en una lista. Un asa permanente ocupaba
// pantalla siempre para algo que se usa de vez en cuando. Lo comparten CAPTURAR
// y el editor de RUTINAS. Devuelve `justDropped()`: el clic que sigue a soltar
// no debe abrir la tarjeta.
// El gesto se siente en cada paso, porque antes no contestaba nada hasta el
// final: al apoyar el dedo la tarjeta se hunde y un borde naranja se carga; al
// llenarse despega con un rebote y vibra; va pegada al dedo, inclinándose según
// la velocidad, mientras las otras se corren deslizando y cada puesto que pasa
// hace "clic"; al soltar cae aplastándose, con chispas. `fold` pliega una
// tarjeta abierta al despegar: sin él, las abiertas no se mueven.
const buzz = p => { if (localStorage.getItem('loadout-vibrate') !== 'off') navigator.vibrate?.(p); };
const REORDER_HOLD = 380, REORDER_SHOW = 80; // ms hasta despegar; antes de SHOW no se ve nada (un toque o un scroll no parpadean)
function enableReorder(card, list, onDrop, fold) {
  let holdTimer = null, showTimer = null, dragging = false, startY = 0, startPage = 0, dragEndedAt = 0;
  let K = 0, grab = 0, dy = 0, lastY = 0, push = 0, tilt = 0, raf = 0, pos = 0;
  const calm = () => reducedMotion(); // reducedMotion se declara más abajo: se lee al usarla
  // Todo se mide con offsetTop (el lugar real, sin las animaciones encima) más
  // K, que lo pasa a coordenadas de página; así el scroll no lo descuadra.
  const pageTop = el => el.offsetTop + K;
  const others = () => $$('.exercise-card', list).filter(c => c !== card);
  const fxEl = cls => { let n = card.querySelector(`:scope > .${cls}`);
    if (!n) { n = document.createElement('span'); n.className = cls; n.setAttribute('aria-hidden', 'true'); card.append(n); }
    return n; };
  const dropFx = cls => card.querySelector(`:scope > .${cls}`)?.remove();
  const paintPos = () => {
    const n = $$('.exercise-card', list).indexOf(card) + 1; if (n === pos) return;
    pos = n; const b = fxEl('drag-pos'); b.textContent = `#${n}`;
    if (!calm()) b.animate([{ scale: 1.5 }, { scale: 1 }], { duration: 220, easing: 'cubic-bezier(.3,1.6,.5,1)' });
  };
  // Dónde quiere el dedo la tarjeta. Se recalcula también entre movimientos:
  // al despegar las abiertas se pliegan, la página se acorta y el scroll salta.
  const wantTop = () => lastY + scrollY - grab;
  const paint = () => {
    dy = wantTop() - pageTop(card);
    card.style.translate = calm() ? '' : `0 ${dy}px`;
    card.style.rotate = calm() ? '' : `${(-1 + tilt).toFixed(2)}deg`;
  };
  // La inclinación sigue al empujón del dedo y vuelve sola a su sitio.
  const tick = () => {
    if (!dragging) return;
    if (!calm()) { push *= .85; tilt += (push - tilt) * .2; }
    paint();
    raf = requestAnimationFrame(tick);
  };
  const cancelHold = () => {
    clearTimeout(holdTimer); clearTimeout(showTimer); holdTimer = showTimer = null;
    if (!dragging) { card.classList.remove('is-charging'); dropFx('drag-charge'); }
  };
  const onMove = e => {
    if (!dragging) { if (holdTimer && Math.abs(e.clientY - startY) > 8) cancelHold(); return; }
    e.preventDefault();
    push = Math.max(-5, Math.min(5, push + (e.clientY - lastY) * .35)); lastY = e.clientY;
    const top = wantTop();
    // Va al hueco más cercano al dedo: cambia de puesto a mitad de camino, en
    // las dos direcciones, y sin titubear en el borde. (Comparar con el centro
    // de la vecina pedía arrastrarla un puesto entero.)
    const all = $$('.exercise-card', list), rest = all.filter(c => c !== card);
    const gap = all.length > 1 ? all[1].offsetTop - all[0].offsetTop - all[0].offsetHeight : 0;
    let slot = pageTop(all[0]), best = 0, bestD = Infinity;
    for (let i = 0; i <= rest.length; i++) {
      const d = Math.abs(top - slot); if (d < bestD) { bestD = d; best = i; }
      if (i < rest.length) slot += rest[i].offsetHeight + gap;
    }
    const next = rest[best] || null;
    if (next !== card.nextElementSibling && !(next === null && card === list.lastElementChild)) {
      // FLIP: las demás arrancan donde estaban y se deslizan a su lugar nuevo.
      const before = new Map(others().map(c => [c, c.offsetTop]));
      if (next) list.insertBefore(card, next); else list.append(card);
      if (!calm()) before.forEach((was, c) => { const d = was - c.offsetTop;
        if (d) c.animate([{ translate: `0 ${d}px` }, { translate: '0 0' }], { duration: 200, easing: 'cubic-bezier(.2,.9,.3,1)' }); });
      buzz(6); paintPos();
    }
    paint();
  };
  const blockTouch = e => { if (dragging) e.preventDefault(); };
  // Los listeners van en window: al reinsertar la tarjeta en el DOM el navegador
  // suelta la captura del puntero y el pointerup se perdería. Se ponen al
  // apoyar el dedo y se sacan al soltar: antes quedaban colgados de window uno
  // por cada tarjeta que alguna vez existió.
  const detach = () => {
    window.removeEventListener('touchmove', blockTouch);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
  };
  const lift = () => {
    holdTimer = null;
    const op = card.offsetParent;
    K = op ? op.getBoundingClientRect().top + scrollY + op.clientTop : 0;
    // El dedo agarra la tarjeta donde la apoyó; si al plegarse quedaría fuera, por el medio.
    grab = Math.max(12, Math.min(startPage - pageTop(card), 56));
    // Con todas plegadas la lista entra en pantalla y cada puesto queda a un
    // paso: pasar por encima de una abierta pedía arrastrar media pantalla.
    if (fold) $$('.exercise-card', list).filter(c => !c.classList.contains('is-collapsed')).forEach(fold);
    dragging = true; pos = 0; push = tilt = 0; lastY = startY;
    card.classList.remove('is-charging'); card.classList.add('is-dragging', 'was-dragged');
    document.body.classList.add('is-reordering'); // congela el scroll mientras dura
    paintPos(); paint(); buzz(15);
    if (!calm()) card.animate([{ scale: .97 }, { scale: 1.09, offset: .55 }, { scale: 1.04 }], { duration: 340, easing: 'cubic-bezier(.3,1.4,.5,1)' });
    raf = requestAnimationFrame(tick);
  };
  const burst = () => {
    const r = card.getBoundingClientRect(), box = document.createElement('div');
    box.className = 'drop-burst'; box.setAttribute('aria-hidden', 'true');
    Object.assign(box.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    const ring = document.createElement('span'); ring.className = 'drop-ring'; box.append(ring);
    ring.animate([{ opacity: 1, scale: 1 }, { opacity: 0, scale: '1.05 1.25' }], { duration: 480, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'forwards' });
    const colors = ['var(--hot)', 'var(--hot2)', 'var(--gold)'];
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + Math.random() * .4, s = document.createElement('i');
      const x = r.width / 2 + Math.cos(a) * r.width / 2, y = r.height / 2 + Math.sin(a) * r.height / 2;
      const far = 14 + Math.random() * 20;
      Object.assign(s.style, { left: `${x}px`, top: `${y}px`, background: colors[i % 3] });
      box.append(s);
      s.animate([{ translate: '0 0', scale: 1, opacity: 1 }, { translate: `${Math.cos(a) * far}px ${Math.sin(a) * far}px`, scale: .2, opacity: 0 }],
        { duration: 420 + Math.random() * 160, easing: 'cubic-bezier(.15,.8,.3,1)', fill: 'forwards' });
    }
    document.body.append(box); setTimeout(() => box.remove(), 650);
  };
  function onUp() {
    cancelHold(); detach();
    if (!dragging) return;
    dragging = false; cancelAnimationFrame(raf);
    const fromY = dy, fromR = -1 + tilt;
    card.classList.remove('is-dragging');
    card.style.translate = card.style.rotate = '';
    dropFx('drag-charge'); dropFx('drag-pos');
    document.body.classList.remove('is-reordering');
    dragEndedAt = Date.now();
    // Apoyar el dedo sobre el nombre no debe terminar con el teclado abierto.
    setTimeout(() => { if (card.contains(document.activeElement)) document.activeElement.blur(); }, 0);
    buzz([8, 40, 14]);
    if (!calm()) {
      card.animate([
        { translate: `0 ${fromY}px`, rotate: `${fromR}deg`, scale: 1.04 },
        { translate: '0 0', rotate: '0deg', scale: '1.05 .9', offset: .5 },
        { scale: '.98 1.04', offset: .78 },
        { translate: '0 0', rotate: '0deg', scale: 1 }], { duration: 380, easing: 'cubic-bezier(.25,1,.5,1)' });
      setTimeout(burst, 150);
    }
    onDrop?.();
    hintReorderDone();
  }
  // Dónde se puede agarrar: la plegada, en cualquier parte; la abierta (si se
  // puede plegar), fuera de las series, botones y campos, salvo el nombre
  // mientras no lo estés escribiendo.
  const grabbable = e => {
    if (e.button > 0) return false;
    if (card.classList.contains('is-collapsed')) return !e.target.closest('button, input');
    if (!fold || e.target.closest('button, .set-row, .ac-panel, .card-tip, select, textarea')) return false;
    const field = e.target.closest('input');
    return !field || (field.classList.contains('exercise-name') && document.activeElement !== field);
  };
  // El menú del toque largo (copiar, seleccionar) taparía el despegue.
  card.addEventListener('contextmenu', e => { if (holdTimer || dragging) e.preventDefault(); });
  card.addEventListener('click', e => { if (Date.now() - dragEndedAt < 300) { e.preventDefault(); e.stopPropagation(); } }, true);
  card.addEventListener('pointerdown', e => {
    if (!grabbable(e)) return;
    startY = e.clientY; startPage = e.clientY + scrollY;
    detach();
    window.addEventListener('touchmove', blockTouch, { passive: false });
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    clearTimeout(showTimer);
    showTimer = setTimeout(() => { card.classList.add('is-charging'); fxEl('drag-charge'); }, REORDER_SHOW);
    holdTimer = setTimeout(lift, REORDER_HOLD);
  });
  return () => Date.now() - dragEndedAt < 300;
}
// Autocompletado propio de nombres de movimiento (reemplaza el datalist nativo,
// de estilo pobre). Lo comparten CAPTURAR y el editor de RUTINAS.
function nameAutocomplete(input, panel, onPick) {
  const hide = () => { panel.hidden = true; input.setAttribute('aria-expanded', 'false'); };
  const render = () => {
    const term = input.value.trim().toLowerCase();
    const items = exerciseNames().filter(n => n.toLowerCase().includes(term)).slice(0, 8);
    if (!items.length || (items.length === 1 && items[0].toLowerCase() === term)) { hide(); return; }
    panel.innerHTML = items.map(n => `<button type="button" class="ac-option" role="option">${escapeHtml(n)}</button>`).join('');
    $$('.ac-option', panel).forEach(b => b.onclick = () => { input.value = b.textContent; hide(); onPick(); });
    panel.hidden = false; input.setAttribute('aria-expanded', 'true');
  };
  input.addEventListener('focus', render);
  input.addEventListener('keydown', e => { if (e.key === 'Escape') hide(); });
  return { render, hide: () => setTimeout(hide, 150) }; // el clic en una opción llega después del blur
}
function refreshSetNumbers(card) { $$('.set-number',card).forEach((n,i)=>n.textContent=String(i+1)); }
// Estados derivados de los datos, nunca marcados a mano: `is-ready` (todas las
// series con valores → el botón PLEGAR se enciende) e `is-done` (alguna serie
// con valores → el movimiento cuenta como trabajado). Sin estado manual no
// existe el movimiento "hecho" sin nada registrado.
function refreshReady(card) {
  const rows = $$('.set-row', card);
  card.classList.toggle('is-ready', rows.length > 0 && rows.every(r => r.classList.contains('is-filled')));
  card.classList.toggle('is-done', rows.some(r => String($('.set-weight',r).value).trim() || String($('.set-reps',r).value).trim()));
  // Pintura derivada, sin estado propio: anillo hechas/total, la primera serie
  // sin completar como actual y las completadas que superan el récord (en kg).
  const done = rows.filter(r => r.classList.contains('is-filled')).length;
  const ring = $('.ex-ring', card);
  if (ring) {
    ring.style.setProperty('--v', String(rows.length ? Math.round(done / rows.length * 100) : 0));
    $('.ex-ring-n', ring).textContent = `${done}/${rows.length}`;
  }
  const current = rows.find(r => !r.classList.contains('is-filled'));
  rows.forEach(r => r.classList.toggle('is-current', r === current));
  const pr = maxWeightFor($('.exercise-name', card)?.value || '');
  rows.forEach(r => r.classList.toggle('is-pr', pr > 0 && r.classList.contains('is-filled') && fromDisplay(num($('.set-weight', r).value)) > pr));
  if (card.classList.contains('is-ready')) paintNext(card);
}
const AUTOREST_KEY = 'loadout-autorest';
// Serie recién completada (sin reps → con reps). La app contesta: un pop en el
// nº, una vibración corta y, si está activo, arranca el descanso, que es lo que
// viene después de cada serie y ya no cuesta un toque aparte. En un día pasado
// no hay descanso que medir: se está pasando en limpio.
function onSetDone(row) {
  const n = $('.set-number', row);
  n.classList.remove('just-filled'); void n.offsetWidth; n.classList.add('just-filled');
  if (navigator.vibrate && localStorage.getItem('loadout-vibrate') !== 'off') navigator.vibrate(10);
  if (isLive()) {
    (activeSession._times ||= []).push(Date.now()); saveDraft();
  }
  if (localStorage.getItem(AUTOREST_KEY) === 'off' || !(isLive() || activeSession?.date === todayKey())) return;
  startRest();
  const timer = $('#restTimer');
  timer.classList.remove('just-started'); void timer.offsetWidth; timer.classList.add('just-started');
}
// --- Cuánto duró la sesión --------------------------------------------------
// Cada serie marcada como hecha deja su hora en `_times` (solo hoy: un día pasado
// se está pasando en limpio). La duración va de la primera a la última serie; lo
// que pasa después (camarín, Finalizar) no cuenta. Un hueco de más de una hora
// entre dos series tampoco: el borrador quedó abierto y se siguió otro día.
const GAP_MS = 3600e3;
// atajo: menos de 5 min no se guarda (series marcadas de corrido al pasar en limpio
// lo de hoy); si alguien entrena de verdad menos que eso, bajar el umbral.
const MIN_SESSION_S = 300;
// Milisegundos entrenados. Con `now`, suma lo que corre desde la última serie
// mientras no pase de una hora (el reloj en vivo).
function activeMs(times, now) {
  const ts = (Array.isArray(times) ? times : []).filter(Number.isFinite).sort((a, b) => a - b);
  let ms = 0;
  for (let i = 1; i < ts.length; i++) { const d = ts[i] - ts[i-1]; if (d <= GAP_MS) ms += d; }
  if (now != null && ts.length) { const d = now - ts.at(-1); if (d >= 0 && d <= GAP_MS) ms += d; }
  return ms;
}
// Lo que queda guardado en la sesión, o null si no hay nada que valga la pena.
function sessionTiming(times) {
  const ts = (Array.isArray(times) ? times : []).filter(Number.isFinite).sort((a, b) => a - b);
  if (ts.length < 2) return null;
  const durationSec = Math.round(activeMs(ts) / 1000);
  if (durationSec < MIN_SESSION_S) return null;
  return { startedAt: new Date(ts[0]).toISOString(), endedAt: new Date(ts.at(-1)).toISOString(), durationSec };
}
// "1 h 07 min" / "48 min"; corto: "1 h 07" / "48 min".
function fmtDur(sec, short = false) {
  const m = Math.round(sec / 60), h = Math.floor(m / 60), mm = String(m % 60).padStart(2, '0');
  return h ? t(short ? 'dur.hmShort' : 'dur.hm', { h, m: mm }) : t('dur.m', { m });
}
// Reloj en vivo: "47:12", "1:05:30".
function fmtClock(ms) {
  const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
// En español 24 h ("19:05"): es-CO daría "07:05 p. m.", largo para la franja.
const fmtHour = iso => new Intl.DateTimeFormat(dateLocale(), getLang() === 'en' ? { hour: 'numeric', minute: '2-digit' } : { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));
// Contra la última vez que hiciste esa rutina con tiempo guardado: {text, d} o null.
function durDelta(s) {
  const key = (s.name || '').trim().toLowerCase();
  if (!key || !s.durationSec) return null;
  const p = sessions.filter(x => x.id !== s.id && x.date < s.date && x.durationSec && (x.name || '').trim().toLowerCase() === key)
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  if (!p) return null;
  const d = Math.round(s.durationSec / 60) - Math.round(p.durationSec / 60);
  return { d, date: p.date, text: d ? t(d > 0 ? 'dur.more' : 'dur.less', { n: Math.abs(d) }) : t('dur.same') };
}
// El siguiente movimiento que falta: primero hacia abajo, después desde arriba.
function nextPending(card) {
  const list = cards(), i = list.indexOf(card);
  const pending = c => c !== card && !c.classList.contains('is-ready');
  return list.slice(i + 1).find(pending) || list.slice(0, Math.max(i, 0)).find(pending) || null;
}
// Al completar un movimiento aparece, al pie, a dónde ir: el siguiente por su
// nombre o, si ya no falta nada, finalizar. Antes había que plegar con la flecha
// y buscar el próximo a mano. No avanza solo: podías querer una serie extra.
function paintNext(card) {
  const btn = $('.next-exercise', card); if (!btn) return;
  const next = nextPending(card), name = next && $('.exercise-name', next).value.trim();
  btn.textContent = !next ? `${t('session.finish')} ↗`
    : name ? t('exercise.next', { name: name.toUpperCase() }) : t('exercise.nextUnnamed');
}
// Resumen compacto que se muestra cuando el movimiento está colapsado/terminado.
function exerciseSummaryText(card) {
  // El resumen solo afirma lo tecleado: al guardar, las series vacías se
  // descartan, así que mostrarlas como hechas era prometer algo que no queda.
  // Sin nada tecleado se muestra el plan, pero nombrado como objetivo.
  const rows=$$('.set-row',card);
  const join=sets=>sets.map(s=>pairLabel(s.w,s.reps)).join(' · ');
  const typed=rows.map(r=>({ w:num($('.set-weight',r).value)||0, reps:num($('.set-reps',r).value)||0 })).filter(s=>s.w||s.reps);
  if (typed.length) return join(typed);
  // El objetivo es lo mismo que se sugiere serie por serie (y se estampa al tocar).
  const ref=refFor($('.exercise-name',card).value);
  const target=rows.map(r=>suggestionFor(card,r,ref)).filter(Boolean).map(s=>({w:toDisplay(s.w), reps:s.reps}));
  return target.length ? t('exercise.goal',{sets:join(target)}) : t('exercise.noSets');
}
// Objetivo de una fila (dataset, en kg). null si la fila no trae plan.
// Un objetivo sacado del historial de un movimiento (`targetFor`) no vale para
// otro: al renombrar "Aperturas" a "Press Arnold" seguía proponiendo 12×12 de
// las aperturas. No se borra, se ignora — si vuelves al nombre, vuelve a valer.
function rowTarget(r, key) {
  const f = r.dataset.targetFor;
  if (f && key !== undefined && f !== key) return null;
  const w = r.dataset.targetWeight != null ? num(r.dataset.targetWeight) : 0;
  const reps = r.dataset.targetReps != null ? num(r.dataset.targetReps) : 0;
  return (w || reps) ? { w, reps } : null;
}
// Plegado y "terminado" eran lo mismo, y por eso una rutina recién cargada ya
// se contaba entera como hecha. Ahora son dos cosas: `is-collapsed` es dónde
// estás parado (lo mueve el acordeón) y `is-done` es lo que ya trabajaste.
function setCollapsed(card, collapsed) {
  card.classList.toggle('is-collapsed', collapsed);
  setTimeout(paintReorderHint, 0);
  const summary=$('.exercise-summary',card);
  summary.hidden=!collapsed; if(collapsed) summary.textContent=exerciseSummaryText(card);
  const btn=$('.collapse-exercise',card);
  const label=t(collapsed?'exercise.expand':'exercise.collapse');
  btn.title=label; btn.setAttribute('aria-label',label);
}
// Un solo movimiento abierto a la vez: con seis ejercicios desplegados el móvil
// era un scroll interminable y se perdía de vista en cuál estabas.
function openOnly(card) {
  cards().forEach(c => { if (c !== card) setCollapsed(c, true); });
  if (card) { setCollapsed(card, false); paintNext(card); }
  return card;
}
// Al entrar a una sesión siempre queda uno listo para escribir: el primero que
// falta. Si ya está todo hecho, no se abre ninguno.
function openFirstPending() {
  openOnly(cards().find(c => !c.classList.contains('is-done')) || null);
}
function addExercise(data = {}) {
  if(emptyEl()) emptyEl().hidden = true;
  const card = $('#exerciseTemplate').content.firstElementChild.cloneNode(true); $('.exercise-name',card).value = data.name || '';
  // Lo que llega ya armado (rutina, plan, borrador) conserva sus series: solo
  // un nombre tecleado aquí toma las de la última vez (ver matchLastSetCount).
  card.dataset.sizedFor = exKey(data.name);
  $('.exercise-name',card).placeholder = t('exercise.namePlaceholder');
  $('.remove-exercise',card).title = t('exercise.removeTitle');
  $('.remove-exercise',card).textContent = t('exercise.remove');
  $('.collapse-exercise',card).title = t('exercise.collapse');
  $$('.set-labels span',card).forEach((el,i)=>{ el.textContent = [t('set.label.set'),t('set.label.prev'),t('set.label.load',{unit:unitLabel()}),t('set.label.reps'),''][i] ?? ''; });
  $('.add-set',card).textContent = t('set.add');
  (data.sets?.length ? data.sets : [{}]).forEach(s=>addSet(card,s));
  const nameInput = $('.exercise-name',card);
  const ac = nameAutocomplete(nameInput, $('.ac-panel',card), () => { updateLast(card); matchLastSetCount(card); saveDraft(); });
  nameInput.oninput = () => { updateLast(card); ac.render(); };
  nameInput.onblur = () => { updateLast(card); matchLastSetCount(card); saveDraft(); ac.hide(); };
  // La serie nueva llega VACIA, con la anterior de objetivo: agregarla no es
  // haberla hecho. Se confirma con un toque en su numero, como todas las demas.
  $('.add-set',card).onclick = () => {
    const last = $$('.set-row',card).at(-1);
    const vals = {};
    if (last) {
      // Hereda lo tecleado arriba; si arriba no se tecleó nada, lo que se le
      // sugería (lo que se ve en su ANT.), no un objetivo oculto en la fila.
      const typedW = String($('.set-weight',last).value).trim(), typedR = String($('.set-reps',last).value).trim();
      const sg = suggestionFor(card, last);
      const tw = typedW ? fromDisplay(num(typedW)) : sg ? sg.w : null;
      const tr = typedR ? num(typedR) : sg ? sg.reps : null;
      if (tw != null) vals.targetWeight = tw;
      if (tr != null) vals.targetReps = tr;
      if (!typedW && !typedR && sg) vals.targetFor = exKey(nameInput.value);
    }
    addSet(card, vals); updateLast(card); saveDraft();
  };
  $('.remove-exercise',card).onclick = () => {
    const after = card.nextSibling, name = $('.exercise-name',card).value.trim();
    card.remove(); if(!listEl().children.length && emptyEl()) emptyEl().hidden=false; paintReorderHint(); saveDraft();
    showToast(name ? t('exercise.removedNamed', { name }) : t('exercise.removed'), { action: t('toast.undo'), ms: 5000, onAction: () => {
      listEl().insertBefore(card, after?.parentElement === listEl() ? after : null);
      if (emptyEl()) emptyEl().hidden = true;
      openOnly(card); paintReorderHint(); saveDraft();
    }});
  };
  $('.collapse-exercise',card).onclick = e => {
    e.stopPropagation();
    if (card.classList.contains('is-collapsed')) openOnly(card); else setCollapsed(card, true);
    saveDraft();
  };
  // stopPropagation: la tarjeta ya quedó plegada cuando el clic le llega, y su
  // propio listener ("tocar la plegada la abre") la volvería a abrir.
  $('.next-exercise',card).onclick = e => {
    e.stopPropagation();
    const next = nextPending(card);
    if (!next) { finishSession(); return; }
    openOnly(next); saveDraft();
    setTimeout(() => next.scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' }), reducedMotion() ? 0 : 240);
  };
  const justDropped = enableReorder(card, listEl(), saveDraft, c => setCollapsed(c, true));
  // Tocar la tarjeta plegada en cualquier parte la abre y pliega las demás: en
  // el gimnasio se apunta con el pulgar, apuntarle a la flecha es pedir mucho.
  card.addEventListener('click', e => {
    if (!card.classList.contains('is-collapsed')) return;
    if (e.target.closest('.collapse-exercise, .remove-exercise')) return;
    if (justDropped()) return; // acaba de soltarse tras reordenar
    openOnly(card);
    saveDraft();
  });
  listEl().append(card); updateLast(card);
  setCollapsed(card, true); // quién queda abierto lo decide el acordeón; "hecho" se deriva de los valores
  return card;
}
// Deja los pesos en la unidad activa para pintarlos. La sesión puede venir del
// historial (números en kg) o de un borrador (texto tecleado en `_unit`).
function exercisesForRender(session) {
  const src = session._draft ? (session._unit === 'lb' ? 'lb' : 'kg') : null;
  return (session.exercises || []).map(e => ({
    ...e,
    sets: (e.sets || []).map(s => ({
      ...s,
      weight: s.weight === '' || s.weight == null ? ''
        : src === null ? toDisplay(s.weight)
        : src === unit() ? s.weight
        : toDisplay(fromUnit(num(s.weight), src)),
    })),
  }));
}
function renderActiveSession() {
  if (toastHasAction) hideToast();
  restoring = true;
  // Siempre pinta la lista de CAPTURAR, aunque haya una edición abierta encima.
  const prevEdit = editingSession; editingSession = null;
  $('#exerciseList').innerHTML=''; $('#sessionEmpty').hidden = true;
  if (!activeSession) activeSession = makeSession();
  paintSessionChrome();
  $('#sessionName').value = activeSession.name || '';
  paintRoutineHead();
  $('#sessionDate').value = activeSession.date || todayKey();
  refreshDatalists();
  if (!activeSession.exercises.length) { $('#sessionEmpty').hidden = false; }
  else { exercisesForRender(activeSession).forEach(e=>addExercise(e)); openFirstPending(); }
  editingSession = prevEdit;
  restoring = false;
  renderLiveSummary();
}
// Editar un entrenamiento ya guardado se veía igual que empezar uno nuevo, y el
// botón seguía diciendo "finalizar": parecía que iba a crear otro registro. Acá
// se marca el encabezado y se cambia la etiqueta a "guardar cambios".
// Se escribe también data-i18n para que un cambio de idioma no lo pise.
function paintSessionChrome() {
  const title = $('#sessionTitle');
  // CAPTURAR ya no edita nada: siempre es el entrenamiento que estás anotando.
  title.textContent = captureMode === 'cardio' ? t('cardio.title') : t('session.current');
  $('#sessionEyebrow').dataset.i18n = 'session.eyebrow';
  $('#sessionEyebrow').textContent = t('session.eyebrow');
  $('#finishSessionLabel').dataset.i18n = 'session.finish';
  $('#finishSessionLabel').textContent = t('session.finish');
  $('#resumeBanner').hidden = !activeSession?._resumes;
  paintDateChip();
}
// La fecha deja de ser un campo que se cambia sin querer: es un sello. Si no es
// hoy se pinta en rojo y aparece la × para volver, porque anotar en otro día es
// legítimo pero tiene que verse todo el tiempo.
function paintDateChip() {
  const chip = $('#sessionDateChip'), label = $('#sessionDateLabel'), reset = $('#sessionDateReset');
  if (!chip) return;
  const d = activeSession?.date || todayKey(), hoy = d === todayKey();
  label.textContent = hoy ? t('session.today') : dateShort(d);
  chip.classList.toggle('is-past', !hoy);
  reset.hidden = hoy;
  reset.title = t('session.backToToday');
  $('#sessionDate').max = todayKey(); // registrar el futuro no tiene sentido
  // Anotar en otro día es legítimo pero no puede pasar desapercibido: franja
  // arriba, fecha en el botón de guardar y el día marcado en la semana.
  const banner = $('#pastBanner');
  if (banner) { banner.hidden = hoy; $('#pastBannerDate').textContent = t('session.registering', { date: dateWeekday(d) }); }
  const fd = $('#finishSessionDate');
  if (fd) { fd.hidden = hoy; fd.textContent = ` · ${dateShort(d).toUpperCase()}`; }
  paintPickedDay();
}
function paintPickedDay() {
  const d = activeSession?.date, hoy = !d || d === todayKey();
  $$('#streakWeek .wd, #homeWrow .hw-c, #homeHeat .hh-c[data-date]').forEach(b => b.classList.toggle('is-picked', !hoy && b.dataset.date === d));
}
// Única puerta para cambiar el día de la captura (chip, ×, franja, semana).
// `_datePicked` distingue un día elegido del "hoy" con que nace toda sesión:
// nada automático puede devolver a hoy una fecha que eligió la persona.
function setSessionDate(key) {
  if (!activeSession || !key) return;
  activeSession.date = key;
  if (key === todayKey()) delete activeSession._datePicked; else activeSession._datePicked = true;
  $('#sessionDate').value = key;
  paintDateChip(); cards().forEach(updateLast); saveDraft();
}
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
// Panel lateral en vivo (desktop) / resumen sobre "Finalizar" (móvil).
// ¿Corre el reloj? Hay series marcadas y la última fue hace menos de una hora.
const clockRunning = () => { const ts = activeSession?._times; return !!ts?.length && Date.now() - Math.max(...ts) <= GAP_MS; };
// Un tic por segundo: solo toca el número (repintar todo el panel cada segundo sobra).
setInterval(() => {
  const el = document.getElementById('lsClock'); if (!el || document.hidden || editingSession) return;
  el.textContent = fmtClock(activeMs(activeSession?._times, Date.now()));
  const dot = document.getElementById('lsDot'); if (dot) dot.hidden = !clockRunning();
}, 1000);
function renderLiveSummary() {
  const root = $('#liveSummary'); if (!root || editingSession) return; // el panel en vivo es de CAPTURAR
  const list = cards();
  const nf = n => Math.round(n).toLocaleString(dateLocale());
  // Solo lo tecleado: el objetivo pendiente no es tonelaje levantado.
  const hs = headStats(list), vol = hs.vol;
  const hc = $('#headCount');
  if (hc) { hc.textContent = t('head.count', { done: hs.done, total: hs.total, kg: nf(vol), unit: unitLabel() });
    $('#headBar').style.setProperty('--p', hs.total ? hs.done / hs.total : 0); }
  syncChrome();
  if (!list.length) { root.hidden = true; return; }
  let done = 0, sets = 0;
  list.forEach(card => {
    if (card.classList.contains('is-done')) done++;
    $$('.set-row', card).forEach(r => {
      if (num($('.set-weight', r).value) || num($('.set-reps', r).value)) sets++;
    });
  });
  root.hidden = false;
  // El reloj de la sesión: arriba a la derecha, desde la primera serie marcada.
  const ts = activeSession?._times, first = ts?.length ? Math.min(...ts) : null;
  const clock = first == null ? '' : `<span class="ls-clock"><b id="lsClock">${fmtClock(activeMs(ts, Date.now()))}</b><small>${t('live.since', { h: fmtHour(first) })}</small></span>`;
  root.innerHTML = `<div class="ls-head"><span class="ls-title"><i class="ls-dot" id="lsDot" aria-hidden="true"${clockRunning() ? '' : ' hidden'}></i>${t('live.title')}</span>${clock}</div><div class="ls-grid">`
    + `<div class="ls-cell"><b>${done}/${list.length}</b><i>${t('live.moves')}</i></div>`
    + `<div class="ls-cell"><b>${sets}</b><i>${t('live.sets')}</i></div>`
    + `<div class="ls-cell"><b>${nf(vol)}<em style="font-style:normal;font-size:.6em;color:var(--muted)"> ${unitLabel()}</em></b><i>${t('live.volume')}</i></div>`
    + `</div>`;
}
function collectSession() {
  // Lo tecleado está en la unidad activa; al historial va siempre en kg.
  const exercises = cards().map(card => ({name:$('.exercise-name',card).value.trim(), sets:$$('.set-row',card).map(r=>({weight:fromDisplay(num($('.set-weight',r).value)),reps:num($('.set-reps',r).value)})).filter(s=>s.weight||s.reps)})).filter(e=>e.name && e.sets.length);
  // `_draft`/`_unit` son marcas del borrador: no deben acabar en el historial, o
  // al reabrir la sesión sus kilos se releerían como si fueran otra unidad.
  // `_times` (la hora de cada serie) se resume en inicio, fin y duración.
  const {_draft, _unit, _datePicked, _times, _resumes, _savedAt, ...base} = activeSession || {};
  const timing = !_datePicked && sessionTiming(_times);
  // Retomada: empezó cuando empezó la primera vez.
  if (timing && base.startedAt && base.startedAt < timing.startedAt) timing.startedAt = base.startedAt;
  return {...base, ...(timing || {}), name:$('#sessionName').value.trim(), exercises};
}
async function finishSession() {
  const entry=collectSession(); if(!entry.exercises.length){ await showAlert(t('session.needExercise')); return; }
  const draft = collectDraft();
  // Retomada: actualiza la guardada. Si no, CAPTURAR solo crea: un id que ya está en
  // el historial es un borrador viejo de cuando editar y capturar compartían pantalla.
  if (activeSession._resumes) { entry.resumed = [...(entry.resumed || []), entry.id]; entry.id = activeSession._resumes; }
  else if (sessions.some(x => x.id === entry.id)) entry.id = crypto.randomUUID();
  const changed = routineChanged(entry); // antes de guardar: después, la "vez anterior" sería esta
  entry.updatedAt=new Date().toISOString(); // sella la edición para resolver conflictos al fusionar con Drive
  const index=sessions.findIndex(s=>s.id===entry.id); if(index>=0)sessions[index]=entry;else sessions.push(entry); save(); clearDraft();
  localStorage.setItem(FINISHED_KEY, JSON.stringify({ id: entry.id, stamp: entry.updatedAt, draft }));
  activeSession=makeSession(); renderActiveSession(); updateDashboard(); stopRest();
  finishUpload = window.driveAutoSync?.();
  if (summaryOf(entry).prs.length && navigator.vibrate && localStorage.getItem('loadout-vibrate') !== 'off') navigator.vibrate([30, 40, 30]);
  openSummary(entry.id, changed);
}
let finishUpload = null;
// --- Resumen de una sesión --------------------------------------------------
// Qué pasó en `entry` contra lo que había antes de ella. Cada movimiento lleva una
// marca: récord, más peso, más reps, igual, menos… `beat` = superó la última vez
// (con las reglas de compareSets). No cuentan en el total los nuevos, los que
// vuelven de un parón ni los más livianos: no se pueden comparar.
function summaryOf(entry, list = sessions) {
  const before = list.filter(s => s.id !== entry.id && (s.date < entry.date || (s.date === entry.date && (s.updatedAt || '') < (entry.updatedAt || ''))))
    .sort((a, b) => b.date.localeCompare(a.date) || (b.updatedAt || '').localeCompare(a.updatedAt || ''))
    .map(s => ({ date: s.date, moves: groupByKey(s.exercises) }));
  const rows = groupByKey(entry.exercises).map(({ key, name, sets }) => {
    const hist = before.map(b => ({ date: b.date, sets: b.moves.find(m => m.key === key)?.sets })).filter(h => h.sets);
    const last = hist[0], c = last ? compareSets(last.sets, sets) : null;
    // Con carga manda el peso; sin ella, las repeticiones (igual que en RÉCORDS).
    const loaded = sets.some(x => x.weight > 0), mark = l => Math.max(0, ...l.map(x => (loaded ? x.weight : x.reps) || 0));
    const now = mark(sets), was = Math.max(0, ...hist.map(h => mark(h.sets))), pr = was > 0 && now > was + (loaded ? SAME_KG : 0);
    const fair = !!c && c.kind !== 'lighter' && gapDays(last.date, entry.date) <= PROGRESS_MAX_GAP_DAYS;
    const beat = pr || (fair && c.done && (c.kind === 'more' || (c.kind === 'heavier' && !c.low)));
    return { name, loaded, now, was, pr, beat, fair: fair || pr, kind: pr ? 'pr' : c?.kind || 'first', delta: c?.delta || 0, kg: c ? c.to - c.from : 0 };
  });
  const rel = x => (x.now - x.was) / x.was, prs = rows.filter(x => x.pr).sort((a, b) => rel(b) - rel(a));
  const best = prs[0] || rows.filter(x => x.beat && x.kind === 'heavier').sort((a, b) => b.kg - a.kg)[0]
    || rows.filter(x => x.beat).sort((a, b) => b.delta - a.delta)[0] || null;
  return { rows, prs, best, beaten: rows.filter(x => x.beat).length, total: rows.filter(x => x.fair).length,
    sets: entry.exercises.reduce((n, e) => n + e.sets.filter(x => x.reps > 0).length, 0), volume: sessionVolume(entry) };
}
const setsLabel = n => `${n} ${t(n === 1 ? 'day.statSet1' : 'day.statSets')}`;
const repsLabel = n => t(Math.abs(n) === 1 ? 'sum.rep' : 'sum.reps', { n: Math.abs(n) });
function openSummary(id, changed) { navGo({ tab: 'session', sum: id, changed }); }
function renderSummary() {
  const s = sessions.find(x => x.id === nav.cur.sum), root = $('#summaryBody'); if (!s || !root) return;
  const m = summaryOf(s), b = m.best, name = (s.name || '').trim() || t('history.unnamed');
  const big = (n, u) => `<div class="sm-big">${escapeHtml(n)}<small>${escapeHtml(u)}</small></div>`;
  let hero;
  if (b?.pr) hero = `<p>★ ${t('sum.pr')}</p>${big(b.loaded ? nfN(b.now) : b.now, b.loaded ? unitLabel() : t('set.repsPlaceholder'))}<p>${escapeHtml(t('sum.prWas', { name: b.name, was: b.loaded ? nfW(b.was) : repsLabel(b.was) }))}</p>`;
  else if (b?.kind === 'heavier') hero = `<p>${t('sum.best')}</p>${big('+' + nfN(b.kg), unitLabel())}<p>${escapeHtml(b.name)}</p>`;
  else if (b) hero = `<p>${t('sum.best')}</p>${big('+' + b.delta, t(b.delta === 1 ? 'sum.repU' : 'set.repsPlaceholder'))}<p>${escapeHtml(b.name)}${b.loaded ? `, ${nfW(b.now)}` : ''}</p>`;
  else hero = `<p>${t('sum.done')}</p>${s.durationSec ? big(Math.round(s.durationSec / 60), 'min') : big(m.sets, t(m.sets === 1 ? 'day.statSet1' : 'day.statSets'))}<p>${escapeHtml(name)}</p>`;
  const vol = m.volume ? `${Math.round(toDisplay(m.volume)).toLocaleString(dateLocale())} ${unitLabel()}` : '';
  const line = escapeHtml(name) + (s.durationSec ? ` ${t('sum.in')} <em>${fmtDur(s.durationSec)}</em>` : '') + `: ${setsLabel(m.sets)}` + (vol ? ` ${t('sum.and')} <em>${vol}</em>` : '') + '.'
    + (m.beaten ? ` ${t('sum.beat', { n: m.beaten, total: m.total })}` : '');
  const tag = x => x.pr ? ['pr', `★ ${t('sum.record')}`]
    : x.kind === 'first' ? ['', t('sum.first')] : x.kind === 'lighter' ? ['', t('sum.lighter')] : x.kind === 'same' ? ['', t('sum.same')]
    : x.kind === 'heavier' ? [x.beat ? 'up' : '', `+${nfW(x.kg)}`]
    : x.kind === 'more' ? [x.beat ? 'up' : '', `+${repsLabel(x.delta)}`] : ['dn', `−${repsLabel(x.delta)}`];
  root.innerHTML = `<h2 class="sm-saved" id="summaryTitle"><span aria-hidden="true">✓</span>${t('sum.saved')} · ${escapeHtml(dateWeekdayLong(s.date))}</h2>`
    + `<div class="sm-hero${b?.pr ? ' is-pr' : ''}">${hero}</div><p class="sm-line">${line}</p>`
    + `<h3 class="sm-h">${t('sum.each')}</h3>${m.rows.map(x => { const [k, txt] = tag(x); return `<div class="sm-mv"><span>${escapeHtml(x.name)}</span><b class="${k}">${escapeHtml(txt)}</b></div>`; }).join('')}`;
  $('#summaryResume').hidden = !canResume(s);
  const save = $('#summarySave'); save.hidden = !nav.cur.changed;
  save.onclick = async () => { if (await saveAsRoutine(s.name, planFromSession(s.exercises))) { nav.cur.changed = false; save.hidden = true; } };
  $('#summaryResume').onclick = () => resumeSession(s.id);
}
// Se espera a la subida ANTES de avisar del respaldo: si acaba de respaldar, no
// tiene sentido abrir un diálogo diciendo que no lo hizo.
async function closeSummary() {
  navBack(); const up = finishUpload; finishUpload = null;
  if (!up) return window.backupNagIfNeeded?.();
  await Promise.resolve(up).catch(()=>{}); await window.backupNagIfNeeded?.();
}
// --- Analítica para la barra de indicadores y récords ----------------------
const daysAgo = key => Math.round((new Date(todayKey()+'T12:00')-new Date(key+'T12:00'))/86400000);
const mondayKey = d => { const x=new Date(d); x.setDate(x.getDate()-((x.getDay()+6)%7)); return `${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}-${String(x.getDate()).padStart(2,'0')}`; };
// Movimiento estrella: el que aparece en más sesiones (conserva su forma original).
function starLift() {
  const freq=new Map(), label=new Map();
  sessions.forEach(s=>{ new Set(s.exercises.map(e=>exKey(e.name)).filter(Boolean)).forEach(k=>freq.set(k,(freq.get(k)||0)+1));
    s.exercises.forEach(e=>{ const k=exKey(e.name); if(k&&!label.has(k)) label.set(k,e.name.trim()); }); });
  let key=null,c=0; freq.forEach((v,k)=>{ if(v>c){c=v;key=k;} });
  return key ? {key, name:label.get(key)} : null;
}
function exerciseRecords(key) {
  return [...sessions].sort((a,b)=>a.date.localeCompare(b.date))
    .flatMap(s=>s.exercises.filter(e=>exKey(e.name)===key).map(e=>({date:s.date, e1rm:Math.max(0,...e.sets.map(e1rm))})))
    .filter(r=>r.e1rm>0);
}
// Tendencia de fuerza del movimiento estrella: e1RM actual vs ~30 días antes.
function strengthTrend() {
  const star=starLift(); if(!star) return null;
  const recs=exerciseRecords(star.key); if(!recs.length) return null;
  const last=recs.at(-1);
  if(recs.length<2) return {name:star.name, e1rm:last.e1rm, pct:null};
  const targetTime=new Date(last.date+'T12:00').getTime()-30*86400000;
  let base=recs[0];
  for(const r of recs){ if(new Date(r.date+'T12:00').getTime()<=targetTime) base=r; }
  const pct=base.e1rm>0 ? Math.round((last.e1rm-base.e1rm)/base.e1rm*100) : null;
  return {name:star.name, e1rm:last.e1rm, pct};
}
// Constancia = haber entrenado, sea fuerza o cardio. Un día de patineta cuenta
// igual que uno de barra: si no, la racha castigaría por hacer cardio.
const trainedDates = () => [...sessions.map(s=>s.date), ...cardio.map(c=>c.date)].filter(Boolean);
// Semana actual (lunes→domingo) con inicial del día, marcando hoy y futuros.
// Cada día además dice de qué fue: fuerza, cardio o las dos cosas.
function weekStrip() {
  const letters=t('week.days').split(' ');
  const today=new Date(), tKey=todayKey();
  const monday=new Date(today); monday.setDate(today.getDate()-((today.getDay()+6)%7));
  const lifted=new Set(sessions.map(s=>s.date).filter(Boolean));
  const moved=new Set(cardio.map(c=>c.date).filter(Boolean));
  const days=[];
  for(let i=0;i<7;i++){ const d=new Date(monday); d.setDate(monday.getDate()+i); const key=keyOf(d);
    const s=lifted.has(key), c=moved.has(key);
    days.push({ key, letter:letters[i]||'', trained:s||c, kind: s&&c?'both':s?'strength':c?'cardio':null,
                isToday:key===tKey, future:key>tKey }); }
  return days;
}
// Racha: semanas consecutivas (lun-dom) con al menos un entrenamiento.
function weekStreak() {
  const weeks=new Set(trainedDates().map(d=>mondayKey(new Date(d+'T12:00'))));
  let streak=0; const cur=new Date();
  while(weeks.has(mondayKey(cur))){ streak++; cur.setDate(cur.getDate()-7); }
  return streak;
}
// Días distintos entrenados en cada una de las últimas `n` semanas (lun-dom),
// de la más vieja a la actual. Una semana sin entrenar va con 0, no se salta.
function weeksFrom(dates, n=8, now=new Date()) {
  const byWeek=new Map();
  for(const d of new Set(dates)){ const k=mondayKey(new Date(d+'T12:00')); byWeek.set(k,(byWeek.get(k)||0)+1); }
  const out=[];
  for(let i=n-1;i>=0;i--){ const d=new Date(now); d.setDate(d.getDate()-7*i); const m=mondayKey(d); out.push({monday:m, count:byWeek.get(m)||0}); }
  return out;
}
const weeksHistory = (n=8, now=new Date()) => weeksFrom(trainedDates(), n, now);
// Curva del póster de inicio. No es la misma cuenta que strengthTrend (el
// movimiento estrella contra hace ~30 días, en Progreso): acá entran todos los
// movimientos con carga y 3+ sesiones; en cada fecha, cada movimiento ya empezado
// aporta su mejor e1RM hasta ahí dividido por el de su primera sesión, y se
// promedia. Son mejores marcas: la curva nunca baja (tampoco cuando se suma un
// movimiento nuevo, que entraría con 0 % y tiraría el promedio hacia abajo).
function strengthCurve(list) {
  const byKey = new Map(), all = new Set();
  for (const s of list || []) { if (!s?.date) continue; all.add(s.date);
    for (const e of s.exercises || []) { const k = exKey(e.name); if (!k) continue;
      const best = Math.max(0, ...(e.sets || []).map(e1rm)); if (!(best > 0)) continue;
      if (!byKey.has(k)) byKey.set(k, new Map());
      const m = byKey.get(k); m.set(s.date, Math.max(m.get(s.date) || 0, best)); } }
  const since = [...all].sort()[0] || null;
  const moves = [...byKey.values()].filter(m => m.size >= 3).map(m => [...m].sort((a, b) => a[0].localeCompare(b[0])));
  if (!moves.length) return { points: [], pct: null, since };
  const start = moves.reduce((a, m) => m[0][0] < a ? m[0][0] : a, moves[0][0][0]);
  const dates = [...all].filter(d => d >= start).sort();
  const st = moves.map(() => ({ i: 0, best: 0 }));
  const points = []; let prev = 0;
  for (const d of dates) { let sum = 0, n = 0;
    moves.forEach((m, j) => { const s = st[j];
      while (s.i < m.length && m[s.i][0] <= d) { s.best = Math.max(s.best, m[s.i][1]); s.i++; }
      if (s.i) { sum += s.best / m[0][1]; n++; } });
    prev = Math.max(prev, n ? (sum / n - 1) * 100 : 0);
    points.push({ date: d, pct: prev }); }
  return { points, pct: Math.round(prev), since };
}
// Próximo hito de racha: cuántas semanas y el domingo de la semana en que se cumple.
const STREAK_MILESTONES = [4, 8, 12, 16, 20, 26, 39, 52, 78, 104];
function nextMilestone(streak, now = new Date()) {
  if (!(streak > 0)) return null;
  const weeks = STREAK_MILESTONES.find(m => m > streak); if (!weeks) return null;
  const sun = new Date(now); sun.setHours(12, 0, 0, 0); sun.setDate(sun.getDate() + (7 - sun.getDay()) % 7 + 7 * (weeks - streak));
  return { weeks, date: keyOf(sun) };
}
// Columnas del mapa de días: últimas 22 semanas, o desde la primera entrenada (mínimo 8).
function heatWeeks(dates, now = new Date()) {
  const cur = mondayKey(now), first = [...dates].sort()[0];
  const span = first ? Math.round((new Date(cur + 'T12:00') - new Date(mondayKey(new Date(first + 'T12:00')) + 'T12:00')) / 6048e5) + 1 : 8;
  const n = Math.min(22, Math.max(8, span)), out = [];
  for (let i = n - 1; i >= 0; i--) { const d = new Date(cur + 'T12:00'); d.setDate(d.getDate() - 7 * i); out.push(keyOf(d)); }
  return out;
}
const monthShort = k => new Date(k + 'T12:00').toLocaleDateString(dateLocale(), { month: 'short' }).replace('.', '');
let homeCurve = null, homeDrawn = false, homeRO = null;
// «Antes de empezar», arriba (renderHome pinta la tarjeta y los chips): la semana
// con la racha fija en la cabecera (#homeWrow), el póster (curva de fuerza) en #homeWeek; el mapa de días, abajo en #homeHeat.
function renderHomePoster() {
  const box = $('#homeWeek'), heat = $('#homeHeat'), wrow = $('#homeWrow'); if (!box || !heat || !wrow) return;
  const dates = trainedDates();
  document.body.classList.toggle('has-poster', dates.length > 0);
  if (!dates.length) { box.innerHTML = ''; heat.innerHTML = ''; wrow.innerHTML = ''; homeCurve = null; return; }
  const n = weekStreak(), curve = strengthCurve(sessions);
  homeCurve = curve.points.length >= 2 ? curve : null;
  const sinceD = curve.since && new Date(curve.since + 'T12:00');
  const month = sinceD ? sinceD.toLocaleDateString(dateLocale(), sinceD.getFullYear() === new Date().getFullYear() ? { month: 'long' } : { month: 'long', year: 'numeric' }) : '';
  const flame = `<svg viewBox="0 0 92 112" aria-hidden="true"><defs><linearGradient id="hpFlame" x1="0" y1="1" x2="0" y2="0"><stop offset="0" style="stop-color:var(--hot)"/><stop offset="1" style="stop-color:var(--gold)"/></linearGradient></defs><path fill="url(#hpFlame)" d="M46 4c6 18 30 30 30 60a30 30 0 0 1-60 0c0-14 7-22 14-28 0 12 6 19 12 19-6-14-6-34 4-51z"/></svg>`;
  // Semana en curso: tocar un día no futuro es anotar ese día (pickWeekDay).
  const kindName = k => t(k === 'both' ? 'streak.both' : k === 'cardio' ? 'capture.cardio' : 'capture.strength');
  const days = weekStrip().map(d => {
    const pick = d.isToday ? t('streak.pickToday') : t('streak.pickDay', { date: dateWeekday(d.key) });
    const label = escapeHtml(d.kind ? `${pick} · ${kindName(d.kind)}` : pick);
    return `<button type="button" class="hw-c${d.kind ? ' is-' + d.kind : ''}${d.isToday ? ' is-today' : ''}" data-date="${d.key}" aria-label="${label}"${d.future ? ' disabled' : ''}><span>${d.letter}</span><i>${Number(d.key.slice(8))}</i></button>`;
  }).join('');
  const streak = n ? `<b>${n}</b><small>${t('home.wk')}</small>` : `<small class="is-cold">${t('home.cold')}</small>`;
  const streakAria = n ? `${n} ${t(n === 1 ? 'home.week1' : 'home.weeks')}` : t('home.cold');
  const week = `<div class="home-wrow"><div class="hw-ds">${days}</div><div class="hw-st" role="img" aria-label="${escapeHtml(streakAria)}">${flame}${streak}</div></div>`;
  const head = homeCurve
    ? `<span class="hp-txt"><span class="hp-big">+${curve.pct}<small> %</small></span><span class="hp-sub">${t('home.since', { m: escapeHtml(month) })}</span></span>`
    : `<span class="hp-txt"><span class="hp-sub">${t('home.noCurve')}</span></span>`;
  const label = homeCurve ? t('home.posterAria', { pct: curve.pct, m: month }) : t('home.noCurve');
  // Mapa: columnas = semanas, filas = lunes→domingo.
  const lifted = new Set(sessions.map(s => s.date)), moved = new Set(cardio.map(c => c.date));
  const weeks = heatWeeks(dates), tKey = todayKey(), curMon = mondayKey(new Date()), letters = t('week.days').split(' ');
  let cells = '<span></span>';
  weeks.forEach((m, i) => { const prev = weeks[i - 1];
    cells += `<em>${!prev || prev.slice(5, 7) !== m.slice(5, 7) ? escapeHtml(monthShort(m)) : ''}</em>`; });
  for (let r = 0; r < 7; r++) {
    cells += `<s>${r % 2 ? '' : letters[r] || ''}</s>`;
    for (const m of weeks) { const d = new Date(m + 'T12:00'); d.setDate(d.getDate() + r); const k = keyOf(d);
      const s = lifted.has(k), c = moved.has(k), kind = s && c ? 'both' : s ? 'strength' : c ? 'cardio' : '';
      const cls = `hh-c${kind ? ' is-' + kind : ''}${k === tKey ? ' is-today' : ''}${k > tKey ? ' is-future' : ''}`;
      if (kind) { const what = t(kind === 'both' ? 'streak.both' : kind === 'cardio' ? 'home.cardio' : 'home.strength');
        cells += `<button type="button" class="${cls}" data-day="${k}" aria-label="${escapeHtml(`${dateWeekday(k)} · ${what}`)}"></button>`; }
      else if (m === curMon && k <= tKey) {
        const lbl = k === tKey ? t('streak.pickToday') : t('streak.pickDay', { date: dateWeekday(k) });
        cells += `<button type="button" class="${cls}" data-date="${k}" aria-label="${escapeHtml(lbl)}"></button>`; }
      else cells += `<i class="${cls}"></i>`; } }
  const ms = nextMilestone(n);
  wrow.innerHTML = week;
  box.innerHTML = `<button type="button" class="home-poster${homeCurve ? '' : ' is-flat'}" aria-label="${escapeHtml(label)}"><svg class="hp-svg" aria-hidden="true"></svg><span class="hp-ov">${head}</span></button>`;
  heat.innerHTML = `<h2 class="home-h">${t('home.heatTitle', { n: weeks.length })}</h2>`
    + `<div class="home-heat" style="--hw:${weeks.length}">${cells}</div>`
    + `<p class="hh-leg"><span><i class="is-strength"></i>${t('home.strength')}</span><span><i class="is-cardio"></i>${t('home.cardio')}</span>${ms ? `<span class="hh-ms">${t('home.milestone', { n: ms.weeks, date: escapeHtml(dateShort(ms.date)) })}</span>` : ''}</p>`;
  box.querySelector('.home-poster').onclick = () => $('.tab[data-view="progress"]')?.click();
  $$('.hw-c', wrow).forEach(b => b.onclick = () => { if (!b.disabled) pickWeekDay(b.dataset.date); });
  $$('.home-heat button', heat).forEach(b => b.onclick = () => b.dataset.day ? openDay(b.dataset.day) : pickWeekDay(b.dataset.date));
  const svg = box.querySelector('.hp-svg');
  homeRO?.disconnect(); homeRO = new ResizeObserver(() => drawPoster(svg)); homeRO.observe(svg);
}
// Se dibuja al ancho real; el ResizeObserver lo redibuja al girar o al hacerse
// visible (con el panel oculto mide 0 y no dibuja nada).
// El de cardio usa la misma técnica con sus minutos acumulados (o = {val:'min', cardio:true}).
function drawPoster(svg, curve = homeCurve, o = {}) {
  const W = svg.clientWidth, H = svg.clientHeight; if (!W || !H) return;
  if (!curve) { svg.innerHTML = ''; return; }
  const val = o.val || 'pct', col = o.cardio ? 'ok' : 'hot';
  const pts = curve.points, t0 = new Date(pts[0].date + 'T12:00').getTime(), t1 = new Date(pts.at(-1).date + 'T12:00').getTime();
  const top = Math.max(1, ...pts.map(p => p[val]));
  const X = d => 6 + (new Date(d + 'T12:00').getTime() - t0) / Math.max(1, t1 - t0) * (W - 24), Y = v => H - 26 - v / top * (H - 26 - 150);
  const xy = pts.map(p => [X(p.date), Y(p[val])]), last = xy.at(-1);
  const line = 'M' + xy.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' L');
  let months = '';
  const d = new Date(t0); d.setDate(1); d.setMonth(d.getMonth() + 1);
  for (; d.getTime() <= t1; d.setMonth(d.getMonth() + 1)) { const x = X(keyOf(d)); if (x > 20 && x < W - 20) months += `<text x="${x.toFixed(1)}" y="${H - 6}" text-anchor="middle">${escapeHtml(monthShort(keyOf(d)))}</text>`; }
  const anim = !(o.cardio ? cardioDrawn : homeDrawn) && !reducedMotion(); if (o.cardio) cardioDrawn = true; else homeDrawn = true;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.innerHTML = `<defs><linearGradient id="hpArea-${col}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--${col});stop-opacity:.75"/><stop offset="1" style="stop-color:var(--${col});stop-opacity:.08"/></linearGradient></defs>`
    + `<path d="${line} L${last[0].toFixed(1)} ${H} L${xy[0][0].toFixed(1)} ${H}Z" fill="url(#hpArea-${col})"/>`
    + `<path class="hp-line${anim ? ' is-anim' : ''}" d="${line}" pathLength="1" fill="none" stroke="var(--${o.cardio ? 'ok' : 'hot2'})" stroke-width="3.5" stroke-linejoin="round"/>`
    + `<circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="7" fill="var(--${o.cardio ? 'ok' : 'gold'})" stroke="var(--bg)" stroke-width="3"/>${months}`;
}
// Tonelaje de los últimos 7 días y variación vs los 7 días previos.
function volumeDelta() {
  const vol=list=>list.flatMap(s=>s.exercises.flatMap(e=>e.sets)).reduce((t,x)=>t+(x.weight||0)*(x.reps||0),0);
  const cur=sessions.filter(s=>{const d=daysAgo(s.date); return d>=0&&d<=6;});
  const prev=sessions.filter(s=>{const d=daysAgo(s.date); return d>=7&&d<=13;});
  const c=vol(cur), p=vol(prev);
  return {current:c, pct:p>0 ? Math.round((c-p)/p*100) : null};
}
// Mejor e1RM histórico por movimiento (récord personal), con la serie que lo logró.
// Un movimiento sin carga externa (dominadas, fondos) no tiene 1RM: su marca
// son las repeticiones de la mejor serie. Antes se medía todo con 1RM estimado
// y, al dar 0, esos ejercicios se descartaban enteros del salón de la fama.
function personalRecords() {
  const map=new Map();
  [...sessions].sort((a,b)=>a.date.localeCompare(b.date)).forEach(s=>{
    s.exercises.forEach(e=>{ const key=exKey(e.name); if(!key) return;
      const conCarga=e.sets.some(x=>x.weight>0);
      // Con carga gana el mejor 1RM; sin carga, la serie de más repeticiones.
      const score=x=>conCarga?e1rm(x):(x.reps||0);
      const best=e.sets.reduce((b,x)=> score(x)>(b?score(b):-1) ? x : b, null);
      if(!best || !score(best)) return;
      const cur=map.get(key);
      if(!cur || score(best)>cur.score) map.set(key,{name:e.name.trim(), set:best, score:score(best), loaded:conCarga, date:s.date}); });
  });
  return [...map.values()].sort((a,b)=> b.score-a.score);
}
// Lo único que acompaña a todas las vistas: la racha y la semana en curso.
// Los números de rendimiento viven en MÉTRICAS; acá arriba estorbaban.
function renderStreak() {
  const week=$('#streakWeek'); if(!week) return;
  const strip=weekStrip(), trained=strip.filter(d=>d.trained).length;
  const kindName=k=>t(k==='both'?'streak.both':k==='cardio'?'capture.cardio':'capture.strength');
  week.innerHTML=strip.map(d=>{
    const cls=`wd${d.trained?' on':''}${d.kind?' is-'+d.kind:''}${d.isToday?' today':''}${d.future?' future':''}`;
    // El título es lo que salva al que no distingue los dos colores.
    const pick=d.isToday?t('streak.pickToday'):t('streak.pickDay',{date:dateWeekday(d.key)});
    const label=escapeHtml(d.trained?`${pick} · ${kindName(d.kind)}`:pick);
    return `<button type="button" class="${cls}" data-date="${d.key}" title="${label}" aria-label="${label}"${d.future?' disabled':''}>${d.letter}</button>`;
  }).join('');
  renderHomePoster();
  paintPickedDay();
  week.setAttribute('aria-label',t('streak.week',{n:trained}));
  // Sin racha no se muestra un "0": el hueco lo aprovecha mejor la invitación,
  // y de paso desaparece el cero cruzado de DM Mono, que a 29px parece un símbolo.
  const n=weekStreak(), cold=n===0;
  $('#streakValue').textContent=n;
  $('#streakValue').hidden=cold;
  $('#streakUnit').textContent=cold?t('streak.cold'):t(n===1?'streak.unit1':'streak.unit');
  $('#streakBar')?.classList.toggle('is-cold',cold);
}
// Tendencia de fuerza y de carga: dos tarjetas al frente de MÉTRICAS.
function renderTrends() {
  const nf=n=>Math.round(n).toLocaleString(dateLocale());
  const st=strengthTrend(), strengthCard=$('#cardStrength'); if(!strengthCard) return;
  if(st){
    const delta = st.pct==null ? `<small>${t('summary.strengthBase')}</small>`
      : `<small class="delta ${st.pct>=0?'up':'down'}">${st.pct>=0?'▲':'▼'} ${Math.abs(st.pct)}% · 30D</small>`;
    strengthCard.innerHTML=`<span>${t('summary.strength')} · ${escapeHtml(st.name)}</span><strong>${nf(toDisplay(st.e1rm))} <em>${unitLabel()}</em></strong>${delta}`;
  } else strengthCard.innerHTML=`<span>${t('summary.strength')}</span><strong>—</strong><small>${t('summary.noData')}</small>`;
  const vd=volumeDelta();
  const loadDelta = vd.pct==null ? `<small>${t('summary.loadFirst')}</small>`
    : `<small class="delta neutral">${vd.pct>=0?'▲':'▼'} ${Math.abs(vd.pct)}% ${t('summary.vsPrev')}</small>`;
  $('#cardLoad').innerHTML=`<span>${t('summary.load')}</span><strong>${nf(toDisplay(vd.current))} <em>${unitLabel()}</em></strong>${loadDelta}`;
}
// Récords: arriba las cartas de los 6 récords más nuevos, después el último,
// los que más subiste y la lista completa (con carga y peso corporal aparte).
function renderPRs() {
  const root=$('#prList'); if(!root) return;
  const all=moveStats().sort((a,b)=>b.rec.date.localeCompare(a.rec.date));
  if(!all.length){ root.innerHTML=`<p class="no-data">${t('pr.none')}</p>`; return; }
  const big=m=>m.loaded?nfN(m.rec.best.weight):String(m.rec.v), unitOf=m=>m.loaded?unitLabel():t('set.repsPlaceholder');
  const recFmt=m=>m.loaded?`${nfW(m.rec.best.weight)} × ${m.rec.best.reps}`:t('prog.repsN',{n:m.rec.v});
  const wks=m=>Math.round((new Date(m.rec.date+'T12:00')-new Date(m.first.date+'T12:00'))/6048e5);
  const deck=all.filter(m=>m.hist.length>=3).slice(0,6);
  const card=(m,i)=>`<article class="rc-card tap" role="button" tabindex="0" data-mv="${escapeHtml(m.key)}"><span class="rc-no">${t('rec.cardNo',{i:i+1,n:deck.length})}</span><h3>${escapeHtml(m.name)}</h3><div class="rc-w">${big(m)}<small>${unitOf(m)}</small></div>${m.loaded?`<div class="rc-x">× ${m.rec.best.reps} ${t('set.repsPlaceholder')}</div>`:''}
    <p>${m.loaded?t('rec.from',{a:nfW(m.first.top),b:nfW(m.rec.best.weight)}):t('rec.from',{a:t('prog.repsN',{n:m.first.v}),b:t('prog.repsN',{n:m.rec.v})})}${wks(m)?' '+weeksText(wks(m)):''}${m.pct>0?` · <b class="au">+${m.pct}%</b>`:''}</p><p class="rc-d">${dateShort(m.rec.date)}</p>
    <div class="rc-fig">${sparkSvg(m.hist.map(h=>h.v),300,70,'var(--gold)',true)}</div></article>`;
  const lt=all.find(m=>m.hist.length>=2)||all[0];
  const pod=all.filter(m=>m.hist.length>=4&&m.loaded&&m.pct>0).sort((a,b)=>b.pct-a.pct).slice(0,3), order=[pod[1],pod[0],pod[2]];
  const row=m=>`<div class="rc-row tap" role="button" tabindex="0" data-mv="${escapeHtml(m.key)}"><b>${escapeHtml(m.name)}</b><strong>${big(m)}<small> ${unitOf(m)}</small></strong><small>${m.loaded?`× ${m.rec.best.reps} ${t('set.repsPlaceholder')} · `:''}${dateShort(m.rec.date)}</small><small>${m.pct>0?'+'+m.pct+'%':''}</small></div>`;
  const grupo=(titulo,list)=>list.length?`<h3 class="pg-h">${titulo} · ${list.length}</h3>${list.map(row).join('')}`:'';
  root.innerHTML=(deck.length?`<div class="rc-deck">${deck.map(card).join('')}</div><div class="rc-dots">${deck.map((_,i)=>`<i${i?'':' class="on"'}></i>`).join('')}</div><div class="rc-dnav"><button type="button" data-d="-1" aria-label="${t('rec.prev')}">‹</button><button type="button" data-d="1" aria-label="${t('rec.next')}">›</button></div>`:'')
    +`<section class="rc-last tap" role="link" tabindex="0" data-day="${escapeHtml(lt.rec.date)}"><small>★ ${t('rec.last')} · ${dateShort(lt.rec.date)}</small><b>${escapeHtml(recFmt(lt))}</b><span>${escapeHtml(lt.name)}${lt.pct>0?` · ${t('rec.sinceFirst',{n:lt.pct})}`:''}</span></section>`
    +(pod.length?`<h3 class="pg-h">${t('rec.most')}</h3><div class="rc-podium">${order.map((m,i)=>m?`<div class="rc-pod tap p${[2,1,3][i]}" role="button" tabindex="0" data-mv="${escapeHtml(m.key)}"><em>${[2,1,3][i]}º</em><b>${escapeHtml(m.name)}</b><small>+${m.pct}%</small><small>${nfW(m.first.top)} → ${nfW(m.rec.best.weight)}</small></div>`:'<div></div>').join('')}</div>`:'')
    +grupo(t('pr.loaded'),all.filter(m=>m.loaded))+grupo(t('pr.bodyweight'),all.filter(m=>!m.loaded));
  $$('[data-mv]',root).forEach(el=>tapable(el,()=>openMove(el.dataset.mv)));
  $$('.rc-last[data-day]',root).forEach(el=>tapable(el,()=>openDay(el.dataset.day)));
  const dk=root.querySelector('.rc-deck'); if(!dk) return;
  const dots=$$('.rc-dots i',root), cur=()=>Math.round(dk.scrollLeft/(dk.firstElementChild.offsetWidth+12));
  dk.onscroll=()=>{ const i=cur(); dots.forEach((d,j)=>d.classList.toggle('on',i===j)); };
  $$('.rc-dnav button',root).forEach(b=>b.onclick=()=>dk.scrollTo({left:Math.max(0,cur()+ +b.dataset.d)*(dk.firstElementChild.offsetWidth+12),behavior:'smooth'}));
}
// Calendario, Progreso y Récords solo se pintan si su pestaña está a la vista:
// al abrir la pestaña se vuelven a pintar siempre (ver el click de .tab).
const viewOn = v => $(`#${v}View`)?.classList.contains('active');
function updateDashboard() {
  // Si el día o la ficha abiertos se quedaron sin nada (p. ej. borraste la sesión), vuelve atrás.
  navPrune();
  renderStreak(); renderTrends(); if (viewOn('history')) renderHistory(); if (viewOn('progress')) populateProgress(); if (viewOn('records')) renderPRs(); renderCardio(); renderOnboarding(); window.renderConfig?.(); window.renderBackupStatus?.(); window.renderSnapshotStatus?.();
}
// El LOG agrupa por mes y muestra cada sesión plegada: con muchas sesiones, la
// lista expandida se volvía un muro de texto imposible de recorrer.
const sessionVolume = s => s.exercises.reduce((tot,e)=>tot+e.sets.reduce((a,x)=>a+(x.weight||0)*(x.reps||0),0),0);
const monthKeyOf = date => date.slice(0,7);
// "1 sesiones" se lee mal. Cuando hay un solo elemento se usa la variante en
// singular de la clave (misma clave + '1'), que cada idioma redacta a su manera.
const countLabel = (key,n) => t(n===1 ? `${key}1` : key, {n});
const monthLabel = key => new Intl.DateTimeFormat(dateLocale(),{month:'long',year:'numeric'}).format(new Date(key+'-01T12:00'));
// Qué meses quedan desplegados. Se conserva entre repintados para no cerrarle
// al usuario lo que acaba de abrir cada vez que se guarda una sesión.
const openMonths = new Set();
let monthsSeeded = false, historyWasFiltered = false;
function renderHistory() {
  const dayOn=!!nav.cur.day;
  $('#historyView').classList.toggle('is-day',dayOn); if(dayOn) return renderDay();
  renderCalendar();
  const term=$('#historySearch').value.toLowerCase(), period=Number($('#historyPeriod').value);
  const inPeriod=dateKey=>{ if(!period) return true; const d=new Date(); d.setDate(d.getDate()-period); return new Date(dateKey+'T12:00')>=d; };
  let data=[...sessions].sort((a,b)=>b.date.localeCompare(a.date)).filter(s=>inPeriod(s.date));
  data=data.filter(s=>(s.name||'').toLowerCase().includes(term)||s.exercises.some(e=>e.name.toLowerCase().includes(term)));
  // El cardio comparte el LOG con la fuerza: el registro es uno solo, aunque los
  // datos de cada tipo sean distintos.
  const cardioData=[...cardio].filter(c=>c.date&&inPeriod(c.date))
    .filter(c=>(c.activity||'').toLowerCase().includes(term)||(c.note||'').toLowerCase().includes(term));
  const items=[...data.map(s=>({date:s.date, kind:'strength', session:s})),
               ...cardioData.map(c=>({date:c.date, kind:'cardio', entry:c}))]
    .sort((a,b)=>b.date.localeCompare(a.date));
  const root=$('#historyList');
  // Se relee del DOM lo que el usuario dejó abierto. Tras un filtro no se lee:
  // ahí todo estaba abierto a la fuerza y quedaría abierto para siempre.
  if(!historyWasFiltered) $$('.history-month',root).forEach(d=>{ d.open?openMonths.add(d.dataset.month):openMonths.delete(d.dataset.month); });
  if(!items.length){ root.innerHTML=`<p class="no-data">${t('history.noData')}</p>`; historyWasFiltered=true; return; }
  // Al filtrar se abre todo: si el usuario busca algo, quiere verlo, no cazarlo.
  const searching=!!term;
  const groups=new Map();
  items.forEach(it=>{ const k=monthKeyOf(it.date); if(!groups.has(k)) groups.set(k,[]); groups.get(k).push(it); });
  if(!monthsSeeded){ const first=groups.keys().next().value; if(first) openMonths.add(first); monthsSeeded=true; }
  const nf=n=>Math.round(n).toLocaleString(dateLocale());
  root.innerHTML=[...groups].map(([key,list])=>{
    const vol=list.filter(it=>it.kind==='strength').reduce((tot,it)=>tot+sessionVolume(it.session),0);
    const mins=list.filter(it=>it.kind==='cardio').reduce((tot,it)=>tot+(it.entry.minutes||0),0);
    const body=list.map(it=>{
      if(it.kind==='cardio') return cardioCardHtml(it.entry, searching);
      const s=it.session;
      const moves=s.exercises.map(e=>`<div class="history-move"><span>${escapeHtml(e.name)}</span><small>${e.sets.map(x=>pairLabel(toDisplay(x.weight),x.reps)).join(' · ')}</small></div>`).join('');
      return `<details class="history-session"${searching?' open':''}><summary><div class="hs-id"><h4>${escapeHtml(s.name||t('history.unnamed'))}</h4><time>${dateFmt(s.date)} · ${countLabel('history.movesCount',s.exercises.length)}</time></div><span class="hs-vol">${nf(toDisplay(sessionVolume(s)))} ${unitLabel()}</span></summary><div class="history-moves">${moves}</div><div class="hs-actions"><button class="secondary-button edit-session" data-id="${s.id}">${t('history.edit')}</button></div></details>`;
    }).join('');
    // El total del mes suma tonelaje y minutos por separado: son magnitudes distintas.
    const totals=[vol?`${nf(toDisplay(vol))} ${unitLabel()}`:'', mins?t('cardio.minutes',{n:nf(mins)}):''].filter(Boolean).join(' · ');
    return `<details class="history-month" data-month="${key}"${searching||openMonths.has(key)?' open':''}><summary><span class="hm-name">${escapeHtml(monthLabel(key))}</span><small>${countLabel('history.monthCount',list.length)}${totals?' · '+totals:''}</small></summary><div class="history-month-body">${body}</div></details>`;
  }).join('');
  historyWasFiltered=searching;
  $$('.edit-session').forEach(b=>b.onclick=()=>editSession(b.dataset.id));
  wireCardioHistory(root);
}
// --- Calendario: meses apilados del actual hacia atrás ---------------------
// Lunes de la primera semana de la racha actual (null si no hay racha).
function streakStartMonday(now=new Date()) {
  const n=weekStreak(); if(!n) return null;
  const d=new Date(now); d.setDate(d.getDate()-7*(n-1)); return mondayKey(d);
}
// Celdas de un mes (lunes primero, null = hueco). kindOf(key) → 's'|'c'|'b'|null.
// Pura: la prueba la llama con datos inventados.
function calMonth(y, m, kindOf, streakFrom, today) {
  const first=new Date(y,m,1), pad=(first.getDay()+6)%7, len=new Date(y,m+1,0).getDate();
  const mk=`${y}-${String(m+1).padStart(2,'0')}`, cells=[];
  for(let i=0;i<pad;i++) cells.push(null);
  for(let i=1;i<=len;i++){ const key=`${mk}-${String(i).padStart(2,'0')}`;
    const st=!!streakFrom && mondayKey(new Date(key+'T12:00'))>=streakFrom && key<=today;
    cells.push({key, day:i, kind:kindOf(key), streak:st, first:st && cells.length%7===0, today:key===today}); }
  return cells;
}
let calMode='cal';
const calYearsOpen=new Set();
function renderCalendar() {
  const root=$('#calendarBox'); if(!root) return;
  $$('#historyModes button').forEach(b=>b.setAttribute('aria-pressed', String(b.dataset.mode===calMode)));
  $('#historyView').classList.toggle('is-list', calMode==='list');
  if(calMode!=='cal') return;
  const lifted=new Set(sessions.map(s=>s.date).filter(Boolean)), moved=new Set(cardio.map(c=>c.date).filter(Boolean));
  const kindOf=k=>lifted.has(k)&&moved.has(k)?'b':lifted.has(k)?'s':moved.has(k)?'c':null;
  const all=[...new Set(trainedDates())].sort();
  if(!all.length){ root.innerHTML=`<p class="no-data">${t('cal.empty')}</p>`; return; }
  const today=todayKey(), from=streakStartMonday(), streak=weekStreak();
  const weeks=weeksFrom(all, Math.max(1, Math.round(daysAgo(mondayKey(new Date(all[0]+'T12:00')))/7)+1));
  const perWeek=all.length/weeks.length, best=Math.max(...weeks.map(w=>w.count));
  const nf1=n=>n.toLocaleString(dateLocale(),{maximumFractionDigits:1});
  const hero=`<section class="cal-hero"><div class="cal-big"><b>${streak}</b><span>${t('cal.weeksInRow')}</span></div>${from?`<p>${t('cal.since',{d:dateFmt(from)})}</p>`:''}<div class="cal-stats"><div><b>${nf1(perWeek)}</b><small>${t('cal.perWeek')}</small></div><div><b><span class="k">${sessions.length}</span>·<span class="g">${cardio.length}</span></b><small>${t('cal.split')}</small></div><div><b>${best}</b><small>${t('cal.bestWeek')}</small></div></div></section>`;
  const legend=`<p class="cal-legend"><span><i class="s"></i>${t('cal.strength')}</span><span><i class="c"></i>${t('cal.cardio')}</span><span><i class="b"></i>${t('cal.both')}</span></p><p class="cal-sub">${t('cal.hint')}</p>`;
  const heads=t('week.days').split(' ').map(x=>`<span class="h">${x}</span>`).join('');
  const monthFmt=new Intl.DateTimeFormat(dateLocale(),{month:'long'}), dayFmt=new Intl.DateTimeFormat(dateLocale(),{day:'numeric',month:'long'});
  const kindLabel={s:t('cal.strength'),c:t('cal.cardio'),b:t('cal.strength')+' + '+t('cal.cardio')};
  const out=[], f=new Date(all[0]+'T12:00'), stop=new Date(f.getFullYear(),f.getMonth(),1), now=new Date();
  const older={}; // año -> [y, m] de los meses de hace más de un año
  const monthBlock=(y,m)=>{ const mk=`${y}-${String(m+1).padStart(2,'0')}`;
    const cells=calMonth(y,m,kindOf,from,today).map(c=>{ if(!c) return '<span class="cd o"></span>';
      const cls=`cd${c.kind?' '+c.kind:''}${c.streak?' st':''}${c.first?' first':''}${c.today?' t':''}`;
      return c.kind?`<button type="button" class="${cls}" data-day="${escapeHtml(c.key)}" aria-label="${dayFmt.format(new Date(c.key+'T12:00'))}: ${kindLabel[c.kind]}"><i></i><span>${c.day}</span></button>`:`<span class="${cls}"><i></i><span>${c.day}</span></span>`; }).join('');
    const ms=sessions.filter(s=>s.date?.startsWith(mk)).length, mc=cardio.filter(c=>c.date?.startsWith(mk)).length, nd=all.filter(k=>k.startsWith(mk)).length;
    return `<section class="mblk"><div class="mh"><b>${escapeHtml(monthFmt.format(new Date(mk+'-01T12:00')))}${y!==now.getFullYear()?` <small>${y}</small>`:''}</b><span>${countLabel('cal.days',nd)} · <b class="k">${ms}</b> ${t('cal.strengthLc')} · <b class="g">${mc}</b> ${t('cal.cardioLc')}</span></div><div class="cal">${heads}${cells}</div></section>`; };
  let i=0;
  for(let d=new Date(now.getFullYear(),now.getMonth(),1); d>=stop; d.setMonth(d.getMonth()-1), i++){
    const y=d.getFullYear(), m=d.getMonth();
    const mk=`${y}-${String(m+1).padStart(2,'0')}`;
    if(i<12) out.push(monthBlock(y,m)); else if(all.some(k=>k.startsWith(mk))) (older[y]||=[]).push([y,m]); // en años viejos, sin meses vacíos
  }
  const years=Object.keys(older).sort((a,b)=>b-a).map(y=>{
    const n=all.filter(k=>k.startsWith(y+'-')).length, ms=sessions.filter(s=>s.date?.startsWith(y+'-')).length, mc=cardio.filter(c=>c.date?.startsWith(y+'-')).length;
    const open=calYearsOpen.has(y);
    return `<details class="cal-year" data-y="${y}"${open?' open':''}><summary class="mh"><b>${y}</b><span>${countLabel('cal.days',n)} · <b class="k">${ms}</b> ${t('cal.strengthLc')} · <b class="g">${mc}</b> ${t('cal.cardioLc')}</span></summary><div class="cal-year-body">${open?older[y].map(([a,b])=>monthBlock(a,b)).join(''):''}</div></details>`;
  });
  root.innerHTML=hero+legend+out.join('')+years.join('');
  const bind=el=>$$('.cd[data-day]',el).forEach(b=>b.onclick=()=>openDay(b.dataset.day));
  bind(root);
  $$('.cal-year',root).forEach(det=>det.ontoggle=()=>{ const y=det.dataset.y, body=$('.cal-year-body',det);
    if(det.open){ calYearsOpen.add(y); if(!body.innerHTML){ body.innerHTML=older[y].map(([a,b])=>monthBlock(a,b)).join(''); bind(body); } }
    else calYearsOpen.delete(y); });
}
// --- El día por dentro: vista a pantalla completa dentro de Calendario ------
// Serie por serie contra la vez anterior: cada serie de hoy contra la del mismo
// número de esa vez. Más peso → 'up', menos → 'dn'; mismo peso → diferencia de
// reps. Una serie sin reps (de cualquiera de los dos lados) no se compara.
function setDeltas(prevSets, nowSets) {
  const p = prevSets || [], n = nowSets || [], off = p.length - n.length;
  return n.map((z, i) => {
    const q = p[i + off];
    if (!q || !(z.reps > 0) || !(q.reps > 0)) return null;
    const dw = (z.weight || 0) - (q.weight || 0);
    if (Math.abs(dw) >= SAME_KG) return { kg: dw > 0 ? 'up' : 'dn' };
    return { d: z.reps - q.reps };
  });
}
// ¿Ese día fue récord? Supera ESTRICTAMENTE todo lo anterior (empatar no es
// récord) y tiene que haber algo antes: la primera vez no cuenta.
function isDayRecord(hist, date) {
  const day = hist.filter(h => h.date === date), before = hist.filter(h => h.date < date);
  if (!day.length || !before.length) return false;
  return Math.max(...day.map(h => h.v)) > Math.max(...before.map(h => h.v));
}
// Los movimientos de una sesión juntados por exKey (mismo movimiento cargado dos veces = uno).
function groupByKey(exercises) {
  const out = new Map();
  (exercises || []).forEach(e => { const k = exKey(e.name); if (!k || !e.sets?.length) return;
    const g = out.get(k); if (g) g.sets = g.sets.concat(e.sets); else out.set(k, { key: k, name: e.name.trim(), sets: [...e.sets] }); });
  return [...out.values()];
}
// La última vez antes de `date` que hiciste ese movimiento.
function prevExercise(key, date) {
  const prev = sessions.filter(s => s.date < date).sort((a,b) => b.date.localeCompare(a.date));
  for (const s of prev) { const g = groupByKey(s.exercises).find(x => x.key === key); if (g) return { date: s.date, sets: g.sets }; }
  return null;
}
const dayHas = k => sessions.some(s => s.date === k) || cardio.some(c => c.date === k);
const dayLong = k => { const d = new Date(k+'T12:00');
  return new Intl.DateTimeFormat(dateLocale(), {weekday:'long', day:'numeric', month:'long', ...(d.getFullYear() !== new Date().getFullYear() ? {year:'numeric'} : {})}).format(d).replace(/,/g, '').replace(/ de /g, ' '); };
function renderDay() {
  const root = $('#dayDetail'), k = nav.cur.day; if (!root || !k) return;
  const ss = sessions.filter(s => s.date === k), cs = cardio.filter(c => c.date === k);
  const days = [...new Set(trainedDates())].sort(), i = days.indexOf(k), pv = days[i-1], nx = days[i+1];
  const mon = mondayKey(new Date(k+'T12:00')), from = streakStartMonday();
  const wkNo = from && mon >= from ? Math.round((new Date(mon+'T12:00') - new Date(from+'T12:00')) / 6048e5) + 1 : 0;
  const inWeek = days.filter(d => mondayKey(new Date(d+'T12:00')) === mon).length;
  const groups = ss.map(s => groupByKey(s.exercises));
  const E = groups.reduce((a,g) => a + g.length, 0), N = ss.reduce((a,s) => a + s.exercises.reduce((b,e) => b + e.sets.filter(x => x.reps > 0).length, 0), 0);
  const V = ss.reduce((a,s) => a + sessionVolume(s), 0);
  const stats = moveStats(), setTxt = x => x.weight ? `${nfN(x.weight)} × ${x.reps || 0}` : t('prog.repsN', {n: x.reps || 0});
  const nameKey = s => (s.name || '').trim().toLowerCase();
  const sessHead = s => { const p = nameKey(s) && sessions.filter(x => x.date < s.date && nameKey(x) === nameKey(s)).sort((a,b) => b.date.localeCompare(a.date))[0];
    let dv = p && sessionVolume(p) ? Math.round((sessionVolume(s) - sessionVolume(p)) / sessionVolume(p) * 100) : null;
    if (dv != null && Math.abs(dv) > 200) dv = null; // la anterior fue muy corta: el % no dice nada
    const name = s.name || t('history.unnamed');
    return `<header><div><h3 class="k">${escapeHtml(name)}</h3><small>${dv == null ? countLabel('day.moves', groupByKey(s.exercises).length) : escapeHtml(t('day.vsSame', {p: (dv >= 0 ? '+' : '') + dv, name, d: dateShort(p.date)}))}</small></div><button type="button" class="secondary-button dd-edit" data-id="${escapeHtml(s.id)}">${t('history.edit')}</button></header>${canResume(s) ? `<button type="button" class="secondary-button dd-resume" data-id="${escapeHtml(s.id)}">${t('resume.go')}</button>` : ''}${sessWhen(s)}`; };
  // Cuánto duró, de qué hora a qué hora y contra la última vez de esa rutina (solo sesiones con tiempo).
  const sessWhen = s => { if (!s.durationSec) return ''; const dd = durDelta(s);
    return `<div class="dd-when"><span class="dd-clock" aria-hidden="true"></span><div><b>${fmtDur(s.durationSec)}</b><small>${s.startedAt && s.endedAt ? `${fmtHour(s.startedAt)} → ${fmtHour(s.endedAt)}` : ''}</small></div>${dd ? `<div class="dd-dlt">${escapeHtml(dd.text)}<small>${t('dur.vs', {d: dateShort(dd.date)})}</small></div>` : ''}</div>`; };
  const exRow = g => { const p = prevExercise(g.key, k), m = stats.find(x => x.key === g.key), rec = m && isDayRecord(m.hist, k), ds = setDeltas(p?.sets, g.sets);
    const now = g.sets.map((z, j) => { const x = ds[j];
      return setTxt(z) + (!x ? '' : x.kg ? ` <em class="${x.kg}">${x.kg === 'up' ? '↑' : '↓'} ${unitLabel()}</em>` : x.d > 0 ? ` <em class="up">+${x.d}</em>` : x.d < 0 ? ` <em class="dn">${x.d}</em>` : ''); }).join('<br>');
    const btn = m ? `button type="button" class="dd-ex" data-mv="${escapeHtml(g.key)}"` : 'div class="dd-ex"';
    return `<${btn}><span class="t"><b>${rec ? `<span class="au" role="img" aria-label="${t('day.record')}">★</span> ` : ''}${escapeHtml(g.name)}</b>${m ? '<i aria-hidden="true">›</i>' : ''}</span>
      <span class="ab"><span><small>${p ? t('day.prev', {d: dateShort(p.date)}) : t('day.firstTime')}</small>${p ? p.sets.map(setTxt).join('<br>') : '—'}</span><span class="now"><small>${t('day.this')}</small>${now}</span></span></${m ? 'button' : 'div'}>`; };
  root.innerHTML = `<button type="button" class="pg-back" data-back>‹ ${escapeHtml(navLabel(nav.stack.at(-1)))}</button><h2 class="dd-title">${escapeHtml(dayLong(k))}</h2>
    <div class="dd-chips">${wkNo ? `<span class="k">${t('day.streakWeek', {n: wkNo})}</span>` : ''}<span>${countLabel('day.inWeek', inWeek)}</span>${ss.length > 1 ? `<span>${t('day.sessions', {n: ss.length})}</span>` : ''}</div>
    ${ss.length ? `<div class="dd-stats"><div><b>${E}</b><small>${t(E === 1 ? 'day.statMove1' : 'day.statMoves')}</small></div><div><b>${N}</b><small>${t(N === 1 ? 'day.statSet1' : 'day.statSets')}</small></div>${Math.round(toDisplay(V)) ? `<div><b>${Math.round(toDisplay(V)).toLocaleString(dateLocale())}</b><small>${t('day.statLoad', {u: unitLabel()})}</small></div>` : ''}</div><p class="pg-sub">${t('day.hint')}</p>` : ''}
    ${ss.map((s, j) => `<section class="dd-sess">${sessHead(s)}${groups[j].map(exRow).join('')}</section>`).join('')}
    ${cs.length ? `<h3 class="pg-h">${t('cal.cardio')}</h3>${cs.map(c => `<div class="dd-ex dd-cardio"><span class="t"><b class="g">${escapeHtml(c.activity || '')}</b><button type="button" class="secondary-button dd-cedit" data-id="${escapeHtml(c.id)}">${t('history.edit')}</button></span><small>${c.minutes ? t('cardio.minutes', {n: c.minutes}) : ''}${c.note ? ' · ' + escapeHtml(c.note) : ''}</small></div>`).join('')}` : ''}
    <div class="dd-nav"><button type="button" data-dnav="${escapeHtml(pv || '')}"${pv ? ` aria-label="${t('day.prevDay')}: ${dateShort(pv)}"` : ' disabled'}>‹ ${pv ? dateShort(pv) : ''}</button><button type="button" data-dnav="${escapeHtml(nx || '')}"${nx ? ` aria-label="${t('day.nextDay')}: ${dateShort(nx)}"` : ' disabled'}>${nx ? dateShort(nx) : ''} ›</button></div>`;
  root.querySelector('[data-back]').onclick = navBack;
  $$('.dd-resume', root).forEach(b => b.onclick = () => resumeSession(b.dataset.id));
  $$('.dd-edit', root).forEach(b => b.onclick = () => editSession(b.dataset.id));
  $$('.dd-cedit', root).forEach(b => b.onclick = () => editCardio(b.dataset.id));
  $$('button.dd-ex[data-mv]', root).forEach(b => b.onclick = () => openMove(b.dataset.mv));
  // ‹ › cambia el día sin apilar: ‹ volver sigue llevando a donde estabas.
  $$('.dd-nav button', root).forEach(b => b.onclick = () => { if (!b.dataset.dnav) return; nav.cur = {...nav.cur, day: b.dataset.dnav}; renderDay(); window.scrollTo({top: 0}); });
}
function openDay(key) { if (dayHas(key)) navGo({tab: 'history', day: key}); }
// ¿Hay trabajo sin guardar en la sesión en curso? (cards con contenido y aún no guardada en el historial)
function hasUnsavedSession() {
  if (sessions.some(s=>s.id===activeSession?.id)) return false; // ya guardada: editar no pierde nada nuevo
  return cards().some(card =>
    $('.exercise-name',card).value.trim() ||
    $$('.set-row',card).some(r=>$('.set-weight',r).value.trim()||$('.set-reps',r).value.trim()));
}
// Editar abre su PROPIA vista, con su propia lista y su propia copia. CAPTURAR
// queda intacto detrás: sus movimientos, su fecha y su borrador no se tocan.
function editSession(id) {
  const s = sessions.find(x => x.id === id); if (!s) return;
  editingSession = JSON.parse(JSON.stringify(s));
  renderEditing();
  editBaseline = editSnapshot();
  navGo({tab: nav.cur.tab, edit: id});
}
let editBaseline = '';
const editSnapshot = () => JSON.stringify([$('#editName').value.trim(), $('#editDate').value, collectEditingExercises()]);
function renderEditing() {
  $('#editName').value = editingSession.name || '';
  $('#editDate').value = editingSession.date || todayKey();
  $('#editTitle').textContent = t('session.editing', { date: dateShort(editingSession.date || todayKey()) });
  $('#editList').innerHTML = (editingSession.exercises || []).map(esRow).join('') || esRow();
  bindEditRows();
}
// Editar NO es entrenar: acá no hay acordeón, ni referencia de la última vez, ni
// récords, ni chuleo de series. Es una ficha compacta con todo a la vista, con
// la misma cara que el editor de rutinas — la app tiene dos lenguajes, "anotar"
// (tarjetas grandes, de una en una) y "editar" (ficha densa), y esto es editar.
function esRow(ex = { name: '', sets: [] }) {
  const sets = (ex.sets || []).length ? ex.sets : [{}];
  return `<div class="re-move es-move">`
    + `<div class="re-move-head"><input class="re-move-name es-name" value="${escapeHtml(ex.name || '')}" autocomplete="off" data-i18n-placeholder="exercise.namePlaceholder" placeholder="${t('exercise.namePlaceholder')}"/>`
    + `<button class="icon-btn es-del-move" type="button" title="${t('exercise.removeTitle')}">×</button></div>`
    + `<div class="re-sets es-sets">${sets.map(esSet).join('')}</div>`
    + `<button class="add-set es-add-set" type="button">${t('set.add')}</button></div>`;
}
function esSet(s = {}) {
  const w = s.weight ? toDisplay(s.weight) : '';
  return `<div class="re-set es-set">`
    + `<span class="re-n"></span>`
    + `<input class="es-w" inputmode="decimal" type="text" value="${w}" placeholder="${unitLabel()}"/>`
    + `<span class="es-x">×</span>`
    + `<input class="es-r" inputmode="numeric" type="number" min="0" step="1" value="${s.reps || ''}" placeholder="${t('set.repsPlaceholder')}"/>`
    + `<button class="remove-set es-del-set" type="button" title="${t('set.removeTitle')}">×</button></div>`;
}
function numberEditSets() {
  $$('.es-move').forEach(m => $$('.re-n', m).forEach((n, i) => { n.textContent = String(i + 1).padStart(2, '0'); }));
}
function bindEditRows() {
  numberEditSets();
  $$('.es-del-move').forEach(b => b.onclick = () => { b.closest('.es-move').remove(); if(!$('#editList').children.length) $('#editList').innerHTML = esRow(); bindEditRows(); });
  $$('.es-add-set').forEach(b => b.onclick = () => { $('.es-sets', b.closest('.es-move')).insertAdjacentHTML('beforeend', esSet()); bindEditRows(); });
  $$('.es-del-set').forEach(b => b.onclick = () => {
    const row = b.closest('.es-set'), box = row.parentElement;
    if (box.children.length > 1) { row.remove(); numberEditSets(); }
  });
}
// Lee la ficha. El peso se teclea en la unidad activa y va al historial en kg.
function collectEditingExercises() {
  return $$('.es-move').map(m => ({
    name: $('.es-name', m).value.trim(),
    sets: $$('.es-set', m).map(r => ({
      weight: fromDisplay(num($('.es-w', r).value)),
      reps: num($('.es-r', r).value),
    })).filter(x => x.weight || x.reps),
  })).filter(e => e.name && e.sets.length);
}

// Salir sin guardar es seguro: la sesión original nunca se tocó y lo de hoy
// sigue esperando en CAPTURAR tal como lo dejaste.
function exitEditing() {
  editingSession = null;
  $('#editList').innerHTML = '';
  navPopNow(); // vuelve a donde estabas: el día, la ficha o la lista
}
function saveEditing() {
  const {_draft, _unit, ...base} = editingSession;
  const entry = {...base, name: $('#editName').value.trim(), exercises: collectEditingExercises()};
  entry.date = $('#editDate').value || entry.date;
  entry.updatedAt = new Date().toISOString();
  const i = sessions.findIndex(x => x.id === entry.id);
  // Sin movimientos no queda un registro vacío: se entiende como borrarlo.
  if (!entry.exercises.length) { deleteEditing(); return; }
  const was = sessions[i]?.date;
  if (i >= 0) sessions[i] = entry; else sessions.push(entry);
  // Cambiaste la fecha desde el día abierto: el día pasa a la fecha nueva.
  const o = nav.stack.at(-1);
  if (o?.day && o.day === was && entry.date !== o.day) o.day = entry.date;
  save();
  exitEditing();
  updateDashboard();
  window.driveAutoSync?.();
  showToast(t('session.updated')); // antes volvía al LOG sin decir nada
}
async function deleteEditing() {
  if (!(await showConfirm(t('session.deleteConfirm'), { danger: true, okText: t('session.deleteOk') }))) return;
  window.snapshot?.(t('session.deleteSnapReason'));
  markDeleted(editingSession.id);
  sessions = sessions.filter(x => x.id !== editingSession.id);
  save();
  exitEditing();
  updateDashboard();
  window.driveAutoSync?.();
}

// --- Resumen global ---------------------------------------------------------
// Encabeza la vista de progreso: la foto acumulada antes del detalle por movimiento.
function computeGlobalStats() {
  const allSets = sessions.flatMap(s => s.exercises.flatMap(e => e.sets));
  const names = sessions.flatMap(s => s.exercises.map(e => e.name.trim()).filter(Boolean));
  const distinct = new Set(names.map(n => n.toLowerCase())).size;
  const dates = sessions.map(s => s.date).sort();
  const activeDays = new Set(dates).size;

  // Movimiento estrella: el que aparece en más sesiones (conserva su forma original).
  const freq = new Map(), label = new Map();
  sessions.forEach(s => {
    new Set(s.exercises.map(e => e.name.trim()).filter(Boolean).map(n => n.toLowerCase())).forEach(key => freq.set(key, (freq.get(key) || 0) + 1));
    s.exercises.forEach(e => { const k = exKey(e.name); if (k && !label.has(k)) label.set(k, e.name.trim()); });
  });
  let starKey = null, starCount = 0;
  freq.forEach((count, key) => { if (count > starCount) { starCount = count; starKey = key; } });

  return {
    sessions: sessions.length,
    sets: allSets.length,
    volume: Math.round(allSets.reduce((tot, s) => tot + (s.weight || 0) * (s.reps || 0), 0)),
    distinct,
    activeDays,
    avgSets: sessions.length ? Math.round(allSets.length / sessions.length) : 0,
    star: starKey ? label.get(starKey) : null,
    starCount,
    first: dates[0] || null,
  };
}

function renderGlobalStats() {
  const root=$('#globalStats');
  if(!root) return;
  if(!sessions.length){ root.innerHTML=`<p class="no-data">${t('config.noData')}</p>`; return; }
  const g = computeGlobalStats();
  const nf = n => n.toLocaleString(dateLocale());
  const tiles = [
    [t('config.stat.sessions'), nf(g.sessions)],
    [t('config.stat.sets'), nf(g.sets)],
    [t('config.stat.volume'), `${nf(Math.round(toDisplay(g.volume)))} ${unitLabel()}`],
    [t('config.stat.exercises'), nf(g.distinct)],
    [t('config.stat.activeDays'), nf(g.activeDays)],
    [t('config.stat.avgSets'), nf(g.avgSets)],
    [t('config.stat.star'), g.star ? `${g.star} · ${g.starCount}×` : '—'],
    [t('config.stat.first'), g.first ? dateFmt(g.first) : '—'],
  ];
  root.innerHTML = tiles.map(([label, value]) =>
    `<article class="progress-stat"><span>${escapeHtml(label)}</span><strong>${escapeHtml(String(value))}</strong></article>`).join('');
}
// 1RM estimado (fórmula de Epley): peso × (1 + reps/30). Mide fuerza real
// aunque cambies de repeticiones, mejor que la carga máxima a secas.
const e1rm = s => (s.weight||0) * (1 + (s.reps||0)/30);
// --- Progreso por movimiento ------------------------------------------------
// Una ficha por movimiento (agrupado por exKey, así "Press banca" y "press
// de banca" son el mismo). Cada sesión aporta: la carga de trabajo (la más
// alta), las reps de las series con esa carga y su mejor marca (e1RM con carga,
// reps sin ella). Si el movimiento cambió de con carga a sin carga, cuenta solo
// la forma de la última vez: mezclar kg con reps no se puede comparar.
const MOVE_OFF_DAYS = 28, MOVE_FLAT_SESSIONS = 4;
function moveStats(today = todayKey()) {
  const moves = new Map();
  [...sessions].sort((a,b)=>a.date.localeCompare(b.date)).forEach(s => s.exercises.forEach(e => {
    const key = exKey(e.name); if (!key || !e.sets?.length) return;
    let m = moves.get(key); if (!m) moves.set(key, m = { key, name: e.name.trim(), hist: [] });
    m.name = e.name.trim();
    // Solo series hechas: una con peso y sin reps no es carga de trabajo ni marca.
    const done = e.sets.filter(x => x.reps > 0); if (!done.length) return;
    const top = Math.max(0, ...done.map(x => x.weight || 0)), loaded = top > 0;
    const score = x => loaded ? e1rm(x) : (x.reps || 0);
    const best = done.reduce((b,x) => score(x) > (b ? score(b) : -1) ? x : b, null);
    m.hist.push({ date: s.date, top, loaded, best, v: best ? score(best) : 0,
      reps: e.sets.filter(x => (x.weight || 0) === top && x.reps > 0).map(x => x.reps) });
  }));
  const ago = d => Math.round((new Date(today+'T12:00') - new Date(d+'T12:00')) / 86400000);
  return [...moves.values()].map(m => {
    const loaded = m.hist.at(-1).loaded;
    const h = m.hist.filter(x => x.loaded === loaded && x.v > 0); if (!h.length) return null;
    const vals = h.map(x => x.v), bi = vals.lastIndexOf(Math.max(...vals)), rec = h[bi], first = h[0], last = h.at(-1);
    const since = h.length - 1 - bi;
    const pct = first.v > 0 ? Math.round((rec.v - first.v) / first.v * 100) : 0;
    const prog = loaded ? progressionFor(m.name, today) : null;
    let st;
    if (ago(last.date) > MOVE_OFF_DAYS) st = { k: 'off', weeks: Math.round(ago(last.date) / 7) };
    else if (prog) st = { k: 'up', stall: !!prog.stall };
    else if (since === 0 && h.length > 1) st = { k: 'pr' };
    else if (since >= MOVE_FLAT_SESSIONS) st = { k: 'flat', n: since };
    else st = { k: 'ok', n: since };
    // Próxima meta: la misma regla que Capturar. Si toca subir, superar la
    // carga; si no, una rep más en la serie más floja; sin carga, una rep más
    // que tu mejor serie de la última vez.
    let goal;
    if (!loaded) { const r = Math.max(...last.reps, 0); goal = { k: 'reps', reps: r + 1, best: r }; }
    else if (prog) goal = { k: 'up', w: prog.w, reps: prog.reps, range: prog.goal || 0, stall: !!prog.stall };
    else { const lo = last.reps.indexOf(Math.min(...last.reps)); goal = { k: 'rep', w: last.top, reps: last.reps.map((r,i) => i === lo ? r + 1 : r), from: last.reps }; }
    return { key: m.key, name: m.name, loaded, hist: h, rec, first, last, pct, st, goal };
  }).filter(Boolean);
}
// «en 3 semanas», «en 1 semana», «esta semana».
const weeksText = n => n > 0 ? countLabel('rec.inWeeks', n) : t('rec.thisWeek');
const nfW = kg => `${Number(toDisplay(kg)).toLocaleString(dateLocale(), {maximumFractionDigits:1})} ${unitLabel()}`;
const nfN = kg => Number(toDisplay(kg)).toLocaleString(dateLocale(), {maximumFractionDigits:1});
const moveLabel = m => m.loaded ? `${nfW(m.first.top)} → ${nfW(m.last.top)}` : t('prog.repsRange', {a: m.first.v, b: m.last.v});
function stText(st) {
  if (st.stall) return t('prog.st.stall');
  if (st.k === 'off') return t('prog.st.off', {n: st.weeks});
  if (st.k === 'flat') return t('prog.st.flat', {n: st.n});
  if (st.k === 'ok') return st.n ? t(st.n === 1 ? 'prog.st.ok1' : 'prog.st.ok', {n: st.n}) : t('prog.st.first');
  return t('prog.st.' + st.k);
}
function goalText(g) {
  if (g.k === 'reps') return { t: t('prog.goal.reps', {n: g.reps}), why: t('prog.why.reps', {n: g.best}) };
  if (g.k === 'up') return { t: t('prog.goal.up', {w: nfW(g.w)}), why: g.stall ? t('prog.why.upStall', {w: nfW(g.w), r: g.reps.join('·'), n: g.range}) : g.range ? t('prog.why.upRange', {w: nfW(g.w), n: g.range}) : t('prog.why.up', {w: nfW(g.w), r: g.reps.join('·')}) };
  return { t: `${nfW(g.w)} × ${g.reps.join('·')}`, why: t('prog.why.rep', {r: g.from.join('·')}) };
}
function sparkSvg(vals, w, h, col, stretch) {
  const mx = Math.max(...vals), mn = Math.min(...vals), r = mx - mn || 1;
  const pts = vals.map((v,i) => [vals.length > 1 ? i/(vals.length-1)*(w-4)+2 : w/2, h-3-(v-mn)/r*(h-6)]);
  const l = pts.at(-1);
  return `<svg viewBox="0 0 ${w} ${h}"${stretch?' preserveAspectRatio="none"':''} aria-hidden="true"><polyline points="${pts.map(p=>p.join(',')).join(' ')}" fill="none" stroke="${col}" stroke-width="2" stroke-linejoin="round"/>${stretch?'':`<circle cx="${l[0]}" cy="${l[1]}" r="3" fill="${col}"/>`}</svg>`;
}
let progressKey = null, offOpen = false;
// Navegación con «‹ volver»: una pila de vistas (pestaña, día, ficha) y una
// entrada de history por cada una, así el «atrás» del teléfono hace lo mismo
// que ‹, incluso cruzando pestañas. Tocar una pestaña vacía la pila.
const nav = { cur: {tab: 'session'}, stack: [] };
let navSkipPop = 0;
const moveName = k => { for (let i = sessions.length - 1; i >= 0; i--) { const e = sessions[i].exercises?.find(x => exKey(x.name) === k); if (e) return e.name.trim(); } return ''; };
const navLabel = e => !e ? t('tabs.' + (nav.cur.tab === 'progress' ? 'progress' : 'history')) : e.mv ? (moveName(e.mv) || t('tabs.progress')) : e.day ? dateShort(e.day) : t('tabs.' + e.tab);
// state.nav = cuántas entradas nuestras hay debajo (la profundidad real de history,
// que puede pasar al largo de la pila si se quitaron vistas que ya no existen).
const navDepth = () => history.state?.nav || 0;
// ¿La vista sigue existiendo? (borraste el día o el movimiento, o la edición se cerró)
const navOk = e => e.sum ? sessions.some(s => s.id === e.sum) : e.cedit ? editingCardioId === e.cedit : e.edit ? !!editingSession && editingSession.id === e.edit : (!e.day || dayHas(e.day)) && (!e.mv || !!moveName(e.mv));
function navGo(next) { nav.cur.y = scrollY; nav.stack.push(nav.cur); nav.cur = next; history.pushState({nav: navDepth() + 1}, ''); navShow(); }
function navBack() { if (nav.stack.length) history.back(); else { nav.cur = {tab: nav.cur.tab}; navShow(); } }
// Vuelve una vista sin esperar al popstate (lo usa salir de la edición).
function navPopNow() { if (!nav.stack.length) { nav.cur = {tab: nav.cur.tab}; return navShow(); } nav.cur = nav.stack.pop(); navSkipPop++; history.back(); navShow(); }
// Saca de la pila lo que ya no existe; si la vista abierta tampoco, muestra la primera válida.
function navPrune() { nav.stack = nav.stack.filter(navOk); if (!navOk(nav.cur)) navShow(); }
function navShow() {
  while (!navOk(nav.cur) && nav.stack.length) nav.cur = nav.stack.pop();
  if (!navOk(nav.cur)) nav.cur = {tab: nav.cur.tab};
  const c = nav.cur; progressKey = c.mv || null;
  if (c.cedit) { setCaptureMode('cardio'); showTab('session'); }
  else if (c.edit || c.sum) {
    $$('.view').forEach(v => v.classList.toggle('active', v.id === (c.sum ? 'summaryView' : 'editView')));
    $$('.tab').forEach(x => x.classList.toggle('active', x.dataset.view === c.tab)); syncChrome(); if (c.sum) renderSummary();
  } else {
    showTab(c.tab);
    if (c.tab === 'history') renderHistory(); else if (c.tab === 'progress') populateProgress(); else if (c.tab === 'records') renderPRs();
  }
  const h = c.sum ? $('#summaryTitle') : c.cedit ? $('#cardioFormTitle') : c.edit ? $('#editTitle') : c.day ? $('#dayDetail .dd-title') : c.mv ? $('#progressDetail .pg-title') : $(`#${c.tab}View h2`);
  if (h) { h.tabIndex = -1; h.focus({preventScroll: true}); }
  if (c.cedit) scrollToCardioForm(); else window.scrollTo({top: c.y || 0, behavior: 'instant'});
}
// Editar una salida de cardio es una vista más de la pila, como editar una sesión:
// guardar, cancelar o el «atrás» del teléfono vuelven a donde estabas (el día, la lista)
// y al modo que tenía el inicio.
function openCardioEdit(id) {
  if (nav.cur.cedit) { nav.cur.cedit = id; return navShow(); }
  navGo({tab: 'session', cedit: id, mode: captureMode});
}
function closeCardioEdit() {
  const c = nav.cur; resetCardioForm();
  if (!c.cedit) return;
  setCaptureMode(c.mode); navPopNow();
}
// Tocar una pestaña: la pila se vacía y sus entradas salen del historial.
function navReset(tab) { if (navDepth()) { navSkipPop++; history.go(-navDepth()); } nav.stack = []; nav.cur = {tab}; progressKey = null; }
function showTab(view) {
  $$('.tab').forEach(x => x.classList.toggle('active', x.dataset.view === view));
  $$('.view').forEach(v => v.classList.toggle('active', v.id === `${view}View`));
  syncChrome();
}
function openMove(k) { navGo({tab: 'progress', mv: k}); }
const closeMove = () => navBack();
// Al recargar con vistas apiladas, la app arranca limpia: se olvida esa entrada.
if (history.state?.nav || history.state?.mv) history.replaceState(null, '');
addEventListener('popstate', async () => {
  if (navSkipPop) { navSkipPop--; return; }
  // Pila vacía pero la entrada es nuestra (recarga, vistas quitadas): salta las
  // sobrantes de una vez. Solo con state.nav, así nunca sale de la app.
  if (!nav.stack.length) { if (navDepth()) { navSkipPop++; history.go(-navDepth()); } return; }
  if (nav.cur.cedit) { const m = nav.cur.mode; resetCardioForm(); setCaptureMode(m); }
  // «Atrás» con el editor abierto = cancelar; con cambios, pregunta y si dices que no, se queda.
  if (nav.cur.edit && editingSession) {
    if (editSnapshot() !== editBaseline && !(await showConfirm(t('session.discardEdit'), {danger: true, okText: t('session.discardEditOk')}))) { history.pushState({nav: navDepth() + 1}, ''); return; }
    editingSession = null; $('#editList').innerHTML = '';
  }
  nav.cur = nav.stack.pop(); navShow();
  if (!nav.stack.length && navDepth()) { navSkipPop++; history.go(-navDepth()); }
});
// Lo que se toca sin ser <button>: Enter o espacio hacen lo mismo que el toque.
const tapable = (el, fn) => { el.onclick = fn; el.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); } }; };
function populateProgress() { renderGlobalStats(); renderProgress(); }
function renderProgress() {
  const list = $('#progressList'), detail = $('#progressDetail'); if (!list) return;
  const all = moveStats(), open = progressKey && all.find(m => m.key === progressKey);
  list.hidden = !!open; detail.hidden = !open;
  $('#progressView').classList.toggle('is-detail', !!open);
  if (open) return renderMoveDetail(open);
  const many = all.filter(m => m.hist.length >= 2).sort((a,b) => b.hist.length - a.hist.length);
  if (!many.length) { list.innerHTML = `<p class="no-data">${t('prog.empty')}</p>`; return; }
  const col = k => k === 'flat' ? 'var(--red)' : k === 'off' ? 'var(--muted)' : 'var(--hot)';
  list.innerHTML = ['up','pr','ok','flat','off'].map(k => {
    const l = many.filter(m => m.st.k === k); if (!l.length) return '';
    const head = `${t('prog.group.' + k)} · ${l.length}`, rows = l.map(m => `<button type="button" class="pg-mv" data-mv="${escapeHtml(m.key)}"><b>${escapeHtml(m.name)}</b>${sparkSvg(m.hist.map(h => m.loaded ? h.top : h.v), 84, 34, col(k))}<small>${moveLabel(m)} · ${t('prog.times', {n: m.hist.length})}<br><span class="pg-chip ${k}">${escapeHtml(stText(m.st))}</span></small></button>`).join('');
    // Los que dejaste van plegados: son historia, no lo que toca hoy.
    return k === 'off' ? `<details class="pg-off"${offOpen ? ' open' : ''}><summary class="pg-h">${head}</summary>${rows}</details>` : `<h3 class="pg-h">${head}</h3>${rows}`;
  }).join('');
  const off = $('.pg-off', list); if (off) off.ontoggle = () => { offOpen = off.open; };
  $$('.pg-mv', list).forEach(b => b.onclick = () => openMove(b.dataset.mv));
}
function renderMoveDetail(m) {
  const root = $('#progressDetail'), f = m.first, l = m.last;
  const wks = Math.round((new Date(l.date+'T12:00') - new Date(f.date+'T12:00')) / 6048e5);
  const lab = h => m.loaded ? `${nfW(h.top)}<small>× ${h.reps.join('·')}</small>` : t('prog.repsN', {n: h.v});
  const g = goalText(m.goal);
  root.innerHTML = `<button type="button" class="pg-back">‹ ${escapeHtml(navLabel(nav.stack.at(-1)))}</button><h2 class="pg-title">${escapeHtml(m.name)}</h2>
    <div class="pg-vs"><div><small>${t('prog.firstTime')} · ${dateShort(f.date)}</small><b>${lab(f)}</b></div><span class="pg-ar">→</span><div class="now"><small>${t('prog.lastTime')} · ${dateShort(l.date)}</small><b>${lab(l)}</b></div></div>
    <div class="pg-pct">${m.pct >= 0 ? '+' : ''}${m.pct}%</div><p class="pg-sub">${t(m.loaded ? 'prog.pctLoaded' : 'prog.pctReps', {w: weeksText(wks)})}</p>
    <h3 class="pg-h">${t('prog.stairsTitle')}</h3><p class="pg-sub">${t(m.loaded ? 'prog.stairsSub' : 'prog.stairsSubReps')}</p>
    <div class="pg-fig"><svg></svg></div>
    <div class="pg-meta"><small>${t('prog.nextGoal')}</small><b>${escapeHtml(g.t)}</b><small>${escapeHtml(g.why)}</small></div>
    <h3 class="pg-h">${t('prog.lastTimes')}</h3>
    <table class="pg-tbl">${[...m.hist].reverse().slice(0, 6).map(h => { const fig = m.loaded ? `${nfW(h.top)} × ${h.reps.join('·')}` : t('prog.repsN', {n: h.reps.join('·')}), rec = isDayRecord(m.hist, h.date);
      return `<tr class="tap" tabindex="0" role="link" data-day="${escapeHtml(h.date)}" aria-label="${escapeHtml(`${dayLong(h.date)}: ${fig}${rec ? ', ' + t('day.record') : ''}`)}"><td>${dateShort(h.date)}${rec ? ` <span class="pg-star" role="img" aria-label="${t('day.record')}">★</span>` : ''}</td><td>${fig}</td></tr>`; }).join('')}</table>`;
  root.querySelector('.pg-back').onclick = closeMove;
  $$('tr[data-day]', root).forEach(r => tapable(r, () => openDay(r.dataset.day)));
  drawStairs(m);
}
// Escalera del peso de trabajo: sube un escalón con cada aumento («+X») y bajo
// cada meseta, las reps de la primera serie al empezar y al terminar ese peso.
function drawStairs(m) {
  const box = $('#progressDetail .pg-fig svg'); stairsMove = m; if (!box || !box.clientWidth) return; stairsW = box.clientWidth;
  const h = m.hist, W = box.clientWidth, H = box.clientHeight, pad = 30;
  const vals = h.map(z => m.loaded ? z.top : z.v), mx = Math.max(...vals), mn = Math.min(...vals) * 0.92;
  const x = i => pad + i * (W - pad - 12) / Math.max(1, h.length - 1), y = v => H - 18 - (v - mn) / (mx - mn || 1) * (H - 44);
  const num = v => m.loaded ? nfN(v) : String(v);
  let d = `M${x(0)},${y(vals[0])}`; vals.forEach((v,i) => { if (i) d += ` H${x(i)} V${y(v)}`; });
  // Etiquetas sin pisarse: a menos de GAP px de otra de su fila se omite. Se
  // eligen primero la más reciente y después las subidas más grandes; y nunca
  // encima de un punto de la línea.
  const GAP = 26, pts = vals.map((v,i) => [x(i), y(v)]);
  const onDot = (cx, cy) => pts.some(([px, py]) => Math.abs(px - cx) < 9 && cy - 9 < py && py < cy + 4);
  const pick = cands => { const kept = [];
    cands.forEach(c => { if (!onDot(c.x, c.y) && kept.every(k => Math.abs(k.x - c.x) >= GAP)) kept.push(c); });
    return kept.map(c => c.html).join(''); };
  const ups = []; vals.forEach((v,i) => { if (i && v > vals[i-1]) ups.push({ i, d: v - vals[i-1], x: x(i), y: y(v)-9,
    html: `<text x="${x(i)}" y="${y(v)-9}" fill="var(--hot)" font-size="11" font-weight="700" text-anchor="middle">+${num(v - vals[i-1])}</text>` }); });
  const last = ups.at(-1), lbl = pick(last ? [last, ...ups.slice(0, -1).sort((a,b) => b.d - a.d)] : []);
  const pl = [];
  if (m.loaded) { let i = 0; while (i < h.length) { let j = i; while (j + 1 < h.length && vals[j+1] === vals[i]) j++;
    const a = h[i].reps[0], b = h[j].reps[0], cx = (x(i)+x(j))/2, cy = y(vals[i])+17;
    pl.push({ x: cx, y: cy, n: j - i, html: `<text x="${cx}" y="${cy}" fill="var(--ink)" font-size="11" text-anchor="middle" opacity=".8">${a === b || j === i ? a : a + '→' + b}</text>` }); i = j + 1; } }
  const plat = pick([...pl].reverse());
  box.innerHTML = `${plat}<line x1="${pad}" x2="${W}" y1="${H-18}" y2="${H-18}" stroke="var(--line)"/><text x="0" y="${y(mx)+4}" fill="var(--muted)" font-size="11">${num(mx)}</text><text x="0" y="${y(vals[0])+4}" fill="var(--muted)" font-size="11">${num(vals[0])}</text>
    <path d="${d} H${W-4}" fill="none" stroke="var(--hot)" stroke-width="3" stroke-linejoin="round"/>${vals.map((v,i) => `<circle cx="${x(i)}" cy="${y(v)}" r="${h[i] === m.rec ? 5 : 3}" fill="${h[i] === m.rec ? 'var(--gold)' : 'var(--hot)'}"/>`).join('')}${lbl}
    <text x="${pad}" y="${H-3}" fill="var(--muted)" font-size="11">${dateShort(h[0].date)}</text><text x="${W-4}" y="${H-3}" fill="var(--muted)" font-size="11" text-anchor="end">${dateShort(h.at(-1).date)}</text>`;
}
// Al girar o cambiar el ancho solo se redibuja la escalera, sin recalcular nada.
let stairsW = 0, stairsT = 0, stairsMove = null;
addEventListener('resize', () => { clearTimeout(stairsT); stairsT = setTimeout(() => {
  const box = $('#progressDetail .pg-fig svg'); if (!progressKey || !viewOn('progress') || !box || box.clientWidth === stairsW) return;
  if (stairsMove?.key === progressKey) drawStairs(stairsMove);
}, 150); });
// --- Temporizador de descanso ---
let restInterval=null, restTimeout=null, restTick=null, restEnds=0, restTotal=0, restDuration=Number(localStorage.getItem('loadout-rest-default'))||90;
function fmtRest(s){s=Math.max(0,s);return `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;}
// Cuánto queda lleno el fondo de la barra (1 = recién arrancado, 0 = terminado).
function restFill(left,total){ return total>0 ? Math.min(1,Math.max(0,left/total)) : 0; }
function startRest(seconds=restDuration){
  restDuration=seconds; restTotal=seconds; restEnds=Date.now()+seconds*1000; clearInterval(restInterval);
  $('#restTimer').classList.add('is-running'); document.body.classList.add('rest-running');
  // Pide permiso de notificaciones la primera vez: es el único aviso fiable
  // cuando la app queda en segundo plano.
  if('Notification' in window && Notification.permission==='default'){ try{ Notification.requestPermission(); }catch{} }
  restTick=()=>{const left=Math.round((restEnds-Date.now())/1000); showRest(fmtRest(left));
    $('#restMain').style.setProperty('--p',restFill((restEnds-Date.now())/1000,restTotal));
    if(left<=0){stopRest(); beep(); if(navigator.vibrate && localStorage.getItem('loadout-vibrate')!=='off')navigator.vibrate([200,100,200]);
      if(document.hidden) notifyRestDone();}};
  restTick(); restInterval=setInterval(restTick,250);
  // En segundo plano el navegador espacia los intervalos, pero un timeout único
  // apuntado al final suele respetarse (rests < 5 min no entran en la
  // limitación fuerte). Es el aviso puntual sin necesidad de audio.
  clearTimeout(restTimeout); restTimeout=setTimeout(()=>{ if(restInterval&&restTick) restTick(); }, seconds*1000+80);
  primeBeep(); keepAwake(); syncChrome();
}
// −15 s / +15 s del panel: corre el final (nunca antes de ahora) y el total.
function adjustRest(delta){
  if(!restInterval) return;
  restEnds=Math.max(Date.now(),restEnds+delta*1000); restTotal=Math.max(0,restTotal+delta);
  clearTimeout(restTimeout); restTimeout=setTimeout(()=>{ if(restInterval&&restTick) restTick(); }, restEnds-Date.now()+80);
  restTick();
}
function toggleRestPanel(open){
  const p=$('#restPanel'), next=open ?? p.hidden;
  p.hidden=!next; $('#restMain').setAttribute('aria-expanded',String(next));
}

// --- Aviso puntual con la pantalla apagada (opcional, apagado por defecto) ---
// Una pista de audio inaudible en bucle hace que la página cuente como
// "reproduciendo" y el sistema nunca la congela: el pitido suena exacto incluso
// con la pantalla apagada. El costo es que el sistema le da foco de audio y baja
// un poco el volumen de otras apps, así que viene APAGADO por defecto: sin él,
// el timeout apuntado al final + la notificación cubren el caso normal, y solo
// con pantalla apagada mucho rato el aviso puede llegar tarde. Quien quiera
// exactitud a cambio del bajón de volumen lo enciende en ajustes.
const KEEPALIVE_KEY='loadout-bgtimer';
let keepEl=null;
// WAV de un segundo a volumen mínimo: el silencio absoluto lo descartan algunos
// móviles, así que llevamos la amplitud más baja que existe (1 sobre 32767).
function silentTrack(){
  const rate=8000, n=rate, buf=new ArrayBuffer(44+n*2), v=new DataView(buf);
  const txt=(off,s)=>{ for(let i=0;i<s.length;i++) v.setUint8(off+i,s.charCodeAt(i)); };
  txt(0,'RIFF'); v.setUint32(4,36+n*2,true); txt(8,'WAVEfmt ');
  v.setUint32(16,16,true); v.setUint16(20,1,true); v.setUint16(22,1,true);
  v.setUint32(24,rate,true); v.setUint32(28,rate*2,true); v.setUint16(32,2,true); v.setUint16(34,16,true);
  txt(36,'data'); v.setUint32(40,n*2,true);
  for(let i=0;i<n;i++) v.setInt16(44+i*2, i%2?1:-1, true);
  return URL.createObjectURL(new Blob([buf],{type:'audio/wav'}));
}
function keepAwake(){
  if(localStorage.getItem(KEEPALIVE_KEY)!=='on') return;
  try{
    if(!keepEl){ keepEl=new Audio(silentTrack()); keepEl.loop=true; keepEl.volume=.02; }
    // Se lanza desde el toque que inicia el descanso, así que el navegador lo
    // permite; ese play también "desbloquea" el elemento para poder reanudarlo
    // luego sin gesto, al pasar a segundo plano.
    keepEl.play().then(()=>{ setMediaInfo(); if(!document.hidden) keepEl.pause(); }).catch(()=>{});
  }catch{}
}
function releaseAwake(){ try{ keepEl?.pause(); }catch{} }
// El control de reproducción del sistema queda con el nombre de la app y su
// botón de parar corta el descanso, en vez de dejar un audio fantasma sonando.
function setMediaInfo(){
  if(!('mediaSession' in navigator)) return;
  try{
    navigator.mediaSession.metadata=new MediaMetadata({title:t('rest.mediaTitle'),artist:'LOADOUT',artwork:[{src:'src/img/icon-192.png',sizes:'192x192',type:'image/png'}]});
    navigator.mediaSession.setActionHandler('pause',()=>stopRest());
    navigator.mediaSession.setActionHandler('stop',()=>stopRest());
  }catch{}
}
// Aviso del sistema para cuando el descanso termina con la app en segundo plano.
function notifyRestDone(){
  if(!('Notification' in window) || Notification.permission!=='granted') return;
  const opts={body:t('rest.notifBody'), icon:'src/img/icon-192.png', tag:'loadout-rest', vibrate:[200,100,200]};
  if(navigator.serviceWorker && navigator.serviceWorker.controller){
    navigator.serviceWorker.ready.then(r=>r.showNotification(t('rest.notifTitle'),opts)).catch(()=>{});
  } else { try{ new Notification(t('rest.notifTitle'),opts); }catch{} }
}
// El audio de fondo solo suena con la app oculta: al esconderse arranca (para que
// el sistema no congele el contador) y al volver se corta y el contador se pone al
// día de inmediato (el fin del descanso se calcula con la hora real).
document.addEventListener('visibilitychange',()=>{
  if(!restInterval) return;
  if(document.hidden){ keepAwake(); }
  else { releaseAwake(); if(restTick) restTick(); }
});
// El contador queda fijo: al detener vuelve al estado en reposo mostrando la duración elegida.
function stopRest(){clearInterval(restInterval);restInterval=null;clearTimeout(restTimeout);restTimeout=null;releaseAwake();$('#restTimer').classList.remove('is-running');document.body.classList.remove('rest-running');$('#restMain').style.setProperty('--p',0);toggleRestPanel(false);showRest(fmtRest(restDuration));syncChrome();}
// Quieto lleva ▸: tocar la barra lo arranca.
function showRest(txt){$('#restDisplay').textContent=$('#restTimer').classList.contains('is-running')?txt:`▸ ${txt}`;
  // Que la etiqueta diga qué hará el toque; en data-i18n-aria sobrevive al cambio de idioma.
  const b=$('#restMain'); if(b){ b.dataset.i18nAria=restInterval?'rest.running':'rest.start'; b.setAttribute('aria-label',t(b.dataset.i18nAria)); }}
// Un solo AudioContext, creado en el toque que inicia el descanso: uno nuevo al
// vencer el timer en segundo plano nace suspendido y el pitido sale mudo — de ahí
// venía el "a veces suena, a veces no".
let beepCtx=null;
function primeBeep(){try{if(!beepCtx)beepCtx=new (window.AudioContext||window.webkitAudioContext)();if(beepCtx.state==='suspended')beepCtx.resume().catch(()=>{});}catch{}}
function beep(){if(localStorage.getItem('loadout-sound')==='off')return;try{primeBeep();const ctx=beepCtx;if(!ctx)return;const o=ctx.createOscillator(),g=ctx.createGain();o.connect(g);g.connect(ctx.destination);o.frequency.value=880;g.gain.setValueAtTime(.3,ctx.currentTime);g.gain.exponentialRampToValueAtTime(.001,ctx.currentTime+.6);o.start();o.stop(ctx.currentTime+.6);}catch{}}
$$('#restTimer [data-rest]').forEach(b=>b.onclick=()=>startRest(Number(b.dataset.rest)));
$$('#restTimer [data-adjust]').forEach(b=>b.onclick=()=>adjustRest(Number(b.dataset.adjust)));
$('#restSkip').onclick=()=>stopRest();
// En reposo el toque arranca el descanso; corriendo, abre o cierra el panel.
$('#restMain').onclick=()=>{ if(restInterval) toggleRestPanel(); else startRest(); };
showRest(fmtRest(restDuration));

// --- Récords personales ---
function escapeHtml(v){return String(v).replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));}

function renderTodayDates(){
  $('#today').textContent=new Intl.DateTimeFormat(dateLocale(),{weekday:'long',day:'numeric',month:'long'}).format(new Date());
}
renderTodayDates();
// Solo una tarjeta nueva entra animada: antes la animación se repetía en cada
// repintado (cambiar unidad, idioma, sincronizar) y la lista "saltaba".
const addFresh = () => { if (!cards().length) leaveResumed(); const c = addExercise(); c.classList.add('is-new'); openOnly(c); saveDraft(); };
$('#addExercise').onclick=addFresh; $('#emptyAddExercise').onclick=addFresh; $('#homeFree').onclick=addFresh;
$('#finishSession').onclick=finishSession;
$('#exampleRoutine').onclick=loadExampleRoutine;
// Cambiar de unidad no toca el historial (siempre en kg): basta repintar, pero
// hay que reinterpretar lo ya tecleado, que estaba en la unidad anterior.
function setUnit(next) {
  if(next===unit()) return;
  const draft=activeSession ? collectDraft() : null; // queda sellado con la unidad vieja
  localStorage.setItem(UNIT_KEY, next);
  if(draft) activeSession=draft;                     // exercisesForRender lo convertirá
  renderActiveSession(); updateDashboard(); saveDraft();
}
// Cambiar la fecha cambia qué cuenta como "la última vez": se repintan las referencias.
$('#sessionDate').onchange=()=>setSessionDate($('#sessionDate').value);
$('#sessionDateReset').onclick=()=>setSessionDate(todayKey());
$('#pastBannerReset').onclick=()=>setSessionDate(todayKey());
// Tocar un día de la semana es "quiero anotar ese día": lleva a CAPTURAR con esa
// fecha (en fuerza o en cardio, lo que esté abierto). Mientras se edita una
// sesión pasada no hace nada: cambiar de pestaña tiraría la edición.
function pickWeekDay(key) {
  if (!key || editingSession) return;
  $('.tab[data-view="session"]')?.click();
  if (captureMode === 'cardio') { $('#cardioDate').value = key; paintCardioMore(); }
  else setSessionDate(key);
  const chip = captureMode === 'cardio' ? $('#cardioMore summary') : $('#sessionDateChip');
  if (key !== todayKey()) { chip?.classList.remove('is-flash'); void chip?.offsetWidth; chip?.classList.add('is-flash'); }
  window.scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' });
}
$('#streakWeek').addEventListener('click', e => {
  const day = e.target.closest('.wd[data-date]');
  if (!day || day.disabled) return;
  pickWeekDay(day.dataset.date);
});
// Una sesión vacía que nació ayer (la app quedó abierta de un día para otro) no
// debe amanecer con fecha vieja. Si el día lo eligió la persona, se respeta.
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !activeSession || activeSession._datePicked || editingSession) return;
  if (activeSession.date !== todayKey() && !draftHasContent(collectDraft())) setSessionDate(todayKey());
});
$('#editCancel').onclick=exitEditing;
$('#editSave').onclick=saveEditing;
$('#editDelete').onclick=deleteEditing;
$('#editAddExercise').onclick=()=>{ $('#editList').insertAdjacentHTML('beforeend', esRow()); bindEditRows(); };
$('#editDate').onchange=()=>{ if(editingSession && $('#editDate').value) editingSession.date=$('#editDate').value; };
// Cualquier tecleo en series/nombres del ejercicio persiste el borrador.
$('#exerciseList').addEventListener('input', saveDraft);

$('#routineNewName').oninput=paintSheetName;
$('#sheetName').onsubmit=e=>{ e.preventDefault(); const n=capText($('#routineNewName').value.trim()); if(!n) return;
  if(sheetStep==='rename') pickRoutine(n); else createRoutine(n); };
$('#sheetNew').onclick=()=>showSheetStep('new'); $('#sheetRename').onclick=()=>showSheetStep('rename'); $('#sheetOther').onclick=()=>showSheetStep('pick');
$('#summaryDone').onclick=closeSummary;
$('#routineOpen').onclick=()=>openRoutineSheet();
// Lo que escribes empieza en mayúscula. Va en captura, antes que los demás oyentes,
// para que todos lean ya el valor corregido. Mientras el teclado arma una palabra
// (isComposing, Android) no se toca el valor: se corrige al terminarla.
const CAP_FIELDS='#routineNewName,#editName,#reName,#saveRoutineName,#cardioActivity,#cardioNote,.exercise-name,.re-move-name';
function capField(el, fix=capFirst) {
  if (!el?.matches?.(CAP_FIELDS)) return;
  const v=fix(el.value); if (v===el.value) return;
  const a=el.selectionStart, b=el.selectionEnd; el.value=v; el.setSelectionRange?.(a,b);
}
document.addEventListener('input',e=>{ if(!e.isComposing) capField(e.target); },true);
document.addEventListener('compositionend',e=>capField(e.target),true);
// Al salir del campo, también lo escrito todo en mayúsculas («PECHO» → «Pecho»).
document.addEventListener('change',e=>{
  capField(e.target, e.target.id==='cardioNote' ? v=>capText(v,false) : capText);
},true);
$('#backStrength').onclick=()=>setCaptureMode('strength');
$('#moreCardio').onclick=()=>{ $('#moreMenu').hidePopover?.(); setCaptureMode('cardio'); };
$('#moreSaveRoutine').onclick=()=>{ $('#moreMenu').hidePopover?.(); saveScreenAsRoutine(); };
// Toque en el fondo (fuera de la caja de la hoja) la cierra; Esc la cierra el navegador.
$('#routineSheet').addEventListener('click',e=>{ if(e.target!==e.currentTarget) return; const r=e.currentTarget.getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom) closeRoutineSheet(); });
// Menú ⋯: cada opción reenvía el toque al botón de siempre, así la lógica no cambia.
$$('#moreMenu [data-forward]').forEach(b=>b.onclick=()=>{ $('#moreMenu').hidePopover?.(); $('#'+b.dataset.forward)?.click(); });
$('#clearSession').onclick=async ()=>{
  if(!listEl().children.length)return;
  if(!(await showConfirm(t('session.clearConfirm'), {danger:true, okText:t('session.clearOk')})))return;
  // Vaciar de verdad: id y fecha nuevos. Antes solo borraba las tarjetas y
  // dejaba la sesión atada al día que estuvieras arrastrando.
  activeSession = makeSession(); clearDraft(); renderActiveSession();
};
// Borrar un entrenamiento vive ahora en la vista de edición (#editDelete).
// Cambiar de pestaña vuelve arriba (antes quedabas a media página de la vista
// anterior) y, si hay una edición con cambios, pregunta antes de tirarla.
$$('.tab').forEach(tab=>tab.onclick=async()=>{
  if(editingSession){
    if(editSnapshot()!==editBaseline && !(await showConfirm(t('session.discardEdit'),{danger:true,okText:t('session.discardEditOk')}))) return;
    editingSession=null; $('#editList').innerHTML=''; $('#editView').classList.remove('active');
  }
  navReset(tab.dataset.view); showTab(tab.dataset.view);
  window.scrollTo({top:0,behavior:'instant'});
  if(tab.dataset.view==='progress')populateProgress();if(tab.dataset.view==='history')renderHistory();if(tab.dataset.view==='records')renderPRs();if(tab.dataset.view==='config')window.renderConfig?.();
});
$$('#historyModes button').forEach(b=>b.onclick=()=>{ calMode=b.dataset.mode; renderHistory(); }); $('#historySearch').oninput=renderHistory; $('#historyPeriod').onchange=renderHistory; $('#themeButton').onclick=()=>document.body.classList.toggle('dark');
$('#exportData').onclick=()=>{const payload={app:'LOADOUT',version:1,exportedAt:new Date().toISOString(),sessions,templates,cardio,deleted:deletedIds};const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'});const link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download=`${t('export.filename')}-${todayKey()}.json`;link.click();URL.revokeObjectURL(link.href);window.markBackupDone?.();};
$('#importData').onchange=async event=>{const file=event.target.files[0];if(!file)return;try{const payload=JSON.parse(await file.text());if(!Array.isArray(payload.sessions))throw new Error();if(!(await showConfirm(t('import.confirm',{n:payload.sessions.length}),{danger:true,okText:t('import.ok')})))return;window.snapshot?.(t('import.reason'));deletedIds=mergeDeleted(deletedIds,payload.deleted);saveDeleted();sessions=payload.sessions;if(Array.isArray(payload.templates)){templates=payload.templates;saveTemplates();}if(Array.isArray(payload.cardio)){cardio=payload.cardio;saveCardio();}save();clearDraft();activeSession=makeSession();renderActiveSession();updateDashboard();await showAlert(t('import.done'));}catch{await showAlert(t('import.invalid'));}finally{event.target.value='';}};
// Recupera el borrador de la sesión en curso si se recargó/cerró sin finalizar.
(function restoreDraft(){
  const draft=readDraft();
  // Un día elegido a mano sobrevive a que el sistema cierre la app, pero solo
  // unas horas: al día siguiente, una fecha vieja sin nada anotado es un despiste.
  const fechaReciente = draft?._datePicked && draft._savedAt && Date.now() - new Date(draft._savedAt) < 12*3600e3;
  if((draftHasContent(draft) || fechaReciente) && !yaGuardada(draft)) activeSession=draft; else clearDraft();
})();
renderActiveSession();updateDashboard();
// Un borrador de otro día no se reanuda como si fuera lo de hoy: se pregunta.
// Es el camino por el que el entrenamiento de hoy terminaba con fecha vieja.
(async () => {
  const d = activeSession?.date;
  if (!d || d === todayKey() || !draftHasContent(activeSession)) return;
  const seguir = await showConfirm(t('session.oldDraft', { date: dateFmt(d) }),
    { okText: t('session.oldDraftKeep'), cancelText: t('session.oldDraftDrop') });
  if (!seguir) { clearDraft(); activeSession = makeSession(); renderActiveSession(); }
})();
// Repintar parte de activeSession, que no se entera de lo agregado en pantalla:
// sin leer la pantalla primero (como hace setUnit), cambiar de idioma a mitad
// del entrenamiento borraba los movimientos cargados desde que se abrió la app.
window.onLangChange=()=>{ if(activeSession) activeSession=collectDraft(); renderTodayDates(); renderActiveSession(); updateDashboard(); };

if('serviceWorker' in navigator && location.protocol!=='file:')navigator.serviceWorker.register('sw.js');

// Superficie para tests/index.html. Sin `type="module"` las `const` y `let` de
// nivel superior no quedan colgadas de `window`, así que hay que exponerlas a
// mano para poder probarlas desde fuera. Es solo un objeto: no cambia la app.
window.LOADOUT_TEST = {
  nextRoutine, recordInReach, weeksFrom, weeksHistory, calMonth, e1rm, exKey, getLastExercise, addSet, suggestionFor, planFromSession, sameStructure, routineChanged, progressionFor, moveStats, compareSets, summaryOf, canResume, draftFromSaved, resumeSession, finishSession, renderActive: () => renderActiveSession(), setActive: v => { activeSession = v; }, setDeltas, isDayRecord, groupByKey, getActive: () => activeSession, refreshReady, refreshSetNumbers, clearSet, planFromScreen, headStats, restFill, swipeDecision, swipeOffset, toUnit, fromUnit, toDisplay, mergeTemplates, personalRecords, exercisesForRender, syncDraft,
  mergeDeleted, applyDeleted, draftInProgress, collectSession,
  capFirst, capText, getSessions: () => sessions, setSessions: v => { sessions = v; },
  activeMs, sessionTiming, fmtDur, durDelta, strengthCurve, nextMilestone, heatWeeks,
  getTemplates: () => templates, setTemplates: v => { templates = v; },
  getDeleted: () => deletedIds, setDeleted: v => { deletedIds = v; },
  navCur: () => nav.cur,
};
