# Órbita — Fase 08: Seguridad, rendimiento y estabilidad

## Estado

Se aplicaron correcciones y se verificó el flujo de cuatro terminales, persistencia y cierre. La validación de 30–60 minutos y la prueba completa de respuesta y aprobaciones de Codex quedan pendientes. No se certifica preparación para distribución ni se inició la Fase 09.

## Método y entorno

- Windows 10 Home, build 19045 x64, Intel Core i5-8265U (4 núcleos, 8 hilos), aproximadamente 16 GiB de RAM, Intel UHD 620 y GeForce MX130 identificadas por Windows; DPI del ensayo 100 %. Chromium reportó composición y rasterización habilitadas, sin medición de porcentaje de GPU.
- Build de producción de Angular 22.3.3 y Electron 45.7.0 (Chromium 156, Node 24.23.0, ABI 150); Node del host 24.18.0, npm 11.16.0, xterm.js 6.0.0 y node-pty 1.1.0. Sin servidor de desarrollo, DevTools ni telemetría. El fixture usa la UI compilada y los módulos de Main en un perfil temporal.
- `test:benchmark` abre 1, 4, 8 y 16 terminales. Cada una produce diez líneas numeradas por segundo mediante Node. El fixture mueve la cámara con pan y zoom alternados, envía entrada a una vista xterm por la ruta de teclado y comprueba el orden, origen y número de líneas en IPC, sin almacenar la salida completa. La carga dura 60 s para cuatro terminales y 5 s para cada exploración restante. Después se ejecutan diez ciclos de apertura y cierre de cuatro terminales.
- CPU y memoria suman los procesos de Electron reportados por `app.getAppMetrics()`, excluyendo shells y sus descendientes. La muestra denominada *tras crear* se toma al conectar las terminales, no tras estabilizarse en reposo. El arranque mide desde el inicio del fixture de Main hasta que el workspace admite interacción; no mide el tiempo de lanzamiento del binario. El p95 mide el intervalo entre `requestAnimationFrame` y el eco desde la entrada hasta recibir respuesta por IPC, no hasta pintar el carácter. Las mediciones son instantáneas o de una sola corrida por variante, no una estimación aislada del efecto de cada cambio.

## Resultados antes y después

| Terminales | Duración | CPU media antes → después | Memoria máxima (MiB) antes → después | p95 frame (ms) antes → después | p95 eco IPC (ms) antes → después |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 | 5 s | 6,5 → 9,2 % | 484 → 499 | 17 → 33 | 26 → 19 |
| 4 | 60 s | 7,2 → 8,8 % | 608 → 629 | 17 → 17 | 22 → 100 |
| 8 | 5 s | 15,2 → 19,4 % | 718 → 750 | 17 → 34 | 17 → 33 |
| 16 | 5 s | 25,5 → 22,6 % | 922 → 866 | 50 → 100 | 39 → 153 |

Arranque: **795 → 858 ms**. Memoria tras crear 1/4/8/16 terminales: **450/532/662/854 → 449/542/670/868 MiB**. Con cuatro terminales se cumplió el objetivo de 33 ms de frame y 200 ms de eco **hasta IPC**. Con 16 hubo tirones y mayor latencia posterior; no se da por demostrada una mejora de rendimiento. Se descartó una corrida sin suficientes frames; el fixture ahora solicita primer plano y rechaza muestras insuficientes.

La prueba adicional completada duró **120 s** con cuatro terminales: 1 200 líneas por terminal, 120 ecos, **17 ms** de frame p95, **25 ms** de eco IPC p95, **6,6 %** de CPU media y **612 MiB** máximos. Las corridas válidas terminaron con **0 sesiones** registradas tras los diez ciclos. La memoria inmediata al final de esos ciclos fue 1 186 MiB en la línea base, 931 MiB en el ensayo posterior y 874 MiB tras el ensayo de 120 s; sin perfilar heap/GC ni observar una meseta a largo plazo, esto no basta para diagnosticar o descartar fugas. Una ejecución intermedia terminó con la ventana de prueba destruida y no se contabilizó como pasada.

## Hallazgos y correcciones

| Hallazgo | Cambio y verificación |
| --- | --- |
| El autosave construía y serializaba el layout incluso en frames cuya escritura se cancelaba por debounce. | `SpatialWorkspace` observa los Signals existentes; `WorkspacePersistence` arma el objeto y la huella cuando vence el debounce. El cierre sigue leyendo el estado final. Se verificó el reinicio real, sin atribuir mejoras de p95 a este cambio. |
| Electron no declaraba una política de permisos de contenido. | Se niegan permisos por defecto; se admite el portapapeles de texto en el frame principal de URLs locales autorizadas. Se bloquean redirecciones y adjuntos webview, y se conserva la denegación de popups y navegación. Prueba negativa de geolocalización y prueba autorizada de portapapeles. |
| El cupo de PTY no incluía creaciones a la espera de resolver el directorio; una entrega podía coincidir con la destrucción del renderer. | Se cuentan creaciones en vuelo en el cupo de 16, se revisa URL y generación al remitir eventos, y si el destinatario ya no es válido se limpia su sesión. |
| El pipeline IPC aceptaba encolar guardados sin un límite de solicitudes en espera. | Main limita a ocho guardados concurrentes; se conserva el trámite final de cierre. Los errores de escritura permiten volver a enviar el mismo layout tras una edición. |
| Pruebas intermitentes enviaban teclas antes del prompt o consultaban la captura antes de que Chromium procesara la entrada. | Los fixtures esperan prompt, foco y captura con plazo limitado. No se retiraron aserciones de interacción. |

## Seguridad y regresiones

- Se revisaron `contextIsolation`, `nodeIntegration: false`, `sandbox`, `webSecurity`, el preload limitado y la CSP. La excepción de estilos inline se conserva para los atributos y elementos generados por xterm.js; no habilita scripts inline, red ni recursos remotos. Los enlaces no se abren externamente por defecto. El servidor Angular no expone el puente de terminal.
- Se probaron payloads inválidos de terminal y workspace, llamadas desde un documento no autorizado y escritura sobre una sesión de otro renderer. Se mantienen UUID, tamaños, ruta local, propiedad y cola acotada. El respaldo, el esquema incompatible y el cierre con cambios pendientes se cubren en `test:persistence` y `test:persistence:desktop`. Los datos efímeros no forman parte del esquema.
- Conservados el control de flujo de 16 Ki unidades UTF-16 por lote, un lote pendiente de ACK, pausa/reanudación en 128/64 Ki, tope duro de 512 Ki y 2 000 líneas de historial. `test:terminal` comprueba 18 000 líneas en una sesión, retención de ACK y una ráfaga adicional de 4 000 líneas exactas y ordenadas por cada una de cuatro sesiones. También comprueba cierre, Ctrl+C y terminación de un hijo Node adjunto. No se garantiza la terminación de descendientes que el usuario desacople de la consola de Windows.
- Pasaron compilación y suites estándar `test:spatial`, `test:persistence`, `test:desktop`, `test:terminal`, `test:persistence:desktop`, `test:terminal:portable` y `test:workspace-terminal`. El flujo de clipboard de Windows se verificó con el interruptor opcional. Codex CLI puede abrirse con la autenticación existente (verificación previa de F06); el intento adicional de respuesta en esta fase no llegó a verificar el texto esperado. Aprobaciones y resize durante una respuesta de Codex quedan pendientes.
- `npm audit --json` reportó **0 avisos**. `npm outdated --depth=0` mostró versiones mayores para TypeScript y tipos de Node, que no se adoptaron por compatibilidad. Electron y node-pty coincidían con las versiones `latest` consultadas. El resultado no sustituye vigilancia de Electron/Chromium ni la prueba del binario nativo empaquetado. No se añadieron dependencias ni un addon WebGL: la carga mínima no mostró una necesidad medida y el diagnóstico de 16 terminales requiere un perfil comparativo antes de cambiar de renderizador.
- Los mensajes de diagnóstico describen fallos del mecanismo; no se añadió un sistema de logs que capture entrada, salida, credenciales o variables del shell. El fixture imprime métricas y conteos.

## Archivos y pendientes

- Main: `src/main/{window,terminal-ipc,workspace-ipc}.cts`; Core: `src/core/terminal/session-manager.cts`.
- Renderer: `src/renderer/app/workspace/{spatial-workspace,workspace-persistence}.ts`.
- Pruebas: `tests/workspace-benchmark.cts` y ajustes en `tests/{canvas-desktop,windows-desktop,terminal-desktop,workspace-terminal-desktop}.cts`; script en `package.json`.
- Antes de distribuir: prueba larga de 30–60 min, latencia hasta pintado, perfil de memoria de ciclos repetidos, prueba de aprobación y respuesta con Codex y prueba en Windows limpio con binarios ConPTY fuera de ASAR. Repetir auditoría de versiones y permisos de Electron en la configuración final de empaquetado.

## Reproducir

Desde `D:\DESK`, compila con `npm.cmd run build` y abre `npm.cmd start`. Para una jornada de validación manual, abre cuatro terminales con tareas controladas en carpetas de prueba; alterna foco, historial, resize, movimiento y zoom. Comprueba que una tarea sigue avanzando fuera de pantalla, que el layout vuelve al reiniciar y que cerrar una ventana no afecta a las otras. Para una prueba automatizada de 30 minutos (deja la ventana de ensayo visible, sin interrumpirla):

```powershell
$env:ORBITA_BENCH_SOAK = '1'
$env:ORBITA_BENCH_SECONDS = '1800'
npm.cmd run test:benchmark
Remove-Item Env:ORBITA_BENCH_SOAK, Env:ORBITA_BENCH_SECONDS
```

El ensayo con Codex puede repetirse manualmente en un directorio desechable: abrir el CLI autenticado, enviar una pregunta de texto sin herramientas mientras hay otras terminales activas y observar respuesta, foco, resize e interrupción. Usar las aprobaciones del propio CLI para cualquier prueba que las requiera.
