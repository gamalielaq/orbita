# Workspace espacial

Órbita es una aplicación de escritorio para organizar terminales reales en un lienzo navegable.

## Proyectos locales · Fase 12

Abre **Projects** desde el rail/header y pulsa **+** para registrar un directorio existente. Puedes buscar, seleccionar, renombrar, actualizar su ubicación y quitarlo del registro sin borrar archivos. **Abrir terminal** crea una sesión nueva en ese proyecto; las sesiones existentes y su cwd no cambian al editar el registro. La selección y las asociaciones se recuperan al reiniciar. Git indica metadatos detectados, no ramas ni integridad verificada.

[Uso y alcance](docs/especificaciones/fase-12.md) · [arquitectura/componentes](docs/arquitectura/proyectos-locales.md) · [validación y límites](docs/validacion/fase-12/README.md).

```powershell
npm run test:projects
npm run test:projects:desktop
```

El registro `projects.json` y su backup están en `userData`, separados de `workspace.json`. No hay creación de carpetas, git init, ramas/worktrees, múltiples workspaces o IA. La instalación previa no se actualizó; para usar este código ejecuta `npm run build` y `npm start`.

## Orbita UI

Librería Angular standalone **0.1.0**, con versionado independiente y sin publicación externa: `ContextualPanel` e `IconButton`, tema neutro y tokens CSS personalizables. [README de la librería](projects/orbita-ui/README.md) · [arquitectura y procedimiento de incorporación](docs/arquitectura/orbita-ui.md) · [validación](docs/validacion/orbita-ui/README.md).

```powershell
npm.cmd run build:ui
npm.cmd run test:ui
npm.cmd run test:ui:package
npm.cmd run build
npm.cmd run test:ui:desktop
```

Para desarrollo simultáneo: `npm run watch:ui` y, tras el primer build, `npm run serve:renderer` en otra terminal si no está ocupado el puerto 4300. No recargar automáticamente Electron con sesiones activas. Órbita importa el paquete compilado mediante su API pública; su tema Warm Graphite permanece en el consumidor.

## Instalador Windows v0.1.0

Generado e instalado localmente, sin firma ni publicación. [Build, instalación, persistencia y límites](docs/especificaciones/fase-09.md) · [rutas, SHA-256 y resultados](docs/validacion/release-0.1.0/README.md).

```powershell
npm.cmd run make
npm.cmd run inspect:release
```

## Ejecutar en Windows

Requiere Node.js 24 LTS (desde 24.15.0) y npm 11.16 o superior de la rama 11. Desde PowerShell:

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd start
```

Pulsa **+ Terminal** para abrir una shell real. Usa **Directorio…** para elegir dónde abrir las terminales siguientes; por defecto se usa tu directorio personal. Arrastra el título para mover la ventana o sus bordes para redimensionarla. Arrastra el fondo para desplazarte, haz zoom con la rueda sobre el fondo y pulsa **Encuadrar** para recuperar todas las ventanas. Dentro de una terminal, la rueda desplaza su historial. Electron puede descargar su binario en la primera ejecución.

En PowerShell compatible, los segmentos de ruta sobre el prompt abren un selector de carpetas y unidades con filtro. Explorar no cambia el directorio: pulsa **Ir a esta carpeta** para confirmarlo. Escape cierra el selector. La navegación requiere un prompt vacío confirmado por el shell y no envía comandos a procesos activos. Consulta el [estado y límites de Fase 08.1](docs/especificaciones/fase-08.1.md).

## Verificar

```powershell
npm.cmd run build
npm.cmd run test:spatial
npm.cmd run test:desktop
npm.cmd run test:terminal
npm.cmd run test:terminal:portable
npm.cmd run test:workspace-terminal
npm.cmd run test:directories
npm.cmd run test:persistence
npm.cmd run test:persistence:desktop
npm.cmd run test:benchmark
```

Las pruebas verifican la cámara, la geometría de las ventanas, sus gestos y el contenido interactivo, además del arranque y el layout en Electron.

`npm.cmd run start:terminal` sigue disponible como laboratorio de diagnóstico. Consulta la [guía de Fase 06](docs/especificaciones/fase-06.md) para probar la integración y la [Fase 05](docs/especificaciones/fase-05.md) para el motor PTY.

Órbita guarda la distribución y el último cwd confirmado por PowerShell/CMD, y abre nuevas shells al restaurarla, sin reanudar procesos ni repetir comandos. Consulta la [Fase 07](docs/especificaciones/fase-07.md) para el archivo, el respaldo y la restauración.

Consulta la [Fase 08](docs/especificaciones/fase-08.md) para el benchmark, los resultados y la prueba prolongada.

- [Árbol de archivos y catálogo de componentes](docs/arquitectura/estructura-del-proyecto.md)
- [Consolidación de arquitectura — Fase 04.1](docs/especificaciones/fase-04.1.md)
- [Resultados y recorrido manual de Fase 04](docs/especificaciones/fase-04.md)
- [Resultados y recorrido manual de Fase 03](docs/especificaciones/fase-03.md)
- [Resultados de Fase 02](docs/especificaciones/fase-02.md)
- [Resultados de Fase 01](docs/especificaciones/fase-01.md)
- [Índice de la documentación](docs/README.md)
- [Roadmap del MVP](docs/especificaciones/roadmap.md)
