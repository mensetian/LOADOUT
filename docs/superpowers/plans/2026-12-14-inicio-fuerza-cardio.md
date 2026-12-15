# Inicio fuerza / cardio — plan de implementación

> **Para agentes:** usar superpowers:executing-plans; pasos con casillas (`- [ ]`).

**Goal:** un interruptor «Fuerza | Cardio» fijo en la cabecera del inicio y un inicio de cardio propio (póster, anotador,
por mes, últimas salidas, mapa), sin cambiar los datos.

**Architecture:** app estática sin build (`index.html`, `src/js/*.js` como scripts globales, `src/css/*.css`). Funciones
puras nuevas en `src/js/cardio.js`; visibilidad por clases del `body`; textos en `src/js/i18n.js` (es y en).

**Tech Stack:** HTML/CSS/JS sin dependencias; pruebas en `tests/tests.js` (corren con `node tests/run.js`).

**Spec:** [docs/superpowers/specs/2026-12-14-inicio-fuerza-cardio-design.md](../specs/2026-12-14-inicio-fuerza-cardio-design.md)
· boceto elegido: B del artefacto «LOADOUT · bocetos fuerza o cardio» (https://claude.ai/artifact/HXmB3knyHyUzU6vw6dTr7k).

## Global Constraints

- Textos en español con **tú**, sin voseo; cada clave nueva también en `en`.
- La entrada de cardio no cambia: `{id, date, activity, minutes, rpe, note, updatedAt}`; `saveCardioEntry`,
  `mergeCardio`, `deleteCardio`, `editCardio` siguen siendo el único camino de guardado/borrado.
- Verde = `var(--ok)`; naranja = `var(--hot)`. Logo y barra de abajo no cambian.
- Toda animación se apaga con `prefers-reduced-motion`. Objetivos táctiles ≥ 44 px.
- Cada cambio visible sube la caché: `CACHE` en `sw.js` y los `?v=` de `index.html` al mismo número (hoy v86 → v87).
  La prueba «PUBLICACIÓN» lo exige.
- Commits con `agent: opus low` en el cuerpo y la línea `Co-Authored-By` del repo.

## Review Focus

1. Editar una salida vieja con esfuerzo impar (7): marca la barra 4 y, sin tocarla, se guarda 7.
2. Editar una salida cuya actividad no está entre las 3 primeras: se ve «Otra» abierto con el nombre escrito.
3. Primer uso sin cardio: sin póster de cardio (una línea que invita a anotar), chips de `cardio.defaults`, 60 min.
4. Sesión de fuerza a medias + ⋯ «Registrar cardio»: no hay interruptor; anotador con «Volver a fuerza» como hoy.
5. Tocar un día de la semana en modo Cardio cambia la fecha del cardio (`#cardioDate`), no la de fuerza.

---

### Task 1: funciones puras de cardio

**Files:** Modify `src/js/cardio.js` · Test `tests/tests.js` (grupo nuevo «CARDIO EN EL INICIO», junto a las de
`strengthCurve`).

**Produces:**
- `cardioCurve(list) -> {points:[{date:'YYYY-MM-DD', min:number}], minutes:number, count:number, since:string|null}`:
  minutos acumulados por fecha ascendente (una fecha con varias salidas suma en un punto); ignora entradas sin fecha o
  sin minutos > 0.
- `cardioMonths(list, n = 6, now = new Date()) -> [{month:'YYYY-MM', count:number}]`: los últimos `n` meses hasta el
  de `now` inclusive, en orden, con 0 donde no hubo salidas.
- `topActivities(list, n = 3) -> string[]`: actividades por cantidad de salidas (sin distinguir mayúsculas; se muestra
  la grafía de la más reciente), empate → la más reciente primero.
- `lastMinutesFor(list, activity) -> number`: minutos de la última salida de esa actividad (sin mayúsculas); 60 si no hay.
- `rpeBand(v) -> 0..5` = `Math.ceil(v/2)` (0 si no hay) y `RPE_BAND_VALUES = [2,4,6,8,10]`.

- [ ] Escribir las pruebas: `cardioCurve` con [{date:'2026-07-27',minutes:90},{date:'2026-07-28',minutes:80},
  {date:'2026-07-28',minutes:30},{date:'',minutes:20}] → points `90,200`, minutes 200, count 3, since `2026-07-27`;
  `cardioCurve([])` → points vacío, since null. `cardioMonths` con salidas 12-dic, 19-nov, 23-oct y 17-oct y `now`
  14-dic-2026 → `2026-07:0,2026-08:0,2026-09:0,2026-10:2,2026-11:1,2026-12:1`. `topActivities` con 3 «Patineta»,
  1 «Skateboarding» (la más reciente) y 1 «Yoga» → `Patineta,Skateboarding,Yoga`. `lastMinutesFor(list,'patineta')`
  → minutos de la más reciente; `lastMinutesFor([], 'x')` → 60. `rpeBand(7)` → 4, `rpeBand(0)` → 0.
- [ ] `node tests/run.js` → fallan las nuevas.
- [ ] Implementar en `cardio.js`.
- [ ] `node tests/run.js` → «Todo en orden».
- [ ] Commit.

### Task 2: interruptor y clases del inicio

**Files:** `index.html` (cabecera `#sessionHead`), `src/js/app.js` (`syncChrome`, `paintRoutineHead`, `renderHome`),
`src/js/cardio.js` (`setCaptureMode`), `src/css/entrenar.css`, `src/js/i18n.js`.

**Produces:** clases del `body`: `on-home` (= en Entrenar, sin editar y sin movimientos, en cualquier modo) e
`is-cardio` (= `captureMode==='cardio'`). Botones `#modeSwitch` con `data-mode="strength|cardio"`.

- [ ] Markup: después de `#homeWrow`, `<div class="mode-switch" id="modeSwitch" role="group">` con pastilla y dos
  botones (ícono mancuerna/patineta en SVG + «Fuerza»/«Cardio», `aria-pressed`). Claves i18n `home.modeStrength`,
  `home.modeCardio`, `home.modeAria`.
- [ ] `syncChrome` pone `on-home` e `is-cardio`; los selectores del inicio que hoy usan
  `body.on-entrenar.on-capture:not(.has-moves)` para logo, «Hoy», semana y cabecera pasan a `body.on-home` (en los dos
  modos). Lo propio de fuerza (`#homeWeek`, `#homeNext`, onboarding, `#homeFree`) solo en `on-home:not(.is-cardio)`.
- [ ] Interruptor visible en `on-home` (también sin historial); tocar o deslizar ≥ 30 px llama `setCaptureMode`. La
  pastilla se desliza (transición con rebote) y es verde en Cardio.
- [ ] `paintRoutineHead`: «Volver a fuerza» solo con cardio **y** movimientos cargados; en el inicio el título de
  sesión no se ve (manda la cabecera del inicio).
- [ ] `renderHome`: sacar el chip de cardio de «O elige otra» (`home.cardioSub` queda sin uso: borrarla en es y en).
- [ ] Prueba en `tests.js`: con la app sin movimientos, `setCaptureMode('cardio')` deja `body` con `on-home` e
  `is-cardio`; `setCaptureMode('strength')` quita `is-cardio`.
- [ ] Pruebas verdes, commit.

### Task 3: inicio de cardio

**Files:** `index.html`, `src/js/cardio.js`, `src/js/app.js` (`renderHomePoster`, `updateDashboard`,
`pickWeekDay` ya cubre `#cardioDate`), `src/css/entrenar.css`, `src/js/i18n.js`.

- [ ] **Orden sin mover nodos:** dentro de `#homePanel`, al principio, `<div id="homeCardioPoster">` (solo en
  `on-home.is-cardio`). Después de `#cardioPanel`, `<section id="homeTail">` con `<div id="cardioLists">` y **mover
  `#homeHeat` adentro** (el mapa queda al final en los dos modos). El aviso `#homeBackup` se ve en los dos modos.
- [ ] **Póster de cardio** (con `cardioCurve`): número grande verde «18 h» (horas redondeadas; con menos de 1 h, en
  minutos), curva verde de minutos acumulados dibujada como la de fuerza (misma técnica de `drawPoster`, ancho real con
  ResizeObserver), texto `home.cardioSince` «sobre la tabla desde {m} · {n} salidas» si `topActivities()[0]` coincide
  con `/patin|skate/i`, si no `home.cardioSinceAny` «de cardio desde {m} · {n} salidas». Sin cardio: una línea
  `home.cardioEmpty` («Anota tu primera salida: se suma a tu racha.»).
- [ ] **Anotador** (rediseño de `#cardioPanel`, mismos ids de datos `#cardioActivity`, `#cardioMinutes`, `#cardioDate`,
  `#cardioNote`, `#cardioSave`, `#cardioCancel`):
  chips `topActivities(cardio,3)` (o los 3 primeros de `cardio.defaults` sin historial) + «+ Otra» que muestra el campo
  de texto con su autocompletado; elegir chip escribe `#cardioActivity` y pone minutos con `lastMinutesFor`. Minutos:
  número grande + botones −/+ de a 10 (mínimo 5) y atajos 30/60/90/120 («30 min», «1 h», «1,5 h», «2 h»; en en «1.5 h»).
  Esfuerzo: 5 barras crecientes (`cardio.rpe.easy…max`) que guardan `RPE_BAND_VALUES`; tocar la marcada la desmarca; al
  editar, la barra es `rpeBand(rpe)` y si no se toca se guarda el valor original. «Fecha: hoy · + Nota» plegado en una
  fila (`<details>` o botón) que muestra `#cardioDate` y `#cardioNote`. Botón verde con el texto vivo
  `cardio.saveWhat` «Guardar {n} min de {actividad}». Editando: `cardio.editing` y `cardio.update` como hoy, más
  Cancelar.
- [ ] **Al guardar:** el aviso de siempre pasa a `cardio.savedFun` «🔥 {n} min de {actividad} · racha a salvo» y
  confeti de ~24 papelitos desde el botón (Web Animations, se quitan al terminar; nada con movimiento reducido).
- [ ] **Listas** en `#cardioLists`: `home.cardioMonths` «Por mes» con barras HTML de `cardioMonths(cardio,6)` (número
  arriba, mes abreviado abajo) y `home.cardioLast` «Últimas salidas» con las 5 más recientes usando `cardioCardHtml` +
  `wireCardioHistory`. Sin cardio, las listas no se ven.
- [ ] `updateDashboard` repinta póster y listas de cardio.
- [ ] Prueba en `tests.js`: guardar una salida desde el anotador (rellenando los campos y llamando
  `saveCardioEntry`) deja la entrada con `activity`, `minutes` y `rpe` correctos y repinta `#cardioLists`.
- [ ] Pruebas verdes, caché a v87, commit.

### Task 4: verificación visual y README

- [ ] Servir la carpeta (`php -S 127.0.0.1:<puerto libre>`) y mirar en el navegador con tamaño de celular, en tema
  oscuro y claro (`localStorage['loadout-theme']='dark'` es el **claro**), con historial de prueba (sesiones en
  `gymlog-sessions-v1`, cardio en la clave `CARDIO_KEY` de `cardio.js`): cambio de modo tocando y deslizando, anotar,
  editar una salida con esfuerzo 7, borrar, primer uso sin datos, sesión de fuerza a medias + ⋯ «Registrar cardio»,
  tocar un día de la semana en Cardio. Capturas al scratchpad, nunca al repo.
- [ ] README: una línea en la sección del inicio que cuente el interruptor y el inicio de cardio.
- [ ] Commit final; apagar el servidor.
