# F09 — Órbita 0.1.0 para Windows

Autorizada expresamente por la petición de generar e instalar v0.1.0. Distribución exclusivamente local: sin publicación, servidor de actualizaciones ni firma. La aceptación en Windows limpio, reinicio físico y uso prolongado siguen pendientes.

## Construir y verificar

Entorno ejecutado: Windows 10 x64, 10.0.19045; token de usuario no elevado; Node host 24.18.0, npm 11.16.0. Electron 45.7.0 incorpora Node 24.23.0, Chromium 156.0.8078.129, ABI 150 y Node-API 10. Angular 22.3.3 y TypeScript 6.0.3, con sus comprobaciones estrictas existentes.

```powershell
npm ci
npm run build
npm run test:cwd
npm run test:persistence
npm run test:persistence:desktop
npm run test:directories
npm run test:terminal-usability
npm run package
npm run test:release -- out/Orbita-win32-x64/Orbita.exe dist/release-validation/packaged-final
npm run make
npm run inspect:release
# Instalación por usuario, sin elevación; también puede abrirse Setup manualmente.
& .\out\make\squirrel.windows\x64\Orbita-0.1.0-Setup.exe --silent
npm run test:release -- "$env:LOCALAPPDATA/orbita/app-0.1.0/Orbita.exe" dist/release-validation/installed-final
```

`node scripts/check-release-install.cjs` hace `npm ci`, build estricto y prueba Electron/PTYS en una carpeta temporal, sin borrar `node_modules` del proyecto ni detener los servidores del usuario. Se conserva para inspección. Los scripts de desarrollo anteriores permanecen disponibles.

Se fija npm >=11.16 por su política `allowScripts`: se permite el instalador de Electron, no compiladores o postinstaladores innecesarios. Los prebuilds Windows de node-pty y de las herramientas Angular están incluidos en sus paquetes. No aprobar todos los scripts indiscriminadamente: el selector 7z de electron-winstaller 5.4.4 tiene un uso incorrecto de `os.arch`; su binario vendor existente funciona en este host y su hook no se necesita.

## Instalador e identidad

Forge 8.1.1 + maker Squirrel 8.1.1, conforme a ADR-006. Sin otro bundler de escritorio. `forge.config.cjs` conserva la compilación Angular/tsc, usa `Orbita.exe`, paquete Squirrel `orbita`, producto **Órbita 0.1.0**, AUMID `com.squirrel.orbita.Orbita`. Los eventos install/update/uninstall gestionan únicamente el acceso directo con `Update.exe`; no abren UI ni PTYS. No hay dependencia runtime para ese pequeño adaptador.

El icono ICO multirresolución se deriva del círculo y elipse del SVG existente del encabezado mediante `scripts/build-icon.cjs`, sin nueva marca, fuente remota o librería gráfica. Las fuentes locales y sus licencias siguen dentro del renderer.

**Arquitectura comprobada:** aplicación PE AMD64/x64 y ConPTY win32-x64. El `Setup.exe` de Squirrel es un bootstrapper PE x86 que instala ese payload x64; no se presenta falsamente como un bootstrapper nativo x64. No se ha generado ni probado una aplicación Windows ARM64 o x86.

El paquete incluye Electron, Angular compilado, Main/Core/Preload/contratos compilados y dependencias de producción. La allowlist excluye código y fixtures del proyecto, documentación, repositorio Git, `.env`, `.npmrc`, layouts y perfiles. El inspector comprueba el inventario ASAR, recursos ConPTY, arquitectura PE, tamaños y SHA-256. El pipeline no toma datos de `userData` para generar el instalador. Esto no equivale a un análisis DLP universal de cada dependencia de terceros.

## Nativos y ASAR

El intento de `@electron/rebuild` falló por falta de Visual Studio Build Tools. No se instalaron compiladores ni se elevaron privilegios. node-pty 1.1.0 proporciona prebuilds Node-API Windows x64; se excluye únicamente ese módulo de la reconstrucción. El paquete evita `build/Release` locales y prebuilds de otras plataformas, usa los prebuilds verificados y deja **todo node-pty fuera de ASAR** mediante unpack, incluidos workers JS, `.node`, DLL y `OpenConsole.exe`. Se omiten PDB y tests compilados del módulo. No se sustituye el motor PTY.

La comprobación decisiva es ejecutar cuatro PTYS desde el EXE empaquetado y desde el instalado, no solo hacer `require()` bajo Node host. Ambas variantes se ensayan. La app también se prueba quitando Node/npm del PATH del proceso hijo y bloqueando HTTP/HTTPS del renderer; no necesita `ng serve`. Los agentes externos conservan sus propios requisitos: no se distribuyen Codex/OpenCode ni sus runtimes, credenciales o conversaciones.

## Datos y restauración

- Instalado: `%APPDATA%\Orbita\workspace.json` y `.bak`, fuera de `%LOCALAPPDATA%\orbita\app-0.1.0`.
- Desarrollo: `%APPDATA%\Orbita-development`; se respetan perfiles ya establecidos por los runners.
- Primer uso: se puede copiar exclusivamente un layout legado válido de `%APPDATA%\workspace-espacial\workspace.json`, sin sobrescribir destino o respaldo existentes y dejando el original intacto. No se migran Chromium, historial, variables o secretos. Un layout legado que nunca guardó cwd posterior al inicial no permite reconstruir retrospectivamente ese dato.
- `--user-data-dir=<ruta absoluta>` proporciona perfiles explícitos y aislados para las pruebas. No es una capacidad de filesystem expuesta al renderer.

Se conserva el esquema 1: identidad/nombre de workspace, IDs/títulos de marcos, geometría, orden, marco activo, cámara/zoom y preferencias de nuevas terminales. No hay todavía un control funcional de tema u otras preferencias visuales que deba migrarse; se conserva el tema existente, sin crear ajustes nuevos para esta fase.

**Cambio de comportamiento:** Core interpreta metadatos acotados OSC 9;9 del prompt PowerShell/CMD. Main relaciona cada PTY con el ID de su marco, valida el snapshot, comprueba propiedad y sustituye la configuración inicial por perfil resuelto y último cwd confirmado. El `cd` manual y el cambio del selector se guardan; el cambio de cwd también dispara guardado coalescido en Main, independiente del pintado del renderer. El guardado final vuelve a consultar ese estado sin escribir comandos en la PTY. La asociación PTY/marco vive solo en memoria; no se persisten identificadores de procesos ni sesiones. Main conserva hasta 64 configuraciones de marcos cuya shell terminó naturalmente, de modo que otro guardado no revierta al cwd inicial después de `exit`; una nueva creación/reparación reemplaza esa configuración y la navegación/destrucción del documento la descarta.

Los metadatos no autorizan navegación o cambios de directorio: un programa local puede emitir OSC y no se tratan como un dato confiable para elevar privilegios. Se admiten únicamente rutas locales absolutas de unidad, longitud acotada y sin controles. Se conserva el último cwd confirmado cuando una CLI está activa. Un script que cambia ubicación y ejecuta un proceso largo **antes del siguiente prompt** no confirma todavía esa nueva ruta; no se intenta interrumpirlo para consultarla. Una shell que sustituya después su función de prompt o su `PROMPT` puede dejar de informar cwd. Proveedores PowerShell no FileSystem y UNC siguen fuera del alcance existente.

Al reabrir se crean PTYS nuevas en el cwd guardado: no se reanudan procesos, agentes, comandos, salida ni historial. Un cwd desaparecido mantiene su marco/configuración con reparación y no bloquea las demás ventanas. Escritura serializada, reemplazo atómico, fsync, copia anterior y lectura protegida de archivos corruptos/incompatibles siguen vigentes. Reinstalar no elimina el directorio de datos; se verificó un hash de layout real antes/después de reinstalar.

## Seguridad y límites de aceptación

Sin cambios en aislamiento, sandbox, `webSecurity`, CSP, permisos, navegación remota o renderizado de salida. El nuevo `windowId` en la creación de terminal se valida y se asocia a su documento propietario; no agrega IPC genérico. El instalador no eleva privilegios. Los tests conectan CDP únicamente por un puerto local explícito y perfil controlado: el arranque normal no habilita debugging remoto.

Las pruebas de EXE desactivan el throttling de ventanas ocluidas **solo con flags del runner**, equivalente a los runners Electron previos; otras aplicaciones tapaban la ventana y detenían los fixtures visuales. Sin esos flags se observaron timeouts de breadcrumbs: una captura forzó el pintado y mostró los prompts. No se alteró el comportamiento de fondo de producción para ocultar ese límite de automatización.

Resultados y advertencias específicos: [validación de v0.1.0](../validacion/release-0.1.0/README.md). No se declara cerrado el criterio de Windows limpio, ni prueba de reinicio físico, desinstalación, SmartScreen interactivo, firma, selección/trackpad/multimonitor o agentes autenticados. El anclaje inferior continuo del prompt sigue siendo el pendiente anterior y no se reintroduce el prototipo inseguro.

Los binarios no están firmados: Windows/SmartScreen puede avisar o bloquear por política. No desactivar Defender, SmartScreen ni políticas corporativas. Verificar SHA-256 y usar únicamente el artefacto local conocido. `npm audit --omit=dev` no detecta vulnerabilidades; el árbol de desarrollo de Forge conserva 7 avisos (6 moderados, 1 alto, incluidos glob/tar). `npm audit fix` no los resolvió dentro de rangos; no se forzó un downgrade/major de herramientas. No procesar archivos de empaquetado no confiables. Cero avisos de producción no es una garantía de ausencia de vulnerabilidades en Electron o binarios de terceros.

La construcción usa versiones y lockfile fijos, pero timestamps/PE/ZIP de Squirrel pueden cambiar los hashes al regenerar. No se promete reproducibilidad bit a bit. Los artefactos se generaron desde el working tree solicitado, con cambios anteriores conservados, no desde un commit limpio. No se hicieron commits ni operaciones de stage; el índice ajeno puede seguir conteniendo el prototipo intermedio y debe revisarse antes de un commit.
