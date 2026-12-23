// ---------------------------------------------------------------------------
// Pestaña RUTINAS — donde se arman los planes
// ---------------------------------------------------------------------------
// Planear y anotar son dos actividades distintas, en dos momentos distintos:
// el plan lo pensás sentado en tu casa, lo de hoy lo anotás entre serie y serie
// con el pulso a 140. Cuando los controles de planear vivían dentro de CAPTURAR
// —un botón "fijar" en la barra, una chincheta en cada fila del selector— la
// pantalla de hacer cobraba ruido todos los días por algo que se toca una vez
// al mes. Acá está todo eso junto, y CAPTURAR se quedó solo con lo de hoy.

// Rutina en edición. `null` = el editor está cerrado; sin id = es nueva.
let editing = null;

// --- Lista -------------------------------------------------------------------
// Muestra todas las rutinas, tengan plan o no. Las que no lo tienen son nombres
// que aparecieron al entrenar: ofrecen crear el plan a partir de esa sesión, que
// es de lejos la forma más cómoda de empezar una — ya está casi escrita.
function renderRoutines() {
  const root = document.querySelector('#routinesList');
  if (!root) return;
  const items = routineEntries();
  if (!items.length) {
    root.innerHTML = `<div class="routines-empty"><p>${t('routines.empty')}</p></div>`;
    return;
  }
  root.innerHTML = items.map(r => {
    const plan = r.planned ? planFor(r.name) : null;
    const moves = plan ? (plan.exercises || []).map(e => e.name).join(' · ') : t('routines.noPlan');
    // Si la entrenaste distinta DESPUÉS de tocar el plan por última vez (y no la
    // guardaste al finalizar), se ofrece pasarla al plan. Lo anterior a esa
    // edición no cuenta: el plan ya es lo que decidiste.
    const last = plan ? lastSessionByRoutine(r.name) : null;
    const fromLast = last && (last.updatedAt || `${last.date}T23:59`) > (plan.updatedAt || '')
      && !sameStructure(planFromSession(last.exercises), plan.exercises);
    const actions = plan
      ? (fromLast ? `<button class="secondary-button" data-update="${escapeHtml(r.name)}">${t('routines.updateFromLast')}</button>` : '')
        + `<button class="secondary-button" data-edit="${escapeHtml(r.name)}">${t('routines.edit')}</button>`
        + `<button class="secondary-button danger-btn" data-del="${escapeHtml(plan.id)}">${t('routines.delete')}</button>`
      : `<button class="secondary-button" data-from="${escapeHtml(r.name)}">${t('routines.createPlan')}</button>`;
    return `<div class="routine-card${plan ? ' has-plan' : ''}">`
      + `<div class="rc-main"><strong>${escapeHtml(r.name)}</strong>`
      + `<small>${escapeHtml(moves)}</small>`
      + `<small class="rc-meta">${routineMeta(r)}</small></div>`
      + `<div class="rc-actions">${actions}</div></div>`;
  }).join('');
  root.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => openEditor(b.dataset.edit));
  // De un toque, con deshacer: el plan de antes vuelve tal cual.
  root.querySelectorAll('[data-update]').forEach(b => b.onclick = () => {
    const plan = planFor(b.dataset.update), before = plan.exercises;
    saveRoutinePlan(plan.name, planFromSession(lastSessionByRoutine(plan.name).exercises));
    showToast(t('routines.updatedToast', { name: plan.name }), { action: t('toast.undo'), ms: 5000, onAction: () => saveRoutinePlan(plan.name, before) });
  });
  root.querySelectorAll('[data-from]').forEach(b => b.onclick = () => openEditorFromHistory(b.dataset.from));
  root.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => { await deleteTemplate(b.dataset.del); renderRoutines(); });
}

// --- Editor ------------------------------------------------------------------
// Cada movimiento es la misma tarjeta de CAPTURAR: se abre de a una, plegada
// muestra sus series y se reordena manteniéndola presionada. Antes era una
// ficha aparte, con otra cara y sin forma de cambiar el orden: armar el plan y
// anotar el día parecían dos apps distintas. Lo que acá no significa nada
// (ANT., récords, descanso) no aparece.
// El plan guarda estructura, no progresión: qué movimientos, cuántas series y
// con cuántas repeticiones. El peso sale del historial (la última sesión), que
// es lo que sirve para sobrecarga progresiva; anotarlo acá solo lo dejaba
// envejecer hasta contradecir lo que ya venías levantando.
const reList = () => document.querySelector('#reList');
const planCards = () => [...reList().querySelectorAll('.plan-card')];
const CHEVRON = '<svg viewBox="0 0 12 7" aria-hidden="true"><path d="M1 6l5-5 5 5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function planSetHtml(reps) {
  return `<div class="set-row"><span class="set-number"></span>`
    + `<input class="set-reps" inputmode="numeric" enterkeyhint="done" type="number" min="0" step="1" value="${reps || ''}" placeholder="${t('set.repsPlaceholder')}"/>`
    + `<button class="remove-set" type="button" title="${t('set.removeTitle')}">×</button></div>`;
}
function planCardHtml(ex) {
  const sets = (ex.sets || []).length ? ex.sets : [{ reps: 0 }];
  return `<article class="exercise-card plan-card">`
    + `<div class="exercise-head"><div><div class="ex-namewrap">`
    + `<input class="exercise-name" autocomplete="off" role="combobox" aria-expanded="false" aria-autocomplete="list" value="${escapeHtml(ex.name || '')}" placeholder="${t('exercise.namePlaceholder')}"/>`
    + `<div class="ac-panel" role="listbox" hidden></div></div><p class="exercise-summary" hidden></p></div>`
    + `<button class="collapse-exercise" type="button">${CHEVRON}</button></div>`
    + `<div class="card-body"><div class="card-body-in"><div class="sets">`
    + `<div class="set-labels"><span>${t('set.label.set')}</span><span>${t('set.label.reps')}</span></div>`
    + `<div class="set-rows">${sets.map(s => planSetHtml(s.reps)).join('')}</div></div>`
    + `<div class="card-foot"><button class="add-set" type="button">${t('set.add')}</button>`
    + `<button class="remove-exercise" type="button">${t('exercise.remove')}</button></div></div></div></article>`;
}
// Plegada se lee como en CAPTURAR: "×12 · ×12 · ×10".
function planSummary(card) {
  const reps = [...card.querySelectorAll('.set-reps')].map(i => num(i.value)).filter(Boolean);
  return reps.length ? reps.map(r => pairLabel(0, r)).join(' · ') : t('exercise.noSets');
}
function planCollapse(card, collapsed) {
  card.classList.toggle('is-collapsed', collapsed);
  const summary = card.querySelector('.exercise-summary');
  summary.hidden = !collapsed;
  if (collapsed) summary.textContent = planSummary(card);
  const btn = card.querySelector('.collapse-exercise'), label = t(collapsed ? 'exercise.expand' : 'exercise.collapse');
  btn.title = label; btn.setAttribute('aria-label', label);
}
// Uno abierto a la vez, como en CAPTURAR. `null` pliega todas.
function planOpenOnly(card) {
  planCards().forEach(c => planCollapse(c, c !== card));
  paintReorderHint(reList());
}
function bindPlanSets(card) {
  card.querySelectorAll('.set-number').forEach((n, i) => { n.textContent = String(i + 1).padStart(2, '0'); });
  card.querySelectorAll('.set-row').forEach(row => {
    row.querySelector('.set-reps').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } };
    row.querySelector('.remove-set').onclick = () => {
      const box = row.parentElement;
      if (box.children.length <= 1) return; // un movimiento sin series no se puede guardar
      const after = row.nextSibling, had = row.querySelector('.set-reps').value.trim();
      row.remove(); bindPlanSets(card);
      if (had) showToast(t('set.removed'), { action: t('toast.undo'), ms: 5000, onAction: () => {
        box.insertBefore(row, after?.parentElement === box ? after : null); bindPlanSets(card);
      } });
    };
  });
}
// Nombrar un movimiento que ya hiciste trae tus series de la última vez, como
// en CAPTURAR. Solo si todavía no escribiste reps: lo tecleado siempre manda.
function planFromLast(card) {
  const name = card.querySelector('.exercise-name').value, key = exKey(name);
  if (!key || card.dataset.sizedFor === key) return;
  card.dataset.sizedFor = key;
  if ([...card.querySelectorAll('.set-reps')].some(i => i.value.trim())) return;
  const sets = getLastExercise(name)?.sets;
  if (!sets?.length) return;
  card.querySelector('.set-rows').innerHTML = sets.map(s => planSetHtml(s.reps)).join('');
  bindPlanSets(card);
}
function addPlanCard(ex = { name: '', sets: [] }) {
  reList().insertAdjacentHTML('beforeend', planCardHtml(ex));
  const card = reList().lastElementChild, name = card.querySelector('.exercise-name');
  card.dataset.sizedFor = exKey(ex.name || '');
  bindPlanSets(card);
  const ac = nameAutocomplete(name, card.querySelector('.ac-panel'), () => planFromLast(card));
  name.oninput = ac.render;
  name.onblur = () => { planFromLast(card); ac.hide(); };
  // La serie nueva copia las reps de la de arriba: casi siempre es otra igual.
  card.querySelector('.add-set').onclick = () => {
    const last = [...card.querySelectorAll('.set-reps')].at(-1);
    card.querySelector('.set-rows').insertAdjacentHTML('beforeend', planSetHtml(num(last?.value)));
    bindPlanSets(card);
  };
  card.querySelector('.remove-exercise').onclick = () => {
    const after = card.nextSibling, label = name.value.trim();
    card.remove(); paintReorderHint(reList());
    showToast(label ? t('exercise.removedNamed', { name: label }) : t('exercise.removed'), { action: t('toast.undo'), ms: 5000, onAction: () => {
      reList().insertBefore(card, after?.parentElement === reList() ? after : null);
      planOpenOnly(card);
    } });
  };
  card.querySelector('.collapse-exercise').onclick = e => {
    e.stopPropagation();
    if (card.classList.contains('is-collapsed')) planOpenOnly(card); else planOpenOnly(null);
  };
  const justDropped = enableReorder(card, reList(), null, c => planCollapse(c, true));
  card.addEventListener('click', e => {
    if (!card.classList.contains('is-collapsed') || justDropped()) return;
    if (e.target.closest('.collapse-exercise, .remove-exercise')) return;
    planOpenOnly(card);
  });
  planCollapse(card, true);
  return card;
}
// Con un solo movimiento se abre para escribir; con varios queda la lista
// plegada, que es como se lee el plan entero y se cambia el orden.
function showEditor(name, exercises) {
  document.querySelector('#reName').value = name;
  reList().innerHTML = '';
  (exercises.length ? exercises : [{ name: '', sets: [] }]).forEach(ex => addPlanCard(ex));
  planOpenOnly(planCards().length === 1 ? planCards()[0] : null);
  document.querySelector('#routineEditor').hidden = false;
  document.querySelector('#routinesList').hidden = true;
}
function openEditor(name) {
  const plan = name ? planFor(name) : null;
  editing = plan ? { id: plan.id, name: plan.name } : { id: null, name: name || '' };
  showEditor(editing.name, plan?.exercises || []);
  document.querySelector('#reName').focus();
}
// Crear el plan de una rutina que ya entrenaste: se precarga con lo que hiciste
// la última vez y desde ahí lo ajustás. Escribirlo de cero sería absurdo.
function openEditorFromHistory(name) {
  const prev = lastSessionByRoutine(name);
  editing = { id: null, name };
  showEditor(name, (prev?.exercises || []).map(e => ({ name: e.name, sets: e.sets })));
}
function closeEditor() {
  editing = null;
  document.querySelector('#routineEditor').hidden = true;
  document.querySelector('#routinesList').hidden = false;
  renderRoutines();
}
function collectEditor() {
  return planCards().map(c => ({
    name: c.querySelector('.exercise-name').value.trim(),
    sets: [...c.querySelectorAll('.set-reps')].map(i => ({ reps: num(i.value.trim()) })).filter(s => s.reps),
  })).filter(e => e.name && e.sets.length);
}
async function saveEditor() {
  const name = document.querySelector('#reName').value.trim();
  if (!name) { await showAlert(t('routines.needName')); return; }
  const exercises = collectEditor();
  if (!exercises.length) { await showAlert(t('routines.needMoves')); return; }
  // Renombrar hacia un nombre ya usado por otro plan pisaría ese plan sin avisar.
  const clash = planFor(name);
  if (clash && clash.id !== editing?.id) {
    if (!(await showConfirm(t('routines.overwrite', { name }), { okText: t('routines.overwriteOk') }))) return;
  }
  if (editing?.id) {
    const plan = templates.find(x => x.id === editing.id);
    if (plan) Object.assign(plan, { name, exercises, updatedAt: new Date().toISOString() });
    saveTemplates(); window.renderConfig?.(); window.driveAutoSync?.();
  } else {
    saveRoutinePlan(name, exercises);
  }
  closeEditor();
  showToast(t('routines.savedToast', { name })); // antes se cerraba sin decir nada
}

// --- Crear una rutina --------------------------------------------------------
// Un solo camino, se abra desde el inicio, la hoja de rutina o esta pestaña: el
// nombre y después los movimientos. Queda guardada ahí mismo, sin tener que
// terminar un entrenamiento. Lo que llevas a medias sigue si cierras sin guardar.
let creating = { name: '', moves: [], step: 1 };
const createDlg = () => document.querySelector('#createDlg');
function openCreate() {
  if (!creating.moves.length) creating = { name: '', moves: [], step: 1 };
  createDlg().showModal(); fitCreate(); paintCreate();
}
// Series de tu última vez con ese movimiento y las reps que más repetiste (la
// primera suele ser de calentamiento; en empate, la más tardía). Sin historia, 3 × 10.
function usualReps(sets) {
  const count = r => sets.filter(s => s.reps === r).length;
  return sets.reduce((best, s) => !best || count(s.reps) >= count(best) ? s.reps : best, 0) || 10;
}
function newMove(name) {
  const sets = getLastExercise(name)?.sets?.filter(s => s.reps) || [];
  return { name, sets: sets.length || 3, reps: usualReps(sets) };
}
function planFromCreate(moves) { return moves.map(m => ({ name: m.name, sets: Array.from({ length: m.sets }, () => ({ reps: m.reps })) })); }
function paintCreate() {
  const one = creating.step === 1, el = id => document.querySelector(id);
  el('#crBack').textContent = `‹ ${t(one ? 'create.close' : 'create.toName')}`;
  el('#crStep').textContent = t('create.step', { n: creating.step });
  el('#crTitle').textContent = one ? t('sheet.name') : creating.name;
  el('#crName').hidden = !one; el('#crMoves').hidden = one; el('#crSave').hidden = one;
  if (one) {
    el('#crNameInput').value = creating.name;
    el('#crIdeas').innerHTML = t('create.ideaList').split('|').filter(n => !knownRoutine(n)).map(n => `<button type="button">${escapeHtml(n)}</button>`).join('');
    el('#crIdeasLab').hidden = !el('#crIdeas').innerHTML;
    el('#crIdeas').querySelectorAll('button').forEach(b => b.onclick = () => { el('#crNameInput').value = b.textContent; paintCreateName(); el('#crOk').focus(); });
    paintCreateName(); el('#crNameInput').focus();
  } else { el('#crFind').value = ''; el('#crOk').textContent = t('create.saveGo'); paintCreateMoves(); el('#crTitle').focus(); }
}
// Si el nombre ya existe, el botón abre esa rutina en vez de duplicarla.
function paintCreateName() {
  const n = document.querySelector('#crNameInput').value.trim(), old = n && knownRoutine(n), ok = document.querySelector('#crOk');
  creating.name = n; ok.disabled = !n;
  ok.textContent = old ? t('sheet.open', { name: old.name }) : `${t('create.next')} ›`;
  document.querySelector('#crDup').textContent = old ? t('sheet.exists') : '';
}
function paintCreateMoves() {
  const root = document.querySelector('#crList'), none = !creating.moves.length;
  const step = (m, k) => { const l = escapeHtml(`${t('create.' + k)}: ${m.name}`);
    return `<span class="cr-stp"><button type="button" data-k="${k}" data-d="-1" aria-label="− ${l}">−</button><input type="number" inputmode="numeric" min="1" data-k="${k}" value="${m[k]}" aria-label="${l}"/><button type="button" data-k="${k}" data-d="1" aria-label="+ ${l}">+</button><i>${t('create.' + k)}</i></span>`; };
  root.innerHTML = creating.moves.map(m => `<div class="cr-mv"><div><b>${escapeHtml(m.name)}</b><button type="button" class="cr-x" aria-label="${escapeHtml(`${t('exercise.remove')}: ${m.name}`)}">×</button></div><div class="cr-n">${step(m, 'sets')}${step(m, 'reps')}</div></div>`).join('');
  root.querySelectorAll('.cr-mv').forEach((row, i) => {
    const m = creating.moves[i], max = { sets: 20, reps: 999 };
    row.querySelector('.cr-x').onclick = () => { creating.moves.splice(i, 1); paintCreateMoves(); document.querySelector('#crFind').focus({ preventScroll: true }); };
    row.querySelectorAll('.cr-stp').forEach(s => {
      const inp = s.querySelector('input'), k = inp.dataset.k;
      const put = v => { m[k] = Math.min(max[k], Math.max(1, Math.round(v) || 1)); inp.value = m[k]; };
      s.querySelectorAll('button').forEach(b => b.onclick = () => put(m[k] + Number(b.dataset.d)));
      inp.onfocus = () => inp.select(); inp.onchange = () => put(num(inp.value));
    });
  });
  document.querySelector('#crFindLab').textContent = t(none ? 'create.which' : 'create.another');
  document.querySelector('#crOk').disabled = document.querySelector('#crSave').disabled = none;
  paintCreateSug();
}
// Tus movimientos, los más hechos primero; lo escrito que no exista se puede crear.
function paintCreateSug() {
  const box = document.querySelector('#crSug'), q = document.querySelector('#crFind').value.trim(), has = n => creating.moves.some(m => exKey(m.name) === exKey(n));
  const seen = new Map();
  [...sessions.flatMap(s => s.exercises), ...templates.flatMap(p => p.exercises || [])].forEach(e => { const k = exKey(e.name || ''); if (!k) return;
    const x = seen.get(k) || { name: moveName(k) || e.name.trim(), n: 0 }; x.n++; seen.set(k, x); });
  const list = [...seen.values()].sort((a, b) => b.n - a.n).map(x => x.name).filter(n => !has(n) && n.toLowerCase().includes(q.toLowerCase())).slice(0, 8);
  const isNew = q && !seen.has(exKey(q)) && !has(q);
  box.innerHTML = list.map(n => `<button type="button" data-add="${escapeHtml(n)}">+ ${escapeHtml(n)}</button>`).join('')
    + (isNew ? `<button type="button" data-add="${escapeHtml(q)}">+ ${escapeHtml(t('create.addNew', { name: q }))}</button>` : '');
  box.querySelectorAll('[data-add]').forEach(b => b.onclick = () => addCreateMove(b.dataset.add));
}
function addCreateMove(name) {
  creating.moves.push(newMove(capText(name.trim())));
  const find = document.querySelector('#crFind'); find.value = '';
  paintCreateMoves(); document.querySelector('#crList').lastElementChild.scrollIntoView({ block: 'nearest' });
}
// Enter en el buscador agrega: el que se llame igual, o el escrito como nuevo.
function addTyped() {
  const q = document.querySelector('#crFind').value.trim(); if (!q) return;
  const b = [...document.querySelectorAll('#crSug [data-add]')], hit = b.find(x => exKey(x.dataset.add) === exKey(q)) || b.at(-1);
  if (hit) addCreateMove(hit.dataset.add);
}
function trainRoutine(name) {
  createDlg().close();
  if (!document.querySelector('#sessionView').classList.contains('active')) document.querySelector('.tab[data-view="session"]').click();
  return openRoutine(name);
}
function saveCreate(train) {
  if (!creating.moves.length) return;
  const { name, moves } = creating;
  saveRoutinePlan(name, planFromCreate(moves));
  creating = { name: '', moves: [], step: 1 };
  createDlg().close(); syncChrome();
  if (train) return trainRoutine(name);
  showToast(t('routines.savedToast', { name }));
}
function backCreate() { if (creating.step === 2) { creating.step = 1; paintCreate(); } else createDlg().close(); }
// El teclado del teléfono no encoge el diálogo: se ajusta al alto que queda visible.
function fitCreate() {
  const v = window.visualViewport, d = createDlg(); if (!v || !d.open) return;
  d.style.height = `${v.height}px`; d.style.top = `${v.offsetTop}px`;
}
if (createDlg()) {
  document.querySelector('#crForm').onsubmit = e => {
    e.preventDefault();
    if (creating.step === 2) { if (document.activeElement?.id === 'crFind') return addTyped(); if (document.activeElement?.type === 'number') return document.activeElement.blur(); return saveCreate(true); }
    const n = capText(document.querySelector('#crNameInput').value.trim()), old = n && knownRoutine(n); if (!n) return;
    if (old) { creating.name = ''; return trainRoutine(old.name); }
    creating.name = n; creating.step = 2; paintCreate();
  };
  document.querySelector('#crNameInput').oninput = paintCreateName;
  document.querySelector('#crFind').oninput = paintCreateSug;
  document.querySelector('#crFind').onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); addTyped(); } };
  document.querySelector('#crSave').onclick = () => saveCreate(false);
  document.querySelector('#crBack').onclick = backCreate;
  // «Atrás» del teléfono y Esc: del paso 2 al nombre, y del nombre afuera.
  createDlg().addEventListener('cancel', e => { if (creating.step === 2) { e.preventDefault(); backCreate(); } });
  window.visualViewport?.addEventListener('resize', fitCreate); window.visualViewport?.addEventListener('scroll', fitCreate);
}

document.querySelector('#newRoutine')?.addEventListener('click', openCreate);
document.querySelector('#reSave')?.addEventListener('click', saveEditor);
document.querySelector('#reCancel')?.addEventListener('click', closeEditor);
document.querySelector('#reClose')?.addEventListener('click', closeEditor);
// Como NUEVO MOVIMIENTO en CAPTURAR: entra abierto, pliega los demás y espera el nombre.
document.querySelector('#reAdd')?.addEventListener('click', () => {
  const card = addPlanCard();
  card.classList.add('is-new');
  planOpenOnly(card);
  card.querySelector('.exercise-name').focus();
});
document.querySelector('.tab[data-view="routines"]')?.addEventListener('click', () => { closeEditor(); });

window.renderRoutines = renderRoutines;
const prevRoutinesLangChange = window.onLangChange;
window.onLangChange = () => { prevRoutinesLangChange?.(); renderRoutines(); };
renderRoutines();
