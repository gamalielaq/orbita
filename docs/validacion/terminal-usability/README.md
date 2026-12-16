# Evidencia visual de los ajustes de terminal

Informe: [estado, pruebas y limitaciones](../../especificaciones/ajustes-terminales-finales.md).

**El anclaje inferior continuo no está implementado.** La flecha y los breadcrumbs siguen al cursor nativo; el prototipo que falló durante resize con una línea parcial se retiró. No se presenta una captura favorable del primer arranque como prueba de todos los estados.

## Capturas

| Escenario | Evidencia |
| --- | --- |
| Primera terminal original de Stitch, estática | [Referencia](referencia-stitch.png) |
| Terminal real antes de esta intervención | [Antes](antes-terminal.png) |
| Marco real de 800 × 420 conservado | [Después](despues-terminal.png) |
| Selector anterior dentro del marco | [Antes](antes-selector.png) |
| Terminal pequeña: popover fuera del marco y encima de la vecina | [Después](despues-selector-pequeno.png) |
| El mismo overlay, ancho constante y ancla actualizada al mover cámara/zoom | [Zoom](despues-selector-zoom.png) |
| Ruta Unicode confirmada en PowerShell, dos sesiones independientes | [Cambio de directorio](despues-cwd.png) |

Antes y después provienen de fixtures reales, no de un montaje. Cambian los datos y el tamaño del escenario de selector: **no constituyen un diff píxel por píxel bajo condiciones idénticas**. Las capturas anteriores son las obtenidas antes de editar; las posteriores muestran los escenarios nuevos de usabilidad. Las salidas mostradas son únicamente datos controlados de prueba.

## Verificación automatizada

`results-100.json`, `results-125.json` y `results-150.json` acompañan a las ejecuciones finales correctas. La suite comprueba cursores y resize reales desde el exterior, escalas de cámara, top layer mediante hit-testing, ausencia de resize de PTY al abrir el panel, foco, teclado, cambio de carpeta y limpieza al cerrar la terminal propietaria. El campo `sessions` refleja la sesión vecina que permanece después de cerrar la primera, no una sesión huérfana.

```powershell
npm.cmd run build
npm.cmd run test:terminal-usability
$env:ORBITA_TEST_DPI = '1.25'
npm.cmd run test:terminal-usability
Remove-Item Env:ORBITA_TEST_DPI
```

Se necesita una revisión humana de agentes CLI reales y DPI físico/multimonitor. No se ha iniciado empaquetado.
