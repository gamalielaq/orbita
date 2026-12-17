# Archivos de esta intervención F19

No atribuir el diff completo a F19: F13–18 ya estaban implementadas y sin commit al comenzar. Se conserva `initial-status.txt`. No se hizo stage, commit, reset, limpieza o restauración de cambios ajenos.

## Nuevos en F19

- `scripts/make-v02-candidate.cjs`: Forge/Squirrel aislado, inspección y manifest SHA-256.
- `tests/release-v02-benchmark.cts`: producción Main, muestras 1/4/8 PTY, alternancia/salida/cuadrículas.
- `tests/release-v02-projects.cjs`: Git/worktrees reales de fixture en EXE, terminal y restauración.
- `tests/release-v02-start-close.cjs`: ocho cierres inmediatamente tras create, exit real 0.
- `tests/release-v02-upgrade.cjs`: migración v0.1 en EXE sin modificar sus bytes originales.
- `tests/terminal-shutdown.test.cts`: invariant de propiedad, cierre idempotente y espera acotada sin cargar el addon en el runner Node.
- `docs/especificaciones/fase-19.md` y esta carpeta de validación, con capturas/logs/manifests.

## Modificados de forma dirigida en F19

- `src/core/terminal/session-manager.cts`: retiradas nativas y `drain`, sin alterar protocolos de entrada/clipboard.
- `src/main/terminal-ipc.cts`: shutdown privado de sesiones propias, no una nueva capacidad del renderer.
- `src/main/index.cts`: barrera de quit hasta completar drenaje.
- `tests/release-desktop.cjs`: cierre comprobado por exit code, versión dinámica y ejecución opcional de entrada de desarrollo.
- `tests/terminal-profiles-desktop.cts`: esperar página inicial y acotar selectores al editor, no al diálogo del lanzador.
- `tests/settings-desktop.cjs` / `tests/agent-launcher-desktop.cjs`: aceptar EXE candidato como argumento, conservando modo desarrollo.
- `tests/git-repository.test.cts`: caso de renombrado preparado y nombre semejante a cabecera. Git ya usa `--no-renames`; no se cambió su parser para solucionar un problema inexistente.
- `forge.config.cjs`: nombre del Setup a partir de la versión de la app.
- `package.json` / `package-lock.json`: versión app 0.2.0 y scripts de candidato/benchmark; sin cambios de dependencias.
- `scripts/inspect-release.cjs`: versión/ruta parametrizadas, compatibilidad de inspección 0.1.0 y comparación opcional de runtime con build.
- `AGENTS.md`, `README.md`, `CHANGELOG.md`, índice documental, roadmap, registro de ejecución, decisiones y arquitectura visual/estructura.

No se modificaron componentes/tokens/API/versiones de Orbita UI, las plantillas Stitch, el código del portapapeles ni la aplicación/Setup anteriores. Las implementaciones F13–18 preexistentes se preservan; solo los ajustes anteriores se añadieron sobre ellas. Los fixtures realizan operaciones Git exclusivamente en TEMP; no se hicieron commits en este repositorio.

Artefactos ignorados de build en `out/v0.2.0` y `dist/release-0.2.0-validation`, no incorporados al índice. El JSON de artefactos y la inspección identifican exactamente el binario validado.
