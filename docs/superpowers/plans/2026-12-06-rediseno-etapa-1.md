# Rediseño · Etapa 1: cara nueva de Entrenar — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que la pantalla de entrenar (y el editor de RUTINAS, que usa las mismas tarjetas) tenga la cara nueva del
boceto C: paleta grafito y naranja, Space Grotesk, tarjetas redondeadas con anillo de progreso, filas de serie grandes
con círculo y la serie que toca resaltada. No cambia ninguna lógica.

**Architecture:** Se cambian los tokens de `:root` (colores y fuentes) para toda la app. Los estilos de las tarjetas y
las filas de captura pasan a un archivo propio, `src/css/entrenar.css`, que se carga después de `styles.css`. Las reglas
viejas de esos componentes se borran de `styles.css`. En JS solo se agrega pintura derivada de lo que ya existe (anillo,
fila actual, fila con récord), dentro de `refreshReady`.

**Tech Stack:** HTML, CSS y JS vanilla, sin build. Pruebas en `tests/tests.js`, que corren en el navegador
(`node tests/run.js`).

**Spec:** [docs/superpowers/specs/2026-12-06-rediseno-visual-design.md](../specs/2026-12-06-rediseno-visual-design.md)
· Referencia visual: [docs/rediseno/prototipo.html](../../rediseno/prototipo.html), solo la pantalla «Entrenando»
(tarjetas y filas).

## Global Constraints

- **No se toca la lógica:** propuestas (`suggestionFor`, `paintSuggestion`), borrador, Drive, modo editar, récords,
  descanso, unidades, i18n, reordenar con pulsación larga y el botón `next-exercise` quedan iguales.
- Las clases e ids que usan las pruebas y el JS se conservan (`.exercise-card`, `.exercise-name`, `.set-row`,
  `.set-number`, `.set-prev`, `.set-weight`, `.set-reps`, `.remove-set`, `.is-filled`, `.is-collapsed`, `.is-ready`,
  `.is-done`…). Se suman clases nuevas, no se renombran.
- Paleta: fondo `#0d0e12`; paneles `#16181e` y `#1f222a`; línea `#2a2e38`; texto `#f3f4f7`; apagado `#959baa`.
  Acento `#ff6b2c`, acento claro `#ff8f5c`, hecho `#3ddc97`, récord `#ffd166`, peligro `#ff5e6c`.
- Letra: Space Grotesk 400/500/600/700 por Google Fonts, con `font-variant-numeric: tabular-nums`. Mínimo 13 px;
  peso y reps a 22 px. Sin mayúsculas forzadas en tarjetas ni filas.
- Toque mínimo 44 px. Foco visible. Se respeta `prefers-reduced-motion`.
- Etapa 1 **no** mueve Finalizar, el cajón de descanso, la cabecera ni la semana: eso es de las etapas 2 y 3.
- Tema claro (`body.dark`, que es el claro): tiene que seguir legible con la paleta nueva, sin pulir.
- En cada entrega: subir `CACHE` en `sw.js` (hoy `loadout-v52` → `loadout-v53`) y `?v=` de los assets en `index.html`.
- Commits en inglés con el estilo del repo (`feat:` / `fix:`), con modelo y esfuerzo del agente en el cuerpo.

## Review Focus

1. **Editor de RUTINAS** (pestaña Rutinas, `#reList`): usa las mismas tarjetas. Tiene que verse bien y su formato
   «series × reps» no debe romperse. Se revisa en la captura de la Tarea 3.
2. **Modo editar un día pasado** (`#editView`, `.edit-sheet`, `.es-set`): tiene su propio formato de fila. No puede
   quedar desarmado. Se revisa en la captura.
3. **Movimiento con peso corporal** (peso 0 o vacío, reps sí): la fila cuenta como hecha (`is-filled` depende de las
   reps) y nunca puede marcarse como récord. Va como prueba en la Tarea 2.
4. **Unidad lb:** el récord se compara en kg (`maxWeightFor` devuelve kg) contra lo tecleado, que está en la unidad
   activa. Hay que convertir antes de comparar. Va como prueba en la Tarea 2.
5. **Tarjeta plegada:** no muestra fila actual y el anillo sigue visible en la cabecera. Va como prueba en la
   Tarea 2.

---

### Task 1: Tokens y letra nuevos

**Files:**
- Modify: `index.html` (el `<link>` de Google Fonts, `<meta name="theme-color">` y los `?v=`)
- Modify: `src/css/styles.css` (`:root` y el bloque `body.dark{…}` de variables)
- Modify: `manifest.json` (`background_color` / `theme_color`, si están)
- Modify: `sw.js` (`CACHE`)

**Interfaces:**
- Produces: las variables `--bg --panel --panel2 --ink --muted --line --hot --hot2 --red` con la paleta nueva, más
  `--ok:#3ddc97` y `--gold:#ffd166`. `--display` y `--mono` pasan a `'Space Grotesk',sans-serif`. Las usan la Tarea 3
  y las etapas siguientes.

- [ ] **Step 1:** Cambiar el link de fuentes para cargar `Space+Grotesk:wght@400;500;600;700`. Barlow, DM Mono y
  Manrope se quitan, salvo que `grep -n "Barlow\|DM Mono\|Manrope" src/css/*.css src/js/*.js` muestre usos fuera de
  las variables; en ese caso, esos usos pasan a la variable.
- [ ] **Step 2:** `:root` con la paleta de Global Constraints, y `body{font-family:var(--display);font-variant-numeric:tabular-nums}`.
  `theme-color` pasa a `#0d0e12`.
- [ ] **Step 3:** `body.dark` (el claro): fondo `#f3f1ec`, paneles `#ffffff` y `#e9e6df`, texto `#16181e`, apagado
  `#5f6470`, línea `#d6d2c8`, acento `#d9541c` (pasa 4.5:1 sobre blanco con texto grande), hecho `#1f9d63`, récord
  `#a87a00`.
- [ ] **Step 4:** Subir `CACHE` a `loadout-v53` y los `?v=`.
- [ ] **Step 5:** `node tests/run.js`. Esperado: todas en verde, igual que antes del cambio.
- [ ] **Step 6:** Commit: `feat: new palette and Space Grotesk across the app (redesign stage 1)`.

### Task 2: Pintura derivada en la tarjeta (anillo, fila actual, récord)

**Files:**
- Modify: `index.html` (`#exerciseTemplate`: un anillo antes de `.ex-namewrap` dentro de `.exercise-head`)
- Modify: `src/js/app.js` (`refreshReady`, `refreshSetNumbers` y la exposición en `window.LOADOUT_TEST`)
- Test: `tests/tests.js` (grupo nuevo `CARA DE LA TARJETA`)

**Interfaces:**
- Consumes: `maxWeightFor(name) -> kg` y la conversión de unidad que ya usa la app (`toKg` o el equivalente que hoy
  convierte lo tecleado a kg: buscarlo con grep, no inventarlo).
- Produces:
  - En el template: `<span class="ex-ring" aria-hidden="true"><span class="ex-ring-n"></span></span>`, con la
    variable CSS `--v` (0 a 100).
  - `refreshReady(card)` además fija:
    - `ex-ring-n` = «hechas/total», donde hechas son las filas `.is-filled`.
    - `--v` en el anillo.
    - La clase `is-current` en la primera fila no `.is-filled`, y en ninguna más.
    - La clase `is-pr` en las filas `.is-filled` cuyo peso en kg supera `maxWeightFor(nombre)`, solo si ese récord
      es mayor que 0.
  - `refreshSetNumbers` escribe `1`, `2`, `3` (sin el cero delante).
  - `window.LOADOUT_TEST.refreshReady` queda expuesta.

- [ ] **Step 1: Escribir las pruebas que fallan** (grupo `CARA DE LA TARJETA`, con tarjeta suelta como en
  `SERIES DE ABAJO`, sin agregarla a la pantalla):
  - `anillo y fila actual`: 3 series, la 1 con `60`×`10` (con `.is-filled` como lo pone la app). Tras
    `w.refreshReady(card)`:
    - `card.querySelector('.ex-ring-n').textContent === '1/3'`.
    - `rows[1].classList.contains('is-current')`, y ni `rows[0]` ni `rows[2]` la tienen.
    - `card.querySelector('.ex-ring').style.getPropertyValue('--v') === '33'`.
  - `récord solo si supera, nunca con peso corporal`: con `maxWeightFor` sobre la tarjeta «Press banca» y un historial
    en memoria con 60 kg (reasignar sesiones como hacen las pruebas de RÉCORDS y restaurar después):
    - Fila `62.5`×`8` → `is-pr`.
    - Fila `60`×`12` → no.
    - Fila vacía de peso con `12` reps → no.
  - `récord en lb`: con `loadout-unit = lb` y récord de 60 kg, fila `135`×`5` → `is-pr` (61,2 kg). Fila `130`×`5` → no
    (59 kg). Al terminar se restaura la unidad.
  - `números sin cero`: tras `w.refreshSetNumbers(card)` (exponerla también), los textos son `['1','2','3']`.
- [ ] **Step 2:** `node tests/run.js`. Esperado: fallan las 4 nuevas y el resto sigue en verde.
- [ ] **Step 3:** Agregar el anillo al template y la pintura en `refreshReady` / `refreshSetNumbers`, con los
  contratos de Interfaces. Ojo: el CSS de hoy le agrega `○`/`✓` a `.set-number` con `::after`; eso se quita en la
  Tarea 3, no acá.
- [ ] **Step 4:** Confirmar que `refreshReady` también corre al restaurar el borrador y al cargar una rutina (cada
  tarjeta pintada pasa por él). Si no, llamarlo donde se pinta la tarjeta, sin cambiar nada más.
- [ ] **Step 5:** `node tests/run.js`. Esperado: todas en verde.
- [ ] **Step 6:** Commit: `feat: card shows a progress ring, the current set and sets that beat the record`.

### Task 3: Estilos de tarjeta y fila (`src/css/entrenar.css`)

**Files:**
- Create: `src/css/entrenar.css` (con `<link>` después de `styles.css` en `index.html`, con `?v=`)
- Modify: `src/css/styles.css` (borrar las reglas viejas de los mismos componentes)
- Modify: `sw.js` (si lista los assets a mano, sumar `entrenar.css`)

**Interfaces:**
- Consumes: las variables de la Tarea 1 y las clases `ex-ring`, `ex-ring-n`, `is-current` e `is-pr` de la Tarea 2.

Cómo se ve cada cosa (los valores salen del prototipo, «Entrenando»):
- **`.exercise-card`:** fondo `--panel`, radio 22 px, padding 16, sin borde izquierdo de color y con 10 px entre
  tarjetas.
- **`.exercise-head`:**
  - `.ex-ring` de 46 px: `conic-gradient(var(--hot) calc(var(--v)*1%), var(--line) 0)` con un círculo interior de
    36 px y el texto de 13 px en 700.
  - En verde (`--ok`) cuando la tarjeta es `.is-ready`.
  - El nombre `.exercise-name` va en 19 px, peso 600, sin mayúsculas forzadas.
  - `.exercise-summary` y `.lt-when` van en 14 px y apagados.
- **`.last-time`:** una línea en 14 px sin borde inferior. `.lt-up` va en acento claro, peso 600; `.lt-pr` en
  `--gold`.
- **`.set-labels`:** 12 px, apagado, sin mayúsculas; las mismas columnas que la fila.
- **`.set-row`:**
  - Grid `44px 64px 1fr 1fr 34px` (círculo, sugerencia, kg, reps, ×).
  - Padding 6 px, radio 16 px y margen lateral −6 px, para que el fondo de estado respire.
- **`.set-number`:** círculo de 44 px con fondo `--bg`, número en 700 y sin `::after`.
  - Con `.is-filled`, fondo `--ok`, texto oscuro y «✓» vía `::before`, ocultando el número. Así no se toca el
    `textContent` que escribe el JS.
  - Con `.is-pr`, fondo `--gold` y «★».
- **`.set-row.is-filled`:** fondo `#132820`.
- **`.exercise-card:not(.is-collapsed) .set-row.is-current`:** fondo `#24170e`, borde interior de 2 px en
  `--hot`, y el círculo en `--hot` con texto oscuro.
- **`.set-prev`:** alto 44 px, radio 12 px y 14 px.
  - `.is-action` lleva borde punteado `--line` y texto `--ink`.
  - `.is-up` va en acento claro.
- **`.set-weight`, `.set-reps`:** alto 50 px, radio 14 px, fondo `--bg`, sin borde, centrados, 22 px, peso 600.
  - El placeholder (la unidad) va en `#5c6272` y 14 px.
  - El foco es un borde interior de 2 px en `--hot2`.
  - Se quita el estilo punteado de vacío.
- **`.remove-set`:** 34 px, apagado.
- **`.card-foot`:** `.add-set` en 15 px, peso 600 y `--hot`; `.remove-exercise` en 14 px y apagado (rojo al hover).
- **`.next-exercise`:** pastilla de 52 px de alto, fondo `--hot` y texto oscuro.
- **`.add-exercise`:** radio 22 px, borde punteado de 2 px `--line` y 16 px.
- **Tema claro:** solo lo que haga falta para que se lea. Los fondos de estado pasan a `#e3f5ec` (hecha) y
  `#fde9dc` (actual).

- [ ] **Step 1:** Listar con grep las reglas de `styles.css` de los selectores de arriba, incluidas las de `@media`
  (`max-width:410px` toca `.set-labels,.set-row` y `.exercise-card`) y las de `body.dark`. Ese es el alcance del
  borrado.
- [ ] **Step 2:** Crear `entrenar.css`, enlazarlo y borrar esas reglas de `styles.css`. **No** borrar `.re-set` /
  `.es-set` ni lo del editor y el modo editar si no son las mismas reglas; si comparten selector, dejarlo funcionando.
- [ ] **Step 3:** `node tests/run.js`. Esperado: todas en verde.
- [ ] **Step 4:** Capturar con la skill `capturas` (`--movil`, servidor PHP en un puerto libre, salida en el
  scratchpad) con borrador y sesiones de ejemplo en `--storage`, como en la sesión de bocetos: Pecho con 3
  movimientos, uno plegado y completo, uno abierto con 1 de 3 hechas y uno sin empezar. Capturar también:
  - La pestaña Rutinas con una plantilla abierta.
  - El modo editar de un día pasado.
  - El tema claro (`loadout-theme` o la clave que use `settings.js`).

  Esperado: se ve como «Entrenando» del prototipo, salvo cabecera y barra de abajo. Sin desborde horizontal y sin
  errores de JS.
- [ ] **Step 5:** Commit: `feat: redesigned exercise cards and set rows (redesign stage 1)`.

### Task 4: Entrega a Seba

- [ ] **Step 1:** Mandarle a Seba las capturas con `SendUserFile` (Entrenar, Rutinas, editar y claro), con la lista de
  lo que cambió y de lo que todavía es de la etapa 2.
- [ ] **Step 2:** Con su ok, `git push` para que lo vea en su teléfono (GitHub Pages). La etapa se cierra cuando él la
  aprueba usando la app.
