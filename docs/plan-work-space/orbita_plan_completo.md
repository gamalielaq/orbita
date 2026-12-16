<!-- Archivo: 00-ejecucion.md -->

# Contrato de ejecución autónoma
Ejecutar todas las fases 12–19 en orden, en una sola tarea, sin solicitar aprobación rutinaria entre ellas. No confundir autonomía con ausencia de controles. Leer AGENTS.md, documentación, git status, scripts, versiones y código real. Preservar cambios concurrentes y no hacer reset, clean, stash, checkout destructivo ni sobrescribir trabajo ajeno. No crear commits ni modificar stage salvo autorización expresa.

## Preflight obligatorio
- Inventariar Angular/Electron, main/preload/core/shared/renderer, librería APF, shell, lienzo, PTY, persistencia, protocolos, build y pruebas. Confirmar rutas y versiones reales; el informe anterior indica Orbita UI 0.1.0, Angular 22 y 12 pruebas, no una garantía de estado actual.
- Identificar documentación existente y reconciliar este plan con ella. Registrar divergencias y decisiones. Verificar plantillas Stitch y tokens locales. No descargar fuentes ni dependencias innecesarias.
- Ejecutar baseline reproducible: build librería, renderer, desktop y pruebas relevantes. Registrar comandos, resultados, fallos e intermitencias; no declarar verde por reintentos selectivos.
- Si existe un bloqueo de seguridad, pérdida de datos, incompatibilidad crítica o regresión no aislable, detener la fase dependiente y reportar. Para decisiones reversibles, elegir la opción mínima coherente y documentarla. No pedir aprobación por nombres de archivos o detalles ordinarios.

## Bucle por fase
Leer especificación → contrastar código → actualizar estado a en implementación → implementar verticalmente → pruebas unitarias/integración/Electron pertinentes → revisar diff y dependencias → documentar evidencia → marcar completada solo si cumple aceptación. Continuar automáticamente. Si falta una herramienta externa, probar con fixtures y marcar la prueba real como pendiente, nunca simular éxito. No ocultar fallos preexistentes.

## Límites
No desarrollar Assistant, Connect, Project Intelligence, modelos API, orquestación, automatizaciones, editor o explorador general. No crear infraestructura especulativa. No ampliar Orbita UI salvo necesidad demostrada. No modificar configuración global de Git, shell o autenticación de agentes. No publicar ni firmar con credenciales no autorizadas. No reinstalar sobre la instalación del usuario sin permiso.

## Entrega
Roadmap y registro actualizados, resumen por fase, decisiones, archivos, pruebas exactas, fallos y limitaciones, instrucciones de uso y build, artefactos locales verificables y SHA256. Si el entorno impide empaquetar, entregar lo validado y explicar el bloqueo. No afirmar que todo se completó si alguna aceptación sigue pendiente.


---

<!-- Archivo: 01-roadmap.md -->

# Roadmap v0.2.0
| Fase | Resultado | Dependencia | Estado inicial |
|---|---|---|---|
| 10 | Estabilización por uso real | transversal | continuo |
| 11.1 | Arquitectura | — | análisis aprobado |
| 11.2 | Orbita UI 0.1.0 | 11.1 | implementado según informe; intermitencias pendientes |
| 12 | Registro de proyectos | 11.2 | pendiente |
| 13 | Repositorios, ramas y estado | 12 | pendiente |
| 14 | Worktrees | 13 | pendiente |
| 15 | Workspaces independientes | 12–14 | pendiente |
| 16 | Perfiles de terminal | 15 | pendiente |
| 17 | Lanzador CLI | 16 | pendiente |
| 18 | Preferencias y configuración | 12–17 | pendiente |
| 19 | Validación y paquete local | 12–18 | pendiente |

Estados: pendiente, análisis, implementación, validación, completada, bloqueada. Mantener evidencia y siguiente acción por fase. No borrar fases históricas. La numeración es la acordada; si hay colisión con documentos anteriores, reconciliar conservando historial.

## Visión posterior (fuera de alcance)
Spatial Terminal → Project Workspace → Assistant (sesiones CLI de escritorio) → Connect (móvil) → Intelligent Workspace (modelos directos, Project Intelligence) → Orchestration → Automation → Ecosystem. Project Intelligence futuro: índice local incremental, referencias verificables y separación por worktree; no implementarlo ahora. Selector futuro de cuentas/modelos gratuitos/locales sujeto a capacidades y políticas de proveedores; no transferir contexto automáticamente.


---

<!-- Archivo: 02-arquitectura.md -->

# Arquitectura y modelo de dominio
## Principios
Angular standalone y signals donde encajen con el código actual. Electron main/core poseen filesystem, Git y PTY; preload expone contratos mínimos; renderer presenta y coordina. Reutilizar mecanismos existentes. No imponer una arquitectura nueva por estética ni crear carpetas vacías. Servicios pequeños por responsabilidad, tipos explícitos, estado derivado en vez de duplicado. Dependencias hacia contratos, nunca hacia componentes UI desde core.

## Modelo conceptual (ajustar nombres al código)
- Project: id estable, nombre, directorio raíz canónico, timestamps, metadatos opcionales. No requiere Git.
- Repository: identidad de repositorio Git descubierto, raíz, common git dir cuando sea viable, capacidades. Un proyecto puede no tener repositorio; v0.2 soporta repositorio principal y detecta límites de repositorios anidados sin prometer gestión completa de monorepos multi-repo.
- Worktree: identidad vinculada a repo y ruta real, HEAD, rama nullable, flags de Git. Git es fuente de verdad; no duplicar como estado persistido autoritativo.
- Workspace: id, nombre, proyecto activo opcional, ventanas, cámara, preferencias de panel, referencias a contextos. Puede contener terminales de distintos proyectos o sin proyecto. Un proyecto puede aparecer en varios workspaces.
- SpatialWindow: id estable, tipo, geometría mundial, z-order, referencia de sesión; no confundir con proceso.
- TerminalProfile: id, nombre, ejecutable/shell, argumentos tipados, cwd policy, preferencias permitidas.
- TerminalSession: id de ejecución, workspace/window id, cwd conocido, perfil, estado, proceso. El proceso vive fuera del ciclo de vida de la vista. No persistir PID como sesión recuperable.
- LaunchDescriptor: agente CLI, ejecutable detectado/configurado, argumentos, perfil y contexto. No representa una sesión de chat ni credenciales.

## Estructura orientativa
```
projects/orbita-ui/              # existente, API pública
src/shared/                     # contratos serializables
src/core/                       # servicios Node según estructura real
  projects/ git/ workspaces/ terminal/ launch/ persistence/
src/main/ipc/                   # handlers estrechos
src/preload/                    # bridge tipado
src/renderer/app/
  layout/                       # shell, rail, coordinación de paneles
  workspace/                    # lienzo, cámara, ventanas existentes
  features/
    projects/ git/ workspaces/ terminal/ launcher/ settings/
  shared/                       # UI específica de aplicación, no duplicar Orbita UI
src/renderer/styles/            # tokens y temas existentes
```
No mover todo el repositorio para ajustarlo a este dibujo. Mantener lógica de dominio separada de presentación; no crear un servicio gigante de Project Workspace.

## Estado y ciclo de vida
Shell controla panel activo, modo y espacio reservado; panel genérico emite intenciones. Workspace store coordina identidad activa y layouts. Project store mantiene catálogo; Git service obtiene snapshots con invalidación. Terminal manager mantiene procesos vivos al cambiar workspace. Vistas ocultas no deben perder salida: conservar montaje cuando sea viable o usar buffer/snapshot acotado con reenganche sin pérdida; medir memoria. No redimensionar PTY a cero al ocultar. El zoom es visual; solo cambios reales de dimensiones de terminal alteran filas/columnas.

## Contratos orientativos
`projects.list/register/update/remove/validate`, `git.inspect/listBranches/status/switchBranch/listWorktrees/createWorktree`, `workspaces.list/create/update/remove/activate`, `profiles.list/save/remove`, `launcher.detect/launch`, `settings.read/update`. Adaptar a bridge existente. Respuestas discriminadas éxito/error con códigos estables; eventos de estado con IDs y revisión para evitar carreras. Cancelación o descarte de resultados obsoletos al cambiar contexto. No exponer exec genérico.

## Escalabilidad
Consultas Git bajo demanda, cache corta invalidable, debounce de cambios, concurrencia acotada, no escanear todo el disco. No indexación semántica. Medir 1/4/8 terminales y varios workspaces; no inventar umbrales de rendimiento sin baseline. Separar datos persistidos de datos derivados y runtime. Mantener extensión futura por tipos de ventana y adaptadores CLI sin construir sistema de plugins ahora.


---

<!-- Archivo: 03-diseno-ui.md -->

# Arquitectura visual y Orbita UI
Referencias Stitch: Default Workspace, Floating Project Navigation, Pinned Project & Git Worktree, Workspace Switcher & Create, Add & Create Project, Application Settings (Light Theme), User Profile Popover, Distraction-Free Focus Mode y First-Time Experience. Usar archivos existentes en repo; si faltan, registrar ausencia y conservar diseño actual, no inventar fidelidad. Las referencias HTML son visuales, no arquitectura ejecutable.

## Principios
Lienzo protagonista, rail compacto (~44 px), topbar (~40 px), herramientas contextuales, panel flotante (~320 px referencia) sin comprimir lienzo y anclado que reserva espacio, redimensionable. Dimensiones orientativas de Stitch, adaptar DPI y ventana pequeña. No convertir lienzo en cuadrícula fija. Mantener navegación por directorios sobre prompt real, no moverla a cabecera. Tema Warm Graphite existente, light si tokens disponibles; fuentes locales, sin CDN. No copiar controles macOS a Windows.

## Paneles
Reusar ContextualPanel e IconButton desde API pública. Hidden/floating/docked controlados por shell; hover con demora y salida tolerante si está soportado, click y teclado equivalentes, pin/unpin, Escape contextual, foco visible, no focus trap en no modal. No desmontar contenido ni PTY. Overlay fuera de clipping/transform del lienzo; mantener herencia de tema. Panel anclado reduce viewport, no altera geometría mundial ni cámara por defecto. Resize con puntero y teclado, límites según espacio disponible.

## Librería
Orbita UI independiente de Electron, Git, Tailwind, Material Symbols y negocio. Tema neutro y tokens --oui-*; mapear a --orbita-* en consumidor. CSS variables global/contenedor/instancia; inputs para comportamiento, outputs tipados, proyección para contenido. No ::ng-deep ni resets globales invasivos. Nuevos componentes solo ante necesidad real: diálogo para registro si nativo no basta, selector o botón si repetición justifica. Evaluar CDK si aporta valor; no instalar Material/PrimeNG por defecto. Documentar API, tokens, accesibilidad, tests y changelog; versionar librería independientemente si cambia API. Mantener build APF y watch vigentes.

## Pantallas
Proyectos: panel con búsqueda, lista, selección, estado de ruta, añadir y menú contextual; formulario simple para registrar carpeta. Git: rama actual, estado, cambios resumidos, ramas y worktrees con acciones explícitas. Workspace: selector superior y tabs o navegación según referencia, crear/renombrar/cerrar con confirmación si hay procesos. Perfiles/launcher: menú rápido desde nueva terminal, opciones detectadas y estado no disponible. Configuración: secciones Appearance, Workspace, Terminal, Agents y About; no mostrar secciones futuras como funcionales.

## Estados y accesibilidad
Vacío, carga, error recuperable, permiso denegado, ruta ausente, Git ausente, operación en curso, éxito. Evitar botones sin efecto. Etiquetas accesibles, tab order, contraste, foco y teclado; no interceptar atajos de CLI ajenas. Comparar capturas a 1440×900 y ventana pequeña/escala Windows; documentar diferencias justificadas. No afirmar validación de lectores de pantalla si no se ejecutó.


---

<!-- Archivo: 04-datos-seguridad.md -->

# Persistencia, IPC y seguridad
## Datos
Inspeccionar JSON versionado existente en app.getPath('userData'). Mantener layouts previos, cámara, ventanas y cwd. Migración idempotente desde v0.1, backup previo, escritura atómica mediante temporal y reemplazo compatible Windows, validación de esquema, recuperación ante corrupción, no sobrescribir versión futura desconocida. Evitar autosave vacío durante restauración; debounce y flush controlado al cerrar. No adoptar SQLite sin evidencia.

Persistir catálogo, workspaces, referencias estables, perfiles, preferencias y descriptores CLI; no persistir tokens, contraseñas, salida PTY, historial de chat ni procesos vivos. Restaurar terminales frescas según comportamiento existente; no relanzar agentes o comandos automáticamente. Si cwd no es verificable, distinguir último conocido de actual; no afirmar sincronización por parsear prompt arbitrario. Rutas faltantes no bloquean otros registros. Eliminar registro no elimina archivos. No eliminar workspaces con procesos sin confirmación explícita.

## IPC
contextIsolation, nodeIntegration desactivado, sandbox según compatibilidad verificada, CSP y navegación restringida. Validar sender/origen, ownership de sesión, tipos, tamaños, rutas y permisos. Preload no expone ipcRenderer ni shell arbitrario. Usar APIs específicas y serializables; errores sanitizados. No interpolar rutas/ramas en comandos shell; spawn/execFile con argv y shell:false cuando sea viable. Resolver ejecutables Windows y wrappers .cmd de forma segura; no concatenar entrada libre a cmd.exe. Validar nombres con Git y usar separadores de opciones donde proceda. Timeouts, cancelación, límites de salida y limpieza de procesos propios.

## Git y privacidad
Git local es fuente de verdad. No fetch/pull/push automáticos, no cambios de credenciales, no force, reset, clean, stash automático, eliminación de ramas/worktrees ni hooks configurados por Órbita. Las operaciones Git pueden activar hooks/filtros del repo; tratar repositorios no confiables con prudencia y no abrirlos automáticamente. No enviar código, rutas privadas, variables de entorno o logs a terceros. No exponer secretos en configuración o diagnósticos. Respetar permisos y symlinks/junctions; canonicalización Windows con pruebas de mayúsculas, UNC y rutas largas cuando sea viable.

## Errores y concurrencia
Serializar mutaciones por repo, revalidar estado antes de operar, refrescar después, no asumir éxito parcial. Si Git cambia externamente, invalidar snapshot al volver foco o por observación acotada; evitar watchers recursivos costosos. No matar procesos no propios. Registrar errores accionables sin datos sensibles.


---

<!-- Archivo: 05-validacion.md -->

# Matriz de validación transversal
| Área | Prueba mínima | Evidencia |
|---|---|---|
| Librería | build APF, API pública, npm pack si cambia, tema neutro/consumidor | logs y tests |
| UI | floating/docked/hidden, foco, resize, teclado, ventana pequeña, DPI | capturas y pruebas |
| Terminal | 4 sesiones, entrada/salida, Ctrl+C, clipboard multilinea, TUI, zoom sin resize | Electron real |
| Proyectos | rutas, duplicados, no Git, reinicio, quitar sin borrar | fixtures |
| Git | limpio/sucio/detached, cambio externo, errores y ramas ocupadas | repos temporales |
| Worktrees | creación, separación, detección externa, no force | repos temporales |
| Workspace | alternancia con procesos vivos, IDs estables, salida continua | Electron real |
| Perfiles/CLI | cwd/argv, no instalado, exit, agentes reales disponibles | logs sin secretos |
| Persistencia | migración, corrupción, backup, reinicio, versión futura | fixtures |
| Seguridad | IPC inválido, rutas maliciosas, sender, límites, no exec arbitrario | tests negativos |
| Rendimiento | 1/4/8 terminales, cambios workspace, memoria/CPU y latencia comparada | mediciones |
| Packaging | arranque sin dev server, native ABI, recursos, upgrade fixture | artefacto y logs |

Pruebas no destructivas en directorios temporales y userData aislado. No usar repos empresariales ni credenciales reales para fixtures. Registrar fecha, entorno, comando, exit code, resultado y limitaciones. Intermitencias: registrar todos los intentos y causa si identificada; no sustituir un fallo por último éxito. Lectores de pantalla, SSR y navegadores adicionales de Orbita UI permanecen pendientes salvo validación efectiva. No imponer porcentajes de cobertura arbitrarios; cubrir rutas críticas y errores. Cualquier prueba omitida debe tener motivo y efecto en aceptación.


---

<!-- Archivo: 06-continuidad.md -->

# Continuidad y registro de ejecución
Integrar reglas en AGENTS.md sin borrar existentes: leer roadmap y especificación antes de cambios; reutilizar Orbita UI; no duplicar UI; separar negocio y tema; documentar API/tokens; probar cada fase; actualizar estado y decisiones; preservar cambios ajenos; no declarar éxito sin evidencia.

Mantener un registro Markdown en repo con una entrada por fase:
- Estado, fecha, objetivo y alcance real.
- Archivos creados/modificados y contratos.
- Decisiones y alternativas descartadas con motivo.
- Comandos ejecutados, resultados y evidencia.
- Fallos previos vs nuevos, riesgos y pendientes.
- Siguiente acción exacta y condiciones de reanudación.

Si se agota contexto o tiempo, guardar checkpoint antes de terminar. La siguiente sesión debe leer registro, git status y roadmap, continuar desde última fase validada, no repetir trabajo ni asumir que cambios sin commit se perdieron. No crear un roadmap paralelo: integrar 01-roadmap en el existente y enlazar especificaciones. Mantener este paquete como especificación de versión, no como fuente duplicada de estados. Actualizar documentación de usuario y arquitectura conforme a código real.


---

<!-- Archivo: INSTRUCCION-CODEX.md -->

# Ejecutar Órbita v0.2.0 — Project Workspace
Lee íntegramente este directorio, comenzando por README.md y 00-ejecucion.md, además de AGENTS.md y documentación existente. Reconcilia el plan con el repositorio real, integra el roadmap en el documento vigente y registra el preflight. Ejecuta autónomamente las fases 12 a 19 en orden, implementando, probando y documentando cada una antes de pasar a la siguiente. No esperes aprobaciones rutinarias. Respeta límites de seguridad y detente únicamente ante bloqueos críticos o acciones que requieran autorización. Conserva el diseño Stitch, Orbita UI y las sesiones de terminal. No amplíes alcance a Assistant ni capacidades futuras. Entrega resultados reales, limitaciones y artefactos locales según fase 19. No hagas commits, publicación externa ni reinstalación sin autorización. Si no puedes terminar en esta sesión, deja checkpoint detallado y estado verificable para continuar.


---

<!-- Archivo: README.md -->

# Órbita v0.2.0 — Project Workspace
Plan maestro de implementación autónoma. Importar estos documentos al repositorio, reconciliándolos con la documentación vigente; no sustituir AGENTS.md ni el historial existente. El código local es la fuente de verdad. Este plan no afirma haber inspeccionado el repositorio actual.

## Orden de lectura
1. `00-ejecucion.md`: contrato de ejecución autónoma.
2. `01-roadmap.md`: alcance y dependencias.
3. `02-arquitectura.md`: dominios, estructura y contratos.
4. `03-diseno-ui.md`: interfaz y librería.
5. `04-datos-seguridad.md`: persistencia, IPC y seguridad.
6. `fases/12-proyectos.md` a `fases/19-lanzamiento.md`: especificaciones.
7. `05-validacion.md`: matriz transversal.
8. `06-continuidad.md`: registro de ejecución y reglas permanentes.

No publicar paquetes, instalar software externo, enviar código a servicios remotos ni ejecutar operaciones destructivas sin autorización. El objetivo es un instalador local verificable, no un lanzamiento público.


---

<!-- Archivo: fases/12-proyectos.md -->

# Fase 12 — Gestión de proyectos
## Objetivo
Registrar carpetas locales y establecer un contexto estable para terminales y futuras capacidades. No crear un proyecto de software mediante scaffolding todavía; la referencia Stitch de creación se adapta a registro de carpeta existente.
## Implementación
1. Inventariar selector de directorios y bridge; reutilizar diálogo nativo o mecanismo existente sin inyectar comandos en terminales.
2. ProjectService en core valida directorio real, canonicaliza ruta, detecta duplicados (incluidos aliases cuando sea posible), genera ID estable y devuelve estado. Nombre editable, por defecto basename; rutas no accesibles se conservan como registros recuperables.
3. Persistir catálogo mediante esquema versionado. Registrar/editar/quitar con operaciones atómicas; quitar no borra disco ni mata terminales. Si hay referencias activas, informar y resolver sin pérdida (desvincular o conservar referencia huérfana explícita).
4. Panel Projects con búsqueda local por nombre/ruta, estado activo, añadir, editar nombre, localizar/revincular carpeta, quitar registro y abrir terminal. Selección no cambia cwd de terminal existente. Abrir terminal nueva con cwd validado.
5. Detectar Git básico sin exigir instalación ni repositorio. Diferenciar carpeta no Git de Git no disponible. No recorrer disco completo. Preparar identidad repo separada de proyecto.
## Aceptación
Registrar carpeta Git y no Git, rutas con espacios/acentos, duplicado, cancelación, acceso denegado, carpeta movida, reinicio, cambio de selección sin afectar PTY, quitar sin borrar archivos. Panel conserva estado al anclar. Pruebas con fixtures temporales y capturas Stitch. No implementar ramas aún.


---

<!-- Archivo: fases/13-git-ramas.md -->

# Fase 13 — Git y ramas
## Objetivo
Consultar repositorio, rama y cambios locales y permitir cambio de rama explícito y seguro.
## Implementación
Detectar Git CLI y versión; usar ejecución con argumentos separados y cwd validado. Resolver raíz mediante rev-parse, HEAD y common dir; distinguir detached HEAD, repositorio vacío, bare/no soportado, submódulo y error de permisos. Usar formatos machine-readable (status --porcelain=v2 -z, for-each-ref con formato estable, según versión) y probar parser con nombres Unicode/espacios. No analizar salida localizada de comandos humanos.
Panel Git muestra rama actual o detached, cambios staged/unstaged/untracked, ramas locales y referencias remotas ya conocidas, actualización manual y estado de carga. No hacer fetch automático. Mostrar ahead/behind solo si upstream conocido; no prometer datos remotos actuales. Limitar salida para repos grandes.
Permitir seleccionar rama local y solicitar cambio mediante git switch si disponible. Revalidar estado, detectar cambios no guardados y ramas ocupadas por otro worktree; política inicial conservadora: bloquear cambio con árbol sucio, explicar alternativas sin stash automático. Crear rama local opcional desde HEAD si necesidad visual y contrato claro, validar nombre con Git. No checkout remoto implícito, merge, rebase, commit, push, pull, stage masivo ni eliminación. Mostrar errores y refrescar tras operación. Advertir que terminales activas comparten archivos del worktree y que cambio de rama afecta procesos; confirmar si hay sesiones asociadas.
## Aceptación
Fixtures repo limpio/sucio, sin commits, detached, ramas locales/remotas conocidas, Git ausente, cambio externo, rama ocupada, errores, operaciones concurrentes y nombres inválidos. Verificar que no se modifican repos reales del usuario durante pruebas. Snapshot coherente al cambiar proyecto.


---

<!-- Archivo: fases/14-worktrees.md -->

# Fase 14 — Git Worktrees
## Objetivo
Permitir trabajo paralelo aislado por directorio y rama, sin duplicar repositorios completos.
## Implementación
Listar worktrees con git worktree list --porcelain -z si compatible; parsear HEAD, branch, detached, locked/prunable y rutas. Distinguir repo común y raíz de cada worktree. Identidad basada en repo + ruta canónica, no rama sola. Mostrar principal y secundarios, estado de disponibilidad, rama y acción abrir terminal. No confundir worktree con workspace visual.
Crear worktree mediante formulario: repo origen, destino local explícito, rama existente libre o nueva rama desde referencia válida. Validar destino no ocupado, ruta no dentro de árbol que genere conflicto, permisos, rama no utilizada, nombre válido. No usar --force. Mostrar resumen antes de ejecutar; serializar por repo, capturar error y refrescar estado. Si Git crea parcialmente archivos, reportar y no borrar automáticamente. Abrir terminal nueva en ruta creada; no cambiar cwd de agentes activos.
Permitir registrar worktrees externos detectados y asociarlos al contexto. No implementar eliminación física, prune, unlock o move en esta versión; ofrecer información de estado y desvinculación no destructiva si procede. No asumir que worktree aísla credenciales o procesos externos.
## Aceptación
Repo fixture con dos ramas y dos worktrees, creación rama nueva/existente, rama ocupada, destino existente, cancelación, ruta con espacios, worktree desaparecido, cambios externos, terminales en directorios distintos, reinicio. Confirmar que modificar archivo en uno no cambia archivo del otro salvo recursos compartidos por diseño Git. No tocar repos del usuario.


---

<!-- Archivo: fases/15-workspaces.md -->

# Fase 15 — Múltiples workspaces
## Objetivo
Organizar espacios visuales independientes manteniendo sesiones activas al cambiar de espacio.
## Implementación
WorkspaceStore con ID estable, nombre, proyecto activo opcional, layout, cámara, paneles y ventanas. Migrar layout único previo a workspace inicial sin perder datos. Selector superior basado en Stitch, crear vacío, renombrar, activar y quitar con confirmación. Plantilla multi-terminal solo si usa mecanismos reales; no abrir agentes automáticamente. Un workspace puede tener varias terminales con contextos distintos; proyecto activo es contexto de nuevas acciones, no filtro destructivo.
Separar registro de procesos de vistas Angular. Al cambiar workspace conservar PTY, IDs, cwd y salida. Evaluar mantener vistas montadas ocultas vs detach/rebind con buffer acotado; demostrar que no se pierden datos ni se multiplican listeners. No enviar resize cero. Restaurar cámara y foco de destino, no alterar geometría de origen. Mostrar indicador de sesiones activas y estado de salida. Cerrar workspace con procesos exige confirmación explícita de cierre de sesiones; cancelar mantiene todo. Nunca matar procesos ajenos.
Persistir todos los layouts, workspace activo y preferencias; reinicio crea PTY nuevas conforme política existente, no recupera procesos muertos ni ejecuta agentes automáticamente. Si falla restauración de una terminal, aislar error. Evitar autosave de workspace equivocado durante cambio rápido.
## Aceptación
Crear A/B, abrir terminales, ejecutar procesos de prueba con salida continua, alternar repetidamente, verificar IDs/PIDs propios y salida, zoom/cámara independientes, panel anclado, cerrar/cancelar, reiniciar, migrar v0.1 y simular corrupción. Medir memoria y CPU con varias sesiones. No pérdida de clipboard ni input.


---

<!-- Archivo: fases/16-perfiles-terminal.md -->

# Fase 16 — Perfiles de terminal
## Objetivo
Elegir shell y configuración reutilizable al abrir terminales.
## Implementación
Detectar PowerShell 7, Windows PowerShell, CMD y otras shells solo si realmente disponibles. Resolver rutas seguras, no asumir WSL/Git Bash instalados. Perfil integrado por shell detectada y perfiles personalizados con ID, nombre, ejecutable, argv separado, cwd policy (proyecto/worktree activo, carpeta elegida, home o ruta fija), opcional apariencia compatible con tema. No almacenar secretos en env ni ofrecer comando libre interpolado. Validar ejecutable y cwd al lanzar; errores accionables. Perfil por defecto configurable; si desaparece, pedir selección o fallback explícito y documentado. No cambiar shell de sesión existente.
Reusar terminal manager y selector de directorios. Menú nueva terminal permite perfil y contexto; mostrar nombre y shell en cabecera según diseño. Mantener compatibilidad de prompt/breadcrumbs por shell: no afirmar cwd actual si integración no lo soporta. No modificar perfiles globales de PowerShell. No inyectar cd en TUI activa.
## Aceptación
Detección real, perfil custom, argumentos con espacios, cwd inválido, shell ausente, edición y eliminación con referencias, persistencia, nueva terminal correcta, terminal existente intacta. Probar cada shell disponible y documentar las no instaladas.


---

<!-- Archivo: fases/17-lanzador-cli.md -->

# Fase 17 — Lanzador de agentes CLI
## Objetivo
Abrir Codex, OpenCode, Pi y opcional Claude Code desde el contexto de trabajo, sin implementar chat propio.
## Implementación
Catálogo de adaptadores mínimos: ID, etiqueta, ejecutable, detección, argumentos soportados verificados localmente, modo de arranque y errores. No inventar flags ni instalar agentes automáticamente. Detectar PATH y rutas configuradas; en Windows tratar wrappers .cmd/.ps1 con mecanismo seguro compatible con PTY y shell, sin concatenar texto no confiable. Validar con versiones instaladas y ayuda local. Si no disponible, mostrar instrucciones generales y estado, no simular conexión.
Selector de agente, proyecto/worktree y perfil. Crear terminal dedicada con cwd y ejecutar CLI por mecanismo seguro; si arranque directo no soporta wrapper, usar adaptador explícito y validado, no enviar comando a terminal ocupada. Mostrar estado iniciando/activo/salió/error según proceso real, sin inferir autenticación o cuota. Mantener terminal interactiva, clipboard, ANSI/TUI, resize y Ctrl+C. No capturar credenciales, no automatizar login, no cambiar cuentas globales ni eludir cuotas. No prometer aislamiento de cuentas por terminal; eso exige mecanismos oficiales y queda fuera de alcance. No auto-resume ni transferir conversación; si se ofrece argumento de sesión, solo si verificado y explícitamente elegido, preferir diferir.
Persistir preferencias de lanzador y rutas, no sesión de chat ni tokens. Integrar menú rápido con UI existente y documentar agentes soportados/no probados.
## Aceptación
Fixture CLI inocua para validar argv/cwd/salida/exit; pruebas reales con agentes instalados sin enviar prompts de pago ni iniciar sesión automáticamente. Probar no instalado, ruta con espacios, salida temprana, dos terminales independientes, cambio workspace, pegado multilínea y cierre. No declarar soporte real sin prueba.


---

<!-- Archivo: fases/18-configuracion.md -->

# Fase 18 — Configuración y preferencias
## Objetivo
Centralizar preferencias reales sin convertir Settings en catálogo de funciones futuras.
## Secciones
- Apariencia: tema oscuro/claro/sistema solo si implementados y validados, densidad si tokens existentes lo soportan, tipografía/tamaño terminal dentro de límites, preview y persistencia.
- Workspace: comportamiento paneles (hover/click si soportado), ancho por defecto, restauración de layout, workspace inicial, preferencias de cámara/cuadrícula existentes. No duplicar controles del lienzo.
- Terminal: perfil predeterminado, gestión de perfiles, preferencias de fuente/scrollback si soportadas, atajos existentes documentados.
- Agents: rutas ejecutables, detección, perfil preferido, estado de disponibilidad; sin claves API, cuentas ni cuotas inventadas.
- About: versión real, información local, documentación y diagnósticos sanitizados; no actualización automática ni telemetría.
## Implementación
Modelo Settings versionado, defaults centralizados, validación de rango y tipos, cambios reactivos donde seguros; si requiere reinicio indicar. Aplicar tema a overlays y componentes de Orbita UI. Reset por sección con confirmación, sin borrar proyectos, workspaces ni datos. No almacenar secretos. No crear ajustes sin efecto; diferir los no soportados. Reutilizar controles nativos o UI cuando necesidad demostrada; mantener fidelidad a Settings Stitch sin copiar secciones ficticias.
## Aceptación
Cambiar y restaurar preferencias, reiniciar, valores inválidos, migración, tema en panel flotante/anclado, contraste, tamaño terminal sin romper PTY, reset no destructivo. Verificar configuración afecta realmente comportamiento y no altera archivos globales.


---

<!-- Archivo: fases/19-lanzamiento.md -->

# Fase 19 — Validación y preparación del lanzamiento v0.2.0
## Objetivo
Entregar candidato local Windows reproducible, no publicar ni instalar sobre versión existente sin permiso.
## Pasos
1. Auditar aceptación fases 12–18 y matriz transversal; revisar intermitencias previas, repetir pruebas representativas con resultados completos. Si hay regresión crítica, corregir antes de empaquetar. No ocultar fallos.
2. Revisar dependencias, seguridad IPC, migración y rendimiento. Actualizar documentación de uso, arquitectura, changelog y roadmap. Versionar app 0.2.0 solo si criterios cumplidos; librería conserva versión propia salvo cambios justificados.
3. Usar pipeline de empaquetado existente (Electron Forge si confirmado). Build librería → renderer → main/preload/core → empaquetado. Verificar ABI node-pty, ASAR/unpack, recursos locales, icono, identidad estable, userData y desinstalación. No introducir otro empaquetador sin necesidad. No requerir Node/npm global para ejecutar app instalada; agentes CLI siguen siendo externos.
4. Generar instalador Windows x64 y copia empaquetada. Probar copia y, si entorno aislado autorizado, instalación limpia y actualización desde v0.1 con datos fixture. No reinstalar aplicación real del usuario. Validar arranque sin dev server, terminales, Git, worktrees, perfiles, launcher, preferencias, persistencia, clipboard, cierre y limpieza de procesos. Si no hay VM/entorno limpio, declarar pendiente.
5. Entregar ruta exacta, tamaño, SHA256, versión, comandos de build, resultados, limitaciones (firma/SmartScreen si aplica), instrucciones de actualización y backup. No publicar npm, GitHub releases ni enviar artefactos externamente.
## Criterio de cierre
Sin pérdida de datos ni regresiones críticas conocidas, pruebas esenciales aprobadas, instalador local verificable o bloqueo explícito. Estado 'candidato local' si faltan pruebas de instalación limpia o distribución. Publicación pública y firma quedan separadas.
