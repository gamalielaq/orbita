# Órbita — Fase 06: Terminales en el workspace

## Integración y ciclo de vida

- **+ Terminal** crea un marco usando la geometría existente. **Directorio…** abre el diálogo nativo en Main; aceptar fija el cwd de las ventanas siguientes, cancelar conserva la selección y, por defecto, se usa el directorio personal. Core vuelve a validar la ruta al crear. La selección existe solo en memoria.
- `SpatialWorkspace` compone `TerminalView` por tipo de ventana y conserva el directorio elegido para cada ID de marco. La vista recibe ese ID y mantiene el ID independiente de sesión, el cwd resuelto y su estado. Angular sigue los marcos por ID; mover, enfocar, cambiar el orden, hacer pan o salir del viewport no desmonta la vista ni crea otra PTY.
- La vista toma el foco al quedar disponible únicamente si su marco sigue activo y conserva el foco de creación. Interactuar con xterm activa el marco sin quitarle el foco del teclado. Arrastrar desde la cabecera o una esquina conserva el foco si ya estaba dentro del marco. Espacio, rueda y atajos dentro de xterm no actúan sobre la cámara; `Ctrl+C` conserva la distinción entre copia e interrupción de la Fase 05.
- FitAddon mide el tamaño CSS lógico del host y xterm.js mide las celdas con `offsetWidth` y `offsetHeight`; ninguno toma el rectángulo transformado por el zoom. `ResizeObserver` y fuentes listas programan mediciones; solo se redimensiona la PTY al cambiar filas o columnas válidas. Chromium puede suspender el repintado fuera de vista, pero la salida sigue llegando al búfer de xterm y se muestra al volver.
- Al destruir la vista se cancelan suscripciones y se cierra la PTY, incluso si el cierre ocurrió antes de recibir el ID. Una salida natural retira la sesión del motor pero mantiene el marco y su historial con el código de salida. Un error de creación permanece visible en el marco. La recarga y el cierre limpian las sesiones del renderer propietario.
- Main habilita únicamente el frame principal de un `WebContents` autorizado para la URL exacta de workspace o laboratorio y conserva las comprobaciones de propiedad por sesión. `chooseDirectory` es el único canal nuevo y no expone acceso general a archivos. En ambos documentos se permiten estilos inline generados por xterm.js: además de sus elementos `<style>`, la TUI de Codex hizo visible el uso de atributos `style` para colores dinámicos. Se conservan las restricciones de scripts, la CSP estricta del modo demo y el aislamiento de Electron.

## Archivos y dependencias

| Ubicación | Cambio |
| --- | --- |
| `src/renderer/app/workspace/spatial-workspace.ts` | Acción de creación, directorio, composición y coordinación del foco. |
| `src/renderer/app/workspace/windows/spatial-window-frame.ts` | Mantiene el foco de descendientes al iniciar gestos del marco; no depende de la terminal. |
| `src/renderer/app/features/terminal/{terminal-view.ts,_terminal.scss}` | Vínculo ventana/sesión, estados, foco y dimensiones lógicas. |
| `src/main/{index,window,terminal-ipc}.cts`, `src/preload/index.cts`, `src/shared/terminal-api.ts` | Modos autorizados, diálogo nativo y contrato. |
| `tests/workspace-terminal-desktop.cts`, `tests/{desktop-smoke,terminal-desktop}.cts`, `package.json` | Prueba del workspace real y conservación de suites anteriores con los modos apropiados. |

No se añadieron dependencias. El [inventario](../arquitectura/estructura-del-proyecto.md) muestra el árbol actualizado.

## Verificación en Windows x64

Con Electron 45.7.0 pasaron `npm.cmd run build`, `test:spatial` (8 pruebas), `test:desktop`, `test:terminal`, `test:terminal:portable` y `test:workspace-terminal`. La última se ejecutó a DPR 1 y a DPR 1,25 (factor de escala forzado de Chromium).

- Cuatro ventanas con IDs y sesiones distintos, aislamiento de salida, directorio personal y directorio elegido, cancelación del selector y error visible cuando la ruta dejó de existir. La prueba sustituye la respuesta del diálogo nativo para ser repetible.
- Entrada de teclado, foco de creación, rueda de historial sin mover la cámara, estabilidad de IDs y dimensiones PTY bajo pan/zoom, ajuste real por encima y debajo del 100 %, salida acumulada fuera del viewport durante un proceso prolongado, **Encuadrar** y cierre independiente. También se verificaron salida natural, cierre durante el arranque y limpieza al recargar. Las suites previas incluyen la liberación de un hijo Node adjunto a ConPTY y el control de flujo.
- `ORBITA_TEST_CODEX=1` verificó `codex.cmd login status` con la autenticación existente y abrió la interfaz interactiva dentro del workspace. No se envió un prompt ni se implementó autenticación propia.
- Medición puntual de `app.getAppMetrics()` a DPR 1: **305 MiB / 0,0 % CPU** al inicio y **425 MiB / 10,6 % CPU** con cuatro vistas y un proceso de prueba. A DPR 1,25: **317 MiB / 0,0 %** y **463 MiB / 10,6 %**. Suma de procesos de Electron, sin contar shells o descendientes; no equivale a una prueba sostenida ni a un presupuesto de rendimiento.

## Uso y límites pendientes

Ejecuta `npm.cmd run build` y `npm.cmd start`. Crea cuatro terminales con **+ Terminal**, prueba **Directorio…** antes de alguna y ejecuta `echo`, `dir`, `git --version`, `node --version` o `npm.cmd --version`. Mueve una terminal que tenga un proceso activo y comprueba su salida al volver con **Encuadrar**. Para diagnóstico aislado existe `npm.cmd run start:terminal`.

Queda pendiente la comprobación manual del diálogo nativo, así como otros sistemas y DPI físicos. Procesos de Windows desacoplados de la consola pueden sobrevivir; no se promete limpieza de su árbol completo. Se mantiene el límite de recursos de 16 sesiones del motor, sin un límite de cuatro en el workspace. No hay restauración de sesiones ni persistencia entre reinicios.

## Revisión de entrada y foco

Se reprodujo el fallo en Electron: un clic en la cuadrícula enfocaba el área de texto de xterm.js, pero un clic en la barra de estado de la misma terminal activaba el marco sin entregar el foco de teclado a xterm.js. La prueba anterior forzaba el foco por DOM y no cubría ese recorrido. Por separado, `onData` descartaba la entrada si todavía no existía un ID de sesión durante la inicialización.

`TerminalView` ahora entrega el foco a xterm.js al hacer clic primario en el área propia que queda fuera de la cuadrícula y deja selección y eventos de ratón dentro de la cuadrícula a cargo de xterm.js. La entrada durante el arranque usa la misma cola acotada que la escritura normal; se vacía al conectar la sesión y se descarta si esta falla o cierra. La indicación **En ejecución** aparece al conectar la salida.

Se verificaron en Electron 45.7.0 sobre Windows x64 el clic seguido de escritura con eventos de teclado, `echo`, `dir`, `cd`, `git status`, Enter, Backspace, Tab, flechas de edición e historial y `Ctrl+C`. Se verificó escritura independiente en cuatro terminales y después de mover, redimensionar y aplicar zoom. A DPR 1 se activaron las pruebas opcionales de copia y pegado con el portapapeles real y de Codex CLI con la autenticación existente, sin enviar un prompt. La suite de workspace también pasó a DPR 1,25. Compilación, ocho pruebas espaciales y suites de escritorio, motor PTY y paquete local pasaron. El arranque normal de Electron se comprobó aparte.
