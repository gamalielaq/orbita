# Workspace espacial

Órbita es una aplicación de escritorio para organizar terminales reales en un lienzo navegable.

## Ejecutar en Windows

Requiere Node.js 24 LTS (desde 24.15.0) y npm 11. Desde PowerShell:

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

Órbita guarda la distribución y abre nuevas shells al restaurarla. Consulta la [Fase 07](docs/especificaciones/fase-07.md) para el archivo, el respaldo y la restauración.

Consulta la [Fase 08](docs/especificaciones/fase-08.md) para el benchmark, los resultados y la prueba prolongada.

- [Árbol de archivos y catálogo de componentes](docs/arquitectura/estructura-del-proyecto.md)
- [Consolidación de arquitectura — Fase 04.1](docs/especificaciones/fase-04.1.md)
- [Resultados y recorrido manual de Fase 04](docs/especificaciones/fase-04.md)
- [Resultados y recorrido manual de Fase 03](docs/especificaciones/fase-03.md)
- [Resultados de Fase 02](docs/especificaciones/fase-02.md)
- [Resultados de Fase 01](docs/especificaciones/fase-01.md)
- [Índice de la documentación](docs/README.md)
- [Roadmap del MVP](docs/especificaciones/roadmap.md)
