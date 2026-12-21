export const groups = ['Introducción', 'Fundamentos', 'Componentes', 'Directivas', 'Servicios', 'Utilidades y contratos'];
export interface Page {
  id: string;
  title: string;
  group: number;
  summary: string;
  detail: string;
  demo?: 'icon'|'panel'|'header'|'popover'|'modal'|'service';
  api?: string[];
  code?: string;
  css?: string;
}
const position = 'bottom-start, bottom-center, bottom-end, top-start, top-center, top-end, left o right';
const config = [
  'data|D|Sin datos. Contenido de la instancia.',
  'position|PopoverPosition|bottom-start · ' + position,
  'gap / margin|number|6 / 8 px · separación y margen del viewport',
  'width / minWidth / maxWidth / maxHeight|string o number|Sin fijar. Unidades CSS o píxeles.',
  'panelClass|string o string[]|Sin clases adicionales.',
  'closeOnEscape / closeOnOutsideClick|boolean|true / true',
  'autoFocus|boolean|Sin fijar. La activación de teclado enfoca por defecto.',
  'restoreFocus|boolean|true · si el foco estaba dentro',
  'trigger|click, hover, manual|click · solo directiva',
  'openDelay / closeDelay|number|160 / 240 ms · hover'
];
const popCss = `/* CSS global. Pasar panelClass: 'ejemplo' en la configuración. */
.ejemplo {
  background: #25203e;
  color: white;
  border-radius: 12px;
  padding: 16px;
}`;
export const pages: Page[] = [
  { id:'inicio', title:'Primeros pasos', group:0, summary:'Explora las piezas de Órbita UI, prueba su comportamiento y copia ejemplos para tu aplicación Angular.', detail:'Elige una posición y abre el selector. Prueba Escape o selecciona un color para devolver un resultado.', demo:'popover' },
  { id:'arquitectura', title:'Arquitectura', group:0, summary:'Componentes standalone y directivas de comportamiento con una única entrada pública.', detail:'El paquete Angular se compila en dist/orbita-ui. El consumidor controla los datos, las rutas y el tema. ContextualPanel conserva contenido proyectado, Popover usa CDK Overlay y Portal, y ModalPanelDirective controla un diálogo nativo. Ninguna pieza requiere Electron.' },
  { id:'instalacion', title:'Instalación y consumo', group:0, summary:'Órbita UI 0.1.0 es un paquete privado del workspace. No está publicado en npm.', detail:'Desde la raíz, ejecutar npm run pack:ui. En el consumidor, instalar el archivo resultante con npm install ruta/orbita-ui-0.1.0.tgz. Usar Core, Common y CDK desde 22.3.3 hasta antes de 23, Forms alineado con Core y RxJS ^7.8.2. Para trabajar en este repositorio basta npm ci y npm run docs.',code:"import { IconButton, PanelHeader } from 'orbita-ui';\n// Añadir ambos a imports del componente consumidor." },
  { id:'principios', title:'Principios de diseño', group:0, summary:'Usar controles nativos cuando resuelven la interacción y componer el contenido en el consumidor.', detail:'Un botón de icono necesita un nombre accesible. Un popover contextual deja disponible la página. Para aislar una tarea que requiere atención exclusiva, usar un diálogo modal y prever el retorno de foco.' },
  { id:'personalizacion', title:'Personalización visual', group:0, summary:'Separar estructura, valores neutros y estilo de producto.', detail:'El paquete conserva posicionamiento, foco y áreas interactivas. Sus componentes incluyen valores neutros. El CSS opcional orbita-ui/styles/neutral.css permite reiniciar el tema con .oui-theme-neutral. Aplicar tokens en :root, un contenedor o una instancia. El tema de esta guía se mantiene fuera del ejemplo.', code:':root { --oui-focus: #5330ce; }\n.toolbar { --oui-control-size: 40px; }\nbutton[ouiIconButton] { --oui-control-radius: 50%; }' },
  ...[
    ['tokens','Tokens de diseño','Variables públicas y valores del tema neutral.','initial deja que el componente resuelva su alternativa local. Los nombres --_oui-* son privados.'],
    ['colores','Colores','Superficies, texto, acciones y estados de foco.','El color de foco debe distinguirse del fondo. Los alias de superficie permiten diferenciar panel y encabezado.'],
    ['tipografia','Tipografía','Familia, jerarquía y ritmo de lectura.','La base usa la fuente del sistema. PanelHeader admite títulos y subtítulos de tamaños independientes.'],
    ['espaciados','Espaciados','Densidad, tamaño y separación de controles.','El espaciado visual y el tamaño del área interactiva son independientes. Mantener una zona cómoda para el puntero.'],
    ['bordes','Bordes y elevación','Contornos, radios, opacidad y sombras.','El panel flotante tiene sombra y radio. El modo acoplado permite ajustar ambos por separado.']
  ].map(([id,title,summary,detail]) => ({id,title,summary,detail,group:1})),
  {id:'icon-button',title:'IconButton',group:2,summary:'Un botón nativo con nombre accesible e icono proyectado.', detail:'Usar para acciones compactas. El consumidor aporta el símbolo, el evento click y el estado de selección. Prueba la estrella y compara con la acción deshabilitada.',demo:'icon',api:['label|string · obligatorio|Nombre accesible','type|button, submit, reset|button','disabled|boolean|false','click|evento DOM|Acción nativa'],css:'button[ouiIconButton] {\n  --oui-control-size: 44px;\n  --oui-control-background: #ede9fe;\n  --oui-control-radius: 50%;\n  --oui-control-color: #5b21b6;\n}'},
  {id:'panel-header',title:'PanelHeader',group:2,summary:'Encabezado opcional para diálogos y otras superficies.',detail:'Proyecta iconos y acciones. La X emite una intención que el consumidor conecta a su mecanismo de cierre. Para reemplazar todo el encabezado basta usar HTML propio.',demo:'header',api:['heading|string · obligatorio|Título','subtitle|string|Vacío','headingId / subtitleId|string|Sin definir. Asociar con aria-labelledby y aria-describedby.','showClose|boolean|true','closeLabel|string|Close panel','closeTemplate|TemplateRef<PanelCloseContext>|null','closeRequested|output<void>|Solicita cerrar','ouiPanelIcon / ouiPanelActions|proyección|Icono y acciones antes del cierre'],css:'header[ouiPanelHeader] {\n  --oui-panel-header-surface: #ede9fe;\n  --oui-panel-title-font-size: 18px;\n}'},
  {id:'contextual-panel',title:'ContextualPanel',group:2,summary:'Panel redimensionable que conserva una única vista al flotar, acoplarse u ocultarse.',detail:'Escribe una nota, cambia de modo y vuelve a abrir. El consumidor reserva espacio al acoplar. La cabecera se sustituye con headerTemplate. El contenido sin selector forma el cuerpo.',demo:'panel',api:['label|string · obligatorio|Nombre accesible','mode / modeChange|PanelMode · model|hidden','width / widthChange|number · model|Sin fijar. Base CSS 320 px.','minWidth / maxWidth|number|200 / 640 px','boundary|HTMLElement| null · límite del panel','autoFocus|boolean|true','closeLabel / resizeLabel|string|Close panel / Resize panel','dockLabel / undockLabel|string|Dock panel / Undock panel','headerTemplate|TemplateRef<PanelHeaderContext>|null','ouiPanelActions / ouiPanelFooter|proyección|Acciones y pie','open(mode?)|void|floating o docked','close() / toggleDock()|void|Ocultar o alternar acoplamiento'],css:'oui-contextual-panel {\n  --oui-panel-width: 280px;\n  --oui-panel-radius: 18px;\n  --oui-panel-surface: #f5f3ff;\n}'},
  {id:'popover',title:'PopoverDirective',group:3,summary:'Ancla una plantilla o un componente a un disparador sin bloquear el resto de la página.',detail:'Abre con clic o flecha abajo. Escape cierra el último panel. El clic exterior descarta el contenido. Si falta espacio se prueban posiciones alternativas. Para scroll interno registrar cdkScrollable. Hover permite cruzar al contenido y fijarlo con clic.',demo:'popover',api:['ouiPopover|TemplateRef o componente|Obligatorio','popoverConfig|PopoverConfig|{}','opened / closed|outputs|PopoverRef / resultado unknown','expanded|Signal<boolean>|false','open(preview = false)|PopoverRef|Apertura manual o previa','close()|void|Cierra la referencia',...config],css:popCss},
  {id:'modal',title:'ModalPanelDirective',group:3,summary:'Gestiona un diálogo HTML nativo con foco contenido y fondo inerte.',detail:'La directiva se declara sobre dialog y se abre mediante su referencia local. Escape y clic exterior están habilitados por defecto. No existe un servicio modal ni un canal de resultados propio. El consumidor puede usar Signals para comunicar cambios. Requiere showModal y closedby.',demo:'modal',api:['open(returnFocus?)|void|Devuelve luego el foco al elemento indicado o al activo','close()|void|Cierre nativo','isOpen()|Signal de lectura|false al inicio','opened / closed|output<void>|Una emisión por apertura y cierre','closeOnEscape / closeOnOutsideClick|boolean|true / true'],css:'dialog[ouiModalPanel] {\n  width: min(460px, 80vw);\n  border: 0; border-radius: 20px;\n  padding: 24px;\n}\ndialog[ouiModalPanel]::backdrop { background: #20104777; }'},
  {id:'service',title:'PopoverService',group:4,summary:'Abre contenido dinámico desde TypeScript y recibe un resultado tipado.',detail:'Inyectar el servicio y pasar un origen del DOM. Para plantillas, let-data recibe el valor implícito y let-ref="ref" permite cerrar. El origen dentro de otro panel determina el parentesco. Cerrar la referencia al retirar el origen.',demo:'service',api:['open<D,R>(origin, content, options?, injector?)|PopoverRef<R>|HTMLElement, plantilla o clase, configuración e inyector opcional','defaults|Omit<PopoverConfig, data>|{} o POPOVER_DEFAULTS','contains(ref, node)|boolean|Incluye descendientes','focus(element)|void|Enfoca el primer control o el contenedor',...config],css:popCss},
  {id:'mode',title:'PanelMode',group:5,summary:'Estado de presentación de ContextualPanel.',detail:'hidden oculta sin destruir la vista. floating superpone y docked ocupa el espacio reservado por el consumidor.',code:"const mode: PanelMode = 'floating';"},
  {id:'header-context',title:'PanelHeaderContext',group:5,summary:'Contexto de la plantilla personalizada de ContextualPanel.',detail:'Usar las funciones proporcionadas para conservar el ciclo del panel.',api:['label|string|Nombre','mode|PanelMode|Estado actual','close / toggleDock|() => void|Ocultar o acoplar'],code:'<ng-template #custom let-label="label" let-toggle="toggleDock">\n  <button (click)="toggle()">{{ label }}</button>\n</ng-template>'},
  {id:'close-context',title:'PanelCloseContext',group:5,summary:'Contrato para sustituir el control de cierre de PanelHeader.',detail:'Asignar la plantilla a closeTemplate y escuchar closeRequested en el encabezado.',code:'<ng-template #custom let-close="close">\n  <button (click)="close()">Salir</button>\n</ng-template>'},
  {id:'position',title:'PopoverPosition',group:5,summary:'Ocho posiciones preferidas respecto del origen.',detail:position + '. El valor inicial es bottom-start.',demo:'popover'},
  {id:'config',title:'PopoverConfig',group:5,summary:'Opciones por instancia para directiva y servicio.',detail:'La configuración local tiene prioridad sobre POPOVER_DEFAULTS.',api:config,code:"const options: PopoverConfig = { position: 'right', gap: 10, maxHeight: 320 };"},
  {id:'ref',title:'PopoverRef',group:5,summary:'Referencia de una apertura con resultado opcional.',detail:'closed emite una vez y completa. Un descarte entrega undefined. Al cerrar un padre se cierran sus hijos.',api:['element|HTMLElement|Contenedor','close(value?)|void|Resultado R opcional','closed|Observable<R o undefined>|Reproduce el último resultado'],demo:'service'},
  {id:'data',title:'POPOVER_DATA',group:5,summary:'Token de inyección para datos de un componente dinámico.',detail:'El valor es unknown. Comprobar el contrato antes de usar datos externos.',demo:'service'},
  {id:'defaults',title:'POPOVER_DEFAULTS',group:5,summary:'Configuración global del servicio en el inyector raíz.',detail:'Admite las opciones de PopoverConfig excepto data. Las llamadas individuales pueden sobrescribirlas.',code:"{ provide: POPOVER_DEFAULTS, useValue: { gap: 10, position: 'right' } }"}
];
