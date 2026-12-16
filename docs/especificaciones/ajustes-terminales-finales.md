# Ajustes finales de terminales — estado y validación

## Estado real

No se inició empaquetado. Se conservaron los cambios locales existentes al comenzar, incluidos el prompt real `❯`, la tipografía, el selector Stitch y la preferencia de tamaño 800 × 420.

| Solicitud | Estado |
| --- | --- |
| Prompt y breadcrumbs siempre abajo, también tras resize | **Pendiente de una integración segura con PSReadLine.** El prototipo continuo se retiró; no se presenta como implementado. |
| Altura nueva reducida, sin modificar ventanas restauradas | Verificada la preferencia recibida de 800 × 420: un 12,5 % menos que los 480 documentados anteriormente. No se reduce una segunda vez. Ancho, mínimo de 145 y restauración no se modifican. |
| Resize exterior de 6–8 px, cuatro bordes y esquinas | Consolidado en el marco compartido con margen de **7 px CSS** independiente de cámara, sin engrosar bordes. |
| Selector que sobresale de terminales pequeñas | Implementado mediante **Popover API nativa**, en la top layer de Chromium. |

## 1. Límite técnico del prompt inferior

La primera terminal de `docs/template/default_workspace/code.html` separa salida y entrada con `flex-col justify-between`. Es HTML estático: aplicar esa distribución a las filas internas de xterm rompería la correspondencia entre cursor, selección, mouse reporting y pantalla PTY. No se creó una segunda entrada ni una representación falsa de la salida.

Se probó un prototipo exclusivamente en la integración PowerShell: reservar filas reales, añadir líneas vacías hasta el fondo y refrescar desde `PowerShell.OnIdle` solo con PSReadLine vacío. También se distinguieron llamadas de prompt nuevo y redibujados de ReadLine. La prueba real de resize con una línea parcial mostró redibujados desordenados y no pasó la aserción de conservación visual. **Se retiraron esas modificaciones y se restituyó exactamente la integración de shell recibida**, no se dejó un feature flag que las active.

Permanece la flecha ocre real, el separador sutil y los breadcrumbs asociados al cursor. El intento inicial de posicionamiento inferior que ya existía se conserva, pero no garantiza anclaje permanente al cambiar la altura. La captura de un primer arranque con el prompt abajo no demuestra que todos los estados estén resueltos.

**Alternativa segura propuesta antes de continuar ese punto:** mantener la terminal nativa con breadcrumbs junto al prompt real y abordar por separado un adaptador de PSReadLine que distinga edición, reflow, prompt nuevo y salida de aplicaciones interactivas, con pruebas de resize, historial y buffer alternativo antes de activarlo. El renderer no debe mover filas ni forzar saltos de cursor durante un CLI. Cualquier diseño que mantenga una entrada inferior independiente necesitaría aprobación explícita; no se implementó.

Durante una contracción extrema después de muchas operaciones se observó además que `InvokePrompt` puede no volver a emitir el cwd inmediatamente, aunque el cambio haya sido confirmado por el shell. La prueba final establece un prompt nuevo mediante un comando ordinario en la terminal pequeña antes de probar la navegación. **No hay una pulsación de Enter automática en producción**, ni se afirma haber resuelto ese límite de redibujado de PSReadLine.

## 2. Resize exterior compartido

La versión recibida ya contenía una banda externa de 7 px calculada en el workspace. Se conserva y se coloca su hit-test en `SpatialWindowFrame`, mediante la función pura `outsideResizeEdge` de `window-geometry.ts`. El workspace únicamente elige el marco superior y delega en `startOutsideResize`; se reutilizan captura de puntero, cámara bloqueada, mínimos y cancelación originales.

Las medidas se calculan en coordenadas de pantalla CSS después de transformar el marco. Por tanto, el margen exterior sigue siendo 7 px con zoom 10–400 %, no 7 unidades del mundo. Solo se examina el fondo: no se captura el contenido de otra ventana, un campo, el selector o una selección de texto. Espacio para pan y botón central conservan su prioridad. Fuera de la banda se mantiene el desplazamiento del lienzo.

No cambia el borde visual de un píxel ni se amplían las zonas internas existentes. La prueba pura cubre las ocho direcciones a escalas 0,1 / 0,5 / 1 / 1,25 / 4, incluyendo rechazo de puntos interiores y de puntos a más de 7 px. La prueba Electron inicia los ocho gestos desde cinco píxeles exteriores y verifica cursores y geometría, además de resize exterior con zoom 83 % y 120 %.

## 3. Selector flotante

`DirectoryPicker` conserva su plantilla, tokens, callbacks tipados, búsquedas y confirmación con PowerShell. Su panel usa `popover="manual"` y `showPopover()`; es un elemento de la **top layer**, no una capa con un z-index mayor dentro de `.canvas-world`.

Esto permite escapar de `overflow` de la superficie, del marco y de los contextos creados por las transformaciones. No se reubican nodos por fuera de Angular ni se introduce CDK u otra dependencia. La top layer conserva la propiedad DOM, herencia de tema y handlers del componente.

- Ancla: el botón exacto que abrió el panel, medido con `getBoundingClientRect()`.
- Panel: coordenadas fijas de viewport, ancho máximo de 420 px CSS, altura máxima de 360 px y margen visible de 8 px.
- Preferencia superior si hay al menos 180 px o más sitio arriba; fallback inferior y clamp horizontal/vertical al viewport.
- Reposicionamiento mientras está abierto mediante animation frame; cubre cámara, scroll del breadcrumb y resize sin redimensionar la PTY. El panel permanece legible a zoom reducido en vez de escalar con el mundo.
- Scroll interno cuando falta altura. El contenedor de la terminal mantiene su propio clipping.
- Escape o clic exterior cierran. Se oculta el popover nativo **antes** de devolver foco a xterm para que la restauración automática del navegador no lo vuelva a quitar.
- Solo un selector activo entre terminales. Se limpia al cerrar/destruir su componente; también se cierra si el ancla sale del área visible o queda dentro de un contenedor inerte.
- Un clic sobre una ventana adyacente no se convierte en resize de la ventana propietaria del selector.

No hay cambios en IPC, persistencia, privilegios, proceso PTY o dependencias en esta intervención.

## 4. Pruebas ejecutadas

Entorno: Windows x64, Electron 45.7.0 / Chromium 156, Node host 24.18.0 y npm 11.16.0. Capturas a 1440 × 900 CSS y escalas forzadas 100 %, 125 % y 150 %. No equivale a prueba física multimonitor ni certifica otros SO.

| Comando | Resultado observado |
| --- | --- |
| `npm run build` | Angular, Main y preload estrictos correctos. |
| `npm run test:terminal-usability` | Correcta. Ocho bordes, ancho/altura preferidos, dos terminales adyacentes, salida y entrada nativas conservadas, buffer alternativo controlado con resize, selector fuera del marco, top layer, zoom/pan, Escape, foco, ruta Unicode y cierre de la ventana propietaria sin cerrar su vecina. **No afirma anclaje inferior permanente.** |
| `ORBITA_TEST_DPI=1.25 npm run test:terminal-usability` | Correcta. |
| `ORBITA_TEST_DPI=1.5 npm run test:terminal-usability` | Correcta. |
| `npm run test:directories` | Correcta en la ejecución final; incluye cambio manual/visual, entrada pendiente y rechazo durante un proceso activo. |
| `npm run test:workspace-terminal` | Correcta con cuatro PTY, teclado, foco, salida fuera de vista, zoom, resize y recarga. |
| `npm run test:terminal` | Correcta con PTY reales, ANSI, carga y ciclo de vida. |
| `npm run test:spatial` | 9/9 correctas; se agrega cobertura de margen externo. |
| `npm run test:persistence` | 2/2 correctas. |
| `npm run test:persistence:desktop` | Tres procesos correctos: guardado, restauración y reparación. |
| `npm run test:desktop` | Corrida final correcta. Una corrida anterior falló en `resize a escala`; no se da por demostrada ausencia de intermitencias del fixture. |

La aplicación interactiva de pantalla completa de la nueva prueba es un proceso Node controlado. No se enviaron preguntas a Codex, OpenCode o Claude Code en esta intervención. La compatibilidad completa de esos agentes y sus aprobaciones sigue necesitando recorrido manual. No se generó un paquete portable ni un instalador.

### Capturas

Generación: `npm run test:terminal-usability`. Archivos bajo `dist/terminal-adjustments/after/`, `after-1.25/` y `after-1.5/`. Las capturas previas se guardaron bajo `dist/terminal-adjustments/before/` antes de modificar código.

Evidencia seleccionada en [validación de terminales](../validacion/terminal-usability/README.md). Incluye estado anterior, marco nuevo, terminal pequeña con menú extendido sobre la vecina, zoom y cwd confirmado. Las capturas anteriores y posteriores usan datos y tamaños de escenario distintos; sirven para revisión visual y **no se presentan como un diff de píxeles equivalente**.

## Nota sobre staging

Durante esta intervención aparecieron cambios en el índice de Git que incluían una versión intermedia del prototipo. No se modificó el índice ni se hicieron commits. Las pruebas finales corresponden al **árbol de trabajo**, donde el Core de PowerShell volvió al blob recibido `a57b9b2cdae7731efdb7c1fc1cd0631321ff3314`. Revisar `git diff --cached` y `git diff` antes de confirmar cambios; el staged no debe interpretarse como la versión validada.

## 5. Pendientes y bloqueo de empaquetado

- Aprobar la alternativa nativa segura o una fase específica para el anclaje inferior continuo. No dar por completada la solicitud 1.
- Resolver y validar el redibujado tras contracciones extremas sin requerir un nuevo prompt natural.
- Recorrido humano con agentes CLI, selección de texto, trackpad, ventanas muy próximas y cambios de monitor/DPI.
- Mantener la validación prolongada e intermitencias ya documentadas de F08/F08.1.
- No iniciar empaquetado hasta nueva aprobación explícita.
