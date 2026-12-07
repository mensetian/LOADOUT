# Rediseño · Etapa 2: cabecera, menú ⋯, hoja de rutina y barra de abajo — plan

> **Para agentes:** se ejecuta tarea por tarea (superpowers:executing-plans). Los pasos usan casillas `- [ ]`.

**Objetivo:** que Entrenar tenga arriba una cabecera fija (fecha, rutina ▾, contador, ⋯) y abajo una barra fija con el
descanso y Finalizar, en lugar del bloque «ENTRENAMIENTO ACTUAL» con sus botones sueltos y del cajón lateral; y que una
serie se pueda borrar deslizando, con Deshacer.

**Arquitectura:** se **mueven** los elementos que ya existen (con sus ids y sus manejadores) a su lugar nuevo, en vez
de rehacerlos: la fecha (`#sessionDateChip`, `#sessionDate`, `#sessionDateReset`) va a la cabecera; el campo de rutina
(`.routine-field` con `#sessionName` y `#routinePanel`) y `#captureMode` van a una hoja; `#finishSession` va a la barra.
El menú ⋯ reenvía el toque a los botones que ya existen (`#backupAlert`, `#themeButton`, `#langButton`,
`#clearSession`), así la lógica no cambia. El cajón del descanso se reemplaza por la barra, conservando `startRest`,
`stopRest`, `showRest`, el sonido, la vibración, la notificación y el auto-descanso.

**Stack:** HTML, CSS y JS sin build. Pruebas en `tests/tests.js`, se corren con `node tests/run.js`.

**Spec:** [docs/superpowers/specs/2026-12-06-rediseno-visual-design.md](../specs/2026-12-06-rediseno-visual-design.md)
(secciones «Entrenar, durante la sesión» y «Decisiones tomadas tras la revisión»). Referencia visual:
[docs/rediseno/prototipo.html](../../rediseno/prototipo.html).

## Restricciones globales

- No cambia la lógica: guardar, borrador, Drive, récords, propuestas, unidades, idioma, respaldo, modo editar, cardio.
  Si algo parece pedirlo, se para y se pregunta.
- Todo texto nuevo pasa por `src/js/i18n.js` (es y en). Sin mayúsculas gritadas en lo nuevo.
- Tamaño táctil mínimo 44 px, foco visible, `prefers-reduced-motion` respetado (sin animar el deslizar ni la barra).
- Las pruebas nunca llaman a `save()`, `saveTemplates()` ni escriben en `localStorage`.
- Al entregar: `CACHE` en `sw.js` a `loadout-v55` y `?v=55` en `index.html`.
- El tema claro (`body.dark`) tiene que quedar legible, no pulido.
- El CSS nuevo va en `src/css/entrenar.css`; lo que quede muerto en `styles.css` (cajón `.rest-timer`, `.side-left`,
  `.side-right`, `.rest-handle`, `.rest-tab`, `.rest-chev`) se borra.

## Decisiones de este plan (de Claude; Seba puede corregirlas)

- **La cabecera global** (logo, ◐, ES, Drive), **la semana** y **la franja de respaldo** se esconden en Entrenar solo
  cuando la sesión ya tiene movimientos (clase `body.has-moves` junto con `body.on-capture`). Sin movimientos se ven como
  hoy: ese estado se rehace en la etapa 3. En las otras pestañas no cambian (etapa 4).
- **El título «Entrenamiento actual»** y su eyebrow se esconden en Entrenar fuerza; la cabecera los reemplaza. En cardio
  quedan como hoy (`cardio.title`).
- **La barra en reposo** muestra el tiempo por defecto, como hoy la pestaña del cajón (el spec decía 0:00; mostrar 1:30
  dice cuánto vas a descansar). Tocarla arranca el descanso.
- **El resumen «Sesión en curso»** (`#liveSummary`) se queda: la cabecera muestra series y kg, pero el resumen también
  cuenta movimientos. Se le pregunta a Seba en la entrega si sobra.
- **La barra se ve** en Entrenar fuerza con al menos un movimiento; y en cualquier pestaña mientras corre un descanso
  (ahí sin Finalizar). En cardio y en el modo editar no se ve.
- **Deslizar** solo en las series de Entrenar (`.set-row` dentro de `#exerciseList`), no en el editor de rutinas ni en
  el modo editar.

## Cuidado especial (lo que ninguna prueba cubre)

1. Abrir la hoja desde «Pecho ▾»: el `click` del documento que hoy cierra `#routinePanel` al tocar fuera de
   `.routine-field` no debe cerrar la hoja recién abierta ni cerrarla al tocar Fuerza/Cardio dentro de ella.
2. Escribir un nombre nuevo en la hoja y Enter: el nombre queda en la cabecera y la hoja se cierra (`pickRoutine`).
3. Un descanso que corre mientras Seba mira el LOG: la barra sigue visible, al terminar suena y vibra igual que hoy.
4. Arrastrar el dedo en vertical sobre una serie para bajar la página no la borra; tocar el número de serie sigue
   escribiendo lo propuesto.
5. El aviso (toast) con «Deshacer» no queda tapado por la barra.

---

### Tarea 1: Cabecera, hoja de rutina y menú ⋯

**Archivos:** `index.html` (sección `#sessionView`), `src/js/app.js`, `src/js/backup.js` (`renderBackupAlert`),
`src/js/cardio.js` (`setCaptureMode`), `src/js/i18n.js`, `src/css/entrenar.css`, `tests/tests.js`.

**Interfaces:**
- Produce `headStats(list: HTMLElement[]) -> {done:number, total:number, vol:number}`: `total` = filas `.set-row` de
  todas las tarjetas, `done` = filas con reps tecleadas, `vol` = suma de peso × reps tecleados (en la unidad que se ve,
  igual que `renderLiveSummary`, que pasa a usarla). Expuesta en `LOADOUT_TEST`.
- Produce `syncChrome() -> void`: pone `body.on-capture` (pestaña Entrenar activa, modo fuerza, sin `editingSession`)
  y `body.has-moves` (`cards().length > 0`). Se llama al final de `renderLiveSummary`, en el manejador de `.tab` y en
  `setCaptureMode`.
- Produce `openRoutineSheet()` / `closeRoutineSheet()`.

- [ ] **Paso 1: Prueba que falla**, en un grupo nuevo `CABECERA`, armando tarjetas con `#exerciseTemplate` como las
  pruebas de `CARA DE LA TARJETA`:
  - dos tarjetas, tres filas; filas con (60 kg, 10 reps), (60, 8) y (vacía) → `headStats` da `{done:2, total:3, vol:1080}`.
  - una fila con peso 50 y reps vacías → cuenta en `total`, no en `done`, y `vol` 0.
  - lista vacía → `{done:0, total:0, vol:0}`.
- [ ] **Paso 2:** `node tests/run.js` → falla porque `headStats` no existe.
- [ ] **Paso 3: Cabecera** `<header class="session-head" id="sessionHead">` al principio de `#sessionView`, fija arriba
  (`position:sticky; top:0`):
  - fila 1: el `.date-slot` actual movido acá, sin el texto «Fecha» (`.dc-cap` oculto). La etiqueta deja de ir en
    mayúsculas: `paintDateChip` escribe `t('session.today')` («Hoy») o `dateShort(d)` sin `toUpperCase`; en rojo si no
    es hoy (ya lo hace `.is-past`). `#finishSessionDate` sigue igual.
  - fila 2: botón `#routineOpen` con el nombre de la rutina (o `t('head.pickRoutine')`) y ▾; lo pinta
    `paintRoutineHead()`, llamada desde `renderActiveSession`, `pickRoutine`, `openRoutine`, el `oninput` de
    `#sessionName` y `applyTemplate`. En modo cardio dice `t('capture.cardio')`.
  - a la derecha: `#headCount` con `t('head.count', {done, total, kg, unit})` («4/9 series · 1.240 kg») y debajo una
    barra de avance (`--p` = done/total). Lo pinta `renderLiveSummary` con `headStats`.
  - el botón `#moreButton` «⋯» (`aria-haspopup="menu"`, `aria-label=t('more.aria')`); `renderBackupAlert` le pone la
    clase `has-alert` (punto rojo) con la misma condición `show`.
- [ ] **Paso 4: Hoja de rutina** `<dialog class="sheet" id="routineSheet">` con, en este orden: `#captureMode` (movido,
  chico), el `.routine-field` completo (movido) y `#routinePanel` siempre visible mientras la hoja está abierta.
  `#routineOpen` → `openRoutineSheet()` (`showModal()` + `openRoutinePanel()`). Se cierra con Esc, al tocar el fondo y
  desde `pickRoutine`, `openRoutine` y `applyTemplate` (no desde `closeRoutinePanel`). El manejador de `click` del
  documento ignora los toques dentro de `#routineSheet` y sobre `#routineOpen`. Al elegir Cardio en la hoja, la hoja se
  cierra. `#routineToggle` queda dentro del campo como hoy.
- [ ] **Paso 5: Menú ⋯** `<div id="moreMenu" popover role="menu">` arriba a la derecha, con botones `role="menuitem"`:
  «Respaldar ahora» (solo con `has-alert`; reenvía a `#backupAlert`), «Cambiar tema» (`#themeButton`), el idioma al que
  cambia: «English» / «Español» (`#langButton`), y separado y en rojo «Limpiar sesión» (`#clearSession`). Cada uno cierra
  el menú y hace `.click()` sobre el botón viejo. `#clearSession` queda en el DOM pero oculto.
- [ ] **Paso 6:** en Entrenar fuerza se ocultan `.section-heading` de `#sessionView` y la `.routine-bar` vacía; con
  `body.on-capture.has-moves` se ocultan `.topbar`, `#streakBar` y `#backupAlert`. Textos nuevos en `i18n.js`, es y en:
  `head.pickRoutine` (Elegí rutina / Pick a routine), `head.count` ({done}/{total} series · {kg} {unit} /
  {done}/{total} sets · {kg} {unit}), `more.aria` (Más opciones / More options), `more.backup` (Respaldar ahora /
  Back up now), `more.theme` (Cambiar tema / Switch theme), `more.lang` (English / Español), `more.clear` (Limpiar sesión /
  Clear session); `session.today` pasa a «Hoy» / «Today».
- [ ] **Paso 7:** `node tests/run.js` → todas pasan.
- [ ] **Paso 8: Commit** `feat: session header, routine sheet and ⋯ menu (redesign stage 2)`.

### Tarea 2: Barra de abajo con el descanso y Finalizar

**Archivos:** `index.html` (reemplaza el `#restTimer` actual), `src/js/app.js` (bloque «Temporizador de descanso» y el
IIFE `initRest`), `src/js/i18n.js`, `src/css/entrenar.css`, `src/css/styles.css` (borrar el cajón), `tests/tests.js`.

**Interfaces:**
- Produce `restFill(left:number, total:number) -> number` entre 0 y 1 (`left/total`, recortado; 0 si `total <= 0`).
  Expuesta en `LOADOUT_TEST`.
- Produce `adjustRest(delta:number) -> void`: sin descanso en marcha no hace nada; con descanso mueve `restEnds` y el
  total en `delta` segundos (nunca antes de ahora), reprograma el `restTimeout` al nuevo final y llama a `restTick()`.
  Si llega a 0 termina como un final normal (sonido y vibración).
- Consume `syncChrome()` de la tarea 1 para saber cuándo se ve la barra.

- [ ] **Paso 1: Prueba que falla** en un grupo `BARRA DE DESCANSO`: `restFill(45,90)` → 0.5; `restFill(-3,90)` → 0;
  `restFill(100,90)` → 1; `restFill(10,0)` → 0.
- [ ] **Paso 2:** `node tests/run.js` → falla porque `restFill` no existe.
- [ ] **Paso 3: Barra** `<div class="rest-bar" id="restTimer">` (se conserva el id: `onSetDone` y `startRest` lo usan),
  fija abajo encima de las pestañas (`bottom: calc(var(--botnav) + var(--safe-b))`; en escritorio, ≥1024 px, va abajo
  con el ancho de la columna de contenido, al lado del riel). Adentro:
  - `#restMain`, un botón con «Descanso» y `#restDisplay`; su fondo es una barra que se vacía según
    `restFill(left, restTotal)` (variable CSS `--p`, escrita en `restTick`). En reposo muestra `fmtRest(restDuration)`
    sin relleno. Toque en reposo → `startRest()`; toque con descanso → abre o cierra `#restPanel`.
  - `#finishSession` movido acá, con su `#finishSessionLabel` y `#finishSessionDate`. `session.finish` pasa a
    «Finalizar» / «Finish». Se esconde cuando la barra se ve fuera de Entrenar.
  - `#restPanel`, encima de la barra: `−15 s`, `+15 s` (`adjustRest(∓15)`), `Saltar` (`stopRest()`) y los cuatro
    `[data-rest]` 60/90/120/180 de hoy. Se cierra al saltar, al terminar el descanso y al volver a tocar la barra.
- [ ] **Paso 4:** `startRest(seconds)` guarda `restTotal = seconds`; `showRest` deja de escribir `#restTabDisplay` y
  pasa la etiqueta accesible a `#restMain`; se borra el IIFE `initRest`, `bottomNav`, `readRestState`,
  `saveRestState` y `REST_POS_KEY` (la preferencia guardada se ignora, no se borra). `body.rest-running` mientras corre;
  `syncChrome()` decide `body.has-restbar` y el toast sube por encima de la barra cuando está.
- [ ] **Paso 5:** textos nuevos: `rest.label` pasa a «Descanso» / «Rest»; `rest.minus15` (−15 s), `rest.plus15`
  (+15 s), `rest.skip` (Saltar / Skip), `rest.panelAria` (Ajustar descanso / Adjust rest).
- [ ] **Paso 6:** `node tests/run.js` → todas pasan.
- [ ] **Paso 7: Commit** `feat: bottom bar with rest and finish replaces the side drawer (redesign stage 2)`.

### Tarea 3: Borrar una serie deslizando

**Archivos:** `src/js/app.js` (junto al manejador de `.remove-set` en `addSet`), `src/css/entrenar.css`,
`tests/tests.js`.

**Interfaces:**
- Produce `swipeDecision(dx:number, dy:number, width:number) -> 'delete'|'cancel'|'scroll'`: `'scroll'` si
  `|dy| > |dx|`; `'delete'` si `dx <= -min(96, width*0.35)`; si no, `'cancel'`. Expuesta en `LOADOUT_TEST`.

- [ ] **Paso 1: Prueba que falla** en un grupo `DESLIZAR`: `swipeDecision(-120,10,360)` → `'delete'`;
  `swipeDecision(-40,5,360)` → `'cancel'`; `swipeDecision(-120,150,360)` → `'scroll'`; `swipeDecision(-80,0,200)` →
  `'delete'` (35 % de 200 es 70); `swipeDecision(120,0,360)` → `'cancel'` (a la derecha no borra).
- [ ] **Paso 2:** `node tests/run.js` → falla.
- [ ] **Paso 3:** gesto con eventos de puntero sobre cada `.set-row` de `#exerciseList` (`touch-action: pan-y`): la
  fila sigue al dedo solo hacia la izquierda, con un fondo rojo detrás; al soltar, `'delete'` hace
  `$('.remove-set', row).click()` (el mismo camino de hoy, con su «Deshacer» cuando la serie tenía datos) y lo demás
  vuelve la fila a su lugar. Un movimiento menor a 8 px es un toque normal. Con `prefers-reduced-motion`, sin
  transición. La × chica se queda.
- [ ] **Paso 4:** `node tests/run.js` → todas pasan.
- [ ] **Paso 5: Commit** `feat: swipe a set left to remove it, with undo (redesign stage 2)`.

### Tarea 4: Entrega (la hace Claude, no el agente)

- [ ] `CACHE` a `loadout-v55` y `?v=55`; `node tests/run.js` en verde.
- [ ] Capturas en celular (skill `capturas`, sirviendo el repo en un puerto libre y con la fecha del borrador de
  prueba en hoy): Entrenar con sesión, la hoja abierta, el menú abierto, un descanso corriendo con el panel abierto,
  tema claro, Entrenar vacío y otra pestaña.
- [ ] Se las manda a Seba con lo que cambió, lo que es de la etapa 3, y la pregunta del resumen «Sesión en curso».
- [ ] Con su ok, `git push`.
