# Órbita UI · Documentación

Aplicación Angular independiente. Desde la raíz del workspace con Node 24 y las dependencias instaladas mediante `npm ci`:

```sh
npm run docs
```

Abre http://localhost:4301/ (4300 está reservado para el renderer). Para elegir otro puerto, usar `npm run docs -- --port 4310`. El comando compila la biblioteca antes de lanzar Angular CLI. Para trabajo simultáneo se puede iniciar `npm run watch:ui` y, una vez disponible el paquete, `npx ng serve orbita-ui-docs`.

## Organización

- `src/main.ts` contiene el shell, navegación, buscador (Ctrl K y Enter) y el tema local.
- `src/catalog.ts` define las secciones y páginas. Cada registro origina una ruta /id y un enlace. El título de una exportación debe coincidir con su nombre público.
- `src/page.ts` elige las secciones de la página según sus datos. `src/blocks.ts` contiene encabezado, tabla, demostración, tokens y código copiable.
- `src/examples/` contiene componentes standalone reales. Angular CLI copia sus propios archivos TypeScript como recursos de texto de la documentación para que el código visible coincida con el ejecutado. No colocar información privada en ellos. El catálogo de tokens lee la hoja neutral del paquete compilado.
- `src/styles.css` pertenece al sitio. La superficie de ejemplo es clara incluso en modo oscuro para preservar la apariencia neutra. Las variantes se limitan al contenedor personalizado.

## Agregar una página

1. Añadir un registro a `pages` con id único, título, índice de grupo, resumen y detalle. No se modifica el layout ni el router. Para API usar filas `nombre|tipo|descripción`. Para bloques breves usar `code`.
2. Para una demostración crear un archivo en `src/examples/` con nombre igual al identificador de demo y extensión .ts. Usar imports desde `orbita-ui`, datos ficticios, HTML inline y una clase exportada. Añadir el identificador a Page.demo y registrar el componente en los imports y el switch de Demo.
3. Mostrar primero el caso neutro. Si hay variante, proporcionar el CSS del consumidor en `css` y limitar su efecto en el ejemplo a `.stage.custom` o una clase explícita del overlay.
4. Comparar entradas, eventos, tipos y valores iniciales con la API pública, los documentos y el changelog de la biblioteca. Actualizar snippets y ejemplos juntos. El control del catálogo detecta exportaciones sin página, rutas duplicadas y ejemplos sin archivo, pero no certifica el comportamiento del navegador.

```sh
node --test projects/orbita-ui-docs/catalog.test.mjs
npm run build:ui
npx ng build orbita-ui-docs
```

Revisar navegación directa, búsqueda, ambos temas, teclado, cierre, foco y copia en navegador. La versión actual de la biblioteca ofrece ModalPanelDirective para dialog nativo, sin servicio de modales. La apertura programática de popovers sí dispone de servicio y referencia con resultado.

