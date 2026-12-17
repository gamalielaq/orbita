# Fase 17 — Lanzador CLI

Desde **Agente CLI** elige OpenCode, Codex o Pi, el perfil de terminal y, si corresponde, un proyecto o worktree. Órbita comprueba disponibilidad y abre una PTY dedicada con ese directorio inicial. El perfil proporciona la política de directorio; se ejecuta el agente directamente. La sesión indica inicio, ejecución, salida o error del proceso. La disponibilidad no comprueba autenticación ni cuota.

Main permite seleccionar un ejecutable local o usar la detección desde las entradas absolutas de PATH. Para los wrappers `.cmd`/`.ps1` admitidos se comprueba nombre y manifiesto npm, y Node recibe la entrada reconocida como argumento separado. No se ejecuta el wrapper ni se construye un comando de shell a partir del contexto. Si falta la ruta configurada, el lanzador mantiene el estado de indisponibilidad hasta que se corrija o se vuelva a usar PATH.

`terminal-agents.json` guarda rutas y la última selección de agente/perfil. El layout guarda el identificador del agente y el directorio; al reabrir, el marco espera **Iniciar agente CLI**. No se guardan conversaciones, credenciales, argumentos de sesión ni datos de salida.

## Validación ejecutada

- Windows x64, Electron 45.7.0: `npm run build` y `npm run test:agents` (2/2). `npm run test:agents:desktop`: fixture npm real sin ejecutar el wrapper, ruta con espacios, argv/cwd efectivos, dos PTY distintas, exit 17, cambio de workspace y restauración sin arranque automático.
- `ORBITA_TEST_LAUNCHER=1` con `electron tests/clipboard-desktop.cjs` en desarrollo: **OpenCode 1.18.35, Codex 0.163.0 y Pi 1.5.0** abrieron desde el lanzador, en una PTY en el directorio temporal esperado. El borrador multilínea pudo inspeccionarse o editarse y no se solicitó respuesta al proveedor local de prueba de Codex. PowerShell y el menú de portapapeles también pasaron.
- Claude Code es opcional y no estaba en PATH. No se ejecutaron pruebas de autenticación, distribución o instalación de F17. La selección explícita de ruta se cubre en Core; el diálogo nativo manual queda para la validación integral.
