# Adaptación visual de la terminal — Stitch

Las seis pantallas completas se compararon con su primera terminal (`article.col-span-7`); `directory_selector_close_up` se usó para el panel y su anclaje al prompt. Las referencias están en `docs/template/stitch_rbita_spatial_developer_workspace_terminaldir/`.

## Implementación

- El marco compartido admite una presentación opcional. La terminal usa cabecera con icono, nombre, etiqueta del shell real, estado y cierre, con los tokens y fuentes locales de Stitch. El estado de ejecución se muestra en la cabecera; los errores de arranque y la reparación siguen disponibles en la terminal. Pulsar el estado puede devolver el foco a xterm.js.
- Un único `DirectoryPicker` cubre los siete estados: cerrado tras cambio de ruta, abierto, exploración anidada, búsqueda con recuento y resaltado, selección y confirmación, unidades y recientes, y el detalle de ese mismo selector. Se elige una fila con un clic; el chevrón, la flecha derecha o doble clic permiten explorar. Confirmar valida el destino con el shell. `/` enfoca el filtro, Escape cierra el panel, y los cambios confirmados devuelven el foco a la sesión.
- Personal usa el directorio del usuario informado por Node. Unidades muestra las letras disponibles y espacio libre si Windows lo informa. Recientes conserva hasta ocho rutas confirmadas por esa terminal en memoria. La búsqueda consulta el directorio explorado, no indexa recursivamente el disco.
- Se conservó el protocolo de cambio literal con PSReadLine y prompt libre de F08.1. La presentación no simula teclas ni envía `cd` a un proceso activo. El panel se extiende hasta 420 px si cabe; el listado se desplaza dentro de la superficie en tamaños reducidos sin modificar la cuadrícula PTY.
- Las terminales nuevas prefieren un marco de 800 × 420 unidades del lienzo (12,5 % menos de altura que los 480 previamente documentados). El gestor reduce el tamaño inicial si el espacio visible es menor. Las terminales restauradas conservan las dimensiones guardadas.

El [informe de ajustes finales](ajustes-terminales-finales.md) registra el selector flotante en top layer, resize exterior, capturas nuevas y el **anclaje inferior permanente pendiente**, cuyo prototipo se retiró al fallar el resize con una línea en edición.

## Evidencia y diferencias observadas

Con Electron 45.7.0 sobre Windows x64 pasaron `build`, `test:directories` al 100 % y al 125 %, `test:workspace-terminal`, `test:desktop`, `test:spatial`, `test:persistence`, `test:terminal` y `test:terminal:portable` durante la revisión. `test:persistence:desktop` completó sus tres etapas; una ejecución devolvió el código nativo `3221226505` al salir del tercer proceso, y la repetición completa pasó. No se atribuyó ese cierre a una causa confirmada.

Se capturaron los siete pares `*-stitch.png` y `*-orbita.png` en `dist/visual-terminal-directory/`. El harness carga las plantillas originales offline con fuentes locales, recorta la primera terminal o el detalle y captura los estados equivalentes de una terminal real. Al revisar los pares se comprobó la composición, el anclaje superior disponible, el acento, el selector de 420 px, los controles y el estado seleccionado. No equivalen a una comparación de píxeles: la referencia de pantalla completa usa un marco estático más ancho que el marco real del fixture, con datos ficticios y zsh; la app muestra PowerShell, rutas Windows, contenido real y truncamiento o scroll cuando hace falta. La posición vertical del prompt sigue al cursor real de xterm.js. En la vista de unidades se muestra el disco disponible, no los volúmenes ficticios de Stitch.

```powershell
npm.cmd run build
$env:ORBITA_DIRECTORY_VISUAL = '1'
npm.cmd run test:directories
Remove-Item Env:ORBITA_DIRECTORY_VISUAL
```

Quedan la aceptación visual manual y los pendientes de estabilidad de F08.1 registrados previamente. El selector fue probado con entrada pendiente y un proceso interactivo controlado, sin reenviar comandos de cambio de directorio. No se inició el empaquetado.

### Validación de la fuente de los breadcrumbs

El ensayo visual volvió a pasar en Electron al 100 % de zoom y DPR 1. Se consultó la fuente que Chromium usó para dibujar el primer segmento visible, además del estilo calculado. En ambos casos fue la fuente local **Geist Mono** (`Geist-Mono`), con tamaño **11 px**, peso **400**, interlineado **16 px** y color `rgb(196, 199, 201)` en ese segmento. La fila mide **20 px en Stitch** y **24 px en Órbita**; el botón de Stitch tiene 2 px de relleno vertical y el de Órbita ocupa la altura de la fila reservada por xterm.js, sin relleno vertical. También cambia el texto (`~` frente a `C:` y una ruta Windows más larga) y Stitch incluye un separador horizontal encima de la ruta. La comprobación confirma la fuente usada, pero no la igualdad visual de la fila completa. Los diagnósticos se generan en `dist/visual-terminal-directory/breadcrumb-{stitch,orbita}-typography.json` junto a las capturas.

### Ajustes finales antes del empaquetado

- xterm.js espera a la fuente local, vuelve a medirla y calibra su opción `lineHeight` para una celda de 18 px. La muestra de texto real usó Geist Mono, 12 px, peso 400 y 18 px entre filas al 100 %. `letterSpacing` se configura en 0; el renderizador DOM conserva su propia corrección subpíxel para alinear glifos con la cuadrícula (~0,014 px en la muestra). Se verificó la altura al 125 % con tolerancia de un píxel físico.
- La fila de breadcrumbs pasa a 20 px, con fuente de 11 px, interlineado de 16 px, relleno vertical de 2 px, espaciado de 0 y separador fino encima. Mantiene la ruta real de Windows.
- El `prompt` del PowerShell integrado emite `❯` en `#D48C46` como salida real. Se mantiene el aviso OSC del directorio y se activa UTF-8 en esa consola para preservar el glifo incluso al redibujar el prompt tras un cambio visual de carpeta. Si la integración no puede mostrar un directorio compatible, se conserva el prompt de PowerShell. El cursor de bloque toma el mismo acento del tema.
- Pasaron `npm.cmd run build`, `test:directories` al 100 % y al 125 %, `test:workspace-terminal` con cuatro sesiones y `test:terminal` en Windows x64. Se verificaron `cd`, cambio visual, comandos, foco, teclado, zoom y resize; Codex CLI abrió su interfaz sin enviar un prompt y `opencode --version` respondió desde la terminal de Órbita. Hubo un arranque aislado sin prompt en una corrida anterior de la suite; la corrida final pasó. No se declara paridad píxel a píxel con contenido estático.
- El comando visual anterior genera también `default_workspace-{stitch,orbita}.png`, `terminal-{stitch,orbita}-typography.json` y `prompt-orbita-metrics.json` en `dist/visual-terminal-directory/`.
