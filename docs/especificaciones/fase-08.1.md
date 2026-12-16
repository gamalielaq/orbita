# Fase 08.1 — Navegación visual de directorios

## Estado y recuperación

Implementación existente conservada y validación automatizada ampliada. **Aceptación manual y estabilidad repetida del arranque pendientes; no se declara cierre definitivo.** No se inició F09 ni la migración visual de Stitch.

Al recuperar el trabajo se revisaron `AGENTS.md`, índice, roadmap, decisiones, fuentes, pruebas, `git status`, ambos diffs y commits recientes. `7a72ca0` ya contenía la navegación visual, la integración PowerShell, los contratos y la suite de directorios. `6dc1307` incorporó el selector nativo de directorio inicial. No existía un documento de F08.1. Había dos archivos modificados, sin staging ni archivos nuevos sin seguimiento:

- `terminal-view.ts`: seguimiento del prompt con marcador, posición de respaldo y `onWriteParsed`.
- `directory-desktop.cts`: diagnóstico adicional del primer breadcrumb.

Se conservaron esos cambios. La compilación estricta y las suites existentes habían pasado en la revisión previa; no se reconstruyó la funcionalidad desde cero.

## Comportamiento y diseño

- Breadcrumbs sobre una fila reservada inmediatamente antes del prompt real, dentro de xterm.js; no se añade una cabecera, explorador lateral ni entrada alternativa de comandos.
- El shell reserva la fila al emitir el prompt; Angular coloca un overlay usando OSC 9781, `buffer`, `registerMarker`, `onWriteParsed`, `onScroll` y `onResize`, APIs públicas de xterm.js. No usa sus estructuras internas ni habilita APIs propuestas.
- Los breadcrumbs muestran el cwd comunicado por el shell, no el cwd inicial de `node-pty`. Cambios manuales con `cd` se reflejan en el siguiente prompt.
- Cada segmento abre el selector contextual: unidades, carpeta superior, subcarpetas, filtro y confirmación. La etiqueta **Explorando** distingue el destino provisional del cwd real. Explorar no cambia el shell.
- Se admiten ratón, Tab/Enter, flechas en la lista y Escape desde cualquier elemento del componente. Una confirmación correcta o cancelación explícita devuelve el foco a xterm. El clic exterior cierra sin robar el foco del destino.
- El menú abre hacia arriba si hay más espacio disponible allí. La fila y el menú están dentro de la superficie de la terminal y escalan con ella. No alteran su cuadrícula.
- Al enviar Enter se ocultan los breadcrumbs hasta el próximo prompt. También se ocultan si el prompt sale del área visible o se entra al buffer alternativo. La disponibilidad visual no autoriza ejecutar cambios: la comprobación definitiva corresponde al shell.

## Seguridad e integración

Primer shell compatible: PowerShell con PSReadLine que exponga `InvokePrompt`. La shell automática del host probado eligió **Windows PowerShell**. No se certifica PowerShell 7, CMD ni otro SO por estas pruebas.

`PowerShellDirectory` crea un buzón temporal por sesión. La solicitud contiene una ruta literal, UUID, época del prompt y vencimiento. En `PowerShell.OnIdle`, el propio shell comprueba que PSReadLine tiene una línea vacía, que la época coincide y que el plazo no venció. Solo entonces ejecuta `Set-Location -LiteralPath` y refresca el prompt. No se inyecta `cd`, no se simula Enter, no se reinicia la PTY y no se deduce disponibilidad a partir de texto parecido a un prompt. Un proceso en primer plano, entrada pendiente o prompt obsoleto producen `PROMPT_NOT_READY`.

El OSC transporta ruta UTF-8/base64 y época; **es información visual, no una frontera de autorización**. Los procesos locales ejecutan con privilegios del usuario y pueden manipular su propia consola y archivos; el buzón no pretende aislar procesos maliciosos del mismo usuario.

Main valida documento, frame, propiedad de sesión, tipos, longitud de rutas, época y concurrencia. El Core valida existencia y ruta local canónica antes de operar. Solo se listan nombres/rutas de directorios, con un máximo de 400 resultados y ocho consultas simultáneas; no se expone lectura genérica de archivos ni ejecución arbitraria por IPC. No se modificaron aislamiento, CSP o permisos de Electron.

`TerminalState.cwd` y el layout siguen representando la **configuración inicial** de la sesión; esta fase no cambia la política de restauración ni persiste cada `cd`. El cwd visual actualizado procede de los mensajes del shell.

## Trabajo completado en esta continuación

- Escape funciona también si el foco está en un breadcrumb, fuera de la sección del menú.
- Indicador de carga y etiqueta explícita de directorio explorado.
- Una consulta rechazada elimina resultados anteriores para no permitir confirmar un listado obsoleto.
- Corregida la cancelación de drag al cerrar el selector por clic exterior: antes de retirar el campo enfocado, se conserva el foco en un breadcrumb superviviente. No se modifica el gestor espacial.
- Ampliada la suite Electron con cierre exterior, Escape desde breadcrumbs, carpeta eliminada durante exploración, apertura hacia arriba tras scrollback, pan/zoom con selector, drag y resize reales, entrada parcial, ruta inexistente, conservación de IDs de sesión y DPI configurable.
- Documentación e inventario actualizados. No se añadieron dependencias ni se cambiaron versiones, build, canales IPC o esquema persistente.

## Verificación ejecutada

Entorno: Windows x64, Node host 24.18.0, npm 11.16.0, Electron 45.7.0, Chromium 156.0.8078.129, Node embebido 24.23.0. UI compilada de producción, perfiles temporales y PTY reales.

| Comando | Resultado observado |
| --- | --- |
| `npm run build` | Angular, Main y preload estrictos correctos. |
| `npm run test:directories` | Suite ampliada correcta; últimas tres ejecuciones consecutivas correctas con la configuración final. |
| `ORBITA_TEST_DPI=1.25 npm run test:directories` (Git Bash) | Suite ampliada correcta a escala forzada 125 %. No equivale a una prueba multimonitor física. |
| `npm run test:spatial` | 8/8 correctas. |
| `npm run test:persistence` | 2/2 correctas. |
| `npm run test:desktop` | Aislamiento, arranque offline, lienzo y ventanas correctos. |
| `npm run test:terminal` | Cuatro PTY, presión de salida, IPC, ciclo de vida e interfaz correctos. |
| `npm run test:workspace-terminal` | Cuatro vistas, foco, resize, cwd, cierre y recarga correctos (DPR 1). |
| `npm run test:persistence:desktop` | Guardado, restauración y reparación correctos en tres procesos. |
| `npm run test:terminal:portable` | Módulo nativo y pruebas de terminal correctos desde paquete temporal `resources/app`; no es un instalador. |

La suite de directorios verifica unidades, filtro, teclado, ruta con espacios, corchetes, `&`, comilla y Unicode; confirma que explorar no modifica el cwd; comprueba `cd` manual, dos rutas independientes, error recuperable al borrar una carpeta, foco, menú hacia arriba, pan/zoom sin resize, movimiento y resize conservando la sesión, rechazo de entrada pendiente y rechazo durante un proceso Node interactivo simulado. No se ejecutaron agentes autenticados en esta continuación.

**Fallos observados, no omitidos:** durante la ampliación hubo aserciones por agarres fuera del viewport (corregidas encuadrando antes de usar coordenadas) y un fallo real de drag/foco (corregido). También hubo fallos intermitentes del breadcrumb inicial/segundo prompt pese a recibir OSC, y errores de ejecución de scripts del fixture. Se corrigió un selector CSS del fixture, se esperó explícitamente a que Angular montara los botones antes de pulsarlos (en lugar de ejecutar `click` sobre `null`) y se trasladó la maximización antes de cargar la UI; las últimas tres repeticiones pasaron, pero no hay evidencia suficiente para atribuir los fallos intermitentes del breadcrumb a esas causas. No se retiraron aserciones ni se añadieron reintentos de la suite que conviertan un fallo en aprobado. Queda seguimiento específico del arranque antes de declarar estabilidad.

## Límites y validación pendiente

- Repetir arranques y creación/cierre de terminales durante una sesión prolongada; investigar cualquier reaparición del breadcrumb ausente. Las tres corridas finales no prueban ausencia de intermitencias.
- Recorrido humano con Codex, OpenCode y Claude Code, incluida aprobación, respuesta, interrupción y resize. El proceso Node usado prueba el rechazo durante ejecución, no todos los agentes reales.
- Directorios sin acceso por ACL, unidades extraíbles/no disponibles, nombres muy largos, perfiles PowerShell personalizados y versiones distintas de PSReadLine. Solo se probaron rutas locales de unidad; UNC y rutas de dispositivo se rechazan.
- Revisar visualmente prompts multilínea/personalizados, reflow con rutas largas, buffer alternativo, selección de texto y scroll con ratón/trackpad. El shell usa `-NoProfile`; personalizaciones posteriores pueden sustituir el prompt y desactivar la integración.
- PowerShell sin PSReadLine compatible y CMD mantienen la terminal ordinaria, sin navegación visual garantizada. El fallo de integración no debe sustituirse por inyección de comandos.
- La fila reservada es parte de la salida de terminal y puede dejar huecos en el historial; el overlay no es una segunda terminal. No se implementa un emulador de prompts arbitrarios.
- Un montaje de unidad de red con letra podría bloquear operaciones de Windows: los límites de concurrencia no equivalen a cancelación de llamadas al sistema de archivos.
- Validación manual de accesibilidad y DPI físico/multimonitor. No se afirma soporte fuera de Windows x64.
- Sigue pendiente el benchmark prolongado de F08. No se ha ejecutado en esta continuación.

## Reproducir y reutilización

Desde PowerShell: `npm.cmd run build` y `npm.cmd run test:directories`. Para escala forzada: `$env:ORBITA_TEST_DPI='1.25'`, ejecutar la suite y después `Remove-Item Env:ORBITA_TEST_DPI`.

Para el recorrido manual, abrir dos terminales; explorar sin confirmar, confirmar una ruta con espacios, ejecutar `cd` manualmente y comprobar independencia. Abrir el selector con el prompt al fondo, cerrar con Escape y clic exterior; mover, redimensionar, desplazar y ampliar el lienzo. Escribir una línea parcial o iniciar un agente y verificar que la navegación nunca se convierte en entrada para ese proceso.

`DirectoryPicker` recibe funciones tipadas para listar y cambiar directorio; no importa Electron ni conoce el buzón PowerShell. Se conserva bajo `features/terminal` hasta que exista un segundo consumidor real. No se crean todavía abstracciones de proyectos, workspaces ni worktrees.
