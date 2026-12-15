# Fase 04.1 — Consolidación de la arquitectura

## Resultado

`main.ts` inicia Angular con `bootstrapApplication(App, appConfig)`. `App` conserva el selector `workspace-root` de `index.html` y aloja `<application-shell>`. `ApplicationShell` conserva las cinco zonas del layout. `SpatialWorkspace` coordina la cámara y las ventanas dentro del dominio `workspace/`; el motor y sus contratos no cambiaron.

El [inventario de estructura](../arquitectura/estructura-del-proyecto.md) enumera todos los archivos y los seis componentes standalone. La [decisión ADR-008](../decisiones/decisiones-iniciales.md) recoge la separación entre raíz, layout, workspace y funcionalidades. `features`, `core` y `shared` dentro de Angular son convenciones para cuando exista código que las necesite; no se crearon carpetas vacías. La futura interfaz de terminal se ubicará en `app/features/terminal/`. Los contratos IPC permanecen en `src/shared/`.

## Cambios de archivos

| Acción | Archivos o rutas |
| --- | --- |
| Creados | `src/renderer/app/{app.ts,app.html,app.scss,app.config.ts}` y este registro. |
| Trasladados | `app/shell/` → `app/layout/application-shell/` (`application-shell.ts`, `application-shell.html`, `_shell.scss`). |
| Trasladados | `app/workspace-viewport/` → `app/workspace/viewport/` (`workspace-viewport.ts`, `workspace-viewport.html`, `_workspace-viewport.scss`). |
| Trasladados | `app/spatial/` → `app/workspace/spatial/` (`camera.ts`, `canvas-input.ts`). |
| Trasladados | `app/windows/spatial-workspace.ts` → `app/workspace/spatial-workspace.ts`. |
| Trasladados | Los otros cinco archivos de `app/windows/` → `app/workspace/windows/`: `spatial-window-frame.ts`, `window-manager.ts`, `window-geometry.ts`, `demo-window-content.ts` y `_spatial-window.scss`. |
| Modificados | `src/renderer/main.ts`, `src/renderer/styles.scss`, las importaciones de los archivos trasladados y el selector del shell. En pruebas, solo los imports de `tests/spatial.test.cts` y la consulta del host de layout en `tests/desktop-smoke.cts`. |
| Documentación | `AGENTS.md`, `README.md`, `docs/README.md`, arquitectura, inventario, roadmap y registro de decisiones. |
| Eliminados | Directorios vacíos de las rutas anteriores y cuatro `.js` obsoletos generados en `dist/desktop/src/renderer/app/`. Los archivos fuente trasladados existen una sola vez. |

## Decisiones y límites

- La estructura coincide con la solicitada. `app.config.ts` declara una configuración sin providers adicionales porque no existían providers globales propios que trasladar. No se añadió Router.
- `app.scss` solo da tamaño al host raíz; se importa desde la hoja externa `styles.scss`, igual que los parciales de dominio. Esto conserva la CSP de Electron y permite estilizar contenido proyectado y dinámico sin introducir estilos inline. El tema, las variables y el reset siguen en `styles.scss`.
- Los patrones de entrada y compilación existentes ya incluyen la nueva estructura, así que no fue necesario modificar `angular.json`, los `tsconfig` ni `index.html`. No se modificaron dependencias, IPC ni los procesos de Electron.

## Verificaciones

En Windows 10 x64 con Electron 45.7.0 se ejecutaron `npm.cmd run build`, `npm.cmd run test:spatial` (8 pruebas) y `npm.cmd run test:desktop` antes y después de la reorganización. Pasaron sin retirar aserciones ni reducir cobertura. En Electron se conservó el arranque offline, el puente aislado, el tamaño del shell, el pan y zoom, el encuadre y la creación, manipulación, enfoque y cierre de ventanas con contenido interactivo. No se hizo una comparación visual manual ni se probaron otros sistemas o escalados de pantalla.
