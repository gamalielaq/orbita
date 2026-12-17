# Fase 15 — Workspaces independientes

## Uso

Abre el selector de la barra superior para crear, alternar, renombrar o quitar workspaces. Cada espacio recuerda cámara, ventanas, directorio y shell por defecto, proyecto activo y modo/ancho del panel. El selector indica cuántas terminales tiene cada espacio y cuántas sesiones están activas. Quitar exige confirmación y cierra únicamente las terminales de ese espacio; se conserva al menos uno.

Al volver a un workspace durante la misma ejecución, sus terminales siguen siendo las mismas. Tras cerrar y volver a abrir Órbita se restaura el espacio activo con PTY nuevas; los demás se restauran al visitarlos. El layout no guarda salida, procesos ni comandos para repetir.

## Persistencia y ciclo de vida

- `workspace-collection.cts` valida el catálogo v2 `workspaces.json`, con respaldo `.bak`. Cada entrada contiene un layout v1. Si el catálogo no existe, se importa el layout anterior y su selección de proyecto; `workspace.json` queda intacto. El catálogo se crea con la primera modificación. Un esquema futuro bloquea la escritura; una copia recuperada se usa en solo lectura.
- `workspace-ipc.cts` valida el documento y serializa escritura, confirmación de baja y guardado final. El guardado ordinario no puede omitir workspaces existentes. Tras quitar uno, se cierran sus sesiones y se reconcilian sus asociaciones. El almacenamiento del catálogo y el registro de proyectos siguen siendo archivos independientes.
- En Main, las sesiones y la configuración de terminal terminada se vinculan por workspace y marco. El renderer mantiene montados los espacios visitados, y los oculta e inertiza al alternar. xterm sigue consumiendo y confirmando salida; el espacio oculto no recibe foco ni recalcula su cuadrícula hasta volver a activarse. El portal nativo y los botones del selector consumen los tokens de Órbita y `IconButton` de la API pública de Orbita UI.

## Evidencia en Windows x64

- `npm run build`: Angular, Orbita UI, Main y Preload estrictos. Suite Node conjunta: **32/32** (proyectos, Git, migración/recuperación, persistencia, geometría y cwd).
- `npm run test:workspaces:desktop`: migra un fixture v0.1, abre dos PTY, comprueba salida del proceso mientras su espacio está oculto, alterna repetidamente, conserva IDs, cámara, panel y foco, renombra, cancela y confirma la baja, y reabre con PTY nuevas. El adaptador de confirmación del test es inyectado; no automatiza el diálogo nativo. Muestra de dos PTY: **404 MiB RSS agregados de Electron**, sin contar shells; captura puntual de CPU **0,0 %** en reposo, no una media sostenida.
- Pasaron las regresiones de proyectos/Git, smoke, cuatro PTY, directorios, persistencia en tres procesos y portapapeles (PowerShell, OpenCode, Codex, Pi). El primer intento de persistencia aún observaba el archivo legado; el runner, actualizado para `workspaces.json`, verificó guardado, reapertura y reparación. Un primer test de la cámara leyó antes del repintado; ahora espera el cambio antes de comparar.

Pendientes para validación integral: matriz de 1/4/8 terminales con muestreo sostenido, DPI/diálogo nativo manual y ejecución del candidato empaquetado, sin tocar la instalación existente.
