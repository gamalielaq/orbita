# Archivos de esta intervención

Lista acotada a Orbita UI; el repositorio contiene además cambios previos/concurrentes que no se atribuyen a esta entrega.

## Creados

### Librería

```text
projects/orbita-ui/
  package.json
  tsconfig.lib.json
  tsconfig.spec.json
  README.md
  CHANGELOG.md
  styles/neutral.css
  src/public-api.ts
  src/lib/contextual-panel/contextual-panel.ts
  src/lib/contextual-panel/contextual-panel.html
  src/lib/contextual-panel/contextual-panel.css
  src/lib/contextual-panel/contextual-panel.spec.ts
  src/lib/icon-button/icon-button.ts
  src/lib/icon-button/icon-button.css
  docs/contextual-panel.md
  docs/icon-button.md
  docs/tokens.md
```

Los componentes de ejemplo del generador se eliminaron antes de implementar los dos componentes reales; no eran archivos preexistentes del usuario.

### Consumidor, pruebas y herramientas

```text
src/renderer/styles/themes/_orbita-ui.scss
tests/fixtures/orbita-ui-consumer/main.ts
tests/fixtures/orbita-ui-consumer/index.html
tests/fixtures/orbita-ui-consumer/tsconfig.json
tests/orbita-ui-desktop.cts
scripts/verify-ui-package.cjs
scripts/run-ui-desktop.cjs
scripts/check-ui-watch.cjs
scripts/check-ui-electron-package.cjs
```

### Documentación

- `CHANGELOG.md` del proyecto, separado del de la librería.
- `docs/arquitectura/orbita-ui.md`.
- `docs/validacion/orbita-ui/`: informe, esta lista, registros JSON/logs y tres capturas.

## Modificados

| Archivos | Motivo |
| --- | --- |
| `AGENTS.md` | Siete reglas permanentes y procedimiento de Orbita UI, conservando las anteriores. |
| `README.md` | Entrada, comandos y flujo de consumo/watch. |
| `angular.json` | Library oficial, consumidor de tests y exclusión de prebundle para watch. |
| `package.json`, `package-lock.json` | Build/watch/pack/tests; Vitest y jsdom exclusivamente dev. Sin cambiar versiones runtime existentes. |
| `tsconfig.renderer.json` | Alias público al paquete compilado, no a fuentes; no se añade a Main/Preload. |
| `src/renderer/styles.scss` | Importar el adaptador de tema del consumidor. |
| `src/renderer/app/layout/application-shell/application-shell.ts` | Modelos de presentación, coordinación de panel y límites de espacio. |
| `src/renderer/app/layout/application-shell/application-shell.html` | Consumo por API pública, cabecera propia y workspace estable. |
| `src/renderer/app/layout/application-shell/_shell.scss` | Reserva de columna y estilos de la cabecera consumidora. |
| `src/renderer/app/layout/navigation-rail/navigation-rail.ts` | Acción Projects, estado expandido y disponibilidad según documento. |
| `scripts/check-release-install.cjs` | Copiar también `projects/` en el build limpio futuro. |
| `tests/desktop-smoke.cts` | Snapshot exacto del clipboard existente y exclusión del panel en demo CSP estricto. |
| `tests/release-desktop.cjs` | Selector de estado específico, compatible con el aviso de portapapeles. |
| `tests/workspace-persistence-desktop.cts` | Estado antes de startup/autosave y selector de estado específico. |
| `tests/workspace-terminal-desktop.cts` | Baseline actual de PTYS después de cd, manteniendo comparación completa durante gestos. |
| `docs/README.md` | Índice de librería/arquitectura/validación. |
| `docs/arquitectura/arquitectura-visual.md` | Nuevo consumidor y separación del tema. |
| `docs/arquitectura/estructura-del-proyecto.md` | Ubicación de librería, tema y fixtures. |
| `docs/decisiones/decisiones-iniciales.md` | ADR-016. |
| `docs/especificaciones/roadmap.md` | Entrega UI autorizada, sin cerrar otros pendientes. |

## Generados, no fuentes

- `dist/orbita-ui/`: APF de producción.
- `dist/orbita-ui-0.1.0.tgz`: distribución local.
- `dist/orbita-ui-consumer/`: aplicación neutra del tarball.
- `dist/orbita-ui-validation/`: logs, perfiles auxiliares de consumo, watch y copia Electron aislada.

Main, Preload, contratos IPC y fuentes de terminal/portapapeles no se editaron por esta intervención. Se observaron cambios externos en algunos de ellos durante el trabajo; no se restauraron ni sobrescribieron. No se realizaron commits ni cambios de stage.
