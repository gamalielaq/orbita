# Corrección prioritaria — portapapeles de terminal

## Causa y corrección

- **Captura:** solo Ctrl+Shift+V tenía un manejador explícito, dependiente de `navigator.clipboard`. Ctrl+V y Shift+Insert quedaban a merced del comportamiento de xterm/Chromium. No existía un puente Electron de texto para este flujo. El lienzo escucha `keydown` únicamente si el origen del evento es el propio viewport, no la textarea de xterm. No fue necesario cambiar la cámara ni sus eventos.
- **Lectura y entrega:** los tres atajos y Pegar comparten una sola lectura de `clipboard.readText()` en Main, vía IPC tipado de Preload. Main valida ventana propietaria, marco principal, origen, URL exacta, aridad y tamaño; no se exponen formatos arbitrarios ni IPC genérico. El renderer entrega el texto a `terminal.paste(text)` y conserva `onData → terminal:write → node-pty → proceso activo`. Se evita la ruta nativa duplicada, la autorrepetición y la entrega tras perder el foco o recibir otra entrada mientras se lee. Se rechazan controles capaces de romper el bracket y se acota el tamaño de entrada.
- **Compatibilidad:** sin bracketed paste, los saltos y las tabulaciones se rechazan, salvo en un prompt PowerShell integrado. Allí se usa `PSConsoleReadLine.Insert()` desde `OnIdle`, con época de prompt y vencimiento. PowerShell valida el hash del contenido que vuelve a leer del portapapeles; el buzón no contiene el texto. En Codex nativo 0.163.0 se reprodujo que la consola Win32 trata CR como Enter durante el arranque aunque anuncie bracketed paste. La terminal bloquea el texto multilínea en la pantalla de arranque reconocida y, tras el marcador OSC de actividad de Codex, traduce los saltos del payload generado por xterm a la tecla de nueva línea del editor (Shift+Enter de Win32). Las tabulaciones se rechazan en esa ruta, pues Tab puede enviar o encolar un mensaje. No se introduce un Enter de confirmación.
- **Menú:** Copiar/Pegar en un popover nativo, con tokens e iconos locales del Design System. Copiar requiere selección; Ctrl+C sin selección sigue disponible para interrumpir. La API pública de Orbita UI ofrece un panel y un botón iconográfico, no un menú de acciones de terminal. Esta UI se mantiene privada a la vista y no agrega API a la librería.

## Evidencia ejecutada

Windows 10 x64 19045.6466, Electron 45.7.0, Órbita 0.1.0. Misma prueba de teclado y portapapeles del sistema sobre el build de desarrollo y `Orbita.exe` instalado por Squirrel con un perfil de prueba separado:

| Proceso / flujo | Desarrollo | Instalado | Comprobación |
| --- | --- | --- | --- |
| Windows PowerShell 5.1 | Pasa | Pasa | Tres atajos, Unicode, varias líneas y salto final. Sin duplicación ni autorrepetición; ejecuta solo tras pulsar Enter. |
| OpenCode 1.18.35 | Pasa | Pasa | TUI real, dos líneas visibles una sola vez, segunda línea editable sin enviar. |
| Codex 0.163.0 | Pasa | Pasa | Editor real con proveedor de prueba local. El borrador capturado contiene ambas líneas una sola vez y el proveedor no recibió solicitudes de respuesta. |
| Pi 1.5.0 | Pasa | Pasa | TUI en modo offline, dos líneas visibles una sola vez, segunda línea editable sin enviar. |
| Menú y CMD | Pasa | Pasa | Copiar una selección al portapapeles del sistema, pegar una línea sin ejecutar y rechazar varias líneas cuando no hay bracketed paste. |

```powershell
npm run build
npx --no-install electron tests/clipboard-desktop.cjs
npm run make
Start-Process -FilePath (Resolve-Path '.\out\make\squirrel.windows\x64\Orbita-0.1.0-Setup.exe') -ArgumentList '--silent' -Wait
npx --no-install electron tests/clipboard-desktop.cjs "$env:LOCALAPPDATA\orbita\app-0.1.0\Orbita.exe"
```

El instalador regenerado tiene SHA-256 `8D84929D9705A0A98C7B8ED6B5FE955C71788C034661CF0031572827216EB028`. El ASAR instalado coincide con el empaquetado (`2BCED601024505E004AF1227EC01BBBC9A853BAE307505D73A51148ABC4CC855`). La prueba de directorios pasó. La prueba general de terminales con portapapeles activo superó su bloque de copia/pegado, pero falló más adelante al comparar el cwd de una PTY durante zoom después de cambiar directorio; no se declara verde esa prueba general.

El alcance validado son las versiones y modos indicados. No se presume que clientes arbitrarios respeten el modo anunciado, ni se garantiza la detección del arranque de otras versiones de Codex. Project Workspace queda fuera de esta incidencia.
