# Fase 19 — Candidato local Project Workspace 0.2.0

**Preparación completada como candidato local, no lanzamiento público.** Las funcionalidades F12–18 existentes se auditaron y probaron conjuntamente. No se reinstaló, actualizó ni desinstaló la aplicación del usuario. No hay firma ni publicación. [Evidencia completa](../validacion/release-0.2.0/README.md) · [registro](../plan-work-space/registro-ejecucion.md).

## Alcance real

- Proyectos locales, inspección Git/ramas y worktrees; mutaciones solo explícitas con los controles de F13/F14.
- Workspaces independientes con terminales vivas al alternar y restauración en procesos nuevos.
- Perfiles integrados/personalizados, ejecución explícita de personalizados restaurados.
- Lanzador CLI OpenCode/Codex/Pi y preferencias reales, sin chat propio ni autenticación automática.
- Configuración de tema, panel, cuadrícula, fuente/historial y valores iniciales.
- Orbita UI permanece **0.1.0**, APF independiente, API pública y tokens neutros sin cambios.

No añade Assistant, Connect, Project Intelligence, modelos API, automatizaciones, editor ni explorador general. Las opciones diferidas de F18 y las limitaciones de fases anteriores no se convierten en funcionalidades por cerrar F19.

## Corrección de cierre encontrada en validación

El runner ahora exige exit 0 además de las aserciones. El primer EXE terminó con `0xC0000409` durante el cierre de ConPTY. Core registra las retiradas de sus PTYS y espera sus notificaciones de salida con límite de 1500ms, más 250ms para finalizar callbacks. Main impide descargar el addon/terminar el proceso hasta completar ese drenaje. El guardado final de workspaces conserva su coordinación y plazo anteriores; no se pierden las configuraciones antes de enriquecerlas.

No se mata ningún proceso ajeno ni se modifica node-pty. Las pruebas posteriores del EXE —incluido cierre de proceso hijo y ocho cierres inmediatamente después de crear la PTY— pasaron con exit 0. Esto no certifica ausencia universal de carreras nativas o estabilidad prolongada.

## Build y artefactos

```powershell
npm run build
node --test dist/desktop/tests/*.test.cjs
npm run test:ui
npm run test:ui:package
npm run test:release:benchmark
npm run make:candidate
node scripts/inspect-release.cjs out/v0.2.0 --compare-build
```

`make:candidate` construye con Angular/TypeScript y usa Forge/Squirrel existentes en **`out/v0.2.0`**, sin sobrescribir `out/Orbita-win32-x64`, el instalador 0.1.0 o la instalación existente. El nombre del Setup deriva de la versión de la app. `package.json` y las dos versiones raíz del lockfile son 0.2.0; no cambiaron dependencias ni la versión de la librería.

- Carpeta ejecutable: `D:\DESK\out\v0.2.0\Orbita-win32-x64\`.
- Instalador: `D:\DESK\out\v0.2.0\make\squirrel.windows\x64\Orbita-0.2.0-Setup.exe`.
- Payload: `orbita-0.2.0-full.nupkg` y `RELEASES` junto al instalador.
- [Tamaños y SHA-256](../validacion/release-0.2.0/artifacts.json).

El bootstrapper Squirrel es PE x86 y la aplicación/payload son x64. Ambos EXE están **NotSigned**: SmartScreen puede advertir. Los prebuilds node-pty x64/ConPTY están fuera del ASAR y se ejercitaron desde el EXE, también sin Node/npm en PATH. No se recompiló desde fuente ni se instaló Visual Studio. Agentes npm siguen requiriendo su Node externo y su instalación propia.

El pipeline es repetible desde el working tree completo, incluidos archivos nuevos aún sin commit. No se certifica reproducibilidad binaria bit a bit ni un clon nuevo con npm ci. La inspección compara JS/CJS y CSS empaquetados con el build actual y rechaza fixtures/datos de usuario en el payload.

## Prueba manual aislada

No abras el candidato sin un userData aislado: al estar empaquetado, por defecto comparte `%APPDATA%\Orbita` con la app instalada.

```powershell
$perfil = Join-Path $env:TEMP ('Orbita-v02-manual-' + [guid]::NewGuid())
& 'D:\DESK\out\v0.2.0\Orbita-win32-x64\Orbita.exe' --workspace "--user-data-dir=$perfil"
```

No ejecutes Setup todavía sobre la instalación real. Para una actualización futura: cerrar Órbita, respaldar **toda** la carpeta `%APPDATA%\Orbita` en un destino nuevo, preservar el instalador anterior y probar primero una copia del respaldo con `--user-data-dir` aislado. La migración v0.1 es perezosa: conserva `workspace.json`; `workspaces.json` aparece con la primera edición real, no por una lectura/cierre sin cambios. Las terminales son nuevas al reiniciar; no se relanzan agentes ni argv personalizados automáticamente.

La instalación limpia/actualización/desinstalación mediante Setup requiere VM u otro entorno autorizado. No se ejecutó en este host para proteger la instalación del usuario. Una vuelta a v0.1 debe utilizar una copia separada del respaldo original, no confiar en que lea el catálogo v2.

## Cierre y pendientes

Build y pruebas esenciales aprobados, candidato e instalador verificables generados. Quedan pendientes instalación Windows limpio, upgrade/desinstalación físicos, firma, distribución pública, ACL reales, lectores de pantalla, DPI/multimonitor físicos y validación prolongada. Se registraron intermitencias de gestos y OpenCode, un sondeo experimental nativo fuera de Electron incompleto y errores corregidos del harness; no se borraron intentos fallidos. Auditoría de producción: 0 vulnerabilidades; toolchain de desarrollo: 7 alertas heredadas, sin npm audit fix forzado.
