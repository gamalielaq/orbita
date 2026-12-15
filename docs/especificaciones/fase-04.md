# Fase 04 — Spatial Window Manager

## Arquitectura y decisiones

- `SpatialWorkspace` mantiene una instancia de `SpatialWindowManager` por espacio. Los Signals exponen ventanas y ventana activa. Cada registro contiene un UUID, tipo, título, rectángulo en coordenadas de mundo y orden. El orden es consecutivo de 1 a N: seleccionar cambia el índice visual sin reordenar el array de montaje. Angular sigue los marcos por UUID, lo que preserva la instancia y el foco DOM del contenido durante manipulación, cambio de orden, pan y zoom.
- `SpatialWindowFrame` proyecta contenido, emite cambios geométricos y posee la cabecera, el cierre y ocho zonas de resize. `SpatialWorkspace` resuelve el tipo mediante `NgComponentOutlet`. El contenido neutro tiene un campo editable, un contador, texto seleccionable y un área con scroll. Los cambios reales en el área de contenido se reflejan en su caja DOM y pueden observarse mediante `ResizeObserver`; el zoom transforma el ancestro y no cambia el tamaño de layout.
- El viewport ofrece su rectángulo visible en coordenadas de mundo para la creación. La posición se elige en cascada entre huecos disponibles y el tamaño preferido se reduce si hace falta, respetando el mínimo. Valores de este workspace: 340 × 250 iniciales y 200 × 145 mínimos, en unidades del mundo. El encuadre recibe los rectángulos actuales del gestor.
- Drag y resize reclaman Pointer Capture únicamente desde el título o los bordes. Al comenzar toman una conversión del viewport con cámara fija; el viewport retiene su cámara y deshabilita sus controles hasta la liberación. El marco combina los movimientos mediante `requestAnimationFrame`, sin leer layout en cada evento. Escape, pérdida de foco o de captura terminan el gesto conservando la última geometría; al destruirse el marco se cancela el trabajo pendiente y se liberan listeners, captura y bloqueo.
- Activar el marco no enfoca sus controles internos. Crear enfoca el marco nuevo; cerrar deja activa la siguiente ventana de mayor orden y solo transfiere el foco DOM si estaba dentro del marco cerrado. El fondo mantiene sus gestos. El contenido y la barra de controles conservan su propiedad de los eventos.

## Archivos

Las rutas siguientes corresponden a esta fase. Consulta el [inventario actual](../arquitectura/estructura-del-proyecto.md) para las ubicaciones posteriores a la reorganización de F04.1.

- Nuevos en `src/renderer/app/windows/`: `window-manager.ts`, `window-geometry.ts`, `spatial-window-frame.ts`, `spatial-workspace.ts`, `demo-window-content.ts` y `_spatial-window.scss`.
- Integración: `src/renderer/app/shell/`, `src/renderer/app/workspace-viewport/`, `src/renderer/app/spatial/canvas-input.ts` y `src/renderer/styles.scss`. Se retiró `canvas-fixtures.ts` al reemplazar las muestras estáticas por ventanas administradas.
- Pruebas: `tests/windows-desktop.cts`, `tests/desktop-smoke.cts`, `tests/canvas-desktop.cts` y `tests/spatial.test.cts`. Actualizados los índices y el roadmap.

## Verificación

En Windows 10 x64 con Electron 45.7.0 pasaron `npm.cmd run build`, `npm.cmd run test:spatial` (8 pruebas) y `npm.cmd run test:desktop`. Las pruebas cubren creación, unicidad, posiciones negativas, las ocho direcciones y mínimos de resize, aristas opuestas, apilamiento, cierre, y cambios de cámara. En Electron se comprobó además el arrastre y resize por encima y por debajo del 100 %, la selección de texto, escritura, contador, scroll interno, visibilidad y estado tras salir del viewport, encuadre y cierre durante una captura. La compilación estricta y los controles de aislamiento de la prueba de escritorio siguen activos.

### Recorrido manual en Electron

1. Ejecutar `npm.cmd run build` y `npm.cmd start`. Pulsar **+ Ventana** cuatro veces y comprobar posiciones, orden y foco. Crear una quinta para validar que no hay un límite de cuatro.
2. Escribir en una ventana, pulsar su contador, seleccionar texto y hacer scroll dentro. Confirmar que no se mueve el marco ni la cámara. Seleccionar otra ventana parcialmente oculta y verificar que queda delante.
3. Cambiar el zoom sobre el fondo. Mover por el título a una posición negativa y probar los cuatro lados y las cuatro esquinas. Al encoger, verificar que el borde opuesto se queda fijo y que el contenido sigue accesible. Durante un gesto, probar Escape y salir de la ventana de Electron antes de soltar.
4. Desplazar el lienzo hasta perder de vista las ventanas. Pulsar **Encuadrar** y comprobar que se conservan la nota y el contador. Cerrar ventanas y verificar foco, orden y que **Encuadrar** se deshabilita al cerrar la última.

La revisión visual con ratón o trackpad físico queda pendiente. No se probaron DPI alternativos ni otros sistemas. A zoom extremo una ventana mínima puede no caber en un viewport pequeño y sus zonas de resize se reducen visualmente; se puede deshacer el zoom o desplazar la cámara.
