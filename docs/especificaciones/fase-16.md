# Fase 16 — Perfiles de terminal

## Uso

Usa **Shell de nuevas terminales** para guardar el perfil predeterminado de cada workspace. **Perfiles…** permite crear, editar y quitar perfiles personalizados. Selecciona un ejecutable local `.exe`, añade un argumento por línea (los espacios forman parte del argumento) y elige el directorio inicial: personal, elegido en el workspace, ruta fija o proyecto/worktree. Abrir una terminal expresamente desde un proyecto o worktree usa la ruta de ese contexto.

Las shells integradas se detectan en ubicaciones conocidas de Windows: PowerShell 7, Windows PowerShell, CMD y Git Bash. **Shell automática** escoge la primera disponible en ese orden. Una selección explícita que desaparece produce un error reparable; no cambia a otra shell. Editar o quitar un perfil conserva las sesiones que ya lo usaban. Un marco personalizado restaurado queda a la espera de **Iniciar perfil personalizado**, con el último directorio guardado si estaba disponible.

La navegación de directorios integrada sigue dependiendo de PSReadLine. Git Bash y los ejecutables personalizados muestran el directorio de inicio; no se infiere el cwd actual a partir de su prompt.

## Persistencia e IPC

El catálogo `terminal-profiles.json` se versiona separadamente, con escritura serial, respaldo y detección de cambios externos. Los layouts mantienen el esquema anterior y guardan solo el ID de perfil y el directorio. La selección nativa de ejecutable emite un token temporal ligado a la ventana y al documento. Los argumentos se pasan separados a `node-pty`; no hay shell intermedia añadida por Órbita. Los perfiles no definen variables de entorno. Los argumentos se guardan localmente como texto: no introducir tokens ni contraseñas en ellos. `.cmd` y `.ps1` no son ejecutables directos válidos para perfiles personalizados.

## Validación en Windows x64

- `npm run build`, `npm run test:profiles`: compilación estricta y 2/2 pruebas de validación, políticas de cwd, referencias, recuperación y versiones futuras.
- `npm run test:profiles:desktop`: alta, edición y baja desde la UI con selectores inyectados. Git Bash real. Un ejecutable Node de prueba recibió argumentos con espacios y un cwd con Unicode; se verificaron sesiones intactas tras editar/quitar, restauración sin arranque automático, ejecución explícita y referencia ausente sin fallback.
- Regresiones F15, persistencia en tres procesos y portapapeles pasaron. La prueba de persistencia tuvo un intento con timeout y un recorrido completo posterior. Durante la prueba F16 hubo una espera del diálogo y falta de repintado de salida tras recarga; la prueba final espera controles habilitados y verifica la segunda salida por IPC, además de comprobar la primera en xterm.
- Disponibles y ejecutados en este host: Windows PowerShell, CMD y Git Bash. PowerShell 7 no se detectó y quedó deshabilitado; no se instaló para probarlo. Pendientes: recorrido manual de los diálogos y validación en el candidato empaquetado.
