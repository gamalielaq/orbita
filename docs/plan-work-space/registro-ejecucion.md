# Registro de ejecución — Project Workspace v0.2

## Preflight · 2026-12-17

- Checkout inicialmente limpio (`1ef738e`). Entrada del plan: `orbita_plan_completo.md` y cuatro archivos complementarios de esta carpeta. La F12 ya existe; se conserva su implementación y aceptación documentada.
- Windows x64, Node 24.18.0, npm 11.16.0, Git 2.42.0.windows.1, Angular 22.3.3, Electron 45.7.0. `npm run build`: pasó. Core (proyectos, layout, spatial, cwd): 25/25. `npm run test:ui`: 12/12.
- Pasaron `test:projects:desktop`, `test:desktop`, `test:workspace-terminal`, `test:directories`, `test:persistence:desktop` y `tests/clipboard-desktop.cjs` en Electron de desarrollo. Dos runners aislados no registran `projects:load`; el diagnóstico no impidió sus aserciones. El test de proyectos comprueba el rechazo de un emisor extraño.
- Diseños Stitch en `docs/template/`; se reutiliza el panel y los tokens ya integrados, sin trasladar Git a Orbita UI.

## F13 · Implementada y validada en desarrollo

- Inspección bajo demanda desde un ProjectId registrado. Git sigue siendo fuente de verdad; sin cambio del esquema de F12. Panel en `features/projects/project-git.ts`, contrato en `src/shared/git-api.ts`, ejecución en `src/core/git/git-repository.cts`, puente en Main/Preload. Se reutiliza el panel de proyectos de Orbita UI.
- Salida porcelain v2 NUL, referencias solo conocidas localmente, Git `switch` con argv y confirmación nativa; Main comprueba identidad del proyecto y Core revalida HEAD, rama destino y cambios antes de ejecutar. No hay fetch; no se cambia de rama sucia u ocupada ni se habilita el cambio con submódulos. Se neutralizan hooks/fsmonitor y se bloquean filtros externos (incluido LFS cuando hay rutas que lo usan). Detectar filtros en el destino requiere soporte `git check-attr --source`; si no existe, la mutación falla de forma conservadora.
- `npm run build` y `npm run build:desktop`: pasaron. `node --test dist/desktop/tests/git-repository.test.cjs`: 4/4 tras ajustar la detección de LFS (Git para Windows lo configura por defecto, incluso sin atributos en el repo). `npm run test:projects:desktop`: pasó, con inspección y cambio/cancelación desde la UI en repositorio temporal, confirmación inyectada y emisor ajeno rechazado. El aviso `app:get-version` del documento extraño es esperado. Pendientes: diálogo nativo manual y revisión visual/DPI; tampoco se certifica Git en todas las versiones.

## F14 · Implementada y validada en desarrollo

- Listado `worktree list --porcelain -z` desde el repositorio registrado. El formulario permite rama local libre o rama nueva desde HEAD o una rama local. Main solicita carpeta padre y confirma la ruta completa; Core verifica nombres Windows/Git, identidad del padre, rama/origen, ausencia del destino, límites de repositorio y falta de filtros activos en la rama origen. Mutaciones de F13/F14 comparten exclusión por directorio Git común. Sin `--force` ni limpieza automática de creaciones parciales.
- Abrir terminal vuelve a comprobar que el directorio real es la raíz de un worktree vivo del mismo repositorio. Conserva el ProjectId y el cwd de la terminal bajo F12; no crea un catálogo paralelo de worktrees. Los worktrees externos aparecen al actualizar.
- `npm run build` y `npm run build:desktop`: pasaron; `node --test dist/desktop/tests/git-repository.test.cjs`: 5/5. `npm run test:projects:desktop`: reporte fresco con Git real; creación de worktree desde formulario y PTY real con cwd confirmado al primer prompt. El diálogo y el selector usan adaptadores inyectados en este test. No se han medido DPI físico ni instalado un candidato.

## F15 · Implementada y validada en desarrollo

- Catálogo de producción v2 con migración no destructiva de v0.1. `workspace-collection.service.ts` coordina selector/guardado; Main valida el ámbito y el cierre, y `terminal-ipc` enriquece cada layout con cwd/shell por par workspace/marco. Se mantienen las vistas de espacios visitados y se ocultan con `inert` y visibilidad CSS. Detalles, límites y comandos en [F15](../especificaciones/fase-15.md).
- Compilación, 32/32 casos de Core y pruebas Electron de A/B, persistencia, proyectos, terminales, directorios y portapapeles pasaron. Se registraron ajustes al runner de persistencia y a la espera del repintado de la cámara. Pendientes transversales: DPI/manual y medición sostenida, instalación candidata.

## F16 · Implementada y validada en desarrollo

- Catálogo, selector y editor de perfiles, resolución de cwd/argv en Main/Core y referencias persistentes por workspace. Git Bash añadido a las shells integradas detectadas. El arranque de un perfil personalizado restaurado es explícito. Ver [F16](../especificaciones/fase-16.md) para comandos y resultados.

## F17 · Implementada y validada en desarrollo

- Lanzador de OpenCode, Codex y Pi, selección de perfil y proyecto/worktree, detección Windows y rutas explícitas. La PTY ejecuta el agente directamente; el perfil aporta la política de directorio. El catálogo de lanzador solo guarda preferencias y rutas. Los marcos restaurados esperan inicio explícito.
- Compilación y Core (2/2) pasaron. El fixture Electron verificó argv/cwd, dos PTY independientes, salida 17, alternancia y restauración manual. Los tres agentes reales se probaron mediante el flujo del lanzador con el runner de portapapeles y directorios aislados; no se enviaron prompts al proveedor local de prueba. Ver [F17](../especificaciones/fase-17.md).

## F18 · Implementada y validada en desarrollo

- Configuración accesible desde el rail. Preferencias versionadas en `settings.json` con recuperación en solo lectura. Tema claro/oscuro/sistema, cuadrícula, workspace inicial, ancho de panel y perfil por defecto para espacios nuevos, tipografía e historial de terminal. Se reutilizan los catálogos F16/F17 y Orbita UI sin cambios en su API.
- `npm run build`, `test:settings` (2/2), `test:settings:desktop`, smoke del escritorio, workspaces y fixture CLI pasaron. El primer smoke detectó la inyección de estilos de la librería en el documento demo; Configuración solo se monta en el workspace de producción y el smoke posterior pasó sin ampliar CSP. Ver [F18](../especificaciones/fase-18.md).
- **Siguiente acción:** F19, validar integralmente y generar candidato local e instalador si se cumplen los criterios. No modificar la instalación existente.

## F19 · Preparada como candidato local 0.2.0

- Reanudación autorizada para completar únicamente la fase pendiente. Leído íntegramente el plan consolidado y sus cuatro complementos, registro, roadmap, AGENTS y especificaciones F15–18. `docs/orbita-v0.2-plan/` no existe; la fuente vigente es `docs/plan-work-space/`.
- El working tree contiene las implementaciones F13–18 y cambios previos sin commit; se preservan. Estado inicial guardado en `dist/release-0.2.0-validation/initial-status.txt`.
- Baseline `npm run build`: exit 0. Core inicial 38/38 y Orbita UI 12/12. Final: build de producción, Core 40/40, npm pack/consumidor público y UI nativa pasaron. Se preservaron los fallos iniciales de gestos, perfiles y OpenCode; no se sustituyó su historial por el último éxito.
- El runner estricto descubrió `0xC0000409` al cerrar el primer EXE. Se añadió drenaje acotado en Core y barrera de quit en Main, sin modificar node-pty/clipboard. El candidato regenerado pasó las pruebas esenciales con exit 0, incluidos proceso hijo, ocho cierres inmediatamente tras crear PTY, preferencias, lanzador y Git/worktrees.
- Perfiles: corregidos únicamente los selectores del harness (clase compartida con el lanzador) y espera de carga inicial. Nuevo test Git del EXE compara rutas canónicas, no separadores textuales. Migración fixture prueba una edición real antes de exigir el JSON v2: leer/cerrar sin cambios evita escribir por diseño.
- Benchmark final de 1/4/8: 100 líneas por PTY, seis rondas por escenario sin pérdidas y con IDs/cuadrícula conservados; RSS máximo de Electron 494,4/591,0/678,9 MiB, CPU media de las muestras 3,29/6,00/8,70%. No incluye shells y no es soak prolongado. DPI forzado 125% pasó; no sustituye DPI físico.
- Versión app/lock 0.2.0, Orbita UI 0.1.0. Dependencias sin cambios. Auditoría runtime 0; tooling mantiene 7 alertas (6 moderate/1 high), sin fix forzado. Windows 10 x64 19045; Electron 45.7.0, Node embebido 24.23.0/ABI150/NAPI10, recursos ConPTY unpacked ejercitados.
- `npm run make:candidate`: salida aislada `out/v0.2.0`, sin sobrescribir la instalación/artefactos 0.1.0. Primer make superó el presupuesto de la herramienta mientras Squirrel continuaba; make final exit 0. Setup `Orbita-0.2.0-Setup.exe`: 164393984 bytes, SHA-256 `c771c8943b3dabadd55dafbf5d50ff9c48b33667370e069d1275d5717c57f833`, NotSigned. La inspección final compara el runtime con el build actual.
- EXE sin Node/npm en PATH y migración v0.1 con userData fixture pasaron. Portapapeles mediante lanzador real: PowerShell/CMD/OpenCode/Codex/Pi; el reintento completo pasó tras un OpenCode inicial en blanco. No se enviaron prompts de pago ni se modificó autenticación/configuración global.
- [F19: uso, build y backup](../especificaciones/fase-19.md) · [matriz, comandos, fallos y artefactos](../validacion/release-0.2.0/README.md). No hubo stage, commit, publicación, firma, instalación o desinstalación.
- Seguimiento de desarrollo TS2307/NG1010: el renderer resolvía exclusivamente `dist/orbita-ui`, pero serve/watch no preparaban un output ausente. Se agregó guard para compilar con Angular oficial solo si faltan manifest/declaraciones/bundle/CSS; no cambia los imports públicos ni interfiere con watch listo. `test:ui:prerequisite` 4/4, bootstrap real en output temporal y build de producción pasaron. Si el servidor conserva el error, reiniciarlo con `npm run serve:renderer`. No se regeneró el candidato: ajuste de scripts de desarrollo, sin cambios de runtime.
- **Siguiente acción:** revisión manual en perfil aislado y, solo en VM/entorno autorizado, instalación limpia/actualización/desinstalación desde datos fixture. No ejecutar Setup ni abrir el candidato sin `--user-data-dir` aislado sobre los datos reales. Pendientes ACL, lectores de pantalla, DPI/multimonitor físicos, soak y toolchain audit. Las fases 12–19 no necesitan rehacerse para continuar desde este checkpoint.
