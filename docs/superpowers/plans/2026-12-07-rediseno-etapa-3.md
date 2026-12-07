# Rediseño etapa 3 · Antes de empezar — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Entrenar sin movimientos pasa a ser la pantalla «Antes de empezar» del prototipo: fecha y «¿Qué entrenás hoy?», la semana desplegable, el aviso de respaldo, Fuerza | Cardio, Plantillas y Recientes, y «+ Empezar sin rutina». Cardio mantiene su formulario con el estilo nuevo.

**Architecture:** Es el estado vacío de `#sessionView`: un bloque nuevo `#homePanel`, entre `#sessionHead` y `#cardioPanel` (fuera de `#strengthPanel`, que se oculta en cardio), reemplaza a `#sessionEmpty` y `#onboarding` en lo visual. Lo arman funciones que solo leen lo que ya existe: `weekStrip()`, `weekStreak()`, `routineEntries()`, `renderBackupAlert()` y `setCaptureMode()`. No se toca la lógica de sesiones, borrador, Drive ni respaldo. Fuera de Entrenar, la barra de arriba, la semana y la franja de respaldo siguen como hoy; son de la etapa 4.

**Tech Stack:** HTML, CSS y JS vanilla, sin build. i18n en `src/js/i18n.js`. Pruebas con `node tests/run.js` (iframe + `window.LOADOUT_TEST`).

**Spec:** `docs/superpowers/specs/2026-12-06-rediseno-visual-design.md` (sección «Antes de empezar»). Referencia visual: `docs/rediseno/prototipo.html`, sección `#home`, con su CSS `.head .wk .wkd .cal .wks .bars .warn .seg .lab .rl .opt .ghostbtn`.

## Global Constraints

- No se cambia la lógica. Si algo parece pedirlo, se para y se pregunta.
- Todo texto nuevo pasa por i18n, en es y en. Sin mayúsculas gritadas. Mínimo 13 px. Tamaño táctil de 44 px como mínimo. Foco visible. Se respeta `prefers-reduced-motion`.
- Colores solo de los tokens de `:root` y `body.dark` (en esta app `body.dark` es el tema claro), con tintes `color-mix`. Botones de la familia en pastilla que ya existe en `styles.css`.
- Las clases e ids que usan las pruebas se conservan.
- Las pruebas nunca escriben localStorage ni llaman a `save()` o `saveTemplates()`.
- Al cerrar se sube `CACHE` en `sw.js` y `?v=` en `index.html`.

## Review Focus

1. **Persona nueva, sin rutinas ni sesiones:** las listas quedan vacías. Tiene que verse la ayuda de primeros pasos y «Probar con una rutina de ejemplo», como hoy con `#onboarding`. Prueba en T1.
2. **Muchas rutinas** (Seba tiene decenas de recientes): Recientes muestra 5 y abajo «Ver todas», que abre la hoja de rutina con su buscador. Prueba de `homeLists` en T1.
3. **Elegir otro día en el calendario desplegado:** cambia la fecha de la sesión igual que la semana de hoy (`setSessionDate`), y en cardio cambia `#cardioDate`. Los días futuros quedan deshabilitados. Prueba en T2.
4. **Semanas sin entrenar dentro de las últimas 8:** la barra va a 0 con altura mínima y no se cae. Prueba de `weeksHistory` en T2.
5. **Cardio:** «Antes de empezar» se queda arriba del formulario, porque cardio no tiene movimientos. Guardar cardio y editar un cardio guardado siguen funcionando. Lo verifico en la entrega (T4).

---

### Task 1: Encabezado, Fuerza | Cardio, Plantillas y Recientes

**Files:**
- Modify: `index.html`. `#homePanel` va en `#sessionView`, después de `#sessionHead` y antes de `#cardioPanel`. No va dentro de `#strengthPanel`, porque `setCaptureMode` lo oculta en cardio. En `#sessionHead` va un título `#homeTitle`.
- Modify: `src/js/app.js`: `syncChrome()` y las funciones nuevas.
- Modify: `src/css/entrenar.css`, `src/js/i18n.js`.
- Test: `tests/tests.js`, grupo nuevo `ANTES DE EMPEZAR`.

**Interfaces:**
- Produces: `homeLists(entries, max=5) -> {plans, recent, more}`.
  - `plans` son las entradas con `planned:true`, en el orden que vienen.
  - `recent` son las primeras `max` con `planned:false`.
  - `more` es `true` si había más recientes que `max`.
- Produces: `renderHome()`. Pinta `#homeList` con `homeLists(routineEntries(''))`. Cada ítem es un `button.home-opt` con `data-name`, el nombre, `routineMeta(r)` en `<small>` y «▸» decorativo. Al tocarlo llama a `openRoutine(name)`.
- Produces: la clase del body `on-entrenar`, que se activa si `#sessionView` está activa y no se está editando una sesión. La pone `syncChrome()`.

- [ ] **Step 1: Prueba que falla**

```js
group('ANTES DE EMPEZAR');
test('separa plantillas de recientes y corta recientes en 5', () => {
  const e = [{name:'A',planned:true},{name:'B',planned:false},{name:'C',planned:false},{name:'D',planned:false},{name:'E',planned:false},{name:'F',planned:false},{name:'G',planned:false}];
  const r = w.homeLists(e, 5);
  equal(r.plans.map(x=>x.name).join(), 'A');
  equal(r.recent.map(x=>x.name).join(), 'B,C,D,E,F');
  equal(r.more, true);
  equal(w.homeLists([], 5).more, false);
});
```

- [ ] **Step 2:** `timeout 300 node tests/run.js`. Tiene que fallar porque `homeLists` no existe.

- [ ] **Step 3: Implementar.**
  - **`homeLists`:** exportarla en `LOADOUT_TEST`.
  - **`#homePanel`**, en este orden:
    - Lugar `#homeWeek`, que llena la Tarea 2.
    - Lugar `#homeBackup`, que llena la Tarea 2.
    - `h2` «Empezar».
    - Segmento `.home-seg` con «Fuerza» y «Cardio». Llama a `setCaptureMode('strength'|'cardio')`, el mismo de `#captureMode`. El botón activo se marca leyendo `captureMode`.
    - `#homeList`, con las etiquetas «Plantillas» y «Recientes» en minúscula (`home.plans`, `home.recent`). Si `more` es true, abajo va «Ver todas las rutinas» (`home.all`), que llama a `openRoutineSheet()`.
    - `button#homeFree.ghostbtn` «+ Empezar sin rutina» (`home.free`). Llama a `addFresh`, el mismo handler de `#emptyAddExercise` y `#addExercise` (app.js ~1938).
  - **Sin plantillas ni recientes:** se muestra `#onboarding` (tiene «Probar con una rutina de ejemplo») dentro de `#homePanel`, en lugar de las listas.
  - **Cuándo se ve cada cosa** (CSS con las clases del body):
    - `#homePanel` se ve con `body.on-entrenar:not(.has-moves)`, en fuerza y en cardio.
    - `#sessionEmpty` se oculta siempre: su función pasa a `#homePanel`.
    - `#addExercise` (rail) se oculta sin movimientos, porque duplica «Empezar sin rutina».
    - En el encabezado sin movimientos, `#routineOpen` se oculta y se ve `#homeTitle` «¿Qué entrenás hoy?» (`home.title`), 30 px. La fecha y el ⋯ quedan como están.
  - **Barras globales:** `body.on-entrenar .topbar`, `#streakBar` y `#backupAlert` pasan a `display:none` siempre en Entrenar, no solo con movimientos. Reemplaza la regla de `entrenar.css:110`.
  - **Repintado:** `renderHome()` se llama donde hoy se llaman `renderRoutinePanel` o `renderOnboarding`, al cambiar de idioma y en `syncChrome()` si no hay movimientos.
  - **Estilo:** el del prototipo, con tokens:
    - Opción: radio 20, alto mínimo 64, nombre en 18 px 600, meta en 13 px `--muted`, y el «▸» en un círculo `--panel2` de 44 px.
    - Segmento: en pastilla.
    - Botón fantasma: borde punteado `--line` y radio 20.

- [ ] **Step 4:** `timeout 300 node tests/run.js`. Todas en verde.
- [ ] **Step 5:** commit `feat: Antes de empezar — header, Fuerza|Cardio, plans and recents (redesign stage 3)`.

### Task 2: La semana desplegable y el aviso de respaldo

**Files:**
- Modify: `src/js/app.js`: funciones nuevas, y extraer el handler de `#streakWeek` (cerca de la línea 1956) a `pickWeekDay(key)`.
- Modify: `src/js/backup.js` `renderBackupAlert()`, `index.html`, `src/css/entrenar.css`, `src/js/i18n.js`.
- Test: `tests/tests.js`, el mismo grupo.

**Interfaces:**
- Consumes: `#homeWeek` y `#homeBackup` de la Tarea 1.
- Produces: `weeksHistory(n=8, now=new Date()) -> [{monday:'YYYY-MM-DD', count:number}]`.
  - Devuelve `n` semanas de lunes a domingo, de la más vieja a la actual.
  - `count` cuenta los días distintos entrenados con `trainedDates()` (fuerza y cardio).
- Produces: `pickWeekDay(key)`. Es el cuerpo del handler de `#streakWeek` de hoy, sin cambios: lo usan la semana vieja y el calendario nuevo.
- Produces: `renderHomeWeek()`.

- [ ] **Step 1: Pruebas que fallan**

```js
test('últimas 8 semanas: días distintos entrenados por semana, la actual al final', () => {
  const r = w.weeksHistory(8, new Date('2026-12-09T12:00'));   // miércoles
  equal(r.length, 8);
  equal(r[7].monday, '2026-12-07');
  equal(r[0].monday, '2026-10-19');
  ok(r.every(x => Number.isInteger(x.count) && x.count >= 0 && x.count <= 7));
});
```

Si `trainedDates` toma `sessions` y `cardio` globales, la prueba usa solo la forma y los lunes. Si hace falta contar, se agrega una función pura `weeksFrom(dates, n, now)` con una prueba de conteo:
- `weeksFrom(['2026-12-07','2026-12-07','2026-12-08','2026-11-30'], 2, new Date('2026-12-09T12:00'))` da `[{monday:'2026-11-30',count:1},{monday:'2026-12-07',count:2}]`.

- [ ] **Step 2:** que falle.

- [ ] **Step 3: Implementar.**
  - **`#homeWeek`**, cerrado: un `button.home-wk` (`aria-expanded`, `aria-controls="homeWeekDetail"`) con:
    - Los 7 días de `weekStrip()`: punto de 9 px y su letra. El punto va naranja si `trained`, verde `--ok` si `kind==='cardio'` y mitad y mitad si `'both'`, como la leyenda de hoy. Hoy va con anillo.
    - A la derecha, «N sem racha» (`home.streak`, con N de `weekStreak()`) y «⌄». Sin racha, el texto de hoy «Empezá hoy» (`streak.cold`).
  - **`#homeWeekDetail`**, desplegado:
    - El calendario de la semana: letra, y debajo la fecha en un círculo de 38 px. Cada día es un `button` con `data-date` que llama a `pickWeekDay`; los futuros quedan `disabled`. Lleva la misma marca del día elegido que pone hoy `paintPickedDay`; extendé `paintPickedDay` para que también marque estos botones.
    - Una franja con «Racha **N** semanas», «M entrenos esta semana» y las 8 barras de `weeksHistory` (`home.last8`, «últimas 8 semanas»). Altura de cada barra: `6 + count*6` px. La actual va solo con contorno naranja.
    - Abrir y cerrar no se guarda.
  - **`#homeBackup`:** `renderBackupAlert()` también lo muestra u oculta con el mismo `show`, el mismo texto de `#backupAlertText` y `is-critical`. Al tocarlo llama a `fixBackupNow`. Estilo de `.warn` del prototipo: radio 18, fondo `color-mix(--red 16%, --panel)` y un botón en pastilla rojo «Respaldar» (`alert.action`).
  - **Repintado:** `renderHomeWeek()` se llama dentro de `renderStreak()`.

- [ ] **Step 4:** pruebas en verde.
- [ ] **Step 5:** commit `feat: Antes de empezar — expandable week with 8-week bars and backup notice (redesign stage 3)`.

### Task 3: El formulario de cardio con el estilo nuevo

**Files:** `src/css/styles.css` (reglas `.cardio-*`, `.rpe-*`, `.ac-*`), `index.html` (textos de etiquetas), `src/js/i18n.js`.

- [ ] **Step 1: Solo estilo, sin cambiar ids ni lógica.**
  - El formulario va en una tarjeta `--panel` con radio 22.
  - Etiquetas en minúscula normal, 13 px `--muted`: actividad, duración (min), fecha, esfuerzo, nota. Pasar `cardio.*` de i18n a minúscula.
  - Campos de 50 px, radio 14, fondo `--bg` y letra de 16 px.
  - La escala de esfuerzo `.rpe-scale` con botones de 44 px redondos. El elegido va en `--hot`.
  - «Guardar cardio» como botón primario en pastilla a todo el ancho.
  - El título «Nuevo cardio» va en 20 px 600, sin mayúsculas.
- [ ] **Step 2:** `timeout 300 node tests/run.js` en verde. Commit `style: cardio form in the new style (redesign stage 3)`.
- [ ] **Step 3:** subir `CACHE` a la versión siguiente y `?v=`. Commit aparte.

### Task 4: Entrega (Claude)

- [ ] Capturar en celular:
  - Fuerza: Seba con datos, una persona nueva sin datos, la semana desplegada y el tema claro.
  - Cardio: el formulario.
- [ ] Probar en el navegador:
  - Elegir un día pasado desde el calendario.
  - Abrir una plantilla.
  - Abrir una reciente.
  - «Ver todas».
  - «+ Empezar sin rutina».
  - Guardar un cardio.
- [ ] Mandárselas a Seba con lo que cambió. Con su ok, `git push`.
