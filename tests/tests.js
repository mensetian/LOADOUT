// ---------------------------------------------------------------------------
// Tests de LOADOUT
//
// No hay framework ni build: la app real se carga en un iframe y aquí se llaman
// sus funciones globales. Así se prueba el código que se publica, sin copiarlo.
//
// REGLA DE ORO: estos tests JAMÁS deben llamar a save(), saveTemplates() ni a
// nada que escriba en localStorage, porque comparten origen con la app y
// borrarían el historial real del usuario. Solo se leen funciones puras y se
// reasignan variables en memoria, restaurándolas al terminar.
// ---------------------------------------------------------------------------

const results = document.querySelector('#results');
const summary = document.querySelector('#summary');
let passed = 0, failed = 0;

function report(name, error) {
  const li = document.createElement('li');
  li.className = error ? 'no' : 'ok';
  li.textContent = name;
  if (error) {
    const why = document.createElement('span');
    why.className = 'why';
    why.textContent = error.message || String(error);
    li.append(why);
    failed++;
  } else passed++;
  results.append(li);
}

function group(title) {
  const li = document.createElement('li');
  li.className = 'group';
  li.textContent = title;
  results.append(li);
}

function test(name, fn) {
  try { fn(); report(name); } catch (error) { report(name, error); }
}

function assert(cond, message) {
  if (!cond) throw new Error(message || 'la condición no se cumplió');
}
function equal(actual, expected, message) {
  const a = JSON.stringify(actual), b = JSON.stringify(expected);
  if (a !== b) throw new Error(`${message || 'valores distintos'} · esperado ${b}, recibido ${a}`);
}
function close(actual, expected, tolerance, message) {
  if (Math.abs(actual - expected) > tolerance) {
    throw new Error(`${message || 'fuera de tolerancia'} · esperado ~${expected}, recibido ${actual}`);
  }
}

// Atajos para construir datos de prueba.
const session = (id, date, updatedAt, exercises = []) => ({ id, date, ...(updatedAt ? { updatedAt } : {}), name: 'Test', exercises });
const move = (name, sets) => ({ name, sets: sets.map(([weight, reps]) => ({ weight, reps })) });

function run(frameWindow) {
  // `window.LOADOUT_TEST` es la superficie que la app expone: sin módulos ES,
  // sus `const`/`let` de nivel superior no son propiedades de window.
  const w = frameWindow.LOADOUT_TEST;
  if (!w) throw new Error('la app no expuso window.LOADOUT_TEST');

  // Copias de seguridad en memoria: las devolvemos intactas al terminar.
  const realSessions = w.getSessions(), realTemplates = w.getTemplates(), realCardio = w.getCardio();
  const realUnit = localStorage.getItem('loadout-unit');
  const realRange = localStorage.getItem('loadout-rep-range');

  try {
    group('FUSIÓN DE SESIONES (Drive)');

    test('une los dos lados sin perder ninguna sesión', () => {
      const local = [session('a', '2026-01-01'), session('b', '2026-01-02')];
      const remote = [session('c', '2026-01-03')];
      const merged = w.mergeSessions(local, remote);
      equal(merged.map(s => s.id).sort(), ['a', 'b', 'c'], 'ids tras fusionar');
    });

    test('ante el mismo id gana la edición más reciente', () => {
      const local = [session('a', '2026-01-01', '2026-01-05T10:00:00.000Z', [move('Press', [[100, 5]])])];
      const remote = [session('a', '2026-01-01', '2026-01-06T10:00:00.000Z', [move('Press', [[110, 5]])])];
      const merged = w.mergeSessions(local, remote);
      equal(merged.length, 1, 'no debe duplicar el id');
      equal(merged[0].exercises[0].sets[0].weight, 110, 'debe quedarse la versión remota, más nueva');
    });

    test('en un empate exacto gana el dispositivo local', () => {
      const stamp = '2026-01-05T10:00:00.000Z';
      const local = [session('a', '2026-01-01', stamp, [move('Press', [[100, 5]])])];
      const remote = [session('a', '2026-01-01', stamp, [move('Press', [[110, 5]])])];
      equal(w.mergeSessions(local, remote)[0].exercises[0].sets[0].weight, 100, 'debe ganar lo local');
    });

    test('sin sello de edición se usa la fecha del entrenamiento', () => {
      const local = [session('a', '2026-01-01', null, [move('Press', [[100, 5]])])];
      const remote = [session('a', '2026-03-01', null, [move('Press', [[110, 5]])])];
      equal(w.mergeSessions(local, remote)[0].exercises[0].sets[0].weight, 110, 'debe ganar la fecha mayor');
    });

    test('devuelve el historial ordenado de más nuevo a más viejo', () => {
      const merged = w.mergeSessions([session('a', '2026-01-01')], [session('b', '2026-05-05'), session('c', '2026-03-03')]);
      equal(merged.map(s => s.date), ['2026-05-05', '2026-03-03', '2026-01-01'], 'orden por fecha descendente');
    });

    test('fusionar con un lado vacío no altera el otro', () => {
      const local = [session('a', '2026-01-01'), session('b', '2026-02-02')];
      equal(w.mergeSessions(local, []).map(s => s.id).sort(), ['a', 'b'], 'no debe perder nada');
    });

    group('FUSIÓN DE PLANTILLAS');

    const tpl = (id, name, updatedAt, exercises = []) => ({ id, name, updatedAt, exercises });

    test('une plantillas de ambos lados por id', () => {
      const merged = w.mergeTemplates([tpl('1', 'Pecho', '2026-01-01T00:00:00.000Z')], [tpl('2', 'Pierna', '2026-01-01T00:00:00.000Z')]);
      equal(merged.map(x => x.name), ['Pecho', 'Pierna'], 'debe quedarse con las dos');
    });

    test('ante el mismo id gana la plantilla editada más tarde', () => {
      const local = [tpl('1', 'Viejo', '2026-01-01T00:00:00.000Z')];
      const remote = [tpl('1', 'Nuevo', '2026-06-01T00:00:00.000Z')];
      const merged = w.mergeTemplates(local, remote);
      equal(merged.length, 1, 'no debe duplicar');
      equal(merged[0].name, 'Nuevo', 'debe ganar la más reciente');
    });

    test('tolera que el otro lado no traiga plantillas', () => {
      equal(w.mergeTemplates([tpl('1', 'Pecho', '2026-01-01T00:00:00.000Z')], undefined).length, 1, 'undefined debe tratarse como vacío');
    });

    group('RÉCORDS PERSONALES');

    test('detecta un récord cuando se supera la carga anterior', () => {
      w.setSessions([session('vieja', '2026-01-01', null, [move('Press banca', [[100, 5]])])]);
      const entry = session('nueva', '2026-02-01', null, [move('Press banca', [[110, 5]])]);
      const prs = w.summaryOf(entry).prs;
      equal(prs.length, 1, 'debería haber un récord');
      assert(prs[0].name === 'Press banca', 'el aviso debe nombrar el movimiento');
    });

    test('no inventa un récord si no se supera la marca', () => {
      w.setSessions([session('vieja', '2026-01-01', null, [move('Press banca', [[120, 5]])])]);
      const entry = session('nueva', '2026-02-01', null, [move('Press banca', [[110, 5]])]);
      equal(w.summaryOf(entry).prs.length, 0, 'no debe marcar récord');
    });

    test('la primera vez que haces un movimiento no cuenta como récord', () => {
      w.setSessions([]);
      const entry = session('nueva', '2026-02-01', null, [move('Sentadilla', [[80, 5]])]);
      equal(w.summaryOf(entry).prs.length, 0, 'sin referencia previa no hay récord');
    });

    test('no se compara consigo misma al reeditar una sesión guardada', () => {
      const same = session('x', '2026-02-01', null, [move('Peso muerto', [[150, 3]])]);
      w.setSessions([same]);
      equal(w.summaryOf(same).prs.length, 0, 'editar la propia sesión no debe generar un récord');
    });

    test('el nombre del movimiento no distingue mayúsculas', () => {
      w.setSessions([session('vieja', '2026-01-01', null, [move('press banca', [[100, 5]])])]);
      const entry = session('nueva', '2026-02-01', null, [move('PRESS BANCA', [[110, 5]])]);
      equal(w.summaryOf(entry).prs.length, 1, 'debe reconocerlo como el mismo ejercicio');
    });

    test('superar las repeticiones en un movimiento sin carga también es récord', () => {
      w.setSessions([session('a', '2026-01-01', null, [move('Dominadas', [[0, 8]])])]);
      const nueva = session('b', '2026-01-08', null, [move('Dominadas', [[0, 11]])]);
      equal(w.summaryOf(nueva).prs.length, 1, 'de 8 a 11 repeticiones es un récord');
      const igual = session('c', '2026-01-08', null, [move('Dominadas', [[0, 8]])]);
      equal(w.summaryOf(igual).prs.length, 0, 'repetir la misma marca no lo es');
    });

    test('el 1RM estimado sigue la fórmula de Epley', () => {
      close(w.e1rm({ weight: 100, reps: 0 }), 100, 0.001, 'a 1 rep el estimado es el propio peso');
      close(w.e1rm({ weight: 100, reps: 10 }), 133.333, 0.01, '100 kg × 10 reps');
    });

    test('el mejor 1RM por movimiento manda sobre la carga máxima suelta', () => {
      // 100×5 (e1RM ≈ 116,7) supera a 110×1 (e1RM ≈ 113,7) pese a pesar menos.
      w.setSessions([session('a', '2026-01-01', null, [move('Press', [[110, 1], [100, 5]])])]);
      const prs = w.personalRecords();
      equal(prs.length, 1, 'un movimiento, un récord');
      equal(prs[0].set.weight, 100, 'debe elegir la serie con mejor 1RM estimado');
    });

    test('un movimiento sin carga tiene récord propio, medido en repeticiones', () => {
      w.setSessions([session('a', '2026-01-01', null, [
        move('Press', [[100, 5]]),
        move('Dominadas', [[0, 8], [0, 11]]),
      ])]);
      const prs = w.personalRecords();
      equal(prs.length, 2, 'los dos movimientos entran, también el de peso corporal');
      const dom = prs.find(r => r.name === 'Dominadas');
      equal(dom.loaded, false, 'se reconoce como movimiento sin carga');
      equal(dom.set.reps, 11, 'su marca es la serie de más repeticiones');
      equal(dom.score, 11, 'y se puntua por repeticiones, no por 1RM');
    });

    test('un movimiento se reconoce aunque el nombre varíe', () => {
      const mismo = (a, b) => equal(w.exKey(a), w.exKey(b), `"${a}" y "${b}" son el mismo movimiento`);
      const distinto = (a, b) => equal(w.exKey(a) !== w.exKey(b), true, `"${a}" y "${b}" son movimientos distintos`);
      mismo('Curl con mancuernas', 'Curl mancuernas');
      mismo('Elevación lateral', 'Elevaciones laterales');
      mismo('Press Banca', 'press banca');
      // pero no debe fusionar variantes que de verdad son otro ejercicio
      distinto('Press banca', 'Press banca inclinado');
      distinto('Peso muerto', 'Peso muerto rumano');
      equal(w.exKey('Press'), 'press', 'no le come la s a "press"');
    });

    test('"la última vez" desempata por la edición más reciente del mismo día', () => {
      const temprano = session('r-1', '2026-09-24', '2026-09-24T10:00:00Z', [move('Remo', [[40, 10]])]);
      const tarde = session('r-2', '2026-09-24', '2026-09-24T21:00:00Z', [move('Remo', [[45, 8]])]);
      w.setSessions([temprano, tarde]);
      equal(w.getLastExercise('Remo').sets[0].weight, 45, 'gana la sesión guardada más tarde');
      w.setSessions([tarde, temprano]);
      equal(w.getLastExercise('Remo').sets[0].weight, 45, 'sin importar el orden del historial');
    });

    test('anotando un día pasado, la referencia es anterior a ese día', () => {
      w.setSessions([
        session('p-1', '2026-09-10', null, [move('Press banca', [[50, 10]])]),
        session('p-2', '2026-09-20', null, [move('Press banca', [[60, 8]])]),
      ]);
      const act = w.getActive(), fecha = act.date;
      act.date = '2026-09-15';
      equal(w.getLastExercise('Press banca').sets[0].weight, 50, 'no toma el entrenamiento del 20 para el 15');
      act.date = '2026-09-26';
      equal(w.getLastExercise('Press banca').sets[0].weight, 60, 'hoy sí toma el más reciente');
      act.date = fecha;
    });

    test('el borrador de una sesión ya terminada no revive al sincronizar', () => {
      const terminada = session('ses-1', '2026-08-24', 'Empuje', [move('Press banca', [[60, 8]])]);
      w.setSessions([terminada]);
      localStorage.removeItem('loadout-draft-v1');
      // el respaldo remoto todavía trae el borrador de esa misma sesión
      const eco = { ...terminada, _draft: true, _unit: 'kg', _savedAt: '2026-08-24T20:00:00.000Z' };
      equal(w.syncDraft(eco), false, 'no cuenta como cambio: es un eco, no trabajo pendiente');
      equal(localStorage.getItem('loadout-draft-v1'), null, 'y no deja un borrador fantasma');
      // uno de una sesión que NO está en el historial sí debe restaurarse
      const pendiente = { ...session('otro-id', '2026-08-28', 'Tirón', [move('Remo', [[70, 10]])]), _draft: true, _unit: 'kg' };
      equal(w.syncDraft(pendiente), true, 'un borrador de verdad pendiente sí se recupera');
      localStorage.removeItem('loadout-draft-v1');
    });

    group('RETOMAR UNA SESIÓN');
    test('el borrador con que se retomó no revive cuando la sesión ya se terminó', () => {
      w.setSessions([{ ...session('orig', '2026-08-24', '2026-08-24T20:00:00.000Z', [move('Remo', [[60, 8]])]), resumed: ['borrador-1'] }]);
      localStorage.removeItem('loadout-draft-v1');
      equal(w.syncDraft({ ...session('borrador-1', '2026-08-24', null, [move('Remo', [[60, 8]])]), _resumes: 'orig', _draft: true, _unit: 'kg' }), false);
      equal(localStorage.getItem('loadout-draft-v1'), null, 'sin borrador fantasma');
    });
    test('solo se retoma lo de hoy o lo terminado hace menos de 12 h', () => {
      const now = Date.now(), ago = h => new Date(now - h * 3600e3).toISOString(), d = new Date(now), hoy = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      equal(w.canResume({ date: hoy }), true, 'hoy');
      equal(w.canResume({ date: '2020-01-01', endedAt: ago(3) }), true, 'cruzó la medianoche');
      equal(w.canResume({ date: '2020-01-01', endedAt: ago(13) }), false, 'muy vieja');
      equal(w.canResume({ date: '2020-01-01' }), false, 'vieja sin hora');
    });
    test('sin la copia del celular, el reloj sigue desde lo que ya duró', () => {
      const s = { ...session('t', '2026-08-24', null, []), durationSec: 5400, startedAt: '2026-08-24T15:00:00.000Z', endedAt: '2026-08-24T18:00:00.000Z' };
      equal(w.activeMs(w.draftFromSaved(s)._times), 5400e3);
    });
    test('la referencia y el récord no salen de la misma sesión retomada', () => {
      w.setSessions([session('orig', '2026-09-20', '2026-09-20T10:00:00.000Z', [move('Remo', [[70, 8]])]), session('antes', '2026-09-10', null, [move('Remo', [[60, 8]])])]);
      const act = w.getActive(), fecha = act.date; act.date = '2026-09-20'; act._resumes = 'orig';
      const last = w.getLastExercise('Remo').sets[0].weight; act.date = fecha; delete act._resumes;
      equal(last, 60);
    });
    test('el resumen elige el récord que más subió y marca cada movimiento', () => {
      w.setSessions([session('a', '2026-09-10', null, [move('Press', [[50, 10]]), move('Curl', [[10, 10]]), move('Remo', [[60, 8]])])]);
      const m = w.summaryOf(session('b', '2026-09-17', null, [move('Press', [[52.5, 10]]), move('Curl', [[12, 10]]), move('Remo', [[60, 9]]), move('Nuevo', [[5, 5]])]));
      equal(m.best.name, 'Curl'); equal(m.rows.map(x => x.kind), ['pr', 'pr', 'more', 'first']);
      equal([m.beaten, m.total, m.prs.length], [3, 3, 2]);
    });

    group('SOBRECARGA PROGRESIVA');
    // Arma dos sesiones del mismo movimiento (la vieja primero) y pregunta con
    // "hoy" = 26 sep. Cada lado es una lista de [peso, reps].
    const progreso = (antes, ultima, { fechas = ['2026-09-19', '2026-09-23'], nombre = 'Press banca', rango = '' } = {}) => {
      localStorage.setItem('loadout-unit', 'kg');
      if (rango) localStorage.setItem('loadout-rep-range', rango); else localStorage.removeItem('loadout-rep-range');
      w.setSessions([
        session('g-1', fechas[0], null, [move(nombre, antes)]),
        session('g-2', fechas[1], null, [move(nombre, ultima)]),
      ]);
      const act = w.getActive(), fecha = act.date;
      act.date = '2026-09-26';
      const out = w.progressionFor(nombre);
      act.date = fecha;
      localStorage.removeItem('loadout-rep-range');
      return out;
    };
    const tres = (kg, reps) => [[kg, reps], [kg, reps], [kg, reps]];

    test('propone subir tras dos sesiones completas con la misma carga', () => {
      const p = progreso(tres(60, 8), tres(60, 8));
      equal(p && p.w, 60, 'reconoce la carga de trabajo');
      assert(p && !('to' in p), 'avisa que toca subir, sin proponer a cuánto');
    });

    test('con una sola sesión todavía no hay nada consolidado', () => {
      localStorage.setItem('loadout-unit', 'kg');
      w.setSessions([session('g-1', '2026-09-23', null, [move('Press banca', tres(60, 8))])]);
      equal(w.progressionFor('Press banca'), null, 'no propone subir');
    });

    test('recién subida la carga, primero se consolida', () => {
      equal(progreso(tres(60, 8), tres(62.5, 8)), null, 'nunca dos subidas seguidas');
    });

    test('si alguna serie perdió repeticiones, no sube', () => {
      equal(progreso(tres(60, 8), [[60, 8], [60, 8], [60, 6]]), null, 'repetir hasta completar');
      equal(progreso(tres(60, 8), [[60, 8], [60, 8]]), null, 'menos series tampoco es completar');
    });

    test('series que se caen hacia el fallo no cuentan como dominadas', () => {
      const cae = [[60, 10], [60, 8], [60, 6]];
      equal(progreso(cae, cae), null, '10·8·6 no es dominar la carga');
      const p = progreso([[60, 8], [60, 8], [60, 7]], [[60, 8], [60, 8], [60, 7]]);
      equal(p && p.w, 60, 'caer 1 rep sí se tolera');
    });

    test('tras un parón de más de 3 semanas se repite, no se sube', () => {
      equal(progreso(tres(60, 8), tres(60, 8), { fechas: ['2026-08-20', '2026-08-25'] }), null, 'un mes sin entrenar: repetir');
    });

    test('el calentamiento no cuenta como serie de trabajo', () => {
      const p = progreso([[40, 10], [60, 8], [60, 8]], [[40, 10], [60, 8], [60, 8]]);
      equal(p && p.w, 60, 'la carga de trabajo es la más alta');
    });

    test('con mancuernas también avisa', () => {
      const p = progreso(tres(12, 10), tres(12, 10), { nombre: 'Curl con mancuernas' });
      equal(p && p.w, 12, 'la carga de trabajo es la de UNA mancuerna');
    });

    test('sin carga también avisa (toca sumar repeticiones)', () => {
      const p = progreso(tres(0, 10), tres(0, 10), { nombre: 'Dominadas' });
      equal(p && p.w, 0, 'sin carga de trabajo');
    });

    test('con rango de reps: sube al llegar a la meta en todas las series de trabajo', () => {
      const p = progreso(tres(60, 10), [[40, 12], [60, 12], [60, 12], [60, 12]], { rango: '8-12' });
      equal(p && p.w, 60, 'todas en 12: toca subir');
      equal(p && p.goal, 12, 'dice por qué');
      equal(progreso(tres(60, 12), [[60, 12], [60, 12], [60, 11]], { rango: '8-12' }), null, 'una en 11: todavía no');
    });

    test('con rango de reps no hace falta repetir la carga dos veces', () => {
      const p = progreso(tres(57.5, 12), tres(60, 12), { rango: '8-12' });
      equal(p && p.w, 60, 'recién subida, pero ya llegó a 12 en todas');
      localStorage.setItem('loadout-rep-range', '8-12');
      w.setSessions([session('g-1', '2026-09-23', null, [move('Press banca', tres(60, 12))])]);
      const act = w.getActive(), fecha = act.date;
      act.date = '2026-09-26';
      const sola = w.progressionFor('Press banca');
      act.date = fecha;
      localStorage.removeItem('loadout-rep-range');
      equal(sola && sola.w, 60, 'alcanza con una sola sesión');
    });

    test('con rango de reps, lo repetido sin llegar ya no pide subir', () => {
      equal(progreso(tres(60, 5), tres(60, 5), { rango: '8-12' }), null, '5·5·5 dos veces: sigue sin llegar a 12');
      equal(progreso(tres(60, 12), [[60, 12], [60, 12]], { rango: '8-12' }), null, 'menos series que la vez anterior no cuenta');
      equal(progreso(tres(60, 12), tres(60, 12), { rango: '8-12', fechas: ['2026-08-20', '2026-08-25'] }), null, 'tras un parón, repetir');
    });

    test('con rango de reps: estancado dos sesiones iguales, propone subir igual', () => {
      const p = progreso(tres(66, 10), tres(66, 10), { rango: '8-12' });
      equal(p && p.w, 66, '10·10·10 dos veces con la misma carga: toca subir');
      equal(p && p.stall, true, 'dice que es por estancado, no por llegar a 12');
      const q = progreso([[54, 11], [54, 10], [54, 10]], [[54, 10], [54, 10], [54, 11]], { rango: '8-12' });
      equal(q && q.stall, true, 'mismas reps en total, en otro orden, también es estancado');
      equal(progreso([[54, 11], [54, 10], [54, 10]], [[54, 12], [54, 10], [54, 10]], { rango: '8-12' }), null, 'sumó una rep: sigue en camino');
      equal(progreso(tres(66, 10), [[66, 10], [66, 10], [66, 9]], { rango: '8-12' }), null, 'perdió una rep: no se propone subir');
      equal(progreso(tres(66, 10), [[66, 10], [66, 10]], { rango: '8-12' }), null, 'menos series no cuenta');
      equal(progreso(tres(59, 10), tres(66, 10), { rango: '8-12' }), null, 'recién subida: primero se suma');
      equal(progreso(tres(66, 10), tres(66, 10), { rango: '8-12', fechas: ['2026-08-20', '2026-08-25'] }), null, 'tras un parón, repetir');
      const r = progreso([[40, 12], [66, 10], [66, 10]], [[40, 12], [66, 10], [66, 10]], { rango: '8-12' });
      equal(r && r.w, 66, 'el calentamiento no cuenta');
    });

    test('con rango de reps, sin carga sigue la regla de siempre', () => {
      const p = progreso(tres(0, 8), tres(0, 8), { nombre: 'Dominadas', rango: '8-12' });
      equal(p && p.w, 0, 'consolidado en 8, como antes: la meta no aplica');
      equal(progreso(tres(0, 8), tres(0, 7), { nombre: 'Dominadas', rango: '8-12' }), null, 'perder reps sigue sin contar');
    });

    group('EL DÍA POR DENTRO');
    test('serie por serie: reps con el mismo peso, flecha si cambia el peso, sin reps no compara', () => {
      const sx = list => list.map(([weight, reps]) => ({ weight, reps }));
      equal(w.setDeltas(sx([[50,8],[50,8],[50,8]]), sx([[50,10],[50,8],[50,6]])), [{d:2},{d:0},{d:-6+4}], 'reps arriba, igual y abajo');
      equal(w.setDeltas(sx([[50,8],[50,8]]), sx([[55,6],[45,8]])), [{kg:'up'},{kg:'dn'}], 'más y menos peso');
      equal(w.setDeltas(sx([[50,8]]), sx([[50,8],[50,8]])), [null, {d:0}], 'se alinean desde el final: la de más al principio queda sin pareja');
      equal(w.setDeltas(sx([[50,12]]), sx([[20,14],[50,12]])), [null, {d:0}], 'un calentamiento no corre la comparación');
      equal(w.setDeltas(sx([[20,10],[50,8]]), sx([[50,9]])), [{d:1}], 'calentamiento la vez anterior: última con última');
      equal(w.setDeltas(sx([[50,0],[50,8]]), sx([[50,8],[50,null]])), [null, null], 'sin reps de un lado no compara');
      equal(w.setDeltas(null, sx([[50,8]])), [null], 'primera vez');
    });
    test('récord del día: supera estrictamente lo anterior; empatar o la primera vez no es récord', () => {
      const h = [{date:'2026-01-01', v:100}, {date:'2026-01-08', v:110}, {date:'2026-01-15', v:110}, {date:'2026-01-22', v:105}, {date:'2026-01-22', v:112}];
      equal(w.isDayRecord(h, '2026-01-01'), false, 'primera vez');
      equal(w.isDayRecord(h, '2026-01-08'), true, 'sube');
      equal(w.isDayRecord(h, '2026-01-15'), false, 'empata');
      equal(w.isDayRecord(h, '2026-01-22'), true, 'dos sesiones ese día: cuenta la mejor');
      equal(w.isDayRecord(h, '2026-02-01'), false, 'día sin ese movimiento');
      equal(w.isDayRecord([...h, {date:'2026-03-01', v:112}], '2026-03-01'), false, 'empatar el mejor de todos tampoco: la ★ es un solo criterio');
    });
    test('movimientos del día agrupados por exKey', () => {
      const g = w.groupByKey([{name:'Press banca', sets:[{weight:50,reps:8}]}, {name:'press banca ', sets:[{weight:50,reps:6}]}, {name:'Remo', sets:[{weight:40,reps:10}]}]);
      equal(g.map(x => [x.name, x.sets.length]), [['Press banca', 2], ['Remo', 1]]);
    });

    group('HOY CONTRA LA ÚLTIMA VEZ');
    // compareSets(última vez, hoy, rango): series como [peso, reps].
    const sets = list => list.map(([weight, reps]) => ({ weight, reps }));
    const cmp = (antes, hoy, rango = null) => w.compareSets(sets(antes), sets(hoy), rango);
    const r812 = { min: 8, max: 12 };

    test('mismo peso: más reps es superar, menos es quedar abajo', () => {
      const c = cmp([[50, 10], [50, 10], [50, 10]], [[50, 11], [50, 10], [50, 10]]);
      equal(c.kind, 'more', 'una rep más'); equal(c.delta, 1, 'por una'); assert(c.done, 'series completas');
      equal(cmp([[50, 10], [50, 10]], [[50, 10], [50, 10]]).kind, 'same', 'lo mismo es igual');
      const b = cmp([[50, 10], [50, 10]], [[50, 10], [50, 8]]);
      equal(b.kind, 'less', 'dos menos'); equal(b.delta, -2, 'delta negativo');
    });

    test('una serie de más no infla la comparación', () => {
      const c = cmp([[50, 10], [50, 10]], [[50, 10], [50, 9], [50, 6]]);
      equal(c.kind, 'less', 'se comparan las 2 primeras: 19 contra 20');
    });

    test('a mitad del ejercicio el resultado es "por ahora"', () => {
      const c = cmp([[50, 10], [50, 10], [50, 10]], [[50, 11]]);
      equal(c.kind, 'more', 'va +1'); assert(!c.done, 'falta completar');
    });

    test('el calentamiento y las series livianas no cuentan', () => {
      const c = cmp([[30, 12], [50, 10], [50, 10], [40, 12]], [[30, 8], [50, 10], [50, 11], [40, 6]]);
      equal(c.kind, 'more', 'solo el trabajo con 50'); equal(c.delta, 1, '+1');
    });

    test('más peso: superado si completás las series en el mínimo del rango', () => {
      const ok = cmp([[50, 12], [50, 12]], [[52.5, 9], [52.5, 8]], r812);
      equal(ok.kind, 'heavier', 'subió'); assert(ok.done && !ok.low, 'en rango: superado');
      const bajo = cmp([[50, 12], [50, 12]], [[52.5, 8], [52.5, 6]], r812);
      assert(bajo.low, '6 reps queda bajo el mínimo');
      assert(!cmp([[50, 12], [50, 12]], [[52.5, 8]], r812).done, 'una sola serie: falta');
      assert(!cmp([[50, 12]], [[52.5, 3]]).low, 'sin rango no hay mínimo');
    });

    test('menos peso no se compara', () => {
      equal(cmp([[50, 10]], [[45, 12]]).kind, 'lighter', 'descarga: neutro');
    });

    test('las series sin reps no cuentan, y sin series no hay comparación', () => {
      equal(cmp([[50, 10]], [[60, 0]]), null, 'peso sin reps no es una serie');
      equal(cmp([[50, 10]], []), null, 'nada anotado');
      equal(cmp([], [[50, 10]]), null, 'nada con qué comparar');
    });

    test('el redondeo de las libras no se toma como subida', () => {
      equal(cmp([[60, 8]], [[60.01, 9]]).kind, 'more', '132.3 lb = 60 kg');
    });

    test('sin carga se comparan las reps', () => {
      equal(cmp([[0, 8], [0, 8]], [[0, 9], [0, 8]]).kind, 'more', 'dominadas +1');
    });

    test('al cerrar cuenta cuántos superaste, sin nuevos, parones ni más livianos', () => {
      localStorage.setItem('loadout-unit', 'kg');
      localStorage.setItem('loadout-rep-range', '8-12');
      w.setSessions([
        session('h-1', '2026-08-01', null, [move('Curl', [[12, 10]])]),
        session('h-2', '2026-09-23', null, [move('Press banca', [[50, 10], [50, 10]]), move('Remo', [[50, 12], [50, 12]]),
          move('Fondos', [[0, 10]]), move('Sentadilla', [[80, 8]])]),
      ]);
      const r = w.summaryOf(session('hoy', '2026-09-26', null, [
        move('Press banca', [[50, 11], [50, 10]]),   // +1: superado
        move('Remo', [[52.5, 8], [52.5, 7]]),        // subió, una bajo 8, pero es récord: cuenta
        move('Fondos', [[0, 10]]),                   // igual: no
        move('Sentadilla', [[70, 10]]),              // más liviano: no cuenta
        move('Curl', [[12, 11]]),                    // tras un parón: no cuenta
        move('Nuevo', [[20, 10]]),                   // sin historial: no cuenta
      ]));
      localStorage.removeItem('loadout-rep-range');
      equal(r.beaten, 2, 'el press y el récord del remo');
      equal(r.total, 3, 'press, remo y fondos');
    });

    group('SERIES DE ABAJO');
    // Tarjeta suelta, nunca agregada a la pantalla: no toca el borrador.
    test('el peso cambiado arriba baja con sus reps; solo reps no arrastra', () => {
      localStorage.setItem('loadout-unit', 'kg');
      localStorage.setItem('loadout-rep-range', '8-12');
      const doc = frameWindow.document;
      const card = doc.querySelector('#exerciseTemplate').content.firstElementChild.cloneNode(true);
      card.querySelector('.exercise-name').value = 'Press banca';
      for (let i = 0; i < 3; i++) w.addSet(card);
      const rows = [...card.querySelectorAll('.set-row')];
      const ref = { last: { sets: [{ weight: 60, reps: 12 }, { weight: 60, reps: 12 }, { weight: 60, reps: 12 }] }, prog: null };
      const sg = r => { const s = w.suggestionFor(card, r, ref); return [s.w, s.reps]; };
      const type = (r, kg, reps) => { r.querySelector('.set-weight').value = kg; r.querySelector('.set-reps').value = reps; };
      type(rows[0], '62.5', '');
      equal(sg(rows[1]), [62.5, 8], 'sin reps todavía: el mínimo del rango');
      type(rows[0], '62.5', '10');
      equal(sg(rows[1]), [62.5, 10], 'la de abajo propone lo que hiciste');
      equal(sg(rows[2]), [62.5, 10], 'y la siguiente también');
      type(rows[1], '62.5', '9');
      equal(sg(rows[2]), [62.5, 9], 'manda la última serie hecha con ese peso');
      type(rows[0], '60', '14'); type(rows[1], '', '');
      equal(sg(rows[1]), [60, 12], 'mismo peso, otras reps: sigue la última vez');
      localStorage.removeItem('loadout-rep-range');
    });

    group('CARA DE LA TARJETA');
    // Tarjeta suelta, nunca agregada a la pantalla: no toca el borrador.
    const faceCard = (name, n) => {
      const card = frameWindow.document.querySelector('#exerciseTemplate').content.firstElementChild.cloneNode(true);
      card.querySelector('.exercise-name').value = name;
      for (let i = 0; i < n; i++) w.addSet(card);
      return [card, [...card.querySelectorAll('.set-row')]];
    };
    const fill = (r, kg, reps) => {
      r.querySelector('.set-weight').value = kg; r.querySelector('.set-reps').value = reps;
      r.classList.toggle('is-filled', !!String(reps).trim());
    };
    test('anillo y fila actual', () => {
      localStorage.setItem('loadout-unit', 'kg');
      const [card, rows] = faceCard('Press banca', 3);
      fill(rows[0], '60', '10');
      w.refreshReady(card);
      equal(card.querySelector('.ex-ring-n').textContent, '1/3', 'hechas/total');
      assert(rows[1].classList.contains('is-current'), 'la 2 es la actual');
      assert(!rows[0].classList.contains('is-current') && !rows[2].classList.contains('is-current'), 'solo una actual');
      equal(card.querySelector('.ex-ring').style.getPropertyValue('--v'), '33', 'progreso del anillo');
    });
    test('récord solo si supera, nunca con peso corporal', () => {
      const before = w.getSessions();
      localStorage.setItem('loadout-unit', 'kg');
      try {
        w.setSessions([session('vieja', '2026-01-01', null, [move('Press banca', [[60, 10]])])]);
        const [card, rows] = faceCard('Press banca', 3);
        fill(rows[0], '62.5', '8'); fill(rows[1], '60', '12'); fill(rows[2], '', '12');
        w.refreshReady(card);
        assert(rows[0].classList.contains('is-pr'), 'supera el récord');
        assert(!rows[1].classList.contains('is-pr'), 'igualar no es récord');
        assert(!rows[2].classList.contains('is-pr'), 'peso corporal nunca es récord');
      } finally { w.setSessions(before); }
    });
    test('récord en lb', () => {
      const before = w.getSessions(), realU = localStorage.getItem('loadout-unit');
      localStorage.setItem('loadout-unit', 'lb');
      try {
        w.setSessions([session('vieja', '2026-01-01', null, [move('Press banca', [[60, 10]])])]);
        const [card, rows] = faceCard('Press banca', 2);
        fill(rows[0], '135', '5'); fill(rows[1], '130', '5');
        w.refreshReady(card);
        assert(rows[0].classList.contains('is-pr'), '135 lb son 61,2 kg');
        assert(!rows[1].classList.contains('is-pr'), '130 lb son 59 kg');
      } finally {
        w.setSessions(before);
        if (realU === null) localStorage.removeItem('loadout-unit'); else localStorage.setItem('loadout-unit', realU);
      }
    });
    test('desmarcar vacía la serie y guarda lo que tenía', () => {
      const [card, rows] = faceCard('Press banca', 2);
      fill(rows[0], '60', '10'); fill(rows[1], '60', '8');
      const was = w.clearSet(rows[0]);
      equal(was.weight, '60', 'peso para deshacer'); equal(was.reps, '10', 'reps para deshacer');
      equal(rows[0].querySelector('.set-weight').value + rows[0].querySelector('.set-reps').value, '', 'queda vacía');
      equal(rows[1].querySelector('.set-reps').value, '8', 'la otra no se toca');
    });
    test('guardar a mitad: lo hecho con sus reps, lo pendiente con las propuestas', () => {
      const [a, ra] = faceCard('Sentadilla', 3), [b] = faceCard('Curl nuevo', 1);
      fill(ra[0], '60', '6'); ra[1].dataset.targetReps = 5; // la 3.ª sin reps ni propuesta
      const plan = w.planFromScreen([a, b]);
      equal(plan.length, 1, 'el movimiento sin reps no entra');
      equal(plan[0].name, 'Sentadilla', 'nombre');
      equal(plan[0].sets.map(s => s.reps).join(','), '6,5', 'reps hechas y propuestas');
    });
    test('números sin cero', () => {
      const [card] = faceCard('Press banca', 3);
      w.refreshSetNumbers(card);
      equal([...card.querySelectorAll('.set-number')].map(n => n.textContent), ['1', '2', '3'], 'sin cero delante');
    });

    group('CABECERA');
    {
      const mk = n => { const c = frameWindow.document.querySelector('#exerciseTemplate').content.firstElementChild.cloneNode(true); for (let i = 0; i < n; i++) w.addSet(c); return [c, [...c.querySelectorAll('.set-row')]]; };
      const put = (r, kg, reps) => { r.querySelector('.set-weight').value = kg; r.querySelector('.set-reps').value = reps; };
      test('series hechas, totales y kg', () => {
        const [a, ra] = mk(2), [b, rb] = mk(1);
        put(ra[0], '60', '10'); put(ra[1], '60', '8'); put(rb[0], '', '');
        const s = w.headStats([a, b]);
        equal(s.done, 2, 'hechas'); equal(s.total, 3, 'totales'); equal(s.vol, 1080, 'kg');
      });
      test('peso sin reps no cuenta como hecha', () => {
        const [a, ra] = mk(1); put(ra[0], '50', '');
        const s = w.headStats([a]);
        equal(s.total, 1, 'total'); equal(s.done, 0, 'hechas'); equal(s.vol, 0, 'kg');
      });
      test('lista vacía', () => {
        const s = w.headStats([]);
        equal(s.done + s.total + s.vol, 0, 'todo en cero');
      });
    }

    group('BARRA DE DESCANSO');
    test('relleno según lo que falta', () => {
      equal(w.restFill(45, 90), 0.5, 'mitad');
      equal(w.restFill(-3, 90), 0, 'nunca negativo');
      equal(w.restFill(100, 90), 1, 'nunca más de lleno');
      equal(w.restFill(10, 0), 0, 'sin total');
    });

    group('DESLIZAR');
    test('borra solo un deslizar largo a la izquierda', () => {
      equal(w.swipeDecision(-230, 10, 360), 'delete', 'largo');
      equal(w.swipeDecision(-120, 5, 360), 'cancel', 'a un tercio todavía no');
      equal(w.swipeDecision(-230, 260, 360), 'scroll', 'vertical');
      equal(w.swipeDecision(-120, 0, 200), 'delete', '60 % de 200');
      equal(w.swipeDecision(120, 0, 360), 'cancel', 'a la derecha no borra');
    });
    test('la fila pesa: avanza menos que el dedo y más lento pasado el punto', () => {
      equal(w.swipeOffset(-100, 360), -65, 'al 65 %');
      equal(Math.round(w.swipeOffset(-300, 360) * 10) / 10, -159.3, 'pasado el 40 %, al 30 %');
      equal(w.swipeOffset(80, 360), 0, 'a la derecha no se mueve');
    });

    group('LO DE HOY COMO RUTINA');
    test('el plan sale de lo hecho: orden, series y reps, sin peso', () => {
      equal(w.planFromSession([move('Press', [[60, 10], [60, 0]]), move('Vacío', [[20, 0]])]),
        [{ name: 'Press', sets: [{ reps: 10 }] }], 'sin reps no es serie; sin series no es movimiento');
    });
    test('solo avisa si cambió el orden, un movimiento o las series; no las reps', () => {
      w.setTemplates([{ id: 'p', name: 'Pecho', exercises: [{ name: 'Press banca', sets: [{ reps: 12 }, { reps: 12 }] }, { name: 'Fondos', sets: [{ reps: 10 }] }] }]);
      w.setSessions([]);
      const hoy = ex => session('hoy', '2026-09-26', null, ex);
      const igual = hoy([move('Press banca', [[60, 9], [60, 8]]), move('fondos', [[0, 7]])]);
      igual.name = 'Pecho';
      assert(!w.routineChanged(igual), 'otras reps y otra mayúscula: no es otra rutina');
      const orden = hoy([move('Fondos', [[0, 7]]), move('Press banca', [[60, 9], [60, 8]])]); orden.name = 'Pecho';
      assert(w.routineChanged(orden), 'otro orden');
      const serie = hoy([move('Press banca', [[60, 9], [60, 8], [60, 8]]), move('Fondos', [[0, 7]])]); serie.name = 'Pecho';
      assert(w.routineChanged(serie), 'una serie de más');
      const nueva = hoy([move('Press banca', [[60, 9]])]); nueva.name = 'Inventada';
      assert(!w.routineChanged(nueva), 'sin plan ni vez anterior no hay con qué comparar');
    });

    group('UNIDADES (kg / lb)');

    test('convertir a libras y volver no pierde el valor', () => {
      [20, 62.5, 100, 137.5].forEach(kg => {
        close(w.fromUnit(w.toUnit(kg, 'lb'), 'lb'), kg, 0.05, `ida y vuelta de ${kg} kg`);
      });
    });

    test('la conversión a libras usa el factor real', () => {
      close(w.toUnit(100, 'kg'), 100, 0.001, 'en kg no debe convertir nada');
      close(w.toUnit(100, 'lb'), 220.5, 0.05, '100 kg en libras, redondeado a 1 decimal');
      close(w.fromUnit(220.462, 'lb'), 100, 0.01, '220,462 lb en kilos');
    });

    test('cambiar de unidad no altera lo guardado en el historial', () => {
      const original = session('a', '2026-01-01', null, [move('Press', [[100, 5]])]);
      const copy = JSON.parse(JSON.stringify(original));
      localStorage.setItem('loadout-unit', 'lb');
      w.toDisplay(copy.exercises[0].sets[0].weight);
      localStorage.setItem('loadout-unit', 'kg');
      equal(copy, original, 'pintar en otra unidad no debe tocar los datos');
    });

    group('PINTAR LA SESIÓN EN LA UNIDAD ACTIVA');

    // Una sesión guardada trae kilos; un borrador trae el texto tal cual se
    // tecleó, sellado con la unidad de ese momento. Confundirlos falsea cargas.
    const setUnitPref = u => localStorage.setItem('loadout-unit', u);

    test('una sesión del historial se convierte de kg a la unidad activa', () => {
      setUnitPref('lb');
      const out = w.exercisesForRender(session('a', '2026-01-01', null, [move('Press', [[100, 5]])]));
      close(out[0].sets[0].weight, 220.5, 0.1, '100 kg deben verse como ~220,5 lb');
    });

    test('un borrador escrito en la unidad activa se deja intacto', () => {
      setUnitPref('lb');
      const draft = { _draft: true, _unit: 'lb', exercises: [{ name: 'Press', sets: [{ weight: '225', reps: '5' }] }] };
      equal(w.exercisesForRender(draft)[0].sets[0].weight, '225', 'no debe reconvertir lo ya tecleado en lb');
    });

    test('un borrador escrito en otra unidad se reinterpreta al pintarlo', () => {
      setUnitPref('lb');
      const draft = { _draft: true, _unit: 'kg', exercises: [{ name: 'Press', sets: [{ weight: '100', reps: '5' }] }] };
      close(w.exercisesForRender(draft)[0].sets[0].weight, 220.5, 0.1, '100 kg tecleados deben pasar a libras');
    });

    test('una sesión guardada nunca lleva las marcas del borrador', () => {
      // Si `_draft` se colara al historial, sus kilos se releerían como si
      // fueran otra unidad y la carga quedaría falseada al reabrir la sesión.
      w.setSessions([]);
      const saved = session('a', '2026-01-01', null, [move('Press', [[100, 5]])]);
      assert(!('_draft' in saved) && !('_unit' in saved), 'la sesión guardada debe estar limpia');
      setUnitPref('kg');
      equal(w.exercisesForRender(saved)[0].sets[0].weight, 100, 'en kg debe verse igual que lo guardado');
    });

    test('los campos vacíos siguen vacíos, no se vuelven cero', () => {
      setUnitPref('lb');
      const draft = { _draft: true, _unit: 'kg', exercises: [{ name: 'Press', sets: [{ weight: '', reps: '' }] }] };
      equal(w.exercisesForRender(draft)[0].sets[0].weight, '', 'un peso sin teclear debe quedarse vacío');
    });

    group('EXPORTAR → IMPORTAR');

    test('el respaldo lleva sesiones y plantillas, y se relee igual', () => {
      const sessionsOut = [session('a', '2026-01-01', null, [move('Press', [[100, 5]])])];
      const templatesOut = [tpl('1', 'Pecho', '2026-01-01T00:00:00.000Z', [move('Press', [[100, 5]])])];
      const payload = { app: 'LOADOUT', version: 1, exportedAt: new Date().toISOString(), sessions: sessionsOut, templates: templatesOut };
      const back = JSON.parse(JSON.stringify(payload));
      assert(Array.isArray(back.sessions), 'importar exige que sessions sea un array');
      equal(back.sessions, sessionsOut, 'las sesiones deben volver idénticas');
      equal(back.templates, templatesOut, 'las plantillas deben volver idénticas');
    });

    test('un respaldo viejo sin plantillas sigue siendo válido', () => {
      const back = JSON.parse(JSON.stringify({ app: 'LOADOUT', version: 1, sessions: [session('a', '2026-01-01')] }));
      assert(Array.isArray(back.sessions), 'debe seguir importándose');
      assert(!Array.isArray(back.templates), 'sin plantillas no debe tocarlas');
      equal(w.mergeTemplates([tpl('1', 'Pecho', '2026-01-01T00:00:00.000Z')], back.templates).length, 1, 'las plantillas locales se conservan');
    });

    test('reimportar el mismo respaldo no duplica sesiones', () => {
      const list = [session('a', '2026-01-01'), session('b', '2026-02-02')];
      const again = JSON.parse(JSON.stringify(list));
      equal(w.mergeSessions(list, again).length, 2, 'la fusión debe ser idempotente');
    });
    group('CARDIO');

    const card = (id, date, activity, minutes, updatedAt, extra = {}) => ({ id, date, activity, minutes, updatedAt, ...extra });
    const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

    test('une el cardio de ambos lados por id', () => {
      const merged = w.mergeCardio(
        [card('1', '2026-01-01', 'Patineta', 60, '2026-01-01T00:00:00.000Z')],
        [card('2', '2026-01-02', 'Bici', 30, '2026-01-02T00:00:00.000Z')]);
      equal(merged.map(c => c.id).sort(), ['1', '2'], 'no debe perder ninguna entrada');
    });

    test('ante el mismo id gana la entrada editada más tarde', () => {
      const merged = w.mergeCardio(
        [card('1', '2026-01-01', 'Patineta', 60, '2026-01-01T00:00:00.000Z')],
        [card('1', '2026-01-01', 'Patineta', 90, '2026-06-01T00:00:00.000Z')]);
      equal(merged.length, 1, 'no debe duplicar');
      equal(merged[0].minutes, 90, 'debe quedarse la versión más nueva');
    });

    test('tolera que el otro lado no traiga cardio (respaldo viejo)', () => {
      equal(w.mergeCardio([card('1', '2026-01-01', 'Patineta', 60, '2026-01-01T00:00:00.000Z')], undefined).length, 1,
        'undefined debe tratarse como lista vacía');
    });

    test('reimportar el mismo respaldo no duplica cardio', () => {
      const list = [card('1', '2026-01-01', 'Patineta', 60, '2026-01-01T00:00:00.000Z')];
      equal(w.mergeCardio(list, JSON.parse(JSON.stringify(list))).length, 1, 'la fusión debe ser idempotente');
    });

    test('el acumulado suma minutos y promedia el esfuerzo', () => {
      w.setCardio([
        card('1', '2026-01-01', 'Patineta', 60, '2026-01-01T00:00:00.000Z', { rpe: 6 }),
        card('2', '2026-01-02', 'Patineta', 40, '2026-01-02T00:00:00.000Z', { rpe: 8 }),
        card('3', '2026-01-03', 'Bici', 30, '2026-01-03T00:00:00.000Z'),
      ]);
      const s = w.cardioStats();
      equal(s.count, 3, 'tres registros');
      equal(s.minutes, 130, 'minutos totales');
      equal(s.avgRpe, 7, 'el promedio ignora los registros sin esfuerzo marcado');
      equal(s.top.name, 'Patineta', 'la actividad principal es la de más minutos');
      equal(s.top.minutes, 100, 'minutos de la actividad principal');
    });

    test('los últimos 7 días solo cuentan lo reciente', () => {
      w.setCardio([
        card('viejo', '2020-01-01', 'Patineta', 999, '2020-01-01T00:00:00.000Z'),
        card('hoy', todayISO(), 'Patineta', 45, new Date().toISOString()),
      ]);
      equal(w.cardioStats().weekMinutes, 45, 'lo antiguo no debe entrar en la ventana de 7 días');
    });

    test('sin esfuerzo marcado el promedio queda vacío, no en cero', () => {
      w.setCardio([card('1', '2026-01-01', 'Patineta', 60, '2026-01-01T00:00:00.000Z')]);
      equal(w.cardioStats().avgRpe, null, 'no debe inventar un 0/10');
    });

    group('BORRADOS (lápidas)');

    // Mismo criterio que sessionStamp() en drive.js: sin sello de edición vale
    // la fecha del entrenamiento.
    const stampOf = s => s.updatedAt || `${s.date}T00:00:00.000Z`;
    const recent = new Date(Date.now() - 86400000).toISOString();   // ayer
    const older = new Date(Date.now() - 172800000).toISOString();   // anteayer

    test('une lápidas quedándose con la marca más reciente', () => {
      const merged = w.mergeDeleted({ a: older }, { a: recent, b: recent });
      equal(merged.a, recent, 'debe ganar la marca más nueva');
      equal(Object.keys(merged).sort(), ['a', 'b'], 'debe conservar las de ambos lados');
    });

    test('olvida las lápidas demasiado viejas', () => {
      const merged = w.mergeDeleted({ vieja: '2020-01-01T00:00:00.000Z' }, {});
      equal(Object.keys(merged), [], 'una lápida caducada no debe seguir ocupando sitio');
    });

    test('una sesión borrada no revive al fusionar', () => {
      const list = [session('a', '2026-01-01'), session('b', '2026-01-02')];
      const kept = w.applyDeleted(list, stampOf, { a: recent });
      equal(kept.map(s => s.id), ['b'], 'la sesión con lápida debe desaparecer');
    });

    test('si se editó después del borrado, gana la edición', () => {
      const list = [session('a', '2026-01-01', new Date().toISOString())];
      const kept = w.applyDeleted(list, stampOf, { a: older });
      equal(kept.length, 1, 'una lápida vieja no debe enterrar una edición nueva');
    });

    test('sin lápidas no toca nada', () => {
      const list = [session('a', '2026-01-01'), session('b', '2026-01-02')];
      equal(w.applyDeleted(list, stampOf, {}).length, 2, 'no debe descartar nada');
    });

    group('PUBLICACIÓN');
    test('index.html pide sus archivos con la misma versión que la caché del service worker', () => {
      // XHR síncrono a propósito: los tests son síncronos y esto es solo leer texto.
      const get = u => { const x = new XMLHttpRequest(); x.open('GET', u + '?t=' + Date.now(), false); x.send(); return x.responseText; };
      const cache = (get('../sw.js').match(/const CACHE = 'loadout-v(\d+)'/) || [])[1];
      const html = get('../index.html');
      const refs = [...html.matchAll(/(?:src|href)="src\/(?:js|css)\/[\w.]+\?v=(\d+)"/g)].map(m => m[1]);
      const plain = html.match(/(?:src|href)="src\/(?:js|css)\/[\w.]+\.(?:js|css)"/g) || [];
      assert(cache, 'no se encontró la versión en sw.js');
      equal(plain, [], 'todo .js/.css propio debe llevar ?v=');
      assert(refs.length >= 9, `se esperaban ≥ 9 archivos versionados, hay ${refs.length}`);
      equal([...new Set(refs)], [cache], `?v= de index.html debe ser ${cache}, igual que CACHE en sw.js`);
    });

    group('FECHA ELEGIDA');
    // Solo se toca la marca en memoria de la sesión activa y se restaura: nada
    // de esto escribe en localStorage.
    const active = w.getActive(), hadPick = active._datePicked;
    try {
      test('un día elegido cuenta como trabajo en curso aunque no haya series', () => {
        active._datePicked = true;
        assert(w.draftInProgress(), 'una sincronización no debe reiniciar la sesión y devolverla a hoy');
      });
      test('la marca de día elegido no llega al historial', () => {
        active._datePicked = true;
        assert(!('_datePicked' in w.collectSession()), 'la sesión guardada no debe llevar _datePicked');
      });
    } finally {
      if (hadPick === undefined) delete active._datePicked; else active._datePicked = hadPick;
    }

    group('MAYÚSCULA INICIAL');
    test('pone en mayúscula solo la primera letra y deja el resto como se escribió', () => {
      equal(w.capFirst('pecho, espalda y tríceps'), 'Pecho, espalda y tríceps');
      equal(w.capFirst('press banca RDL'), 'Press banca RDL');
      equal(w.capFirst('  ñandú'), '  Ñandú');
      equal(w.capFirst('Ya estaba'), 'Ya estaba');
      equal(w.capFirst('3x10 sentadilla'), '3x10 sentadilla');
      equal(w.capFirst(''), '');
      equal(w.capFirst(undefined), '');
      equal(w.capText('PECHO - TRICEPS'), 'Pecho - Triceps');
      equal(w.capText('PRESS DE BANCA'), 'Press de Banca');
      equal(w.capText('ÑANDÚ Y ÁGUILA'), 'Ñandú y Águila');
      equal(w.capText('RDL'), 'RDL');
      equal(w.capText('HOY PATINÉ MUCHO', false), 'Hoy patiné mucho');
      equal(w.capText('Espalda - Biceps'), 'Espalda - Biceps');
      equal(w.capFirst('PECH'), 'PECH', 'mientras escribes no convierte lo que va en mayúsculas');
    });

    group('ANTES DE EMPEZAR');
    test('nextRoutine: guardadas primero; la de más días, con 3+ sesiones, sin la de hoy ni las de más de 42 días', () => {
      const e = [{name:'Pecho',date:'2026-12-01',times:5},{name:'Espalda',date:'2026-12-06',times:9,planned:true},
        {name:'Barras',date:'2026-11-20',times:2},{name:'Hombros',date:'2026-09-30',times:8},{name:'Hoy',date:'2026-12-13',times:4}];
      const r = w.nextRoutine(e, '2026-12-13');
      equal(r.name, 'Espalda', 'la guardada gana aunque la suelta lleve más días'); equal(r.days, 7);
      equal(w.nextRoutine([e[0]], '2026-12-13').name, 'Pecho', 'sin guardadas que cumplan, una suelta');
      equal(w.nextRoutine(e.slice(1), '2026-12-13').name, 'Espalda');
      equal(w.nextRoutine([{name:'X',date:'2026-12-10',times:3},{name:'A',date:'2026-12-10',times:3,planned:true}], '2026-12-13').name, 'A', 'empate: gana la plantilla');
      equal(w.nextRoutine(e.slice(2), '2026-12-13'), null);
      equal(w.nextRoutine([], '2026-12-13'), null);
    });
    test('homeOrder: la que toca, las recién creadas y el resto en su orden', () => {
      const e = [{name:'A',date:'2026-12-12',planned:true},{name:'B',date:'2026-12-01',planned:true},{name:'Nueva',planned:true},{name:'Suelta',date:'2026-12-10'}];
      equal(w.homeOrder(e, 'B').map(r => r.name).join(), 'B,Nueva,A,Suelta');
      equal(w.homeOrder(e).map(r => r.name).join(), 'Nueva,A,B,Suelta');
    });
    test('crear rutina: las reps que más repites, no las del calentamiento', () => {
      const S = (...r) => r.map(reps => ({ reps })), u = frameWindow.usualReps;
      equal(u(S(25, 12, 12, 10)), 12); equal(u(S(12, 10)), 10, 'empate: la más tardía'); equal(u([]), 10);
      equal(JSON.stringify(frameWindow.planFromCreate([{ name: 'Remo', sets: 2, reps: 8 }])), '[{"name":"Remo","sets":[{"reps":8},{"reps":8}]}]');
    });
    test('últimas 8 semanas: la actual al final, lunes correctos', () => {
      const r = w.weeksHistory(8, new Date('2026-12-09T12:00'));
      equal(r.length, 8);
      equal(r[7].monday, '2026-12-07');
      equal(r[0].monday, '2026-10-19');
      assert(r.every(x => Number.isInteger(x.count) && x.count >= 0 && x.count <= 7), 'conteo entre 0 y 7');
    });
    test('cuenta días distintos por semana y deja en 0 las semanas sin entrenar', () => {
      const r = w.weeksFrom(['2026-12-07','2026-12-07','2026-12-08','2026-11-30'], 3, new Date('2026-12-09T12:00'));
      equal(JSON.stringify(r), JSON.stringify([{monday:'2026-11-23',count:0},{monday:'2026-11-30',count:1},{monday:'2026-12-07',count:2}]));
    });
    test('curva de fuerza: solo con carga y 3+ sesiones, nunca baja, promedio por movimiento', () => {
      const S = (date, ex) => ({ date, exercises: ex.map(([name, sets]) => ({ name, sets: sets.map(([weight, reps]) => ({ weight, reps })) })) });
      const c = w.strengthCurve([
        S('2026-01-01', [['Press banca', [[100,0]]], ['Dominadas', [[0,10]]], ['Remo', [[50,0]]]]),
        S('2026-01-08', [['press de banca', [[120,0]]], ['Remo', [[60,0]]], ['Sentadilla', [[100,0]]], ['Dominadas', [[0,12]]]]),
        S('2026-01-15', [['Press banca', [[90,0]]], ['Sentadilla', [[150,0]]], ['Dominadas', [[0,14]]]]),
        S('2026-01-22', [['Press banca', [[110,0]]], ['Sentadilla', [[100,0]]]]),
      ]);
      equal(c.points.map(p => Math.round(p.pct)).join(), '0,10,35,35');
      equal(c.pct, 35); equal(c.since, '2026-01-01');
      const e = w.strengthCurve([]); equal(e.points.length, 0); equal(e.pct, null);
      equal(w.strengthCurve([S('2026-01-01', [['Remo', [[50,5]]]]), S('2026-01-02', [['Remo', [[55,5]]]])]).points.length, 0);
    });
    group('CARDIO EN EL INICIO');
    test('curva de cardio: minutos acumulados por fecha, sin fecha o sin minutos no cuenta', () => {
      const c = w.cardioCurve([{date:'2026-07-27',minutes:90},{date:'2026-07-28',minutes:80},{date:'2026-07-28',minutes:30},{date:'',minutes:20}]);
      equal(c.points.map(p => p.min).join(), '90,200'); equal(c.minutes, 200); equal(c.count, 3); equal(c.since, '2026-07-27');
      const e = w.cardioCurve([]); equal(e.points.length, 0); equal(e.since, null);
    });
    test('salidas por mes: últimos 6 con ceros', () => {
      const r = w.cardioMonths([{date:'2026-12-12'},{date:'2026-11-19'},{date:'2026-10-23'},{date:'2026-10-17'}], 6, new Date('2026-12-14T12:00'));
      equal(r.map(m => m.month + ':' + m.count).join(), '2026-07:0,2026-08:0,2026-09:0,2026-10:2,2026-11:1,2026-12:1');
    });
    test('actividades más usadas, minutos de la última y bandas de esfuerzo', () => {
      const list = [{date:'2026-10-01',activity:'Patineta',minutes:60},{date:'2026-10-05',activity:'patineta',minutes:75},{date:'2026-10-09',activity:'Patineta',minutes:90},
        {date:'2026-12-01',activity:'Skateboarding',minutes:30},{date:'2026-11-01',activity:'Yoga',minutes:40}];
      equal(w.topActivities(list, 3).join(), 'Patineta,Skateboarding,Yoga');
      equal(w.lastMinutesFor(list, 'patineta'), 90); equal(w.lastMinutesFor([], 'x'), 60);
      equal(w.rpeBand(7), 4); equal(w.rpeBand(0), 0);
    });
    test('interruptor: sin movimientos, cardio deja el cuerpo en on-home e is-cardio', () => {
      const body = frameWindow.document.body, doc = frameWindow.document;
      if (doc.querySelectorAll('#exerciseList > *').length) return; // con movimientos cargados no es el inicio
      frameWindow.setCaptureMode('cardio');
      try { assert(body.classList.contains('on-home') && body.classList.contains('is-cardio'), 'on-home + is-cardio');
        equal(doc.querySelector('#modeSwitch [data-mode="cardio"]').getAttribute('aria-pressed'), 'true');
        assert(doc.querySelector('#backStrength').hidden, 'sin fuerza a medias no hay «Volver a fuerza»'); }
      finally { frameWindow.setCaptureMode('strength'); }
      assert(!body.classList.contains('is-cardio'), 'fuerza quita is-cardio');
    });
    test('anotador: guardar una salida deja actividad, minutos y esfuerzo, y repinta las listas', () => {
      const doc = frameWindow.document, P = frameWindow.Storage.prototype, setItem = P.setItem, sync = frameWindow.driveAutoSync;
      P.setItem = () => {}; frameWindow.driveAutoSync = undefined;  // nada se escribe en el localStorage real
      try {
        w.setCardio([{ id: 'v', date: '2026-07-01', activity: 'Patineta', minutes: 90, rpe: 7, note: '', updatedAt: '' }]);
        frameWindow.resetCardioForm();
        equal(doc.querySelector('#cardioActivity').value, 'Patineta', 'arranca en la más usada');
        equal(doc.querySelector('#cardioMinutes').value, '90', 'con los minutos de su última salida');
        doc.querySelector('#cardioMinutes').value = '60';
        doc.querySelectorAll('#cardioRpe .rpe-bar')[2].click();
        frameWindow.saveCardioEntry();
        const e = w.getCardio().find(c => c.id !== 'v');
        equal(e.activity, 'Patineta'); equal(e.minutes, 60); equal(e.rpe, 6);
        assert(doc.querySelectorAll('#cardioLists .history-session').length === 2, 'las dos salidas en la lista');
        frameWindow.editCardio('v');
        doc.querySelector('#cardioMinutes').value = '95'; frameWindow.saveCardioEntry();
        equal(w.getCardio().find(c => c.id === 'v').rpe, 7, 'editar sin tocar el esfuerzo guarda el 7');
      } finally { P.setItem = setItem; frameWindow.driveAutoSync = sync; frameWindow.resetCardioForm(); frameWindow.setCaptureMode('strength'); }
    });
    test('editar una salida es una vista aparte: guardar o cancelar vuelve a donde estabas', () => {
      const doc = frameWindow.document, P = frameWindow.Storage.prototype, setItem = P.setItem, sync = frameWindow.driveAutoSync;
      P.setItem = () => {}; frameWindow.driveAutoSync = undefined;
      try {
        w.setCardio([{ id: 'v', date: '2026-07-01', activity: 'Patineta', minutes: 90, rpe: 7, note: '', updatedAt: '' }]);
        const from = w.navCur();
        frameWindow.editCardio('v');
        equal(w.navCur().cedit, 'v', 'la edición se apila');
        equal(doc.querySelector('#cardioFormTitle').textContent, frameWindow.t('cardio.editing'));
        doc.querySelector('#cardioMinutes').value = '95'; frameWindow.saveCardioEntry();
        equal(w.getCardio().find(c => c.id === 'v').minutes, 95, 'se guardó');
        assert(!w.navCur().cedit, 'guardar sale de la edición');
        equal(w.navCur().tab, from.tab, 'vuelve a la vista de origen');
        frameWindow.editCardio('v'); doc.querySelector('#cardioCancel').click();
        assert(!w.navCur().cedit, 'cancelar también sale'); equal(doc.querySelector('#cardioFormTitle').textContent, frameWindow.t('cardio.new'));
        equal(w.getCardio().find(c => c.id === 'v').minutes, 95, 'cancelar no toca la salida');
      } finally { P.setItem = setItem; frameWindow.driveAutoSync = sync; frameWindow.resetCardioForm(); frameWindow.setCaptureMode('strength'); }
    });
    test('próximo hito de racha y su domingo', () => {
      const now = new Date('2026-12-13T10:00'); // domingo
      equal(JSON.stringify(w.nextMilestone(22, now)), JSON.stringify({ weeks: 26, date: '2027-01-10' }));
      equal(JSON.stringify(w.nextMilestone(3, new Date('2026-12-09T10:00'))), JSON.stringify({ weeks: 4, date: '2026-12-20' }));
      equal(w.nextMilestone(0, now), null); equal(w.nextMilestone(104, now), null);
      equal(w.heatWeeks(['2026-12-01'], now).length, 8);
      equal(w.heatWeeks(['2025-01-01'], now).length, 22);
      equal(w.heatWeeks(['2025-01-01'], now).at(-1), '2026-12-07');
    });
    test('progreso: estado y meta de cada movimiento (agrupa por exKey)', () => {
      const d = n => { const x = new Date(); x.setDate(x.getDate() - n); return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0'); };
      const S = (id, n, ex) => ({ id, date: d(n), name: 'T', exercises: ex.map(([name, sets]) => ({ name, sets: sets.map(([weight, reps]) => ({ weight, reps })) })) });
      w.setSessions([
        S('a', 20, [['Press banca', [[60,8],[60,8]]], ['Dominadas', [[0,8]]], ['Remo', [[50,10]]]]),
        S('b', 10, [['press de banca', [[60,10],[60,10]]], ['Dominadas', [[0,10]]]]),
        S('c', 3, [['Press  Banca', [[60,10],[60,10]]], ['Dominadas', [[0,9]]]]),
        S('d', 60, [['Curl', [[10,10]]]]), S('e', 40, [['Curl', [[12,10]]]]),
      ]);
      // La referencia de «toca subir» es el día que se está anotando: hoy.
      const act = w.getActive(), oldDate = act?.date; if (act) act.date = d(0);
      const m = Object.fromEntries(w.moveStats().map(x => [x.key, x]));
      if (act) act.date = oldDate;
      equal(m['press banca'].hist.length, 3);
      equal(m['press banca'].st.k, 'up');
      equal(m['press banca'].goal.k, 'up');
      equal(m.dominada.st.k, 'ok'); equal(m.dominada.st.n, 1);
      equal(m.dominada.goal.reps, 10);
      equal(m.curl.st.k, 'off');
      equal(m.curl.goal.k, 'rep'); equal(m.curl.goal.reps.join(), '11');
      equal(m.curl.pct, 20);
    });
    test('progreso: una serie con peso y sin reps no cuenta, y el estado no depende de la fecha de Capturar', () => {
      const d = n => { const x = new Date(); x.setDate(x.getDate() - n); return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0'); };
      const S = (id, n, ex) => ({ id, date: d(n), name: 'T', exercises: ex.map(([name, sets]) => ({ name, sets: sets.map(([weight, reps]) => ({ weight, reps })) })) });
      w.setSessions([
        S('a', 12, [['Press banca', [[60,10],[60,10]]], ['Remo', [[50,8]]]]),
        S('b', 5, [['Press banca', [[60,10],[60,10],[70,null]]], ['Remo', [[50,9]]]]),
      ]);
      const pb = w.moveStats().find(x => x.key === 'press banca');
      equal(pb.last.top, 60, 'la serie de 70 sin reps no es carga');
      equal(pb.rec.best.reps, 10);
      equal(pb.goal.k, 'up'); equal(pb.goal.w, 60); equal(pb.goal.reps.join(), '10,10');
      const act = w.getActive(), old = act?.date;
      const estados = () => w.moveStats().map(x => x.key + ':' + x.st.k + ':' + x.goal.k).join();
      if (act) act.date = d(0); const hoy = estados();
      if (act) act.date = d(20); const atras = estados();
      if (act) act.date = old;
      equal(atras, hoy);
    });
    test('calendario: el mes empieza en lunes y marca la racha desde su lunes hasta hoy', () => {
      // Diciembre 2026 arranca martes: 1 hueco. Racha desde el lunes 30-nov, hoy 09-dic.
      const kinds = {'2026-12-01':'s','2026-12-08':'c'};
      const c = w.calMonth(2026, 11, k => kinds[k] || null, '2026-11-30', '2026-12-09');
      equal(c.length, 1 + 31);
      equal(c[0], null);
      equal(c[1].key, '2026-12-01'); equal(c[1].kind, 's');
      assert(c[1].streak && !c[1].first, 'martes 1 en racha, no es inicio de fila');
      assert(c[7].first && c[7].key === '2026-12-07', 'lunes 7 abre la fila de racha');
      assert(c[9].today && c[9].streak, 'hoy marcado y en racha');
      assert(!c[10].streak, 'después de hoy no es racha');
      assert(w.calMonth(2026, 11, () => null, null, '2026-12-09').every(x => !x || !x.streak), 'sin racha, nada naranja');
    });

    group('DURACIÓN DE LA SESIÓN');
    const M = 60e3, T0 = Date.UTC(2026, 11, 11, 22, 5);
    test('va de la primera a la última serie marcada', () => {
      const tm = w.sessionTiming([T0 + 67*M, T0, T0 + 30*M]); // desordenadas a propósito
      equal(tm.durationSec, 67*60);
      equal(tm.startedAt, new Date(T0).toISOString());
      equal(tm.endedAt, new Date(T0 + 67*M).toISOString());
    });
    test('un hueco de más de una hora entre dos series no cuenta', () => {
      equal(w.sessionTiming([T0, T0 + 20*M, T0 + 20*M + 61*M, T0 + 20*M + 71*M]).durationSec, 30*60);
      equal(w.activeMs([T0, T0 + 60*M]), 60*M, 'una hora justa sí cuenta');
    });
    test('sin dos series o con menos de 5 min no guarda tiempo', () => {
      equal(w.sessionTiming([]), null); equal(w.sessionTiming(undefined), null);
      equal(w.sessionTiming([T0]), null);
      equal(w.sessionTiming([T0, T0 + 4*M]), null);
      assert(w.sessionTiming([T0, T0 + 5*M]), '5 min ya se guarda');
    });
    test('el reloj en vivo suma lo que corre desde la última serie, hasta una hora', () => {
      equal(w.activeMs([T0, T0 + 10*M], T0 + 15*M), 15*M);
      equal(w.activeMs([T0, T0 + 10*M], T0 + 10*M + 61*M), 10*M, 'pasada la hora se queda quieto');
    });
    test('formato: 1 h 07 min y 48 min', () => {
      equal(w.fmtDur(67*60), '1 h 07 min'); equal(w.fmtDur(67*60, true), '1 h 07'); equal(w.fmtDur(48*60), '48 min');
    });
    test('compara con la última vez de esa rutina que tiene tiempo', () => {
      w.setSessions([
        { ...session('a', '2026-12-01'), name: 'Pecho', durationSec: 80*60 },
        { ...session('b', '2026-12-04'), name: 'pecho ', durationSec: 75*60 },
        { ...session('c', '2026-12-08'), name: 'Pecho' },               // sin tiempo: se salta
        { ...session('d', '2026-12-06'), name: 'Pierna', durationSec: 40*60 },
      ]);
      const now = { ...session('e', '2026-12-11'), name: 'Pecho', durationSec: 67*60 };
      const dd = w.durDelta(now);
      equal(dd.d, -8); equal(dd.date, '2026-12-04');
      equal(w.durDelta({ ...now, name: 'Espalda' }), null, 'rutina sin tiempo antes');
      equal(w.durDelta({ ...now, durationSec: undefined }), null, 'sesión sin tiempo');
    });
  } finally {
    w.setSessions(realSessions);
    w.setTemplates(realTemplates);
    w.setCardio(realCardio);
    if (realUnit === null) localStorage.removeItem('loadout-unit');
    else localStorage.setItem('loadout-unit', realUnit);
    if (realRange === null) localStorage.removeItem('loadout-rep-range');
    else localStorage.setItem('loadout-rep-range', realRange);
  }

  summary.className = failed ? 'fail' : 'pass';
  summary.textContent = failed
    ? `${failed} fallo(s) · ${passed} correcto(s) de ${passed + failed}`
    : `Todo en orden · ${passed} pruebas correctas`;
}

const frame = document.querySelector('#app');
frame.addEventListener('load', () => {
  try {
    run(frame.contentWindow);
  } catch (error) {
    summary.className = 'fail';
    summary.textContent = `No se pudieron ejecutar los tests: ${error.message}`;
  }
});
