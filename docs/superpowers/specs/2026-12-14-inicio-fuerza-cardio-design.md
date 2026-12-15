# Inicio: elegir fuerza o cardio (boceto B)

Fecha: 2026-12-14 · Seba eligió el boceto **B · Interruptor** del artefacto «LOADOUT · bocetos fuerza o cardio».

## Por qué

En el inicio no se entiende cómo anotar cardio: hoy es el último chip de «O elige otra», que en el teléfono queda
fuera de la pantalla, y al tocarlo la pantalla entera cambia a un formulario. Su historial (respaldo del 14-dic): 59
sesiones de fuerza y 17 de cardio, casi todas patineta de 60–90 min en días aparte, anotadas después de patinar.
Quiere elegir fácil entre fuerza y cardio, con una pantalla mejor acomodada, «muy cool y divertida».

## Objetivos, no objetivos, lo que no puede pasar

- **Objetivo:** un interruptor «Fuerza | Cardio» siempre a la vista arriba del inicio; en Cardio, un inicio propio
  (verde) para anotar una salida en pocos toques y ver lo hecho.
- **No objetivo:** cambiar los datos. La entrada de cardio sigue siendo `{id, date, activity, minutes, rpe, note,
  updatedAt}`; Drive, la fusión, las lápidas, editar y borrar desde Calendario no cambian.
- **No puede pasar:** perder una entrada de cardio, que editar una salida guardada deje de funcionar, que el cardio
  durante una sesión de fuerza a medias (⋯ → «Registrar cardio» con «Volver a fuerza») se rompa, que se caigan las
  pruebas.

## Enfoques considerados

1. **A · Dos botones grandes** bajo la semana. Lo más simple, pero el póster baja y la elección se va al hacer scroll.
2. **B · Interruptor fijo que tiñe la pantalla (elegido).** La elección queda fija en la cabecera y el cardio pasa a
   tener su propio inicio, no un formulario suelto.
3. **C · Tarjetas que se deslizan.** El cardio queda escondido a un deslizamiento; descartado por eso.

## Diseño

### Cabecera fija (inicio, sin movimientos cargados)
Logo · «Hoy» · ⋯ / semana con racha (como hoy) / **interruptor «Fuerza | Cardio»** con ícono de mancuerna y de
patineta y una pastilla que se desliza (naranja en Fuerza, verde en Cardio). Se toca o se desliza. Se ve también sin
historial (primer uso).

### Modo Fuerza
Igual que hoy: póster de fuerza, aviso de respaldo, «Te toca», «O elige otra», «Ver todas las rutinas», mapa de días.
**Cambio nombrado:** el chip de cardio sale de «O elige otra» (el interruptor lo reemplaza). «+ Libre» se queda.

### Modo Cardio (todo en verde)
1. **Póster de cardio:** horas totales grandes y una curva verde de minutos acumulados desde la primera salida.
   Texto: «18 h sobre la tabla desde julio · 17 salidas» si la actividad con más minutos es patineta/skate; si no,
   «18 h de cardio desde julio · N salidas».
2. Aviso de respaldo (el mismo).
3. **Anotador** (el formulario de cardio de hoy, rediseñado; mismos datos):
   - Actividad: chips con las 3 más usadas (la primera elegida de entrada) y «+ Otra», que muestra el campo de texto
     con su autocompletado de hoy.
   - Minutos: número grande con − / + de a 10 y atajos 30 min · 1 h · 1,5 h · 2 h; arranca en los minutos de la última
     salida de esa actividad (o 60).
   - Esfuerzo (opcional): 5 barras que crecen (muy suave … al límite).
   - «Fecha: hoy» y «+ Nota», plegados en una línea.
   - Botón verde «Guardar 60 min de patineta» (el texto sigue lo elegido). Al guardar: aviso «🔥 60 min de patineta ·
     racha a salvo» y confeti (sin confeti con movimiento reducido).
   - Editando una salida: título «Editando», botón «Guardar cambios» y «Cancelar», como hoy.
4. **Por mes:** barras con las salidas de los últimos 6 meses.
5. **Últimas salidas:** las 5 más recientes; cada una se abre para ver esfuerzo y nota, con Editar y Borrar (las de hoy).
6. Mapa de días (el mismo de fuerza, al final).

### Durante una sesión de fuerza a medias
Sin cambios: el interruptor no aparece; ⋯ → «Registrar cardio» abre el anotador con «Volver a fuerza».

## Decisiones mías (marcadas para que Seba las revise)

- El inicio **abre siempre en Fuerza** (lo que más hace); el modo Cardio dura mientras no recargues la app.
- Esfuerzo: las 5 barras guardan 2, 4, 6, 8 y 10 de la escala 1–10 de hoy; una salida vieja con un valor impar marca
  la barra de su tramo y no cambia si no la tocas.
- Los minutos arrancan en los de la última salida de esa actividad (si patinas siempre 1 h, es un toque).
- El verde es el del cardio de hoy (`--ok`); el logo y la barra de abajo siguen naranjas.
- Funciones puras nuevas con prueba: curva de minutos acumulados y salidas por mes.

## Lo que queda para quien construye

Cómo repartir el DOM: el formulario `#cardioPanel` vive después de `#homePanel`; el póster de cardio puede ir dentro
de `#homePanel` y las listas y el mapa en un bloque nuevo después de `#cardioPanel`, para que el orden visual salga
sin mover nodos. Las clases del cuerpo que deciden qué se ve (`on-capture`, `has-moves`) se pueden completar con una
de «inicio» que valga en los dos modos.
