# Rediseño · Etapa 4: las otras pestañas y el modo editar

**Objetivo:** Log, Métricas, Récords, Rutinas, Ajustes, el editor de rutinas y el modo editar con la cara nueva de
Entrenar (etapas 1 a 3). Solo se cambia cómo se ve: la lógica no se toca.

**Diseño:** [docs/superpowers/specs/2026-12-06-rediseno-visual-design.md](../specs/2026-12-06-rediseno-visual-design.md)
(«Estilo» y la etapa 4). Referencia: `docs/rediseno/prototipo.html` y lo ya hecho en `src/css/entrenar.css`.

## Reglas para todas las tareas

- CSS y, solo si hace falta, el HTML de `index.html` o las funciones que arman HTML. No cambia ninguna función de
  lógica, ningún id ni las clases que usan `tests/`.
- Los tokens: `--bg --panel --panel2 --ink --muted --line --hot --hot2 --red --ok --gold --on-hot`. No hay colores
  sueltos: los tintes van con `color-mix`.
- Nada en mayúsculas forzadas (`text-transform:uppercase`, `letter-spacing` de etiqueta), en las pestañas.
- La letra mínima es de 13 px, y los números grandes van con números tabulares.
- Las tarjetas tienen radio 22, fondo `--panel` y sin borde duro. Las listas de filas son una sola tarjeta con
  separadores finos (`--line`).
- Botones:
  - Son pastillas: `.primary-button`, `.secondary-button`, `.ghostbtn` y `.danger-btn`, como ya existen.
  - El `:hover` va solo dentro de `@media(hover:hover)`.
  - Tamaño táctil de 44 px como mínimo.
- Los selectores de opciones (`.seg`, `.metric-switch`) se ven como el Fuerza | Cardio de `#homeSeg`.
- El tema claro (`body.dark`) tiene que seguir legible. Se pule en la etapa 5.
- Se respeta `prefers-reduced-motion`.
- Pruebas: `timeout 300 node tests/run.js` en verde.

## Decisiones de Claude (Seba puede corregirlas)

1. **La barra de arriba vieja** (logo, punto de conexión, tema, idioma) y la semana (`#streakBar`) dejan de verse en
   el teléfono en todas las pestañas, como ya pasa en Entrenar.
   - El tema, el idioma y Drive ya están en Ajustes y en el «⋯».
   - En escritorio (≥1024) quedan como están.
2. **El aviso de respaldo (`#backupAlert`)** sigue saliendo en las otras pestañas, para que no deje de verse cuando
   importa. Pasa a ser una tarjeta redondeada, con el texto de 13 px y «Respaldar» en pastilla, igual que
   `#homeBackup`. En Entrenar sigue oculto, porque ahí está `#homeBackup`.
3. **Los títulos de cada pestaña** van como «¿Qué entrenás hoy?»: el título grande sin mayúsculas, con el mismo
   tamaño que `.home-title`.
   - La línea chica en inglés de arriba («PERFORMANCE DATABASE», «HALL OF FAME»…) se oculta.
   - En el modo editar se oculta la línea «EDITANDO UN ENTRENAMIENTO GUARDADO», porque el título ya dice
     «Editando · 1 dic».
4. **Rutinas:**
   - La tarjeta con plan conserva su marca naranja a la izquierda, como una línea dentro de la tarjeta redondeada.
   - Los botones van en una fila de pastillas debajo del nombre, y «Usar la última sesión» no se parte en tres líneas.
   - «Borrar» pasa a ser una pastilla roja de contorno (`.danger-btn`), no un relleno rojo.
5. **El editor de rutinas y el modo editar** (`.re-*`, `.es-*`) tienen la cara de una tarjeta de Entrenar:
   - El nombre grande sin caja.
   - El número de serie en círculo (`.re-n`).
   - kg y reps en campos de 48 px como `.set-weight` y `.set-reps`.
   - Sin anillo ni serie actual, porque no se entrena ahí.
   - La × se queda, porque ahí no se desliza.
   - «Cancelar» va como pastilla suave y «Eliminar entrenamiento» como `.danger-btn`.
6. **Métricas:** la tarjeta naranja de fuerza sigue naranja, porque es el dato principal. Las demás pasan a ser
   tarjetas lisas sin la raya naranja de arriba.

## Tarea 1 · El marco: barra de arriba, aviso de respaldo y títulos

- `src/css/entrenar.css:110`: ocultar `.topbar` y `#streakBar` en todas las vistas por debajo de 1024 px.
- `src/css/styles.css` (`.backup-alert`): aplicar la decisión 2.
- `.section-heading`, `.eyebrow` y `h2` de las vistas: aplicar la decisión 3.
- Capturas en el teléfono de las 5 pestañas y del modo editar: no hay barra vieja ni texto en mayúsculas.
- Commit `style: redesign stage 4 — app frame, backup card and tab titles`.

## Tarea 2 · Log, Récords y Métricas

- Log:
  - `.history-month`: el mes en minúscula normal y el «+/–» cambia por una flecha.
  - `.history-session`: tarjeta de radio 22, la rutina en 17 px sin mayúsculas, y el volumen y la fecha en 13 px.
  - `.history-move`: los movimientos en 15 px.
  - `.filter-row`: campo y selector de 48 px, redondeados.
- Récords (`.pr-*`):
  - Una tarjeta por grupo, con las filas separadas por líneas finas.
  - El nombre en 15 px sin mayúsculas, y el 1RM y la fecha en 13 px.
  - La nota de arriba en 13 px.
- Métricas:
  - `.summary-card`, `.progress-stat` y `.global-stats`: aplicar la decisión 6.
  - La etiqueta en 13 px y el número en 22 px o más.
  - `.metric-switch` como `#homeSeg`.
  - `.recent-table` como tarjeta con filas.
  - El selector de movimiento redondeado.
- Capturas de las tres pestañas, en tema oscuro y en tema claro.
- Commit `style: redesign stage 4 — log, records and metrics`.

## Tarea 3 · Rutinas, editor de rutina y modo editar

- `.routine-card`, `.rc-*`: aplicar la decisión 4.
- Ajustar `.routines-empty`.
- `.routine-editor`, `.re-*`, `.es-*` y `#editView`: aplicar la decisión 5.
- Mirar `esRow` y `esSet` en `src/js/app.js`. Si no alcanza con el CSS, solo se tocan las clases que arman el HTML.
- Comprobar abriendo las pantallas:
  - Editar una rutina guarda igual.
  - Editar un entrenamiento del Log guarda igual, y Cancelar no cambia nada.
- Commit `style: redesign stage 4 — routines, routine editor and edit mode`.

## Tarea 4 · Ajustes, tema claro y entrega

- Ajustes:
  - `.config-group`, `.config-legend` y `.config-rows`: tarjetas con filas.
  - `.config-row`: el título en 15 px y la ayuda en 13 px.
  - `.seg` como `#homeSeg`.
  - `.backup-card`, `.backup-status` y `.drive-status` en 13 px.
  - Sin mayúsculas forzadas.
- Recorrer las 7 pantallas en tema claro y corregir lo ilegible, sin pulirlo.
- `sw.js`: `CACHE` a `loadout-v62`. `index.html`: `?v=62` en todas las apariciones.
- Pruebas en verde.
- Capturas finales para Seba: las 5 pestañas, el editor de rutina, el modo editar y una en tema claro.
- Commit `chore: bump cache to v62 (redesign stage 4)`.
- Con el ok de Seba, `git push`.

## Lo que más puede fallar

- Un `[hidden]` vencido por un `display` de clase. Ya pasó con `.backup-alert`.
- Que el tema claro quede con texto blanco sobre blanco.
- Que en una pantalla de 360 px las filas de Récords o de la tabla reciente se desborden.
- Que una regla nueva de `.re-*` cambie el Entrenar. Las dos pantallas comparten `.add-set`.
- Que el `:hover` quede pegado en el táctil.
