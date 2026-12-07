# Rediseño visual de LOADOUT

Fecha: 2026-12-06 · Aprobado por Seba en la sesión de bocetos.

## Por qué

La app funciona y Seba ya está acostumbrado a ella. Toda la información que muestra le sirve. Pero todo se ve chico
y apretado: hay letras de 9 a 11 px y campos justos. Además quiere un aire más fresco y moderno en toda la app.
No se trata de sacar información: se trata de mostrarla mejor y de que cada cosa aparezca **en el momento en que se
usa**.

## Objetivos, no objetivos y lo que no puede pasar

- **Objetivo:** que entre series se lea al instante qué serie toca, cuánto peso y cuánto descanso queda; que el
  pulgar llegue a lo importante; un estilo nuevo, coherente en todas las pestañas.
- **No objetivo:** cambiar la lógica. Quedan tal cual la sincronización con Drive, el borrador, el modo editar, los
  récords, las propuestas por serie (ANT.), la sobrecarga progresiva, las unidades, el idioma y los respaldos. Si una
  etapa parece pedir un cambio de lógica, se para y se le pregunta a Seba.
- **No puede pasar:** que se pierdan datos, que el aviso de respaldo deje de verse cuando importa, que algo deje de
  funcionar en el modo editar o en cardio, o que se rompan las pruebas (`tests/`).

## Referencia visual

- Prototipo usable (aprobado: «me gusta»): [docs/rediseno/prototipo.html](../../rediseno/prototipo.html). Se abre
  sirviendo la carpeta por HTTP. Es **la referencia de cómo se ve y se siente**, no código para copiar: sus datos
  son de ejemplo y su lógica es de juguete.
- Bocetos con selector (Hoy · A · B · C · Mix · Nueva · Probar): artefacto «LOADOUT · bocetos» en claude.ai.

## Enfoques considerados

1. **Cambiar la cara de las pantallas que existen, sin tocar la lógica (elegido).** Se cambian el CSS y el
   markup, y en el JS solo las funciones que arman HTML. Se conserva todo lo probado.
2. **Rehacer la pantalla de entrenar desde cero copiando el prototipo.** Se descartó: obligaría a reconectar el
   borrador, Drive, el modo editar, la i18n y los récords, y lo más probable es que algo se rompa sin que se note.
3. **Solo agrandar letras y espacios, con el estilo de hoy (boceto A).** Se descartó: Seba eligió la cara nueva
   (boceto C) y quiere aire fresco, no solo tamaño.

## Decisiones de diseño (de Seba en los bocetos)

### Estilo
- La base es el boceto C. Fondo grafito (`#0d0e12`) y paneles `#16181e` / `#1f222a`. Acento naranja `#ff6b2c`
  (claro `#ff8f5c`), verde `#3ddc97` para lo hecho, dorado `#ffd166` para los récords y rojo `#ff5e6c` para lo
  peligroso.
- Letra Space Grotesk, con números tabulares. Nada de mayúsculas gritadas. Tamaño mínimo 13 px; números de peso y
  reps de 22 px.
- Formas redondeadas: tarjetas con radio 22, botones en pastilla y anillos de progreso por movimiento.

### Entrenar, durante la sesión
- **Cabecera fija:**
  - Arriba, la fecha, que se toca para cambiar el día y avisa en rojo si es otro día.
  - Debajo, el nombre de la rutina con ▾, que abre la hoja para elegir rutina.
  - A la derecha, el contador «series hechas / total · kg», y debajo una barra de avance.
  - El botón «⋯» con un punto rojo cuando falta respaldar.
- **Menú «⋯»:** Respaldar ahora (si falta), Tema, Idioma y, separado y en rojo, Limpiar sesión.
- **Hoja de rutina (Pecho ▾):** Fuerza | Cardio chico arriba, y la lista de plantillas y recientes (la que hoy da
  `routinePanel`).
- **Tarjeta de movimiento:**
  - El anillo «hechas/total», el nombre y «Anterior: hace X días».
  - Una sola línea con «↑ Toca subir…» y «★ Récord X kg».
  - Columnas Serie · Kg · Reps · Antes.
- **Fila de serie:**
  - Círculo con el número: tocarlo escribe lo propuesto, como hoy el nº de serie. Hecha se ve verde con ✓; con
    récord, dorada con ★.
  - La serie que toca va con borde naranja.
  - Lo propuesto se ve en gris dentro de los campos.
  - «Antes» copia la última vez, como hoy ANT.
- **Al completar un movimiento,** pasa lo mismo que hoy: aparece al pie el botón «siguiente: X» o «Finalizar»
  (`next-exercise`). No avanza solo, porque podés querer una serie extra. El prototipo avanza solo; en eso no es la
  referencia.
- **Lo propuesto sigue en la columna, no dentro de los campos.** El prototipo lo pinta en gris dentro de los campos,
  pero el commit 26d05f6 sacó eso porque las series vacías parecían hechas. La columna sigue siendo la sugerencia
  (`set-prev`, «ANT.»), con el estilo nuevo. Los campos vacíos muestran solo la unidad.
- **Barra de abajo fija,** encima de las pestañas: el descanso como barra que se vacía, con la cuenta, y Finalizar
  al lado.
  - Al tocar la barra salen −15 s, +15 s y Saltar.
  - Reemplaza al cajón lateral del temporizador. Lo que cambia es dónde y cómo se ve; los tiempos, el sonido, la
    vibración y el auto-descanso son los de hoy.
- **Borrar serie:** deslizar a la izquierda. Durante un tiempo convive con la × chica, hasta que Seba confirme que
  el deslizar le funciona en el gimnasio.
- **Fuera de esta pantalla:** la semana y la racha, el aviso de respaldo en franja, y los botones sueltos de
  Fuerza/Cardio, Limpiar y fecha.

### Antes de empezar (la sesión sin movimientos)
- Es el estado vacío de Entrenar, que hoy cubren `sessionEmpty` y `onboarding`. No es una pantalla con lógica
  nueva.
- Arriba, la fecha y «¿Qué entrenás hoy?».
- **La semana:** una fila de 7 puntos con su letra y «N sem racha ⌄». Al tocarla se despliega el calendario de la
  semana con fechas y las columnas de las últimas 8 semanas, con los mismos datos que hoy da `streakBar`.
- **El aviso de respaldo** se ve completo acá.
- Fuerza | Cardio, las listas PLANTILLAS y RECIENTES, y «+ Empezar sin rutina».
- **Cardio** conserva su formulario propio (`cardioPanel`: actividad, minutos, fecha, esfuerzo y nota), con el
  estilo nuevo. El prototipo lo dibuja como series solo por simplificar.

## Etapas

Cada etapa se cierra cuando Seba la ve en su teléfono y la aprueba. Las pruebas verdes no alcanzan para darla por
cerrada.

1. **Cara nueva de Entrenar:** colores, letra, tarjetas con anillo, columnas, círculo, serie actual. Solo
   CSS y el HTML de tarjetas y filas.
2. **Cabecera, menú «⋯», hoja de rutina y barra de abajo** (descanso + Finalizar).
3. **Antes de empezar:** la semana desplegable y el respaldo ahí.
4. **Las otras pestañas** (Log, Métricas, Récords, Rutinas, Ajustes) y el modo editar con el mismo estilo. El
   editor de RUTINAS usa las tarjetas de captura, así que hereda gran parte de la etapa 1.
5. **Tema claro** con la paleta nueva. Hoy existe (`body.dark`, que de hecho es el claro) y hay que rehacerlo.

## Restricciones

- Vanilla HTML, CSS y JS, sin build y sin dependencias nuevas. Las fuentes van por Google Fonts, como hoy.
- Todo texto nuevo pasa por `src/js/i18n.js` (es y en).
- Tamaño táctil mínimo de 44 px. Foco visible. Se respeta `prefers-reduced-motion`.
- En cada entrega se sube `CACHE` en `sw.js` y la versión de los assets en `index.html`.
- Las pruebas de `tests/` siguen en verde.
- Antes de entregar cada etapa se captura en celular con la skill `capturas`.

## Decisiones tomadas tras la revisión (de Claude; Seba puede corregirlas)

- **La barra de descanso está siempre visible,** con Finalizar al lado.
  - Sin descanso en marcha muestra 0:00, y al tocarla arranca el tiempo por defecto.
  - Al tocarla con un descanso en marcha salen −15 s, +15 s, Saltar y los mismos atajos de hoy: 1:00, 1:30, 2:00 y
    3:00 (`data-rest`).
  - El lado del cajón (`side-left` / `side-right`) desaparece, porque la barra va abajo. No es lógica, es la forma
    del cajón.
- **La etapa 1 deja Finalizar y el cajón donde están.** Se mudan en la etapa 2. Así la etapa 1 se puede usar sola.
- **Las clases e ids que usan las pruebas** (`#exerciseTemplate`, `.exercise-name`, `.set-row`…) **se conservan**
  como ganchos, y las clases nuevas se suman. Si una prueba igual tiene que cambiar, cambia en el mismo commit y con
  el porqué.
- **Borrar deslizando:** es un gesto táctil real, con umbral, y ofrece «Deshacer» con el aviso que ya existe
  (`toastAction`), sin pedir confirmación. Va en la etapa 2; la × sigue mientras tanto.
- **Tema:** el grafito nuevo pasa a ser el de por defecto. El nombre `body.dark` se queda (renombrarlo tocaría la
  preferencia guardada). En las etapas 1 a 4 el tema claro tiene que seguir legible, aunque no esté pulido; se pule
  en la etapa 5.
- **La semana (`streakBar`)** sale de la cabecera global y vive solo en «Antes de empezar». Se reutiliza lo que hoy
  arma `weekStrip()`.
- **Fuentes sin conexión:** `sw.js` ya guarda en caché lo que pide la página; se comprueba que Space Grotesk quede
  guardada y, si no, se agrega.
- **Escritorio:** la barra de abajo ocupa el ancho de la columna de contenido, al lado del riel. No lleva un diseño
  aparte.

## Lo que queda para quien construye

- Cómo mapear los selectores de hoy a las clases nuevas, y qué CSS viejo se borra.
- Dónde se monta la barra de abajo respecto a la navegación inferior que ya existe.
