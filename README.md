# LOADOUT

Registro de entrenamiento de fuerza, simple y sin cuentas. Una web estática
(HTML + CSS + JavaScript, sin frameworks) que guarda todo en el navegador y
funciona offline como app instalable.

**En vivo:** https://mensetian.github.io/LOADOUT/

## Por qué existe

Progresar en fuerza depende de una pregunta que siempre olvidas entre semana:
*"¿cuánto levanté la última vez?"*. LOADOUT la responde sola. Cada vez que
registras un ejercicio, te muestra tu referencia anterior para que apliques
sobrecarga progresiva sin adivinar ni cargar una libreta.

Decisiones de diseño que marcan el carácter del proyecto:

- **Sin cuentas ni servidor.** Tus datos son tuyos y viven en tu dispositivo.
- **Pensado para el móvil**, que es donde se usa: en el gimnasio, entre series.
- **Cero build.** Se edita, se hace `git push` y está publicado. Sin `npm`.

## Cómo se usa

1. En el inicio tocas **Empezar** en una de tus rutinas, o **+ Crear rutina**: le pones nombre
   (*Pecho*, *Espalda y bíceps*, *Pierna*…), eliges los movimientos y queda guardada.
2. Añades movimientos y anotas peso × reps por serie. Cada serie nueva **hereda**
   los valores de la anterior, así solo cambias lo que cambia.
3. Bajo cada ejercicio ves tu **última referencia**. Si cargas una rutina previa,
   los pesos aparecen como marca a superar.
4. Al finalizar, la sesión entra al historial y ves un **resumen** con tus récords y mejoras.

## Funcionamiento por sección

### 01 · ENTRENAR
- **Inicio en lista:** arriba, la semana en curso (lunes a domingo, cada día lleno si entrenaste fuerza,
  cardio o los dos) con la racha en semanas. Debajo, «¿Qué entrenas hoy?» y tus rutinas, cada una con
  **Empezar**: primero la que te toca (de las que tienen 3+ sesiones y hechas hace 1 a 42 días, la que más
  tiempo llevas sin hacer; las guardadas van antes que las sueltas), después las recién creadas y el resto.
  Se ven 4 y «Ver N rutinas más» despliega las demás. Tocar un día pasado cambia la pregunta («¿Qué
  entrenaste el martes?») y los botones a **Anotar**. Bajo la semana, un interruptor
  «Fuerza | Cardio» (se toca o se desliza) cambia a un inicio de cardio en verde: horas totales con su
  curva, un anotador de pocos toques (actividad, minutos, esfuerzo en 5 barras), salidas por mes y las 5
  últimas.
- **Crear una rutina** — un solo camino desde el inicio, la hoja de rutina o RUTINAS: el nombre (si ya existe,
  la abre) y después los movimientos con series y reps, que parten de tu última vez. **Guardar y empezar** o
  **Solo guardar**; si cierras a medias, lo armado sigue ahí.
- **Tu fuerza** (arriba de PROGRESO) — el % que ganaste desde tu primera sesión: promedio de los movimientos
  con carga y 3+ sesiones, mejor e1RM vs el primero. El **mapa de días** de las últimas 22 semanas, con el
  próximo hito de racha, está en CALENDARIO.
- **Selector de rutina** propio: muestra dos bloques —
  **PLANTILLAS** (tus planes fijos) y **RECIENTES** (rutinas deducidas de lo que ya
  entrenaste, con hace cuánto la hiciste, cuántos movimientos tenía y cuántas veces la
  repetiste). Con una sesión empezada también deja cambiarle el nombre.
- **Plantillas de rutina** — un plan fijo (día A/B/C) que existe aunque no lo hayas
  entrenado nunca: qué movimientos, cuántas series y cuántas reps (el peso sale de tu
  última vez). Se arman en la pestaña **RUTINAS** con las mismas tarjetas de ENTRENAR:
  plegables, con autocompletado, y se reordenan manteniendo presionada una plegada.
- **Lo de hoy como rutina** — si al finalizar la sesión cambiaste la rutina (otro orden,
  otros movimientos o más/menos series; las reps no cuentan), el resumen trae
  **Guardar rutina**: con el nombre puesto reemplaza su plan; cambiándolo, guarda una
  nueva. Si se te pasó, la tarjeta de la rutina en RUTINAS ofrece **Usar la última sesión**.
- **Cargar rutina anterior** — precarga los ejercicios de tu última sesión con ese
  nombre, con los pesos/reps previos como referencia.
- **Limpiar** — vacía los movimientos de la sesión en curso.
- **Duración de la sesión** — sin botón de iniciar: cuenta desde la primera serie que
  marcas hasta la última. «Sesión en curso» muestra el reloj corriendo; al finalizar, el
  resumen dice cuánto duró, y la
  vista del día del Calendario lo guarda con la hora de inicio y fin. Un hueco de más de
  una hora entre dos series no cuenta, un día pasado no se mide y menos de 5 min no se
  guarda. Las sesiones anteriores a esta función no tienen tiempo.
- **Sugerencia por serie** — la columna ANT. propone lo que hiciste en esa serie la
  última vez (o, si ese día hubo menos series, el objetivo de la fila). Tocarla —o el
  nº de serie— escribe justo esos valores; lo tecleado a mano nunca se pisa.
  Si cambiás el peso en una serie, las de abajo que iban con ese peso proponen el
  nuevo con las reps que hiciste (hoy 62.5×10 en la 1 → la 2 y la 3 proponen 62.5×10).
- **Series de la última vez** — al nombrar un movimiento que ya hiciste, la tarjeta
  toma tantas series como hiciste esa vez. Cada serie nueva parte de la de arriba.
- **Anterior** — arriba de las series, una línea dice de cuándo son los números de la
  columna ANT. (*ANTERIOR · hace 3 días · 23 sept*) y el récord al costado (★).
- **Sobrecarga progresiva (↑)** — avisa *Recomendado subir* solo cuando la carga está
  consolidada: las dos últimas sesiones con la misma carga de trabajo, sin perder
  repeticiones y con series parejas (máx. 1 rep de caída), y la última hace ≤ 3 semanas.
  No propone a cuánto: una etiqueta *↑ TOCA SUBIR LA CARGA* y un ↑ en las series de
  trabajo de ANT., que siguen mostrando lo de la última vez; el peso nuevo lo elegís vos. Nunca avisa dos subidas seguidas.
- **Finalizar sesión** — el botón está al final de la sesión, debajo de «Sesión en curso» (no va
  fijo en pantalla: se tocaba por error). Guarda y abre el **resumen**: tu mayor logro (récord o, si no hubo,
  dónde más mejoraste), tiempo, series, kilos y cada movimiento contra la vez anterior. No se
  cierra solo. Ese día el inicio cambia el póster por una tarjeta verde con «Ver resumen».
- **Retomar sesión** — desde el resumen, el inicio o el día del Calendario, para sesiones de
  hoy (o terminadas hace menos de 12 h). Vuelve la pantalla de entrenar con lo hecho, lo que
  faltaba y el reloj; al finalizar otra vez actualiza la misma. Mientras tanto la guardada no
  se toca, y cargar otra rutina encima crea una sesión nueva.
- **Rutina nueva** — «Ver todas las rutinas» → «Crear rutina nueva»: un paso con solo el
  nombre. Con la sesión empezada, tocar el nombre permite cambiarlo o elegir otra rutina.
- **Siguiente** — al completar todas las series de un movimiento aparece un botón al
  pie que abre el próximo pendiente (o finaliza, si ya no falta nada).
- **Deshacer** — quitar un movimiento, o una serie con datos, muestra DESHACER por 5 s.

### Temporizador de descanso
- Franja fija sobre el menú de abajo: delgada en reposo; corriendo es una pastilla que se
  recarga en naranja, con el número grande, y al completarse queda verde unos segundos
  («¡Dale!»), como el anillo de un movimiento terminado. Quieta, un toque inicia un descanso manual; corriendo, abre los ajustes
  (±15 s, saltar u otra duración de 1:00 a 3:00).
- **Arranca solo** al completar una serie: al tocar el nº o ANT., o al salir del campo
  de reps (o con "Listo" en el teclado). No arranca al corregir una serie ya hecha ni
  en un día pasado. Se apaga en AJUSTES → *Descanso automático*.
- Completar una serie vibra cortito; al terminar el descanso suena un beep y vibra.

### Registrar en otro día
- Tocá un día de la semana (arriba) o el chip **FECHA** para anotar en ese día. Mientras
  la fecha no sea hoy, una franja roja lo avisa y el botón de finalizar muestra la fecha.
  Los días futuros no se pueden elegir.

### 02 · LOG
- Historial **agrupado por sesión**: rutina, fecha y movimientos, con botón **Editar**
  para corregir sesiones viejas, **incluida su fecha**.
- Filtro por texto (rutina o ejercicio) y por período.
- Herramientas de respaldo: **Exportar / Importar** JSON, **Deshacer** y **Google Drive**
  (ver más abajo).

### 03 · MÉTRICAS
- Por ejercicio: última carga, mejor marca y cambio total.
- Gráfico de carga máxima en las últimas 8 sesiones.

## Datos y respaldos

Todo vive en el `localStorage` del navegador. Hay varias capas de protección, de la
más automática a la más segura:

| Capa | Te protege de | No te protege de |
|---|---|---|
| **Almacenamiento persistente** (automático) | Que el navegador borre datos al liberar espacio | Borrado manual · perder el dispositivo |
| **Deshacer** (copias automáticas locales) | Equivocarte al borrar, importar o restaurar | "Borrar datos de navegación" · perder el dispositivo |
| **Exportar JSON** | Todo lo anterior | Que olvides hacerlo |
| **Google Drive** | Todo, incluido perder el teléfono | Propagar un borrado entre dispositivos |

- **Deshacer** revierte la última acción destructiva (borrar sesión, importar,
  restaurar). Guarda las últimas 5; se desactiva cuando no hay nada que revertir.
- La pestaña LOG avisa hace cuánto fue tu último respaldo y lo marca en rojo a los 7 días.
- **Instala la PWA:** Safari borra el almacenamiento de sitios que no abres en ~7 días;
  las apps de la pantalla de inicio quedan fuera de esa regla.

### Unidades: kg o lb

Las cargas se guardan **siempre en kilos**, pase lo que pase. La preferencia de
**Ajustes → Unidad de carga** solo cambia lo que se muestra y lo que tecleas, así que
cambiar de unidad no reescribe ni falsea un historial ya registrado, y puedes ir y volver
sin perder precisión.

Estructura de una sesión guardada:

```json
{ "id": "…", "date": "2026-07-20", "name": "Pecho",
  "exercises": [ { "name": "Press banca", "sets": [ { "weight": 80, "reps": 8 } ] } ] }
```

> La clave interna sigue siendo `gymlog-sessions-v1` a propósito: renombrarla borraría
> los datos que ya tengas guardados.

### Sincronización con Google Drive (opcional)

Respaldo automático en tu propia cuenta, sin servidor de por medio. Está **desactivado**
hasta que pegues un *Client ID* de Google en `src/js/config.js`. Guía completa, con sus
límites: **[docs/DRIVE.md](docs/DRIVE.md)**.

Al sincronizar, los dos historiales se **fusionan por id de sesión**: nunca se pierde una
sesión, aunque entrenes en el móvil y en el PC. Se sincroniza solo al terminar cada
entrenamiento, o a mano con **Sincronizar**.

Un **chip en el header** muestra el estado (punto verde = sincronizado, rojo = requiere
atención, parpadeo = en curso) y, al tocarlo, fuerza una sincronización. Tras autorizar una
vez, la app **se reconecta sola al abrir**, sin volver a pedir permiso.

## Estructura del proyecto

```
LOADOUT/
├── index.html          ← única página: shell, plantillas y diálogos
├── manifest.json       ← identidad PWA (nombre, icono, colores)
├── sw.js               ← service worker: caché offline
├── .gitignore
├── docs/
│   ├── ROADMAP.md      ← estado y próximos pasos
│   ├── PLAN.md         ← plan de publicación (Play Store, donaciones, difusión)
│   └── DRIVE.md        ← activar la sincronización con Drive
├── tests/              ← tests sin framework: abre tests/index.html
└── src/
    ├── css/styles.css  ← estilos, tema claro/oscuro, responsive
    ├── js/
    │   ├── config.js   ← Client ID de Google (vacío = Drive desactivado)
    │   ├── app.js      ← sesiones, historial, métricas, timer, rutina
    │   ├── backup.js   ← durabilidad local: persistencia, copias, avisos
    │   └── drive.js    ← sincronización opcional con Drive
    └── img/icon.svg    ← icono de la app
```

**Por qué tres archivos viven en la raíz y no en `src/`:**

| Archivo | Motivo |
|---|---|
| `index.html` | GitHub Pages sirve el sitio desde la raíz del repo. |
| `sw.js` | El *scope* de un service worker no puede subir por encima de su carpeta; desde `src/js/` solo cachearía `src/js/**` y se perdería el modo offline. |
| `manifest.json` | `start_url` y `scope` se resuelven relativos al manifest; en la raíz apuntan a la app sin rutas `../` frágiles. |

## Desarrollo

No hay dependencias ni compilación. Para probar en local hace falta servir por HTTP
(el service worker no arranca desde `file://`):

```bash
python -m http.server 8000    # o: npx serve .
```

Y abrir http://localhost:8000.

### Tests

Sin framework ni dependencias: abre **http://localhost:8000/tests/** y verás el resultado
en la propia página. Cargan la app real en un iframe y prueban lo que, si se rompe,
destruye datos o confianza: la fusión con Drive, la detección de récords, la conversión de
unidades y el ciclo exportar → importar.

Si prefieres el resultado en la terminal, hay un runner **opcional** que abre esa misma
página en un navegador headless:

```bash
npm install playwright-core   # una vez; queda fuera de git
node tests/run.js
```

No descarga ningún navegador: reutiliza el Chrome o Edge que ya tengas, con un perfil
nuevo y vacío. Es solo comodidad — el proyecto sigue sin dependencias obligatorias.

> Los tests comparten origen con la app, así que **nunca** deben llamar a `save()` ni a
> `saveTemplates()`: escribirían sobre tu historial real. Solo tocan funciones puras y
> restauran en memoria lo que reasignan.

### Publicar

```bash
git add -A
git commit -m "mensaje"
git push origin master
```

GitHub Pages actualiza el sitio en ~1 minuto. Al cambiar archivos de `src/`, sube el
número de `CACHE` en [sw.js](sw.js) para que los dispositivos descarten la versión
cacheada; en el móvil, cierra y reabre la app para recibirla.

## Roadmap

Estado y próximos pasos: **[docs/ROADMAP.md](docs/ROADMAP.md)**.
