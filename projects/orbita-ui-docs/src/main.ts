import { Component, computed, ElementRef, HostListener, signal, viewChild } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideRouter, RouterLink, RouterLinkActive, RouterOutlet, withInMemoryScrolling } from '@angular/router';
import { groups, pages } from './catalog';
import { PageView } from './page';

const normalize = (s:string) => s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
@Component({
  selector:'docs-root', imports:[RouterLink,RouterLinkActive,RouterOutlet],
  template:`
    <header class="bar">
      <button class="hamburger" aria-label="Navegación" [attr.aria-expanded]="menu()" (click)="menu.set(!menu())">☰</button>
      <a class="brand" routerLink="/inicio">
        <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true">
          <circle cx="17" cy="17" r="11" fill="currentColor"/>
          <ellipse rx="18" ry="6" cx="17" cy="17" transform="rotate(-34 17 17)" stroke="currentColor" stroke-width="2" fill="none"/>
          <circle cx="26" cy="5" r="3" fill="currentColor"/>
        </svg>Órbita UI <small>v0.1.0</small>
      </a>
      <label class="search">
        <svg width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="8" cy="8" r="6"/><path d="m12 12 5 5"/></svg>
        <input type="search" #search aria-label="Buscar documentación" placeholder="Buscar documentación…" [value]="query()" (input)="query.set(search.value); menu.set(true)" (keydown.enter)="first.click()">
        <kbd>Ctrl K</kbd>
      </label>
      <a #first hidden [routerLink]="results()[0]?.id ? '/' + results()[0]?.id : null" (click)="reset()"></a>
      <button class="theme" [attr.aria-label]="dark()?'Tema claro':'Tema oscuro'" (click)="toggle()">{{dark()?'☀':'☾'}}</button>
    </header>
    @if(menu()){<button class="scrim" aria-label="Cerrar menú" (click)="reset()"></button>}
    <nav [class.open]="menu()" aria-label="Documentación">
      @for (section of sections(); track section.title) {
        <h3>{{ section.title }}</h3>
        @for(page of section.items; track page.id){
          <a [routerLink]="['/',page.id]" routerLinkActive="selected" ariaCurrentWhenActive="page" (click)="reset()">{{page.title}}</a>
        }
      } @empty {<p>Sin resultados</p>}
    </nav>
    <main><router-outlet (activate)="reset()"/></main>
  `
})
class Docs {
  readonly menu=signal(false);
  readonly dark=signal(localStorage.getItem('docs-theme')==='dark');
  readonly search=viewChild.required<ElementRef<HTMLInputElement>>('search');
  readonly query=signal('');
  readonly results=computed(()=>pages.filter(p=>normalize(p.title+' '+groups[p.group]).includes(normalize(this.query().trim()))));
  readonly sections=computed(()=>groups.map((title,i)=>({title,items:this.results().filter(p=>p.group===i)})).filter(s=>s.items.length));
  constructor(){document.documentElement.classList.toggle('dark',this.dark());}
  toggle(){
    this.dark.update(v=>!v);
    document.documentElement.classList.toggle('dark',this.dark());
    localStorage.setItem('docs-theme',this.dark()?'dark':'light');
  }
  reset(){this.menu.set(false);this.query.set('');}
  @HostListener('document:keydown',['$event'])
  shortcuts(event:KeyboardEvent){
    if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'){event.preventDefault();this.search().nativeElement.focus();}
    if(event.key==='Escape') this.reset();
  }
}
bootstrapApplication(Docs,{providers:[provideRouter([
  ...pages.map(page=>({path:page.id, component:PageView, title:page.title+' · Órbita UI', data:{page}})),
  {path:'**',redirectTo:'inicio'}
],withInMemoryScrolling({scrollPositionRestoration:'top'}))]});
