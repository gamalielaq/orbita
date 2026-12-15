# Órbita — Fase 05: Terminal Engine

Este registro describe el laboratorio antes de la integración. Consulta la [Fase 06](fase-06.md) para el comportamiento actual del workspace y la autorización de IPC.

## Arquitectura y archivos

`TerminalView` se conecta al puente mediante `TerminalService`. Preload expone únicamente operaciones tipadas y suscripciones cancelables. Main comprueba el propietario antes de delegar en Core. El motor de sesiones usa `node-pty` y no conoce Angular, Electron, el viewport ni el gestor de ventanas.

| Ubicación | Cambio |
| --- | --- |
| `src/core/terminal/{session-manager,windows-shell}.cts` | Gestor PTY y resolución de shell/cwd. |
| `src/shared/terminal-api.ts`, `src/shared/desktop-api.ts` | Tipos de solicitudes, sesiones, resultados, errores y eventos. |
| `src/main/terminal-ipc.cts`, `src/main/{index,window}.cts`, `src/preload/index.cts` | Canales acotados, autorización, limpieza y activación explícita del laboratorio. |
| `src/renderer/app/features/terminal/` | Servicio, `TerminalView`, `TerminalLab` y estilos. `App` selecciona la pantalla de laboratorio solo en el arranque solicitado. |
| `package.json`, `package-lock.json`, `src/renderer/styles.scss` | Versiones fijadas, comandos y estilos xterm.js. |
| `tests/terminal-desktop.cts`, `tests/terminal-portable.cjs`, `tests/desktop-smoke.cts` | Pruebas de terminal en Electron, paquete local y comprobación del puente ampliado. |

El árbol completo está en el [inventario](../arquitectura/estructura-del-proyecto.md).

## Contratos y ciclo de vida

- Solicitudes: `createSession`, `write`, `resize`, `closeSession`, `getState`, `attachOutput` y `acknowledge`. Eventos cancelables: `onData`, `onExit`, `onError`. Cada sesión usa UUID; cada lote, una secuencia propia. Los errores esperados se devuelven con código y mensaje, sin imprimir comandos, variables ni salida.
- Main exige el frame principal de `workspace://app/?terminal-lab=1`, en un `WebContents` autorizado, y valida propiedad, tamaños, perfil, longitud de entrada y sintaxis del ID. Ni el arranque normal ni otra ventana autorizada pueden controlar una sesión ajena. No se exponen objetos Electron ni ejecución genérica fuera de la sesión PTY.
- Windows usa rutas conocidas de instalación y busca, por orden, PowerShell 7, Windows PowerShell y CMD. La resolución no usa el `PATH` del renderer ni permite ejecutables o argumentos arbitrarios. El cwd por defecto es el directorio personal; otro cwd debe ser una ruta local absoluta que resuelva a un directorio existente. Las shells se ejecutan con los permisos y el entorno del usuario.
- La salida comienza a almacenarse al crear la PTY. La vista registra sus listeners antes de `attachOutput`. Se envía un lote de hasta 16 Ki unidades UTF-16 por sesión; xterm.js confirma al procesarlo. El productor se pausa a 128 Ki unidades pendientes y se reanuda a 64 Ki. El límite duro es 512 Ki pendientes por sesión; si se sobrepasa, se cierra con error explícito. Se admiten hasta 16 sesiones registradas por instancia de Main. Los envíos de entrada de la vista también se acotan.
- La salida natural se notifica tras entregar los lotes anteriores; el cierre explícito descarta lo pendiente. `closeSession` es idempotente; destruir la vista libera sus listeners y su PTY. Recargar, perder o destruir el renderer y salir normalmente de la aplicación cierran las sesiones correspondientes. Un proceso deliberadamente desacoplado de la consola no queda cubierto por la prueba de limpieza.
- FitAddon mide el área real observada con `ResizeObserver`. El scrollback está acotado a 2000 líneas. `Ctrl+C` con selección copia; sin selección envía la interrupción al proceso. `Ctrl+Mayús+C` copia y `Ctrl+Mayús+V` pega mediante la API web del portapapeles. No se habilitó IPC de portapapeles.
- Se mantienen sandbox, aislamiento de contexto, Node desactivado en el renderer y validación de origen. El documento de laboratorio permite elementos `<style>` inline porque el renderizador DOM de xterm.js genera reglas de tema y dimensiones. No se habilitan scripts inline ni se cambia la CSP del workspace normal.

## Dependencias nativas y verificación

`@xterm/xterm@6.0.0` interpreta la salida ANSI y administra la entrada; `@xterm/addon-fit@0.11.0` calcula filas y columnas; `node-pty@1.1.0` aporta la PTY real. En Windows 10 x64 con Electron 45.7.0, Node embebido 24.23.0 y ABI 150, se utilizaron los binarios precompilados y la ConPTY incluida (`useConptyDll: true`). No fue necesario añadir un reconstructor. Con la ConPTY del sistema se observaron avisos `AttachConsole failed` al cerrar; con la incluida, la prueba comprobó que también termina un hijo Node adjunto. En otro runtime o arquitectura, verificar de nuevo el binario; si no es compatible, reconstruir para los headers de Electron con la toolchain nativa correspondiente. Mantener binarios y auxiliares de ConPTY accesibles fuera de ASAR al diseñar el instalador.

| Verificación | Resultado en este entorno |
| --- | --- |
| `npm.cmd run build`, `npm.cmd run test:spatial`, `npm.cmd run test:desktop` | Compilación correcta y regresión del workspace superada: ocho pruebas espaciales y suite de escritorio. |
| `npm.cmd run test:terminal` | Cuatro sesiones simultáneas, prompt previo a la suscripción, sesión propietaria, parámetros inválidos, `echo`, `dir`, `cd`, Git, Node y npm, resize, ANSI, 18 000 líneas y un solo lote en vuelo hasta su confirmación; cierre natural, manual, recarga y limpieza de un hijo conectado. En Angular se verificaron escritura real, color ANSI, interrupción con `Ctrl+C`, FitAddon y destrucción. |
| `ORBITA_TEST_CODEX=1` antes de `npm.cmd run test:terminal` | Codex CLI 0.163.0 abrió la pantalla interactiva y respondió a una flecha con un perfil temporal, sin enviar un prompt. |
| `npm.cmd run test:terminal:portable` | Misma suite de terminales con un Electron copiado y el módulo nativo dentro de un `resources/app` temporal, sin instalador ni ASAR. |

## Uso manual y pendientes

Desde PowerShell, ejecuta `npm.cmd run build` y `npm.cmd run start:terminal`. Pulsa **Abrir terminal**. En PowerShell puedes probar `echo hola`, `dir`, `cd`, `git --version`, `node --version` y `npm.cmd --version`. Redimensiona la ventana, selecciona texto y prueba copiar y pegar. Pulsa **Cerrar terminal** para destruir la vista y terminar la sesión. El comando `npm.cmd start` sigue abriendo el workspace.

La verificación automatizada comprobó la disponibilidad de la API web de portapapeles y la interrupción sin selección; no modificó el portapapeles del usuario. Queda pendiente comprobar copia y pegado con portapapeles real, otros sistemas, el instalador y la interacción con ventanas espaciales. La integración de terminales con el lienzo se reserva para la Fase 06.
