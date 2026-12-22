# Workspace espacial

Órbita es una aplicación de escritorio para organizar terminales reales en un lienzo navegable.

## Inicio rápido en Windows x64

Desde la raíz del proyecto, usar Node.js 24 (desde 24.15.0) y npm 11 (desde 11.16.0). Ejecutar `npm ci` la primera vez o al cambiar el lockfile.

- `npm run dev` compila e inicia Órbita en Electron.
- `npm run release` compila y empaqueta con Electron Forge y Squirrel. El instalador queda en `release/Orbita-<versión>-Setup.exe` (actualmente `release/Orbita-0.2.0-Setup.exe`). El comando no instala ni abre la aplicación.

## Interfaz Floating · desarrollo actual

Cabecera compacta con espacios de trabajo, ramas Git del proyecto seleccionado, creación de terminales, lanzador de agentes CLI y Configuración. El lienzo ocupa toda la anchura; los accesos laterales y los selectores son flotantes. Tema oscuro negro-azulado y tema claro coordinado, conservando terminales, splitter, cámara y sesiones al abrir paneles o alternar espacios.

Las cuatro referencias se integran como estados de un mismo sistema visual. [Análisis, responsabilidades, pruebas y límites](docs/arquitectura/estructura-del-proyecto.md#adaptación-visual-floating-2026-12-18). El instalador/candidato generado anteriormente no se regeneró con esta adaptación.

```powershell
npm run build
npm start
# Recorrido aislado de la interfaz y capturas en dist/floating-design
node tests/floating-design-desktop.cjs
```

## Candidato local Órbita 0.2.0 · Project Workspace

Incluye proyectos, Git y worktrees, workspaces independientes, perfiles de terminal, lanzador CLI y preferencias. Conserva las PTYS al alternar espacios; no relanza agentes o perfiles personalizados al reiniciar sin acción explícita. Orbita UI conserva su versión independiente **0.1.0**.

[Uso/build y prueba aislada](docs/especificaciones/fase-19.md) · [resultados, fallos y hashes](docs/validacion/release-0.2.0/README.md) · [registro de ejecución](docs/plan-work-space/registro-ejecucion.md).

- Carpeta de app: `out/v0.2.0/Orbita-win32-x64/`.
- Instalador generado: `out/v0.2.0/make/squirrel.windows/x64/Orbita-0.2.0-Setup.exe`.
- **No instalado, no firmado y no publicado.** No se reemplazó la instalación 0.1.0. Para probar el EXE usa un `--user-data-dir` absoluto nuevo; sin él comparte datos con la instalación existente. No ejecutes Setup sin backup/autorización.

```powershell
npm run make:candidate
node scripts/inspect-release.cjs out/v0.2.0 --compare-build
$perfil = Join-Path $env:TEMP ('Orbita-v02-' + [guid]::NewGuid())
& '.\out\v0.2.0\Orbita-win32-x64\Orbita.exe' --workspace "--user-data-dir=$perfil"
```

Windows limpio/instalación y validación prolongada pendientes. Se excluyen Assistant, Connect, Project Intelligence, modelos y automatizaciones. La siguiente sección conserva el alcance histórico de F12; su evolución está en las especificaciones F15–19.

## Proyectos locales · Fase 12

Abre **Projects** desde el rail/header y pulsa **+** para registrar un directorio existente. Puedes buscar, seleccionar, renombrar, actualizar su ubicación y quitarlo del registro sin borrar archivos. **Abrir terminal** crea una sesión nueva en ese proyecto; las sesiones existentes y su cwd no cambian al editar el registro. La selección y las asociaciones se recuperan al reiniciar. Git indica metadatos detectados, no ramas ni integridad verificada.

[Uso y alcance](docs/especificaciones/fase-12.md) · [arquitectura/componentes](docs/arquitectura/proyectos-locales.md) · [validación y límites](docs/validacion/fase-12/README.md).

```powershell
npm run test:projects
npm run test:projects:desktop
```

El registro `projects.json` y su backup están en `userData`, separados de `workspace.json`. No hay creación de carpetas, git init, ramas/worktrees, múltiples workspaces o IA. La instalación previa no se actualizó; para usar este código ejecuta `npm run build` y `npm start`.

## Prueba técnica de Codex App Server

`npm run codex:probe` ejecuta un diagnóstico explícito desde Electron main con un perfil temporal, la instalación/autenticación local de Codex y una conversación efímera de solo lectura. `npm run test:codex` comprueba el adaptador con fixtures locales. [Arquitectura, comandos, resultados y límites](docs/especificaciones/codex-app-server.md).

Para comprobar instalación, aislamiento temporal de MCP, cuenta y modelos sin enviar un mensaje, usa `npm run codex:probe -- --check-only`.

El selector del compositor ya consulta los **modelos reales de Codex** al explorarlo por hover, foco o clic; permite buscar, seleccionar y actualizar el catálogo. Los otros agentes y el envío continúan como demostración. [Uso y verificación](docs/especificaciones/codex-app-server.md#catálogo-real-de-codex-en-el-selector--ampliación-autorizada).

Estado observado: Codex **0.166.0**, sesión ChatGPT existente y **9 modelos reales en la UI**. La última prueba de generación quedó bloqueada por **`usageLimitExceeded`**; consultar el catálogo no verifica cuota ni streaming.

## Orbita UI

Librería Angular standalone **0.1.0**, con versionado independiente y sin publicación externa: `ContextualPanel` e `IconButton`, tema neutro y tokens CSS personalizables. [README de la librería](projects/orbita-ui/README.md) · [arquitectura y procedimiento de incorporación](docs/arquitectura/orbita-ui.md) · [validación](docs/validacion/orbita-ui/README.md).

```powershell
npm.cmd run build:ui
npm.cmd run test:ui
npm.cmd run test:ui:package
npm.cmd run build
npm.cmd run test:ui:desktop
```

Para iniciar la UI web usa `npm run serve:renderer`: prepara automáticamente Orbita UI si falta su paquete compilado (declaraciones, bundle y CSS). Si aparece TS2307 para `orbita-ui` con errores NG1010 derivados, reinicia el servidor después de ese build; no cambies los imports a fuentes internas. `ng serve` directo no ejecuta esta preparación.

Para desarrollo simultáneo: `npm run watch:ui` y, tras el primer build, `npm run serve:renderer` en otra terminal si no está ocupado el puerto 4300. No recargar automáticamente Electron con sesiones activas. Órbita importa el paquete compilado mediante su API pública; el tema de la aplicación permanece en el consumidor, separado de Orbita UI.

## Instalador Windows v0.1.0

Generado e instalado localmente, sin firma ni publicación. [Build, instalación, persistencia y límites](docs/especificaciones/fase-09.md) · [rutas, SHA-256 y resultados](docs/validacion/release-0.1.0/README.md).

```powershell
npm.cmd run make
npm.cmd run inspect:release
```

## Ejecutar en Windows

Requiere Node.js 24 LTS (desde 24.15.0) y npm 11.16 o superior de la rama 11. Desde PowerShell:

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd start
```

Pulsa **+ Terminal** para abrir una shell real. Usa **Directorio…** para elegir dónde abrir las terminales siguientes; por defecto se usa tu directorio personal. Arrastra el título para mover la ventana o sus bordes para redimensionarla. Arrastra el fondo para desplazarte, haz zoom con la rueda sobre el fondo y pulsa **Encuadrar** para recuperar todas las ventanas. Dentro de una terminal, la rueda desplaza su historial. Electron puede descargar su binario en la primera ejecución.

En PowerShell compatible, los segmentos de ruta sobre el prompt abren un selector de carpetas y unidades con filtro. Explorar no cambia el directorio: pulsa **Ir a esta carpeta** para confirmarlo. Escape cierra el selector. La navegación requiere un prompt vacío confirmado por el shell y no envía comandos a procesos activos. Consulta el [estado y límites de Fase 08.1](docs/especificaciones/fase-08.1.md).

## Verificar

```powershell
npm.cmd run build
npm.cmd run test:spatial
npm.cmd run test:desktop
npm.cmd run test:terminal
npm.cmd run test:terminal:portable
npm.cmd run test:workspace-terminal
npm.cmd run test:directories
npm.cmd run test:persistence
npm.cmd run test:persistence:desktop
npm.cmd run test:benchmark
```

Las pruebas verifican la cámara, la geometría de las ventanas, sus gestos y el contenido interactivo, además del arranque y el layout en Electron.

`npm.cmd run start:terminal` sigue disponible como laboratorio de diagnóstico. Consulta la [guía de Fase 06](docs/especificaciones/fase-06.md) para probar la integración y la [Fase 05](docs/especificaciones/fase-05.md) para el motor PTY.

Órbita guarda la distribución y el último cwd confirmado por PowerShell/CMD, y abre nuevas shells al restaurarla, sin reanudar procesos ni repetir comandos. Consulta la [Fase 07](docs/especificaciones/fase-07.md) para el archivo, el respaldo y la restauración.

Consulta la [Fase 08](docs/especificaciones/fase-08.md) para el benchmark, los resultados y la prueba prolongada.

- [Árbol de archivos y catálogo de componentes](docs/arquitectura/estructura-del-proyecto.md)
- [Consolidación de arquitectura — Fase 04.1](docs/especificaciones/fase-04.1.md)
- [Resultados y recorrido manual de Fase 04](docs/especificaciones/fase-04.md)
- [Resultados y recorrido manual de Fase 03](docs/especificaciones/fase-03.md)
- [Resultados de Fase 02](docs/especificaciones/fase-02.md)
- [Resultados de Fase 01](docs/especificaciones/fase-01.md)
- [Índice de la documentación](docs/README.md)
- [Roadmap del MVP](docs/especificaciones/roadmap.md)
