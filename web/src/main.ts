import { CommonModule } from '@angular/common';
import { HttpClient, HttpErrorResponse, HttpInterceptorFn, provideHttpClient, withInterceptors } from '@angular/common/http';
import { ChangeDetectorRef, Component, inject, OnDestroy, OnInit } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { ActivatedRoute, Router, RouterLink, RouterOutlet, Routes, provideRouter } from '@angular/router';
import Keycloak from 'keycloak-js';
import { createAuthGuard, provideKeycloak } from 'keycloak-angular';
import { firstValueFrom, from, switchMap, Subscription } from 'rxjs';

const home = () => window.location.origin + '/';
const protectedApi = /^\/api\/(products|orders)(\/\d+)?$/;

const bearer: HttpInterceptorFn = (request, next) => {
  if (!protectedApi.test(request.url)) return next(request);
  const kc = inject(Keycloak);
  return from(kc.updateToken(30)).pipe(switchMap(() => next(kc.token
    ? request.clone({setHeaders: {Authorization: 'Bearer ' + kc.token}})
    : request)));
};

const requireRole = createAuthGuard(async (route, _state, data) => {
  const kc = inject(Keycloak);
  const router = inject(Router);
  if (!data.authenticated) return router.createUrlTree(['/'], {queryParams: {login: 'required'}});
  return kc.hasRealmRole(route.data['role']) || router.parseUrl('/access-denied');
});

type Product = { id: number; name: string; stock: number };
type Order = { id: number; items:{ quantity:number; product:Product }[] };
function explain(e: unknown) {
  if (e instanceof HttpErrorResponse) {
    if (e.status === 401) return '401 · Reconnectez-vous.';
    if (e.status === 403) return '403 · Vous n’avez pas le rôle requis.';
    if (e.status === 404) return '404 · Cette commande n’existe pas.';
    if (e.status === 502) return '502 · Le service Inventaire est indisponible.';
    return 'Erreur HTTP ' + e.status;
  }
  return 'Session expirée ou requête impossible. Reconnectez-vous.';
}

@Component({template:`
  <section><h2>Accueil</h2>
  <p>Utilisez Alice (USER) pour consulter les commandes et Sara (ADMIN et USER) pour accéder aussi aux produits.</p>
  <p *ngIf="route.snapshot.queryParamMap.has('login')">Connectez-vous pour accéder à la page demandée.</p></section>`,imports:[CommonModule]})
class Home { readonly route=inject(ActivatedRoute); }

@Component({template:`<section><h2>403 · Accès refusé</h2><p>Le rôle demandé par cette page n’est pas attribué à ce compte.</p></section>`})
class Denied {}

@Component({template:`<section><h2>Clients</h2><p>Page de démonstration réservée au rôle USER. Le cours ne fournit pas de service Clients ici.</p></section>`})
class Customers {}

@Component({imports:[CommonModule],template:`
  <section><h2>Produits</h2><p class="muted">Inventaire · rôle ADMIN</p>
  <button type="button" (click)="load()">Voir les produits</button>
  <p *ngIf="message" role="status">{{message}}</p>
  <ul><li *ngFor="let p of products">{{p.name}} · {{p.stock}} en stock</li></ul></section>`})
class Products implements OnInit {
  readonly api=inject(HttpClient); readonly cdr=inject(ChangeDetectorRef);
  products:Product[]=[]; message='';
  ngOnInit() { void this.load(); }
  async load() {
    this.message='';
    try { this.products=await firstValueFrom(this.api.get<Product[]>('/api/products')); }
    catch(e) { this.message=explain(e); }
    this.cdr.detectChanges();
  }
}

@Component({imports:[CommonModule,RouterLink],template:`
  <section><h2>Commandes</h2><p class="muted">Rôle USER · données fictives</p>
  <button type="button" (click)="load()">Actualiser les commandes</button>
  <p *ngIf="message" role="status">{{message}}</p>
  <ul><li *ngFor="let o of orders"><a [routerLink]="['/order-details',o.id]">Commande {{o.id}}</a> · {{o.items.length}} ligne(s)</li></ul>
  <button *ngIf="kc.hasRealmRole('ADMIN')" [disabled]="busy" type="button" (click)="create()">Commander un clavier</button></section>`})
class OrdersView implements OnInit {
  readonly api=inject(HttpClient); readonly cdr=inject(ChangeDetectorRef); readonly kc=inject(Keycloak);
  orders:Order[]=[]; message=''; busy=false;
  ngOnInit() { void this.load(); }
  async load() {
    try { this.message=''; this.orders=await firstValueFrom(this.api.get<Order[]>('/api/orders')); }
    catch(e) { this.message=explain(e); }
    this.cdr.detectChanges();
  }
  async create() {
    this.busy=true;
    try {
      const order=await firstValueFrom(this.api.post<{id:number}>('/api/orders',{productId:1,quantity:1}));
      await this.load(); this.message='Commande ' + order.id + ' créée (201).';
    } catch(e) { this.message=explain(e); }
    finally { this.busy=false; this.cdr.detectChanges(); }
  }
}

@Component({imports:[CommonModule,RouterLink],template:`
  <section><h2>Détail de commande</h2>
  <p *ngIf="message" role="status">{{message}}</p>
  <ng-container *ngIf="item as d">
  <h3>Commande {{d.id}}</h3>
  <ul><li *ngFor="let line of d.items">{{line.product.name}} × {{line.quantity}} · Stock : {{line.product.stock}}</li></ul>
  <p class="muted">Produits récupérés par Commandes auprès d’Inventaire.</p>
  </ng-container>
  <a routerLink="/orders">Retour aux commandes</a></section>`})
class DetailView implements OnInit,OnDestroy {
  readonly api=inject(HttpClient); readonly cdr=inject(ChangeDetectorRef); readonly route=inject(ActivatedRoute);
  item?:Order; message=''; sub?:Subscription;
  ngOnInit() {
    this.sub=this.route.paramMap.pipe(switchMap(params => {
      const id=params.get('id') || '';
      if (!/^\d+$/.test(id)) return from(Promise.reject(new Error('id')));
      return this.api.get<Order>('/api/orders/' + id);
    })).subscribe({
      next:d=>{this.item=d;this.message='';this.cdr.detectChanges();},
      error:e=>{this.item=undefined;this.message=explain(e);this.cdr.detectChanges();}
    });
  }
  ngOnDestroy() { this.sub?.unsubscribe(); }
}

const routes:Routes=[
  {path:'',component:Home},
  {path:'products',component:Products,canActivate:[requireRole],data:{role:'ADMIN'}},
  {path:'customers',component:Customers,canActivate:[requireRole],data:{role:'USER'}},
  {path:'orders',component:OrdersView,canActivate:[requireRole],data:{role:'USER'}},
  {path:'order-details/:id',component:DetailView,canActivate:[requireRole],data:{role:'USER'}},
  {path:'access-denied',component:Denied},
  {path:'**',redirectTo:''}
];

@Component({selector:'tp-app',imports:[CommonModule,RouterLink,RouterOutlet],template:`
  <main>
    <p class="eyebrow">ENSET · OAuth 2.0 / OpenID Connect</p>
    <h1>Boutique de démonstration</h1>
    <div class="session">
      <div><strong>{{kc.tokenParsed?.['preferred_username'] || 'Non connecté'}}</strong>
        <p class="muted">{{roles() || 'Aucun rôle métier'}}</p>
      </div>
      <button *ngIf="!kc.authenticated" (click)="login()">Se connecter</button>
      <button *ngIf="kc.authenticated" class="secondary" (click)="logout()">Se déconnecter</button>
    </div>
    <nav aria-label="Menu e-commerce"><a routerLink="/">Accueil</a>
      <a routerLink="/products" *ngIf="kc.hasRealmRole('ADMIN')">Produits</a>
      <a routerLink="/customers" *ngIf="kc.hasRealmRole('USER')">Clients</a>
      <a routerLink="/orders" *ngIf="kc.hasRealmRole('USER')">Commandes</a>
    </nav>
    <router-outlet/>
  </main>`})
class App {
  readonly kc=inject(Keycloak);
  login() { void this.kc.login({redirectUri:home()}); }
  logout() { void this.kc.logout({redirectUri:home()}); }
  roles() { return ['ADMIN','USER'].filter(r=>this.kc.hasRealmRole(r)).join(' · '); }
}

bootstrapApplication(App,{
  providers:[
    provideKeycloak({
      config:{url:'http://localhost:18080',realm:'bdcc-realm',clientId:'ecom-client-ang'},
      initOptions:{onLoad:'check-sso',silentCheckSsoRedirectUri:home()+'silent-check-sso.html',
        silentCheckSsoFallback:false,checkLoginIframe:false,pkceMethod:'S256'}
    }),
    provideRouter(routes),
    provideHttpClient(withInterceptors([bearer]))
  ]
}).catch(error=>{
  console.error(error);
  const host=document.querySelector('tp-app');
  if(host) host.textContent='Connexion Keycloak indisponible : vérifiez que Keycloak a démarré.';
});
