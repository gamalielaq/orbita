# Persistencia, IPC y seguridad
## Datos
Inspeccionar JSON versionado existente en app.getPath('userData'). Mantener layouts previos, cámara, ventanas y cwd. Migración idempotente desde v0.1, backup previo, escritura atómica mediante temporal y reemplazo compatible Windows, validación de esquema, recuperación ante corrupción, no sobrescribir versión futura desconocida. Evitar autosave vacío durante restauración; debounce y flush controlado al cerrar. No adoptar SQLite sin evidencia.

Persistir catálogo, workspaces, referencias estables, perfiles, preferencias y descriptores CLI; no persistir tokens, contraseñas, salida PTY, historial de chat ni procesos vivos. Restaurar terminales frescas según comportamiento existente; no relanzar agentes o comandos automáticamente. Si cwd no es verificable, distinguir último conocido de actual; no afirmar sincronización por parsear prompt arbitrario. Rutas faltantes no bloquean otros registros. Eliminar registro no elimina archivos. No eliminar workspaces con procesos sin confirmación explícita.

## IPC
contextIsolation, nodeIntegration desactivado, sandbox según compatibilidad verificada, CSP y navegación restringida. Validar sender/origen, ownership de sesión, tipos, tamaños, rutas y permisos. Preload no expone ipcRenderer ni shell arbitrario. Usar APIs específicas y serializables; errores sanitizados. No interpolar rutas/ramas en comandos shell; spawn/execFile con argv y shell:false cuando sea viable. Resolver ejecutables Windows y wrappers .cmd de forma segura; no concatenar entrada libre a cmd.exe. Validar nombres con Git y usar separadores de opciones donde proceda. Timeouts, cancelación, límites de salida y limpieza de procesos propios.

## Git y privacidad
Git local es fuente de verdad. No fetch/pull/push automáticos, no cambios de credenciales, no force, reset, clean, stash automático, eliminación de ramas/worktrees ni hooks configurados por Órbita. Las operaciones Git pueden activar hooks/filtros del repo; tratar repositorios no confiables con prudencia y no abrirlos automáticamente. No enviar código, rutas privadas, variables de entorno o logs a terceros. No exponer secretos en configuración o diagnósticos. Respetar permisos y symlinks/junctions; canonicalización Windows con pruebas de mayúsculas, UNC y rutas largas cuando sea viable.

## Errores y concurrencia
Serializar mutaciones por repo, revalidar estado antes de operar, refrescar después, no asumir éxito parcial. Si Git cambia externamente, invalidar snapshot al volver foco o por observación acotada; evitar watchers recursivos costosos. No matar procesos no propios. Registrar errores accionables sin datos sensibles.
