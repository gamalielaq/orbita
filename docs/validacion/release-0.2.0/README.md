# Validación de Órbita 0.2.0 — candidato local Windows

**F19 preparada y validada como candidato local. No instalada ni publicada.** [Uso/build/backup](../../especificaciones/fase-19.md) · [plan y registro](../../plan-work-space/registro-ejecucion.md) · [archivos](files.md).

## Entorno y alcance

Windows 10 x64, build 19045; Node host 24.18.0, npm 11.16.0, Angular 22.3.3, builder 22.3.1, TS 6.0.3. EXE: Electron 45.7.0, Chromium 156.0.8078.129, Node 24.23.0, ABI 150, Node-API 10 (`embedded-runtime.json`). Orbita UI conserva 0.1.0. Versiones PE/ProductVersion verificadas: 0.2.0; app e instalador NotSigned.

Se revisaron íntegramente el plan consolidado y complementos de `docs/plan-work-space/`, registro, roadmap, reglas, arquitectura, especificaciones F15–18, código/contratos actuales y referencias locales de Stitch. `docs/orbita-v0.2-plan/` no existe. Se preservaron las implementaciones F13–18 existentes sin commit. Estado inicial en `initial-status.txt`; no hubo staging, commits, publicación o instalación.

## Resultado por área

| Área | Ejecución y resultado |
| --- | --- |
| Build | Baseline y build final de producción completos: Orbita UI → renderer → Main/preload estrictos, exit 0. |
| Core | Baseline **38/38**; final **40/40**, incluyendo renombrado Git preparado/nombre semejante a cabecera y cierre sin propietario. Proyectos, Git/worktrees, migración/recuperación, perfiles, lanzador, settings, geometría y cwd. |
| Orbita UI | **12/12** unitarias; `test:ui:package` exit 0 (APF, API pública, CSS, npm pack y consumidor neutro); `test:ui:desktop` final exit 0. Librería sin modificaciones. |
| Proyectos/Git/worktrees | `test:projects:desktop` exit 0: controles de ramas y creación de worktree con adaptadores de confirmación/selector inyectados. EXE real: dos worktrees, refresco de cambio externo, archivos independientes, apertura/restauración PTY en worktree e ID inválido rechazado (`projects/results.json`). |
| Workspaces | `test:workspaces:desktop` exit 0; alternancia con salida continua, IDs, cámara y configuración de panel. Benchmark final 1/4/8 descrito debajo. |
| Perfiles | `test:profiles:desktop` final exit 0 tras corregir el harness: Git Bash real, perfil custom, argv/cwd, edición/baja sin reinicio y restauración explícita. Diálogo OS inyectado, no automatizado físicamente. |
| Lanzador | Fixture inocua del EXE: dos PTYS, argv/cwd, exit 17, workspace/restauración sin autoarranque (`agents-packaged.log`). |
| Agentes/clipboard | EXE con `ORBITA_TEST_LAUNCHER=1`: PowerShell (tres atajos), menú/CMD, OpenCode, Codex y Pi pasaron en el recorrido final, sin solicitudes al proveedor fixture de Codex. Primer intento OpenCode en blanco conservado. |
| Preferencias | `test:settings:desktop` y prueba contra EXE exit 0: tema flotante/anclado, fuente con misma PTY, cuadrícula, defaults, reinicio y reset no destructivo. |
| Terminal/canvas | Workspace-terminal y smoke pasaron al reintentar fallos de gestos; directorios y persistencia pasaron. Usabilidad a escala forzada **125%** pasó. No equivale a DPI físico o múltiples monitores. |
| EXE general | Cuatro PTYS, cwd PowerShell/CMD/selector, input, movimiento/resize, restauración, cwd ausente aislado, sin replay y cierre de proceso hijo propio: exit 0 tras corrección de drenaje. |
| Arranque temprano/cierre | **8 ciclos** de createSession/closeSession inmediatamente después de la respuesta, sin esperar salida, y cierre del proceso exit 0 (`rapid-close.json`). |
| Migración v0.1 | EXE real con userData fixture: cámara/ventanas/cwd y bytes del archivo legado conservados, primera edición crea catálogo v2, reinicio idempotente y PTYS nuevas (`upgrade-fixture/results.json`). No se ejecutó una actualización del instalador. |
| Sin Node/npm del host | EXE probado con PATH reducido a Windows/System32/PowerShell; cuatro terminales y restauración/cierre pasaron. Esto no hace autónomos los agentes npm externos. |
| Distribución | Forge/Squirrel generó carpeta y Setup; inspección ASAR/unpack, recursos locales, exclusión de fixtures/datos y comparación JS/CJS/CSS contra build final exit 0. |
| Auditoría | `npm audit --omit=dev`: **0**. Auditoría total: **7** heredadas en herramientas de desarrollo (6 moderate, 1 high). No se forzaron actualizaciones incompatibles. |

## Mediciones 1/4/8

Producción Main con userData aislado; dos workspaces, escenarios consecutivos 1→4→8 en un proceso, 100 líneas por PTY cada 100ms, seis rondas de alternancia por escenario. Salida secuencial sin pérdidas/desvíos y mismos IDs/cwd/cuadrículas. RSS/CPU agregados de Electron, **no incluye shells ni procesos CLI hijos**; caches/GC del escenario previo pueden influir. No son umbrales de soporte.

| PTYS | RSS máximo observado | CPU media de las muestras | p95 de frames |
| --- | --- | --- | --- |
| 1 | 494,4 MiB | 3,29% | 16,9 ms |
| 4 | 591,0 MiB | 6,00% | 16,9 ms |
| 8 | 678,9 MiB | 8,70% | 16,9 ms |

`benchmark.json` conserva muestras y duración de rondas. Las rondas incluyen esperas deliberadas del harness: no presentarlas como latencia pura de cambio. No es un soak de horas ni una medición de consumo completo del sistema.

## Intentos fallidos, correcciones y límites

1. **Cierre nativo:** el primer paquete completaba aserciones pero abortaba al cerrar con `3221226505 / 0xC0000409`. El runner ahora comprueba el exit code. Se añadió drenaje Core (onExit/timeout 1500ms + 250ms) y barrera antes del quit de Main. El candidato se regeneró y los recorridos posteriores terminaron con 0. `packaged.log` y `artifacts-before-close-fix.json` conservan el intento anterior; no distribuir esos hashes.
2. **Smokes de gestos:** baseline de desktop falló en captura de puntero; workspace-terminal en geometría después de drag. Ambos pasaron sin relajar sus aserciones en reintento. Historial anterior ya registraba intermitencias de foco/gestos; no se afirma estabilidad universal.
3. **Test de perfiles:** evaluación inicial en about:blank podía perder el frame. Además el selector global `.terminal-profile-dialog` encontraba el diálogo del lanzador, que reutiliza su clase visual. Se esperó carga real y se acotó al componente de perfiles; pasó. No se modificó el formulario de producción para satisfacer el test.
4. **Nuevo test Git del EXE:** inicialmente comparaba rutas Git con `/` frente a la ruta Windows canónica con `\`; se corrigió mediante realpath y pasó. No se relajó la comprobación del directorio efectivo.
5. **Fixture upgrade:** inicialmente esperaba un JSON nuevo al leer/cerrar sin cambios. El store evita intencionalmente ese write; se añadió una edición real desde UI antes de exigir persistencia. El legado permanece byte por byte igual.
6. **Sondeo experimental de Core nativo fuera de Electron:** el intento de matar cuatro PTYS inmediatamente en el runner Node no terminó dentro del presupuesto de la herramienta; el log parcial se conservó. La prueba unitaria final cubre propiedad/cierre vacío sin cargar el addon. El cierre real temprano se validó aparte en el EXE (8 ciclos), no se presenta el sondeo incompleto como éxito.
7. **OpenCode:** primer recorrido del lanzador mostró editor vacío; el resto de agentes pasó, pero el runner devolvió 1. Reintento completo pasó todos. Se preservan ambos logs; no se certifican todas las versiones/TUIs.
8. **Make:** una llamada superó el timeout de 300s mientras Squirrel seguía generando; no se mató ni duplicó ese proceso. Tras su finalización y la corrección nativa, el make final tuvo presupuesto de 600s y exit 0.

Continúan pendientes VM/Windows limpio, instalación/upgrade/desinstalación reales, firma y SmartScreen, pruebas sostenidas, ACL reales, lectores de pantalla y DPI/multimonitor físicos. No se ejecutó npm ci desde un clon nuevo. Se mantienen las limitaciones de Orbita UI (otras versiones, SSR/hidratación, Shadow DOM) y las funciones diferidas de F18. Ninguna prueba usó repositorios empresariales o credenciales reales para sus fixtures.

## Artefactos finales

[Manifest con rutas exactas, bytes y SHA-256](artifacts.json) · [inspección final](inspection.json) · [metadatos PE/firma](windows-metadata.json).

- Setup: `D:\DESK\out\v0.2.0\make\squirrel.windows\x64\Orbita-0.2.0-Setup.exe`, **164393984 bytes** (156,78 MiB).
- SHA-256 Setup: `c771c8943b3dabadd55dafbf5d50ff9c48b33667370e069d1275d5717c57f833`.
- EXE de carpeta: `D:\DESK\out\v0.2.0\Orbita-win32-x64\Orbita.exe`.
- SHA-256 ASAR: `73c6e24a5c875cf68326e6e3894d207949847e71eaab25690c830cee03a47482`.

Bootstrapper PE x86, payload/app x64; sin firma. No ejecutar Setup sobre la instalación existente sin autorización/backup. Para probar sin tocar sus datos, usar siempre `--user-data-dir` absoluto nuevo, como indica F19. Se conserva el instalador 0.1.0 anterior.

Las copias de logs aquí eliminan únicamente ANSI, whitespace final y líneas vacías finales para revisión; los originales permanecen bajo `dist/release-0.2.0-validation/`. Los binarios no se agregan al repositorio. Los resultados corresponden al working tree completo y al runtime comparado, no a un commit ni solo al índice.
