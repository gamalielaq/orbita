# Fase 17 — Lanzador CLI

Desde el botón superior **Agentes CLI** se abre el panel de terminales de agentes del espacio actual. **Nuevo agente** abre el lanzador existente para elegir OpenCode, Codex o Pi, el perfil de terminal y, si corresponde, un proyecto o worktree. Órbita comprueba disponibilidad y abre una PTY dedicada con ese directorio inicial. El perfil proporciona la política de directorio; se ejecuta el agente directamente. La sesión indica inicio, ejecución, salida o error del proceso. La disponibilidad no comprueba autenticación ni cuota. Los accesos al lanzador en otros contextos conservan su formulario.

Main permite seleccionar un ejecutable local o usar la detección desde las entradas absolutas de PATH. Para los wrappers `.cmd`/`.ps1` admitidos se comprueba nombre y manifiesto npm, y Node recibe la entrada reconocida como argumento separado. No se ejecuta el wrapper ni se construye un comando de shell a partir del contexto. Si falta la ruta configurada, el lanzador mantiene el estado de indisponibilidad hasta que se corrija o se vuelva a usar PATH.

`terminal-agents.json` guarda rutas y la última selección de agente/perfil. El layout guarda el identificador del agente y el directorio; al reabrir, el marco espera **Iniciar agente CLI**. No se guardan conversaciones, credenciales, argumentos de sesión ni datos de salida.

## Evidencia histórica del lanzador, anterior al panel superior

- Windows x64, Electron 45.7.0: `npm run build` y `npm run test:agents` (2/2). `npm run test:agents:desktop`: fixture npm real sin ejecutar el wrapper, ruta con espacios, argv/cwd efectivos, dos PTY distintas, exit 17, cambio de workspace y restauración sin arranque automático.
- `ORBITA_TEST_LAUNCHER=1` con `electron tests/clipboard-desktop.cjs` en desarrollo: **OpenCode 1.18.35, Codex 0.163.0 y Pi 1.5.0** abrieron desde el lanzador, en una PTY en el directorio temporal esperado. El borrador multilínea pudo inspeccionarse o editarse y no se solicitó respuesta al proveedor local de prueba de Codex. PowerShell y el menú de portapapeles también pasaron.
- Claude Code es opcional y no estaba en PATH. No se ejecutaron pruebas de autenticación, distribución o instalación de F17. La selección explícita de ruta se cubre en Core; el diálogo nativo manual queda para la validación integral.

## Panel superior de agentes

Referencia usada: contenido anterior de `docs/template/code.html`, segundo popover de «Floating Workspace (Paneles abiertos)», situado a la derecha. La adaptación toma su ancho de **320px**, radio exterior de 20px, padding/gap de 10px, tarjeta de resumen interior de 14px, bloque de filas y pie con acciones. Usa los tokens de Órbita, Geist/Geist Mono y Material Symbols locales; mantiene el tema claro y ajusta el tamaño al viewport. Los otros paneles/terminales de la referencia no se rediseñan en este ajuste.

### Comportamiento acordado

- El botón superior abre un **Popover conectado no modal**, alineado `bottom-end` al disparador. Clic exterior/Escape lo cierran y el teclado/foco se delegan a la infraestructura existente. No bloquea el lienzo ni reserva una columna.
- El disparador muestra el número de **terminales CLI de agentes en ejecución en el espacio actual**. No es un contador global, de agentes instalados ni de actividad de un modelo. Al cambiar de espacio usa sus vistas reales, sin restaurar espacios no visitados.
- «Agentes activos» resume cuántas terminales están en ejecución y cuántas terminales de agentes existen en ese espacio. Las filas incluyen también las finalizadas, con error o pendientes de inicio; el estado distingue cada caso. Un estado pendiente nunca se convierte en ejecución por abrir este panel.
- Cada fila muestra el agente real OpenCode/Codex/Pi y el proyecto o directorio conocido, con el título/directorio completo accesible. No se copian Claude, review-bot, modelos, tokens/min ni costes ficticios de la plantilla.
- Seleccionar una fila cierra el Popover, selecciona/apila su marco y enfoca su terminal existente, sin crear procesos, iniciar un agente restaurado, cambiar de espacio ni modificar cámara, tamaño o posición de los marcos. El resaltado corresponde al marco seleccionado.
- El estado vacío ofrece **Nuevo agente**, que cierra el Popover y abre el mismo `AgentLaunchDialog` existente. Conserva agente/perfil preferidos, detección y selección nativa de ejecutable/PATH, perfil de terminal, proyecto y worktree. La creación solo ocurre al confirmar el formulario.
- **Pausar** y **Permisos** permanecen visibles, deshabilitados y con explicación de pendiente, según lo acordado. No se añaden controles de procesos ni cambios de permisos de Electron/sistema.

### Capas y conservación de sesiones

`features/terminal/agent-panel.{ts,html,scss}` presenta entradas tipadas recibidas del Shell y emite intenciones de enfoque/lanzamiento. `TerminalView.agentState` expone una proyección de solo lectura de su agente, estado, cwd y proyecto; `TerminalSlot` y `SpatialWorkspace.agentEntries()` la relacionan con el marco. `ApplicationShell` compone exclusivamente las entradas del espacio activo. No hay polling, lectura de procesos ajenos, análisis de salida de terminal ni nuevos IPC, esquemas, dependencias o datos persistidos.

Solo se listan las terminales dedicadas identificadas por el flujo de agentes de Órbita. No se intenta detectar agentes ejecutados manualmente dentro de una shell general. «En ejecución» describe el estado conocido de la terminal, no que un proveedor esté generando una respuesta.

El panel reutiliza `PopoverDirective`. `AgentLaunchDialog` añade apertura programática con retorno de foco explícito y disparador opcional, conservando el disparador por defecto para sus otros consumidores. Su showModal/close/Escape y retorno de foco pasan por `ModalPanelDirective`; la X utiliza ese mismo mecanismo. Las respuestas antiguas de carga/worktrees se descartan al cerrar o destruir su propietario. No se duplica el formulario de lanzamiento ni se cambia Main/Core o el arranque explícito tras restaurar.

### Pendientes y verificación

- [ ] Definir e implementar **Pausar agentes**, antes de habilitar ese botón.
- [ ] Definir la pantalla/contrato de **Permisos**, antes de habilitar su acción.
- [ ] Comprobar posteriormente apertura/cierre/retorno de foco, viewport compacto, cambio de espacio, actualización de estados, enfoque y conservación de PTY, y lanzamiento por perfil/proyecto/worktree.
- [ ] Adaptar los recorridos de escritorio que todavía abren el formulario directamente desde el botón superior: ahora deben pasar por **Nuevo agente**.

**No se ejecutaron pruebas, compilaciones, validaciones automatizadas ni empaquetado para esta adaptación**, conforme a la indicación vigente. La evidencia histórica anterior corresponde al lanzador previo y no valida este panel ni su integración nueva.
