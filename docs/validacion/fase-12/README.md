# Validación F12 — proyectos locales

Implementación autorizada. Evidencia de Windows x64 en el host de desarrollo, no certificación universal ni aceptación de Windows limpio. [Especificación](../../especificaciones/fase-12.md) · [arquitectura](../../arquitectura/proyectos-locales.md) · [archivos de esta intervención](files.md).

## Entorno

Node host 24.18.0, npm 11.16.0; Angular core 22.3.3, builder 22.3.1, TypeScript 6.0.3. Electron 45.7.0/Node embebido 24.23.0/Chromium 156. Plataforma/release y fecha del reloj del host en `environment.json`. No se cambiaron dependencias ni se hizo otro npm ci limpio.

## Resultados ejecutados

| Comando / prueba | Resultado real |
| --- | --- |
| `npm run build` | Producción renderer + Orbita UI APF + Main/preload estrictos, exit 0. |
| `npm run test:projects` / suite Core final | 12/12 proyectos; junto con spatial 9, workspace-store 2 y cwd 2: **25/25**. |
| `npm run test:projects:desktop` | Exit 0 y reporte fresco requerido por wrapper. Registro/cancelación/duplicado, metadatos Git, edición, búsqueda/selección, disponibilidad/relocalización, baja, permisos IPC, tokens usados/ajenos por propósito/revocados y selector único. |
| PTYS nativas F12 | Tres terminales, ID/cuadrícula/cámara/geometría y borrador preservados al editar/dockear. Formulario/selección/foco conservados floating/docked y borrador también hidden. Tras reload: tres PTYS nuevas, proyectos/selección/asociación estables y último cwd confirmado restaurado, no la raíz del proyecto. |
| `npm run test:ui` | **12/12**, biblioteca sin cambios. |
| `npm run test:ui:package` | APF independiente, npm pack, instalación/build de consumidor neutro y API pública, exit 0. |
| `npm run test:ui:desktop` | Consumidor neutro + Shell nativos, exit 0; copia del reporte en `ui-desktop.json`. |
| `node scripts/check-projects-package.cjs` | Forge aislado, exit 0. Core/IPC/renderer presentes, sin tests/fuentes de librería/Vitest/jsdom. Inspección posterior compara los JS/CJS de runtime con el build actual, sin diferencias. |
| `node tests/projects-packaged.cjs <EXE>` | EXE real: registro semillado en userData, UI y backend del paquete, cwd con corchetes/apóstrofe confirmado, edición/docking sin recreación, cierre/reapertura, asociación/cwd y baja no destructiva. |
| `npm run test:desktop` | Exit 0; capabilities actualizado para incluir el nuevo puente Projects, conservando clipboard. |
| `npm run test:workspace-terminal` | Exit 0. |
| `npm run test:directories` | Exit 0, incluida la inspección compartida de directorios. |
| `npm run test:persistence:desktop` | Último recorrido completo exit 0; hubo un intento previo con fallo nativo al cerrar, conservado debajo. |
| Electron `tests/clipboard-desktop.cjs <EXE nuevo>` | Exit 0: PowerShell (tres atajos/multilínea/Enter), copiar-pegar menú/CMD, OpenCode, Codex y Pi. No se modificó la lógica de portapapeles. |
| `git diff --check` de working tree | Exit 0 (advertencias LF/CRLF). El índice fue modificado externamente; cached check señala whitespace en logs históricos de Orbita UI, no se alteraron/stagearon para ocultarlo. |

La prueba de selector usa el adaptador nativo inyectado: valida el flujo UI/Core/IPC, no automatiza el diálogo del sistema operativo. El test del EXE usa un registro semillado mediante el esquema/Core de test, sin selector alternativo ni IPC de pruebas en producción. La creación, edición, terminales, baja y restauración de ese recorrido sí ocurren en el ejecutable empaquetado.

Git se prueba mediante metadatos pasivos de fixtures: directorio/archivo `.git`, ancestro y junction sin seguir. No se afirma validar la integridad de un repositorio ni ejecutar comandos Git. Pruebas de identidad incluyen junction, casing del host, directorio reemplazado, UUID estable y reparación explícita.

## Fallos encontrados y reintentos

- **Cwd inicial real de PowerShell:** una primera aserción miraba demasiado pronto el DTO de creación. Al exigir el primer prompt se detectó la ubicación real `System32/...` en vez del proyecto. Se corrigió el bootstrap literal antes del primer prompt, no se inyectan comandos a CLIs activas. `desktop-before-cwd-fix.log` conserva el fallo. El recorrido nativo y el EXE final verifican el cwd real, incluido apóstrofe/corchetes.
- **Harness:** se corrigió quoting de una expresión JS del test. Otro recorrido intentó confirmar mientras el formulario seguía deshabilitado durante la selección asíncrona; se conservó `desktop-controls-timing.log` y el harness ahora espera el control habilitado en lugar de añadir sleeps o relajar aserciones.
- **Persistencia/ConPTY:** un intento terminó en etapa write con `3221226505` (`0xC0000409`) después de las aserciones de cuatro PTYS. Reintento y recorrido final exit 0. `persistence-desktop-attempt.log` conserva el fallo; no se certifica teardown prolongado estable.
- La ventana ajena del test genera en Main un rechazo esperado de `app:get-version`; Projects devuelve NOT_AUTHORIZED y el renderer principal no registra errores/CSP. No se silencia ni se debilita autorización por ese diagnóstico.

## Artefacto local

`dist/phase-12-validation/electron-package/Orbita-win32-x64/Orbita.exe`, sin nuevo instalador, instalación, firma o publicación. La comparación del runtime está en `package.json`; `artifacts.json` registra SHA-256 del EXE/ASAR y comprobaciones seleccionadas del código. Este paquete no sustituye el Squirrel/instalación anteriores. Los perfiles de pruebas son temporales y separados de los del usuario.

## Límites pendientes

- Recorrido manual del selector OS, revisión UX/lectores de pantalla, ACL con usuarios reales, discos extraíbles, DPI/multimonitor físicos y validación prolongada. No se probaron otras plataformas/filesystems/versiones Angular o Chromium.
- Sin huella previa o inodo utilizable no se garantiza continuidad física; dispositivo/inodo tampoco es una certificación universal. No hay búsqueda automática de proyectos movidos.
- Inspecciones asíncronas acotadas, pero una operación de filesystem no cancelable del SO puede tardar; no hay watchers ni actualización instantánea de cambios externos.
- Registro y layout no tienen commit conjunto. Tras crash puede faltar la asociación; se reconcilia sin cerrar PTYS y se conserva la restauración del cwd. Un catálogo corrupto/recuperado permanece protegido y requiere intervención para volver a escribir.
- Detección Git ligera, no integridad, ramas, worktrees ni bare repos sin marcador; no se sigue un enlace `.git`. No hay runtime detection, scaffold, múltiples workspaces o IA.
- Se conservan las limitaciones de F08/F09 y Orbita UI (SSR/hidratación, Shadow DOM, otros navegadores, licencia/publicación). No se repitió instalación Windows limpio ni un clon completo con npm ci.
- El índice cambió concurrentemente. Los resultados corresponden al working tree/build y runtime comparados, no garantizan que un commit construido solo desde el índice contenga esta intervención completa.
