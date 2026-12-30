# Git contextual por terminal

Órbita obtiene el contexto Git del último directorio confirmado de cada sesión PTY. La terminal puede navegar fuera del directorio inicial del espacio y no necesita un proyecto registrado. Los directorios sin Git conservan su terminal y ocultan el indicador. El espacio agrupa contextos observados, sin cambiar el cwd de ninguna terminal cuando se selecciona un repositorio en la barra superior.

## Responsabilidades

- `TerminalSessionManager` conserva la detección existente de cwd para PowerShell y CMD. Main emite `terminal:cwd` al propietario y no usa la salida PTY como autorización suficiente para escribir.
- `GitRepository` ejecuta Git con argumentos tipados, revalida rama, HEAD, raíz y cambios locales antes de cambiar o crear una rama. La confirmación nativa muestra la ruta completa del árbol de trabajo; Git conserva la decisión final.
- `GitContextHub` comparte consultas de estado por raíz física del árbol de trabajo. `commonDir` identifica el repositorio compartido, `root` el árbol de trabajo y `gitDir` sus metadatos propios. Dos worktrees pueden compartir `commonDir` y tener ramas distintas.
- Main observa los directorios de metadatos Git mientras haya terminales asociadas. Invalida la caché y avisa a los dueños ante cambios. El foco de la ventana fuerza una consulta nueva para cubrir sistemas de archivos que no entreguen eventos. El cierre de la última terminal libera los observadores.
- `TerminalGitContexts` mantiene la presentación de los contextos observados. `ProjectGit` conserva el selector original de la barra superior y presta su menú de ramas a la cabecera de cada terminal en una variante compacta. El inspector Git de proyectos conserva el mismo `GitRepository` de Main y su funcionalidad de worktrees. Los breadcrumbs siguen dentro de `TerminalView`, sobre el prompt, sin controles Git en esa zona.

No se añaden dependencias, persistencia Git ni consultas periódicas. Los canales nuevos aceptan IDs de sesión propios y Main valida propietario, frame, origen, URL y generación como en las demás operaciones de terminal.

## Seguridad y límites

El cwd anunciado por un shell es una observación, no una prueba de inactividad ni una autorización para cambiar archivos. La operación requiere selección y confirmación explícitas, muestra el directorio completo y vuelve a consultar Git antes de escribir. Los cambios locales bloquean el cambio de rama; no hay `force`, limpieza ni descarte implícito. El diálogo indica cuántas terminales de Órbita tienen detectado ese árbol y advierte sobre procesos y agentes, cuya actividad interna no puede determinarse de forma fiable.

La detección automática de navegación sigue las capacidades actuales: PowerShell y CMD emiten cwd confirmado. Git Bash, perfiles personalizados y CLI de agentes no ofrecen actualmente una señal fiable de cwd tras cada comando; su contexto inicial se detecta y las consultas al recuperar foco reflejan cambios Git externos en ese directorio, pero la navegación posterior dentro de esas sesiones no puede atribuirse automáticamente. Tampoco hay prueba nativa de esta entrega en el host actual: la ACL de `node_modules/electron/dist` impide iniciar procesos sandbox de Electron.

## Validación

`npm run build` compila renderer, Main y preload con tipos y plantillas estrictos. `tests/git-repository.test.cts` cubre repositorio desde subcarpeta, no Git, detached HEAD, cambios locales, ramas, worktrees, creación de rama y liberación de observadores. `tests/projects.test.cts` y `tests/cwd-tracker.test.cts` comprueban regresiones de proyectos y señal de cwd. La interacción visual, cambio desde VS Code y cierre de una sesión real quedan pendientes de una prueba de escritorio con un perfil temporal absoluto en un host cuya ACL permita el sandbox.
