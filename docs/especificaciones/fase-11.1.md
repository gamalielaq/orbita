# Fase 11.1 — Arquitectura visual y primera implementación de Stitch

## Estado

Implementación inicial realizada tras aprobar el análisis y la estrategia híbrida. Shell y bienvenida integrados con recursos locales y comparación visual automatizada. **Aceptación visual humana y estabilidad prolongada pendientes.** No se da por cerrada F08.1, ni por realizadas las fases de instalador, proyectos, IA o automatizaciones.

Se conservaron los cambios previos de F08.1 y los trece HTML originales. La [arquitectura visual](../arquitectura/arquitectura-visual.md) describe límites, estilos, recursos, correspondencia futura y diferencias justificadas.

## Alcance entregado

- Tokens claros/oscuros exactos de la configuración compartida de Stitch.
- Sora, Geist, Geist Mono y Material Symbols locales, con licencias y hashes.
- Shell único con cabecera de 40 px, rail de 44 px, logo SVG original, contexto, accesos de navegación/perfil, estado y contenedor espacial.
- Variantes workspace/bienvenida, sin duplicar layouts completos.
- Bienvenida de 640 px: cuatro tarjetas, textos e iconos, cierre, `Skip setup` y franja de atajos.
- `Open a terminal` crea una PTY real. Funciones futuras muestran aviso explícito de indisponibilidad.
- Controles nativos Windows mediante titlebar overlay, sin nuevas APIs genéricas de ventana.
- El workspace continúa montado al mostrar la bienvenida; no se reinician sus sesiones.
- El tema de xterm consume colores del Design System y actualiza sus colores al cambiar la clase del tema sin recrear la PTY. Se espera la fuente local para la cuadrícula inicial.

## Ejecutar

```powershell
npm.cmd run build
npm.cmd start
# Previsualización explícita, también con un layout ya existente:
npm.cmd run start:welcome
# Abrir el workspace directamente:
npm.cmd run start:workspace
npm.cmd run test:visual
```

El primer arranque sin `workspace.json` ni respaldo muestra bienvenida. El logo vuelve a abrirla y cerrarla conserva las sesiones. No se añadió un esquema de onboarding persistente ni se modificó el esquema del layout.

## Método visual

Entorno ejecutado: Windows x64, Node host 24.18.0, npm 11.16.0, Electron 45.7.0, Chromium 156.0.8078.129, Node embebido 24.23.0. Build de producción, perfiles temporales, UI sin red. No se declara soporte de otro SO.

`tests/visual-desktop.cts`:

1. Lee los originales sin modificarlos y registra sus hashes.
2. Compila su configuración con Tailwind 3.4.17/PostCSS local; elimina únicamente enlaces/scripts de CDN en la respuesta del fixture y usa los mismos WOFF2 locales. El documento de referencia no tiene preload ni puente.
3. Captura los HTML originales, incluido su mínimo de 1024 px, y otra variante con la adaptación explícita a `100vh`.
4. Captura Angular a 1440 × 900 CSS, espera las fuentes, comprueba carga real y rechaza solicitudes de red y errores de CSP.
5. Genera diff sin dependencias de imágenes: un píxel cuenta como diferente si algún canal RGB difiere más de 8/255. Guarda también el delta medio.
6. Compara sin máscara la captura completa. Comprueba separadamente dos regiones de la bienvenida fuera de la línea adaptada de zsh, exigiendo cero píxeles diferentes en esas regiones, y menos del 1 % en el bloque completo.
7. Verifica hover ocre, funciones pendientes, terminal real, conservación de ID/estado al alternar bienvenida, tamaños 800 × 600 y 420 × 280, tema claro y guardado final desde la URL de bienvenida.

La captura de WebContents no incluye necesariamente todos los píxeles del chrome nativo de Windows. Las escalas forzadas no sustituyen una validación física multimonitor.

### Resultado de bienvenida

Comparación contra la referencia adaptada a viewport, no contra el HTML de 1024 px recortado:

| Escala | Captura física | Diferencia completa | Diferencia del bloque de 640 × 380 CSS | Regiones fuera de la descripción adaptada |
| --- | --- | ---: | ---: | ---: |
| 100 % | 1440 × 900 | 0,2038 % | 0,6986 % | 0 píxeles |
| 125 % | 1800 × 1125 | 0,1891 % | 0,6361 % | 0 píxeles |
| 150 % | 2160 × 1350 | 0,1751 % | 0,5919 % | 0 píxeles |

La diferencia del bloque corresponde a `Launch a shell…` frente a `Launch zsh…`. El resto de la captura incluye las adaptaciones de la cabecera nativa. **No se convierte este porcentaje en una afirmación de equivalencia absoluta de toda la aplicación.**

Default Workspace difiere aproximadamente un 11–13 % de la captura completa en las corridas observadas: sus terminales estáticas y datos ficticios no existen en el fixture de workspace vacío, mientras la aplicación conserva sus controles reales. Se guardan los diffs, sin ocultar ese resultado ni insertar terminales HTML falsas para reducirlo.

Capturas regenerables bajo `dist/visual/` y `dist/visual-dpi-{escala}/`. La evidencia seleccionada se conserva bajo `docs/validacion/fase-11.1/`.

## Pruebas y límites reales

| Comando | Evidencia observada |
| --- | --- |
| `npm run build` | Compilación estricta Angular/Main/preload correcta, también después de recuperar dependencias. |
| `npm run test:visual` | Correcta: comparación, hover, offline, tamaños compactos, tema claro, PTY conservada y guardado al cerrar. |
| `ORBITA_TEST_DPI=1.25 npm run test:visual` (Git Bash) | Correcta. |
| `ORBITA_TEST_DPI=1.5 npm run test:visual` (Git Bash) | Correcta. |
| `npm run test:spatial` | 8/8 correctas. |
| `npm run test:persistence` | 2/2 correctas. |
| `npm run test:terminal` | Correcta con cuatro PTY, aislamiento, carga, ANSI y ciclo de vida. |
| `npm run test:terminal:portable` | Correcta desde paquete temporal `resources/app` durante esta intervención. No es un instalador. |
| `npm run test:workspace-terminal` | Corridas correctas y fallos intermitentes de prompt/entrada/timeout; no se declara estabilidad prolongada. |
| `npm run test:directories` | Corridas correctas; también reaparecieron ausencia del breadcrumb inicial y timeout, ya documentados en F08.1. No se declara resuelto ese problema. |
| `npm run test:persistence:desktop` | Corridas correctas de los tres procesos; hubo también timeouts de fixture. |
| `npm run test:desktop` | Corridas correctas de aislamiento, layout, cámara y ventanas; hubo fallos de temporización de entrada/gestos durante la adaptación. |
| `npm audit --omit=optional` | 0 vulnerabilidades en la consulta ejecutada. |

Los fixtures se actualizaron para comprobar las nuevas invariantes (cabecera de 40 px, rail de 44 px y estado contextual), esperar resultados de eventos nativos y evitar throttling de animación si otra ventana oculta la prueba. Esto último se limita a las pruebas: no cambia la política de producción ni demuestra que F08.1 esté resuelta. La suite de persistencia fuerza `--workspace`, ya que su objetivo no es el onboarding. Se conservan las aserciones funcionales.

### Incidente de instalación reproducible

`npm ci` en `D:\DESK` falló con `EBUSY`: un `ng serve --port=4300` previo mantenía abierto Sass. No se detuvo ese proceso. Un intento de instalación en directorio temporal también agotó su plazo. Se recuperaron los archivos faltantes y se completó `npm install --ignore-scripts --offline --no-audit`; el binario Electron se restauró mediante su instalador usando la caché local. La compilación y las pruebas visuales/PTY se volvieron a ejecutar después.

**No se presenta ese proceso como un `npm ci` limpio aprobado.** Debe repetirse en el proyecto después de cerrar voluntariamente el servidor previo. Tailwind 3.4.17 y PostCSS 8.5.35 quedan fijados en manifest y lockfile. No cambiaron las versiones de Angular, Electron o node-pty.

## Pendientes antes de cerrar

- Aceptación visual humana de las adaptaciones Windows, datos reales y layout compacto.
- Snap Layout, minimizar/restaurar y escenarios DPI físicos/multimonitor. Los fixtures prueban API de maximización/layout, no toda la interacción nativa.
- Resolver la intermitencia de F08.1 y repetir recorridos largos sin afirmar estabilidad por una corrida favorable.
- Repetir instalación limpia con el servidor de desarrollo detenido.
- Recorrido real con agentes CLI autenticados, aprobación y resize. No se ejecutó en esta fase.
- Perfil de memoria/rendimiento y benchmark largo de F08; no ejecutados aquí.
- Definir atajos Windows. Los símbolos ⌘ de las referencias aún no son bindings operativos.
- Un futuro selector funcional de tema debe coordinar también el color de los controles nativos; ahora el chrome nativo está configurado para el tema oscuro predeterminado y se valida el tema claro del renderer.

No hay commits automáticos ni implementación de proyectos, autenticación, IA, workflows o instalador.
