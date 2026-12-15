# Viabilidad, entorno y riesgos

## Entorno verificado, sin instalaciones

| Comprobación | Resultado |
| --- | --- |
| Inspección de `D:\DESK` y `git rev-parse --show-toplevel` | Directorio vacío al inicio; no pertenecía a un repositorio Git. |
| `Get-CimInstance Win32_OperatingSystem` y `process.arch` | Windows 10 Home Single Language, compilación 19045, x64; Node también x64. |
| `node --version`, `npm.cmd --version`, `git --version` | Node.js 24.18.0, npm 11.16.0 y Git 2.42.0.windows.1. PowerShell 5.1 y `cmd.exe` disponibles. |
| `py --version`, `Get-Command` y búsqueda estándar de `vswhere.exe` | Python 3.12.10. No se detectaron `cl` ni `msbuild` en PATH ni `vswhere.exe` en la ruta estándar; eso no demuestra que MSVC o el SDK estén ausentes. |
| `Get-Command ng,electron,tsc` y `npm.cmd list --global --depth=0` | Hay un shim `ng` en PATH, sin versión comprobada; no aparece Angular CLI en el prefijo global activo de npm. No se detectaron Electron ni `tsc` en PATH. Usar herramientas locales del proyecto en la Fase 01. |

## Compatibilidad documental

- **Angular 22 / Node.js / TypeScript.** La [matriz oficial](https://angular.dev/reference/versions) admite Node `^24.15.0` para Angular 22 y TypeScript `>=6.0.0 <6.1.0`. Node 24.18.0 satisface el rango y la [rama 24 es LTS](https://nodejs.org/en/about/previous-releases). El [registro de Angular CLI](https://registry.npmjs.org/@angular%2fcli/latest) mostró la serie 22.3 como referencia. Node del host ejecuta npm y el CLI; el renderer ejecuta en Chromium y Main usa el Node incluido por Electron.
- **Electron.** La [tabla de versiones estables](https://releases.electronjs.org/releases/stable) mostró Electron 45.7.0 con Chromium 156 y Node 24.23.0. Es una combinación candidata, no una versión fijada ni probada. Verificar el parche estable vigente, el soporte del Windows objetivo y comprobar el build Angular en el Chromium real. Para el puente, [el preload con sandbox no admite imports ESM en ejecución](https://www.electronjs.org/docs/latest/tutorial/esm); emitir CommonJS sin dependencias locales en tiempo de ejecución o empaquetarlo si más adelante lo necesita.
- **Terminal.** El paquete de navegador es [`@xterm/xterm`](https://registry.npmjs.org/@xterm%2fxterm/latest) (6.0.0 observado). [`node-pty`](https://github.com/microsoft/node-pty) soporta Linux, macOS y Windows con ConPTY a partir de Windows 10 1809 según el proyecto; el host supera ese umbral, no es una garantía para la combinación elegida. El [paquete 1.1.0 observado](https://registry.npmjs.org/node-pty/latest) usa `node-addon-api` e intenta usar un precompilado antes de compilar con `node-gyp`. Verificar el binario en Electron para cada plataforma y arquitectura objetivo. Si no carga o la combinación requiere reconstrucción, seguir la [guía de módulos nativos de Electron](https://www.electronjs.org/docs/latest/tutorial/using-native-node-modules) y validar con `@electron/rebuild` o Forge. Una prueba satisfactoria con Node del host no sustituye una prueba con Electron.
- **Compilación nativa.** [node-gyp](https://github.com/nodejs/node-gyp#installation) requiere v10 o superior con Python 3.12. Para compilar desde fuente en Windows, verificar MSVC Desktop C++ x64 y Windows SDK; `node-pty` también documenta bibliotecas mitigadas contra Spectre cuando las exige la configuración. Linux y macOS requerirán sus propios binarios y, si se compila, su toolchain.
- **Distribución.** [Forge / Squirrel.Windows](https://www.electronforge.io/config/makers/squirrel.windows) puede emitir un `Setup.exe` por usuario. Considerar rutas de binarios y auxiliares nativos [fuera de ASAR cuando corresponda](https://www.electronjs.org/docs/latest/tutorial/asar-archives); la prueba decisiva es usar terminales desde la instalación, no solo arrancar desde fuentes. Definir firma y política de SmartScreen antes de distribución pública.
- **Seguridad y caudal.** Referencias: [checklist de Electron](https://www.electronjs.org/docs/latest/tutorial/security), [seguridad de xterm.js](https://xtermjs.org/docs/guides/security/) y [control de flujo de xterm.js](https://xtermjs.org/docs/guides/flowcontrol/). Validar explícitamente origen, frame, propiedad y datos; medir saturación de salida antes de elegir umbrales.

## Riesgos y bloqueos

| Prioridad | Riesgo / incertidumbre | Mitigación y momento |
| --- | --- | --- |
| Alta | `node-pty` no carga en Electron, o sus binarios y auxiliares no se encuentran en la app empaquetada. | F01 registra runtime y estrategia. F05 prueba carga, shell y redimensionado en Windows x64 bajo Electron, incluida una prueba temprana del paquete local sin instalador. F09 repite desde instalación limpia. |
| Alta | Toolchain C++ no confirmada. Si el binario no funciona y no hay MSVC/SDK, la compilación nativa queda bloqueada. | Confirmar prerrequisitos antes de F05; solicitar autorización antes de instalar herramientas del sistema. No bloquea por sí sola el esqueleto de F01. |
| Alta | Una UI comprometida podría escribir en una terminal del usuario; software local con privilegios del usuario no equivale a shell aislada. | F01 aplica aislamiento y carga local; F05–06 autorizan por capacidad y propiedad; F08 prueba rechazos, CSP y navegación denegada. |
| Alta | Caudal concurrente, latencia, suscripciones duplicadas o procesos huérfanos. | F05–06 acotan colas y limpian listeners y sesiones. F08 mide carga y verifica ciclos repetidos. |
| Media | Zoom, DPI y resize pueden desalinear arrastre, selección o cuadrícula terminal. | F03 prueba transformaciones, F04 deltas en mundo y F06 zoom vs. resize con escalado de escritorio. |
| Media | Pérdida de layout por corrupción, versión futura o fallo de escritura. | F07 valida el esquema y prueba recuperación y reemplazo en Windows. |
| Media | SmartScreen, firma, Windows objetivo y portabilidad a macOS/Linux aún no validados. | Acordar Windows de aceptación y máquina limpia en F01. F09 documenta firma y prueba real. No inferir soporte de SO a partir de la versión de ConPTY. |

**Estado:** arquitectura viable según las interfaces publicadas. No se identificó incompatibilidad documental que impida iniciar el esqueleto. No se ejecutó Angular ni Electron, no se probó ConPTY y no se validó el instalador. Ninguna versión candidata queda fijada por esta investigación.
