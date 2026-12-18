# Ajustes finales de terminales — estado y validación

## Estado real

**Seguimiento 2026-12-18:** las secciones 1–5 conservan el estado histórico de aquel ajuste. La nueva implementación del [separador interno](#6-separador-interno-de-terminal-2026-12-18) mantiene el prompt nativo mediante pantallas sincronizadas, sin reactivar el prototipo de saltos de línea descrito aquí.

No se inició empaquetado. Se conservaron los cambios locales existentes al comenzar, incluidos el prompt real `❯`, la tipografía, el selector Stitch y la preferencia de tamaño 800 × 420.

| Solicitud | Estado |
| --- | --- |
| Prompt y breadcrumbs siempre abajo, también tras resize | **Pendiente de una integración segura con PSReadLine.** El prototipo continuo se retiró; no se presenta como implementado. |
| Altura nueva reducida, sin modificar ventanas restauradas | Verificada la preferencia recibida de 800 × 420: un 12,5 % menos que los 480 documentados anteriormente. No se reduce una segunda vez. Ancho, mínimo de 145 y restauración no se modifican. |
| Resize exterior de 6–8 px, cuatro bordes y esquinas | Consolidado en el marco compartido con margen de **7 px CSS** independiente de cámara, sin engrosar bordes. |
| Selector que sobresale de terminales pequeñas | Implementado mediante **Popover API nativa**, en la top layer de Chromium. |

## 1. Límite técnico del prompt inferior

La primera terminal de `docs/template/default_workspace/code.html` separa salida y entrada con `flex-col justify-between`. Es HTML estático: aplicar esa distribución a las filas internas de xterm rompería la correspondencia entre cursor, selección, mouse reporting y pantalla PTY. No se creó una segunda entrada ni una representación falsa de la salida.

Se probó un prototipo exclusivamente en la integración PowerShell: reservar filas reales, añadir líneas vacías hasta el fondo y refrescar desde `PowerShell.OnIdle` solo con PSReadLine vacío. También se distinguieron llamadas de prompt nuevo y redibujados de ReadLine. La prueba real de resize con una línea parcial mostró redibujados desordenados y no pasó la aserción de conservación visual. **Se retiraron esas modificaciones y se restituyó exactamente la integración de shell recibida**, no se dejó un feature flag que las active.

Permanece la flecha ocre real, el separador sutil y los breadcrumbs asociados al cursor. El intento inicial de posicionamiento inferior que ya existía se conserva, pero no garantiza anclaje permanente al cambiar la altura. La captura de un primer arranque con el prompt abajo no demuestra que todos los estados estén resueltos.

**Alternativa segura propuesta antes de continuar ese punto:** mantener la terminal nativa con breadcrumbs junto al prompt real y abordar por separado un adaptador de PSReadLine que distinga edición, reflow, prompt nuevo y salida de aplicaciones interactivas, con pruebas de resize, historial y buffer alternativo antes de activarlo. El renderer no debe mover filas ni forzar saltos de cursor durante un CLI. Cualquier diseño que mantenga una entrada inferior independiente necesitaría aprobación explícita; no se implementó.

Durante una contracción extrema después de muchas operaciones se observó además que `InvokePrompt` puede no volver a emitir el cwd inmediatamente, aunque el cambio haya sido confirmado por el shell. La prueba final establece un prompt nuevo mediante un comando ordinario en la terminal pequeña antes de probar la navegación. **No hay una pulsación de Enter automática en producción**, ni se afirma haber resuelto ese límite de redibujado de PSReadLine.

## 2. Resize exterior compartido

La versión recibida ya contenía una banda externa de 7 px calculada en el workspace. Se conserva y se coloca su hit-test en `SpatialWindowFrame`, mediante la función pura `outsideResizeEdge` de `window-geometry.ts`. El workspace únicamente elige el marco superior y delega en `startOutsideResize`; se reutilizan captura de puntero, cámara bloqueada, mínimos y cancelación originales.

Las medidas se calculan en coordenadas de pantalla CSS después de transformar el marco. Por tanto, el margen exterior sigue siendo 7 px con zoom 10–400 %, no 7 unidades del mundo. Solo se examina el fondo: no se captura el contenido de otra ventana, un campo, el selector o una selección de texto. Espacio para pan y botón central conservan su prioridad. Fuera de la banda se mantiene el desplazamiento del lienzo.

No cambia el borde visual de un píxel ni se amplían las zonas internas existentes. La prueba pura cubre las ocho direcciones a escalas 0,1 / 0,5 / 1 / 1,25 / 4, incluyendo rechazo de puntos interiores y de puntos a más de 7 px. La prueba Electron inicia los ocho gestos desde cinco píxeles exteriores y verifica cursores y geometría, además de resize exterior con zoom 83 % y 120 %.

## 3. Selector flotante

`DirectoryPicker` conserva su plantilla, tokens, callbacks tipados, búsquedas y confirmación con PowerShell. Su panel usa `popover="manual"` y `showPopover()`; es un elemento de la **top layer**, no una capa con un z-index mayor dentro de `.canvas-world`.

Esto permite escapar de `overflow` de la superficie, del marco y de los contextos creados por las transformaciones. No se reubican nodos por fuera de Angular ni se introduce CDK u otra dependencia. La top layer conserva la propiedad DOM, herencia de tema y handlers del componente.

- Ancla: el botón exacto que abrió el panel, medido con `getBoundingClientRect()`.
- Panel: coordenadas fijas de viewport, ancho máximo de 420 px CSS, altura máxima de 360 px y margen visible de 8 px.
- Preferencia superior si hay al menos 180 px o más sitio arriba; fallback inferior y clamp horizontal/vertical al viewport.
- Reposicionamiento mientras está abierto mediante animation frame; cubre cámara, scroll del breadcrumb y resize sin redimensionar la PTY. El panel permanece legible a zoom reducido en vez de escalar con el mundo.
- Scroll interno cuando falta altura. El contenedor de la terminal mantiene su propio clipping.
- Escape o clic exterior cierran. Se oculta el popover nativo **antes** de devolver foco a xterm para que la restauración automática del navegador no lo vuelva a quitar.
- Solo un selector activo entre terminales. Se limpia al cerrar/destruir su componente; también se cierra si el ancla sale del área visible o queda dentro de un contenedor inerte.
- Un clic sobre una ventana adyacente no se convierte en resize de la ventana propietaria del selector.

No hay cambios en IPC, persistencia, privilegios, proceso PTY o dependencias en esta intervención.

## 4. Pruebas ejecutadas

Entorno: Windows x64, Electron 45.7.0 / Chromium 156, Node host 24.18.0 y npm 11.16.0. Capturas a 1440 × 900 CSS y escalas forzadas 100 %, 125 % y 150 %. No equivale a prueba física multimonitor ni certifica otros SO.

| Comando | Resultado observado |
| --- | --- |
| `npm run build` | Angular, Main y preload estrictos correctos. |
| `npm run test:terminal-usability` | Correcta. Ocho bordes, ancho/altura preferidos, dos terminales adyacentes, salida y entrada nativas conservadas, buffer alternativo controlado con resize, selector fuera del marco, top layer, zoom/pan, Escape, foco, ruta Unicode y cierre de la ventana propietaria sin cerrar su vecina. **No afirma anclaje inferior permanente.** |
| `ORBITA_TEST_DPI=1.25 npm run test:terminal-usability` | Correcta. |
| `ORBITA_TEST_DPI=1.5 npm run test:terminal-usability` | Correcta. |
| `npm run test:directories` | Correcta en la ejecución final; incluye cambio manual/visual, entrada pendiente y rechazo durante un proceso activo. |
| `npm run test:workspace-terminal` | Correcta con cuatro PTY, teclado, foco, salida fuera de vista, zoom, resize y recarga. |
| `npm run test:terminal` | Correcta con PTY reales, ANSI, carga y ciclo de vida. |
| `npm run test:spatial` | 9/9 correctas; se agrega cobertura de margen externo. |
| `npm run test:persistence` | 2/2 correctas. |
| `npm run test:persistence:desktop` | Tres procesos correctos: guardado, restauración y reparación. |
| `npm run test:desktop` | Corrida final correcta. Una corrida anterior falló en `resize a escala`; no se da por demostrada ausencia de intermitencias del fixture. |

La aplicación interactiva de pantalla completa de la nueva prueba es un proceso Node controlado. No se enviaron preguntas a Codex, OpenCode o Claude Code en esta intervención. La compatibilidad completa de esos agentes y sus aprobaciones sigue necesitando recorrido manual. No se generó un paquete portable ni un instalador.

### Capturas

Generación: `npm run test:terminal-usability`. Archivos bajo `dist/terminal-adjustments/after/`, `after-1.25/` y `after-1.5/`. Las capturas previas se guardaron bajo `dist/terminal-adjustments/before/` antes de modificar código.

Evidencia seleccionada en [validación de terminales](../validacion/terminal-usability/README.md). Incluye estado anterior, marco nuevo, terminal pequeña con menú extendido sobre la vecina, zoom y cwd confirmado. Las capturas anteriores y posteriores usan datos y tamaños de escenario distintos; sirven para revisión visual y **no se presentan como un diff de píxeles equivalente**.

## Nota sobre staging

Durante esta intervención aparecieron cambios en el índice de Git que incluían una versión intermedia del prototipo. No se modificó el índice ni se hicieron commits. Las pruebas finales corresponden al **árbol de trabajo**, donde el Core de PowerShell volvió al blob recibido `a57b9b2cdae7731efdb7c1fc1cd0631321ff3314`. Revisar `git diff --cached` y `git diff` antes de confirmar cambios; el staged no debe interpretarse como la versión validada.

## 5. Pendientes y bloqueo de empaquetado

- Aprobar la alternativa nativa segura o una fase específica para el anclaje inferior continuo. No dar por completada la solicitud 1.
- Resolver y validar el redibujado tras contracciones extremas sin requerir un nuevo prompt natural.
- Recorrido humano con agentes CLI, selección de texto, trackpad, ventanas muy próximas y cambios de monitor/DPI.
- Mantener la validación prolongada e intermitencias ya documentadas de F08/F08.1.
- No iniciar empaquetado hasta nueva aprobación explícita.

## 6. Separador interno de terminal (2026-12-18)

### Uso y alcance

Las terminales PowerShell/pwsh con navegación integrada tienen un separador horizontal entre salida y escritura:

- Arrastrar arriba amplía la sección inferior; arrastrar abajo devuelve espacio a la salida. No cambia el marco exterior.
- Distribución inicial del espacio útil, descontando el separador, de 35 % para salida y 65 % para escritura. Se mantiene la proporción hasta un ajuste manual. Mínimos con fuente de 12 px: 42 px de entrada (ruta + una línea nativa) y 36 px de salida. Los mínimos crecen con la fuente. Si un marco pequeño/restaurado no puede alojarlos, se comprimen proporcionalmente conservando su geometría exterior.
- Línea de 1 px, zona de agarre de 7 px y cursor `ns-resize`. Conserva los tokens de Órbita; el acento aparece en hover, foco y arrastre.
- Separador enfocable: ↑/↓ ajustan 8 px, Shift ajusta 32 px, Home/End alcanzan los límites. Escape, pérdida de captura, blur o cambio de workspace cancelan el arrastre y recuperan la altura anterior.
- Altura preferida independiente por vista; se recupera al ampliar un marco que la había limitado. No se guarda en el layout y vuelve al valor inicial al reconstruir la vista.
- La ruta permanece debajo del separador; confirmar un cambio de directorio conserva las comprobaciones del prompt libre. El historial superior se desplaza sin mover la ruta ni la edición inferior.

Se conserva **PSReadLine**, incluido historial, selección, autocompletado y pegado seguro existentes. No se añade un editor de comandos propio. Las sesiones sin integración de prompt (CMD, Git Bash, perfiles personalizados y agentes lanzados directamente) conservan su pantalla nativa completa; no tenían el separador/ruta de PowerShell que motiva este ajuste. Ejecutar un programa desde PowerShell mantiene su entrada nativa; en pantalla alternativa usa el área superior disponible.

### Implementación y límites

Se revisaron `orbita-ui` (API pública, catálogo y ContextualPanel) y el resize del marco. El panel solo ofrece resize horizontal de su borde: no sirve de splitter de terminal. Se reutilizan las convenciones de captura, cancelación y teclado, manteniendo este comportamiento privado en `features/terminal/terminal-split.ts`. No cambia la API de Orbita UI.

`TerminalView` conserva su xterm editable y una sola PTY. Para separar salida y prompt sin alterar filas internas, mantiene un segundo xterm **solo de salida**, alimentado con los mismos bytes y dimensiones. Se recortan/desplazan los contenedores completos, manteniendo las coordenadas nativas de selección/cursor. La pantalla de salida no acepta stdin ni responde a consultas de dispositivo; teclado, pegado y respuestas de protocolo pertenecen exclusivamente al xterm original. Copiar desde la salida utiliza la misma política de portapapeles existente.

- Ambas pantallas procesan cada lote antes de confirmar su consumo. Los resizes esperan a que ambas terminen de analizar la salida pendiente, evitando interpretar un mismo lote con dimensiones distintas.
- Mover el separador con el prompt normal cambia el área visible, manteniendo estable la cuadrícula lógica que abarca ambas secciones. Tampoco se cambia esa cuadrícula al aceptar Enter: el redibujado final de PSReadLine/ConPTY puede llegar después de la pulsación.
- En el búfer normal, cuando Enter invalida el marcador de directorio, la línea lógica del cursor permanece abajo y el historial muestra las líneas anteriores. Esto permite continuar una instrucción incompleta sin trasladar el editor al historial.
- La pantalla alternativa recibe la altura superior efectiva mediante el `ResizeObserver → FitAddon → resize` existente. Pan/zoom por sí solos no redimensionan la PTY. El arrastre convierte píxeles de pantalla a unidades locales según la escala del lienzo.
- Se conservan ambos nodos durante el ajuste, el ID de sesión, la salida ANSI y los límites de scrollback configurados. El segundo emulador añade un búfer/renderizador acotado por terminal integrada; no crea otro proceso. No se deduce estabilidad prolongada de las pruebas funcionales.
- El límite visual al volver de pantalla alternativa depende del redibujado del programa/shell, como en la integración anterior. La prueba utiliza un CLI controlado; no certifica todos los TUI, lectores de pantalla, IME, trackpads o cambios físicos de monitor/DPI.

No se modifican Core, integración de shell, IPC, persistencia, versiones o dependencias. Los prototipos anteriores de forzar líneas/saltos del prompt no se reactivan. Este mecanismo sustituye ese intento para el separador de las terminales integradas.

Validación del 18/12/2026 en Windows, Electron 45.7.0, escala 100 %. Después de `npm run build`, la regresión de `node scripts/run-terminal-split.cjs` falló al editar una continuación (salida 1). Tras el ajuste y `npm run build:renderer`, la misma prueba terminó con salida 0. Verificó clics en ambas zonas, distribución inicial, selección y copia superior, arrastre, mínimos, recuperación de altura, comandos, zoom y pantalla alternativa. Foco emulado por CDP. El entorno de prueba registró un aviso de IPC sin manejador para `projects:load`.

### Verificación

Windows x64; Node host 24.18.0, Electron 45.7.0, Angular 22.3.3 y xterm 6.0.0. Compilación estricta, incluyendo templates Angular.

```powershell
npm run build
node scripts/run-terminal-split.cjs
$env:ORBITA_TEST_DPI = '1.25'
node scripts/run-terminal-split.cjs
Remove-Item Env:ORBITA_TEST_DPI
```

El runner crea un perfil temporal y exige informe nuevo completo **y exit 0**. El harness drena sus PTY antes de cerrar. Conserva/restaura el portapapeles del sistema. No ejecutar pruebas de foco/portapapeles simultáneamente con otros recorridos gráficos.

| Comprobación | Resultado |
| --- | --- |
| `npm run build` | Correcto: Angular, Main y preload estrictos. |
| `node scripts/run-terminal-split.cjs` | Correcto, informe nuevo y exit 0. Arrastre arriba/abajo, tamaño exterior, límites, teclado/Escape, zoom, dos terminales independientes, misma PTY/nodos, línea larga envuelta, historial PSReadLine, copia de salida, pegado multilínea sin ejecución anticipada, contracción/ampliación exterior, scroll independiente, CLI en pantalla alternativa y retirada de la ruta al salir del proveedor filesystem. |
| Mismo runner, `ORBITA_TEST_DPI=1.25` | Correcto en el reintento, informe nuevo y exit 0; escala forzada, no monitor físico. |
| Integración `workspace-terminal-desktop` | Correcta con cuatro PTY, foco, historial, cámara, resize exterior, salida fuera de vista, cierre selectivo y recarga; exit 0. |
| Integración `directory-desktop` | Correcta: navegación, ruta Unicode, overlay, foco, independencia y rechazo durante un proceso activo. |
| Integración `terminal-usability-desktop` | Correcta en el reintento, exit 0: ocho bordes exteriores, edición durante resize, CLI controlado, selector flotante, zoom/pan, ruta Unicode y cierre independiente. No sustituye la prueba específica del splitter. |

Evidencia local: `dist/terminal-split/` y `dist/terminal-split-1.25/`: `results.json`, `run.json`, log y capturas. `tests/clipboard-desktop.cjs` selecciona ahora solo la pantalla nativa para evitar contar dos veces las mismas filas; no se ejecutó en este ajuste su recorrido contra agentes reales.

#### Incidencias conservadas

1. Primer prototipo: el emulador de salida respondía también a consultas de dispositivo y aparecía texto de protocolo en el prompt. Se deshabilitó completamente su stdin y se mantuvo una sola ruta de respuestas/entrada.
2. Reducir/restaurar la cuadrícula al aceptar Enter dejaba restos de una línea envuelta. Se mantuvo estable la cuadrícula normal y se sincronizó el resize con el análisis de ambos emuladores; la prueba final verifica el resultado exacto del comando.
3. El harness inicial tenía códigos de tecla/escape de texto incorrectos, comprobaba el texto del comando en lugar del resultado y no esperaba al nuevo epoch de prompt. Se corrigieron las comprobaciones, sin relajar el resultado esperado.
4. La selección del marco inferior mediante foco directo no garantizaba que estuviera al frente; el test usa un clic real en su cabecera antes del arrastre a escala. El recorrido antiguo de workspace también apuntaba al centro completo de xterm, ahora recortado: selecciona el viewport superior para probar scroll.
5. Un recorrido de workspace terminó con `Render frame was disposed before the request completed`; otro falló en el hit-test antiguo de scroll. Se conservan como intentos fallidos; el recorrido posterior con selector actualizado terminó con exit 0.
6. Un intento al 125 % perdió el foco nativo durante la entrada y no insertó la línea parcial (`document.hasFocus() === false` en el diagnóstico). El reintento completo pasó. El harness de navegación heredado informa `projects:load` sin handler; este diagnóstico no impidió sus aserciones.
7. El primer recorrido general de usabilidad falló al esperar la captura nativa del resize exterior. Sin modificar ese mecanismo, el reintento completo terminó con exit 0. Se conserva la intermitencia; no se declara estabilidad prolongada.
8. Una comprobación final de copia detectó que limpiar la selección desde `onData` también la retiraba ante tráfico de protocolo. La limpieza se vinculó a teclado, eventos de entrada y pegado del usuario; las respuestas de dispositivo/foco no la alteran. Los recorridos finales al 100 % y 125 % verificaron copia y retirada de la selección al volver a escribir/pegar.

No se regeneró ni ejecutó el instalador/candidato. La evidencia corresponde a Electron de desarrollo con datos aislados.
