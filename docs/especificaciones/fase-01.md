# Fase 01 — Inicialización de Angular y Electron

## Herramientas y plataforma

| Componente | Versión seleccionada o verificada |
| --- | --- |
| Node.js del host y npm | 24.18.0 / 11.16.0; `engines` admite la rama 24 desde 24.15.0 y npm 11. |
| Angular | Framework y compilador 22.3.3; CLI y builder 22.3.1. |
| TypeScript | 6.0.3. |
| Electron | 45.7.0; Chromium 156.0.8078.129 y Node.js embebido 24.23.0 observados. |
| Plataforma probada | Windows 10 x64, compilación 19045. |

El [README oficial de Electron 45.7.0](https://github.com/electron/electron/blob/v45.7.0/README.md#platform-support) indica binarios para Windows 10 o posterior, macOS y Linux. El mínimo público del producto y el entorno Windows limpio para aceptar el instalador quedan pendientes; la prueba de Fase 01 solo demuestra el arranque en el host indicado.

## Decisiones de implementación

- Se creó directamente la configuración mínima de Angular standalone con el builder oficial y CLI local fijado. Esto permitió respetar la estructura por capas sin importar archivos auxiliares del generador. No requiere SSR, Zone.js, servidor de desarrollo ni un segundo bundler.
- `npm run build` compila tres entornos estrictos: Angular (`dist/renderer/browser`), Main (`dist/desktop/src/main`) y Preload (`dist/desktop/src/preload`). El renderer no incluye tipos globales de Node; el contrato compartido es solo de tipos. El preload emite CommonJS para conservar el sandbox.
- La UI se sirve mediante `workspace://app/`, limitado al documento de entrada y a archivos JS/CSS del build. La CSP permite scripts y estilos del propio origen; se bloquean las navegaciones iniciadas por el contenido y la apertura de nuevas ventanas. `window.desktop.getVersion()` es la única capacidad expuesta; Main comprueba la ventana, el frame principal, el origen y la ausencia de argumentos.

## Verificación ejecutada

1. `npm.cmd ci --no-fund`: instalación desde `package-lock.json` correcta. npm informó una dependencia transitiva obsoleta (`dts-resolver`) y avisos de scripts de instalación sin declarar; no fue necesario modificar la política de scripts para compilar ni pasar la prueba.
2. `npm.cmd run build`: compilación Angular, Main y Preload correcta.
3. `npm.cmd run test:desktop`: prueba en Electron real con perfil temporal y modo offline en la sesión. Arrancó Angular desde los archivos compilados, mostró el resultado de IPC, verificó que `require`, `process` e `ipcRenderer` no estaban expuestos, confirmó que `getVersion` era la única capacidad y verificó que un popup no se abrió.

Las instrucciones de instalación, arranque y prueba están en el [README de raíz](../../README.md).

## Dependencias nativas y distribución pendientes

La Fase 05 probará un binario de `node-pty` compatible con el runtime y la arquitectura de Electron; si no carga, se evaluará reconstruirlo con `@electron/rebuild` usando MSVC/SDK confirmados. También se verificará el módulo y sus archivos auxiliares en un paquete local. La Fase 09 decidirá el maker y probará el instalador desde un Windows x64 limpio. No se añaden esas dependencias en Fase 01.
