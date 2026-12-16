# Validación local — Órbita v0.1.0

Windows 10 Home Single Language 10.0.19045 x64, usuario no elevado. Ejecución local, 2026-12-16 UTC. No se publicó ningún artefacto. [Configuración y procedimientos](../../especificaciones/fase-09.md).

## Artefactos finales

| Artefacto | Ruta | Bytes |
| --- | --- | ---: |
| Instalador | `D:\DESK\out\make\squirrel.windows\x64\Orbita-0.1.0-Setup.exe` | 164337152 (156.72 MiB) |
| Aplicación empaquetada | `D:\DESK\out\Orbita-win32-x64\Orbita.exe` | 250777088 |
| ASAR | `D:\DESK\out\Orbita-win32-x64\resources\app.asar` | 31486387 |
| Paquete Squirrel | `D:\DESK\out\make\squirrel.windows\x64\orbita-0.1.0-full.nupkg` | 163541221 |

La carpeta de aplicación completa ocupa **411520902 bytes**. Para usar la variante sin instalador hay que conservar toda esa carpeta; copiar solo el EXE no basta. `RELEASES` acompaña al nupkg, sin servidor de publicación.

Instalado y reabierto en:

`C:\Users\ACER\AppData\Local\orbita\app-0.1.0\Orbita.exe`

Se verificó `C:\Users\ACER\Desktop\Órbita.lnk` y se dejó abierta la aplicación instalada, título **Órbita**, en un arranque normal sin CDP ni flags de pruebas.

Datos reales fuera de la instalación: `C:\Users\ACER\AppData\Roaming\Orbita`. El instalador y la aplicación figuran **NotSigned**. Bootstrapper Squirrel x86, aplicación/payload x64.

SHA-256:

```text
Setup.exe  360586315d13771bb05084a3b2ef1e629a0b6d16cc6837b5471ba37a4914af43
Orbita.exe 9bcff87e24c78241fe8aaf88f88de2da50bc9465a7041a3c9ae0379a41f6aa27
app.asar   7dc7dc85c70204192273e92173d303f4ab934fec09525f26dbd548baf873b1f7
full.nupkg 5495e2dd35fd394b2ba83028c46e15d2509d6abcfe3a34fbd41f7e90946dc3a5
```

Inventario y hashes verificables: [artifacts.json](artifacts.json). El inspector revisó 8131 entradas ASAR sin encontrar los archivos de proyecto/datos prohibidos y confirmó los recursos unpacked de ConPTY. Las comprobaciones de reinstalación compararon bytes de EXE/ASAR instalado con el paquete final.

## Resultado de las pruebas

| Comprobación | Resultado y evidencia |
| --- | --- |
| Build Angular/desktop/preload estricto y maker | Pasan. Forge 8.1.1, Squirrel, EXE 0.1.0. Un intento intermedio del maker devolvió 0xC0000142; el reintento pasó y la regeneración final completa `npm run make` pasó. |
| Instalación limpia de dependencias | `npm ci` aislado instala 446 paquetes; build renderer y desktop pasan; prueba real de cuatro PTYS bajo Electron pasa. [Log](clean-build.log), [registro](clean-build.json). El límite de 200 s del primer comando interrumpió la orquestación; se retomaron desktop y terminal en el mismo directorio limpio. No se borró el node_modules de desarrollo. |
| Parser cwd | 2/2: fragmentación, Unicode, terminadores BEL/ST, rechazo de rutas inválidas/controles/tamaño y recuperación. |
| Persistencia Core y espacial | 2/2 y 9/9. |
| Persistencia desktop | Tres procesos: cuatro PTYS, geometría, orden, perfiles, cámara, cierre con cambios pendientes, nuevas sesiones, cwd inexistente aislado y reparación. |
| Directorios y usabilidad | Suites reales Electron pasan; selector, input nativo, ocho bordes exteriores, pan/zoom y procesos interactivos controlados. |
| EXE empaquetado | [packaged.json](packaged.json): cuatro PTYS, PowerShell/CMD con cd manual, selector real, input xterm por CDP, movimiento y resize exterior, cámara, persistencia, salida natural de CMD conservando su cwd y nuevas PTYS al reabrir. |
| EXE instalado | [installed.json](installed.json): las mismas pruebas desde app-0.1.0, sin usar el entry point de tests Electron. |
| Sin Node/npm del host | [installed-no-node.json](installed-no-node.json): PATH de la app limitado a herramientas de Windows; misma creación/restauración y entrada PTY. HTTP/HTTPS bloqueado en renderer por el runner. No equivale a desinstalar Node físicamente de Windows. |
| Agentes disponibles | `codex.cmd --version` y `opencode --version` funcionan en el EXE empaquetado e instalado con el PATH normal. No se iniciaron conversaciones autenticadas, no se instalaron agentes y no se persistieron sus comandos o procesos. |
| CLI activa y cierre | Proceso PowerShell hijo controlado con buffer alternativo y entrada bloqueante; el PID temporal propio ya no existe tras cerrar. No se repite el comando al reabrir. No es una prueba autenticada de Codex/OpenCode/Claude. |
| Reinstalación | [reinstall.json](reinstall.json): Setup `--silent` termina con código 0, conserva el hash del layout del perfil real, EXE/ASAR coinciden con el paquete y se vuelve a abrir. |
| Seguridad y auditoría | Renderer sin `require`/`process`, origen local, aislamiento y sandbox conservados; [metadatos Windows](windows.json), [runtime embebido](runtime.json). Producción sin avisos npm; herramientas de desarrollo con 7 avisos conocidos, sin corrección forzada de majors. |
| Smoke general | **Falla**, también al repetir con flags de backgrounding, en `La rueda debe desplazar el contenido de la ventana` del contenido demo, antes de completar la suite. [Log](desktop-smoke-failure.log). No se oculta ni se declara toda la regresión en verde. |

Las pruebas por CDP usan puerto local explícito, perfiles temporales y flags anti-throttling del runner para evitar la oclusión por otras ventanas. El producto normal no habilita CDP ni cambia su política de backgrounding. Intentos sin esos flags agotaron el plazo visual de breadcrumbs; al capturar se pintaron los prompts. La confirmación de cwd y guardado desde Main continuó independiente del pintado.

## Capturas

- [Aplicación empaquetada](packaged.png).
- [Aplicación instalada](installed.png).

Son fixtures funcionales propios, no capturas de proyectos, credenciales o conversaciones del usuario. Los JSON copiados contienen únicamente los snapshots de esos fixtures; no se copia aquí el workspace de uso real.

## Pendientes y advertencias

- Windows limpio/VM, Windows 11, reinicio físico del equipo, desinstalación y políticas SmartScreen corporativas no ejecutados. No se reinició el equipo ni se cerraron sesiones del usuario para probarlos.
- Corregir/aceptar el fallo del smoke general, validación prolongada, selección manual, trackpad, multimonitor/DPI físico y agentes reales autenticados. Las pruebas anteriores de DPI forzado no sustituyen esas pruebas físicas.
- El cwd guardado es el último **confirmado por el prompt**; un cambio dentro de un script antes de una CLI larga, sin llegar a otro prompt, no se consulta forzosamente. Prompts sustituidos por el usuario, UNC y proveedores no FileSystem tienen los límites detallados en F09.
- No hay anclaje inferior permanente del prompt: se conserva la decisión segura anterior de respetar PSReadLine/xterm. No se añadieron funciones visuales ajenas al empaquetado.
- Binarios sin firma: puede aparecer SmartScreen. No desactivar protecciones. La instalación local verificada no significa certificación para distribución pública.
- Artefactos del working tree con cambios previos preservados. No se hicieron commits ni cambios de stage; revisar el índice preexistente antes de cualquier commit.
