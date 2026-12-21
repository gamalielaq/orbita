import { Component, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ApiTable, CodeBlock, Demo, Heading, Tokens } from './blocks';
import { Page } from './catalog';

@Component({imports:[RouterLink,ApiTable,CodeBlock,Demo,Heading,Tokens],template:`
  @if (page.id === 'inicio') {
    <section class="hero">
      <span>GUÍA DE COMPONENTES</span>
      <h1>Órbita UI</h1>
      <p>{{ page.summary }}</p>
      <a routerLink="/instalacion">Instalación y consumo &nbsp; →</a>
      <svg viewBox="0 0 340 290" aria-hidden="true">
        <defs>
          <radialGradient id="planet" cx="25%" cy="18%" r="90%"><stop stop-color="#fbfaff"/><stop offset=".32" stop-color="#c1afff"/><stop offset=".72" stop-color="#7451ec"/><stop offset="1" stop-color="#2c1969"/></radialGradient>
        </defs>
        <g fill="none" stroke="#dad1ff" stroke-opacity=".45" transform="rotate(-30 170 145)">
          <ellipse cx="170" cy="145" rx="194" ry="100"/>
          <ellipse cx="170" cy="145" rx="153" ry="64"/>
          <ellipse cx="170" cy="145" rx="124" ry="30"/>
          <circle cx="170" cy="145" r="77" fill="url(#planet)" stroke="none"/>
          <path d="M46 145a124 30 0 0 0 248 0" stroke="white"/>
          <path d="M17 145a153 64 0 0 0 306 0"/>
        </g>
        <g fill="url(#planet)"><circle cx="51" cy="209" r="13"/><circle cx="268" cy="48" r="21"/><circle cx="267" cy="206" r="8"/></g>
        <path fill="#fff" d="M79 50l2 9 9 2-9 2-2 9-2-9-9-2 9-2zM231 228l2 8 8 2-8 2-2 8-2-8-8-2 8-2z"/>
      </svg>
    </section>
    <div class="cards">
      <a routerLink="/tokens"><i>◈</i>Tokens de diseño <span>↗</span></a>
      <a routerLink="/icon-button"><i>◇</i>Componentes <span>↗</span></a>
      <a routerLink="/modal"><i>▣</i>Diálogos <span>↗</span></a>
    </div>
    <h2>Prueba un popover</h2>
    <p>{{ page.detail }}</p>
    <doc-demo kind="popover"/>
  } @else {
    <doc-heading [page]="page"/>
    @if (tabs.length>1) {
      <div class="tabs">@for (name of tabs;track name) {
        <button [attr.aria-pressed]="tab()===name" (click)="tab.set(name)">{{name}}</button>
      }</div>
    }
    @switch (tab()) {
      @case ('Descripción') {
        <p>{{page.detail}}</p>
        @if(page.group===1){<doc-tokens [id]="page.id"/>}
        @if(page.code){<doc-code [code]="page.code"/>}
        @if(page.demo){<button class="next" (click)="tab.set('Ejemplos')">Probar ejemplo →</button>}
      }
      @case ('Ejemplos'){<doc-demo [kind]="page.demo"/>}
      @case ('API'){<doc-table [rows]="page.api!"/>}
      @case ('Personalización'){
        <p>Estilos definidos por la aplicación consumidora.</p>
        <doc-demo [kind]="page.demo" [custom]="true"/>
        <doc-code language="CSS" [code]="page.css!"/>
      }
    }
  }
`})
export class PageView {
  readonly page:Page = inject(ActivatedRoute).snapshot.data['page'];
  readonly tabs=['Descripción',...(this.page.demo?['Ejemplos']:[]),...(this.page.api?['API']:[]),...(this.page.css?['Personalización']:[])];
  readonly tab=signal('Descripción');
}
