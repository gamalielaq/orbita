# Fase 03 — Infinite Canvas Engine

## Diseño

- `spatial/camera.ts` separa posiciones del mundo, posiciones en píxeles CSS relativas al viewport y cámara. La proyección es `pantalla = mundo × escala + traslación`; el origen del viewport se resta de las coordenadas de cliente. El zoom calcula el punto de mundo bajo el cursor y modifica la traslación para conservar ese punto incluso al limitar la escala. El pan traslada la cámara en píxeles de pantalla y no modifica las coordenadas de los elementos.
- El viewport proyecta contenido Angular dentro de una capa HTML anclada en `(0, 0)`, con `translate(...) scale(...)` y `transform-origin: 0 0`. Los elementos ocupan sus propias cajas absolutas; no se reserva un DOM gigante. El shell provee las muestras y sus rectángulos; el viewport solo conoce `WorldRect` para el encuadre y no modifica el layout del shell.
- `canvas-input.ts` usa Pointer Events, captura de puntero y listeners con `AbortController`. El fondo recibe los gestos; los botones y contenidos quedan excluidos. Solo las superficies pasivas que opten explícitamente con `data-canvas-pan-surface` también admiten Espacio + arrastre. Espacio y flechas únicamente se procesan cuando el viewport es el objetivo del teclado. Un futuro panel interactivo no debe optar a ese marcador y debe habilitar los eventos del puntero en su propio marco con `pointer-events: auto`.
- La cámara lógica se actualiza al recibir entradas. `requestAnimationFrame` publica el último estado mediante un Signal como máximo una vez por frame; el transform, la cuadrícula y el porcentaje se derivan del mismo estado. La rueda lee el origen para calcular el ancla, sin escribir estilos en el listener. Al destruir el viewport se cancela el frame pendiente, se liberan la captura y los listeners.
- Fondo CSS de puntos, alineado con el origen del mundo mediante offsets por módulo. Cuando el zoom aleja demasiado los puntos, se muestra un subconjunto con separación múltiplo de la cuadrícula base. Los controles quedan fijos sobre el viewport. El rango provisional configurable en `ZOOM_LIMITS` es 10–400 %. El encuadre usa el rectángulo que contiene todos los elementos, el tamaño actual del viewport y un margen configurable de 48 px, reducido en áreas muy pequeñas. Si el zoom mínimo impide mostrarlo todo, lo centra sin forzar salir del rango; sin elementos, el control se deshabilita y el cálculo no altera la cámara.

Se utilizaron únicamente APIs nativas y la infraestructura existente. No cambió la configuración de Electron.

## Archivos

Las rutas siguientes corresponden a esta fase. Consulta el [inventario actual](../arquitectura/estructura-del-proyecto.md) para las ubicaciones posteriores a la reorganización de F04.1.

- Nuevos: `src/renderer/app/spatial/{camera.ts,canvas-input.ts,canvas-fixtures.ts}`, `src/renderer/app/workspace-viewport/workspace-viewport.html`, `tests/{spatial.test.cts,canvas-desktop.cts}` y este registro.
- Modificados: `src/renderer/app/shell/{application-shell.ts,application-shell.html}`, `src/renderer/app/workspace-viewport/{workspace-viewport.ts,_workspace-viewport.scss}`, `tests/desktop-smoke.cts`, `package.json` y los índices/roadmap.

## Verificación ejecutada

En Windows 10 x64 con Electron 45.7.0, pasaron `npm.cmd run build`, `npm.cmd run test:spatial` (5 pruebas) y `npm.cmd run test:desktop`. Se comprobó además que la entrada normal de Electron abrió y cerró la ventana **Workspace espacial**.

Las pruebas unitarias cubrieron ida y vuelta, offsets, coordenadas negativas, límites, ancla, pan a varias escalas, encuadre, caso vacío y limpieza ante cancelación, pérdida de captura, pérdida de foco y destrucción. En Electron se probaron con entrada automatizada el arrastre más allá del viewport, botón central, Espacio + arrastre, rueda anclada, rueda no interceptada en contenido, controles, encuadre de las cuatro muestras, coordenadas originales, tamaño compacto, maximización y ausencia de errores de consola.

No se realizó una revisión visual manual con ratón/trackpad físico desde esta sesión. Quedan por verificar hardware de entrada, DPI alternativos y otros sistemas. Tampoco se ha medido el rendimiento con contenido real; la convivencia con xterm.js se comprobará al integrarlo.

## Recorrido manual en Electron

1. Ejecuta `npm.cmd run build` y `npm.cmd start`. Verifica que se ve la tarjeta **Origen** y que las tarjetas fuera de vista aparecen al pulsar **Encuadrar**.
2. Arrastra el fondo en ambos ejes. Repite con el botón central y cruza el límite del viewport hacia la barra lateral antes de soltar; al volver, el lienzo no debe seguir al puntero. A escala 100 %, repite el desplazamiento acumulado a lo largo de diez anchos del viewport en cada eje y vuelve a **Origen**.
3. Enfoca el área con Tab o un clic en el fondo. Mantén Espacio y arrastra sobre una muestra; sin Espacio debe poder seleccionarse su texto. Las flechas desplazan el lienzo al enfocar el viewport. Durante un arrastre, prueba Escape o cambiar de ventana y confirma que el gesto se cancela.
4. Usa rueda o trackpad con el cursor junto al borde de una tarjeta y comprueba que el punto bajo el cursor conserva su posición y que las barras no cambian de tamaño. Comprueba 10 % y 400 %, **100 %** (zoom al centro), **Origen** (reinicio completo) y **Encuadrar** (las cuatro tarjetas).
5. Reduce y maximiza la ventana y repite **Encuadrar**. Verifica que los controles no se mueven con el mundo y que las coordenadas impresas en las tarjetas no cambian.
