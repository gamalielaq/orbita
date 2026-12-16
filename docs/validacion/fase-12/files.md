# Archivos de F12

Inventario de esta intervención, no del diff global: ya existían cambios y el índice se modificó externamente durante el trabajo. No se hizo staging ni commit y no se restauraron cambios ajenos.

## Creados

```text
src/shared/project-api.ts
src/core/filesystem/local-directory.cts
src/core/projects/project-validation.cts
src/core/projects/project-directory.cts
src/core/projects/git-detector.cts
src/core/projects/project-manager.cts
src/core/persistence/project-store.cts
src/main/project-ipc.cts
src/renderer/app/features/projects/project.service.ts
src/renderer/app/features/projects/project-editor.ts
src/renderer/app/features/projects/project-list.ts
src/renderer/app/features/projects/projects-workspace.ts
src/renderer/app/features/projects/_projects.scss
tests/projects.test.cts
tests/projects-desktop.cts
tests/projects-packaged.cjs
scripts/run-projects-desktop.cjs
scripts/check-projects-package.cjs
docs/especificaciones/fase-12.md
docs/arquitectura/proyectos-locales.md
docs/validacion/fase-12/README.md
docs/validacion/fase-12/files.md
```

Además: evidencias copiadas a esta carpeta y salidas ignoradas bajo `dist/phase-12-validation/` (builds, perfil de pruebas externo, paquete Electron aislado y logs). Los perfiles temporales usados por los tests no son datos del usuario.

## Modificados de forma dirigida

```text
AGENTS.md
README.md
CHANGELOG.md
package.json
docs/README.md
docs/especificaciones/roadmap.md
docs/decisiones/decisiones-iniciales.md
docs/arquitectura/estructura-del-proyecto.md
docs/arquitectura/arquitectura-visual.md
docs/arquitectura/orbita-ui.md
src/shared/desktop-api.ts
src/shared/terminal-api.ts
src/preload/index.cts
src/main/index.cts
src/main/terminal-ipc.cts
src/main/workspace-ipc.cts
src/core/terminal/directory-listing.cts
src/core/terminal/powershell-directory.cts
src/core/terminal/session-manager.cts
src/renderer/app/features/terminal/terminal-view.ts
src/renderer/app/workspace/spatial-workspace.ts
src/renderer/app/layout/application-shell/application-shell.ts
src/renderer/app/layout/application-shell/application-shell.html
src/renderer/app/layout/shell-header/shell-header.ts
src/renderer/app/layout/shell-header/shell-header.html
src/renderer/styles.scss
tests/desktop-smoke.cts
```

No se modificaron componentes/API/tokens/versiones de Orbita UI, `terminal-clipboard.ts`, `clipboard-text.ts`, la lógica OnIdle de pegado, CSP/BrowserWindow, plantillas Stitch, lockfile, instalador ni aplicación instalada. El cambio de PowerShell es solo la composición de argumentos iniciales y su llamada desde SessionManager; no se alteró su script de portapapeles.
