import { Component, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Builder } from './builder';

@Component({
  selector: 'app-root',
  imports: [FormsModule, Builder],
  template: `
    @if (page() === 'builder') {
      <app-builder />
    } @else {
      <main>
        <button (click)="page.set('builder')">Voir le builder</button>

        <h1>Connexion</h1>
        <form (ngSubmit)="handleSubmit()">
          <label for="email">Email</label>
          <input id="email" name="email" type="email" [(ngModel)]="email" />

          <label for="password">Mot de passe</label>
          <input id="password" name="password" type="password" [(ngModel)]="password" />

          @if (error()) {
            <p role="alert">{{ error() }}</p>
          }
          <button type="submit">Se connecter</button>
        </form>
      </main>
    }
  `,
})
export class App {
  page = signal<'login' | 'builder'>('login');
  email = signal('');
  password = signal('');
  error = signal('');

  async handleSubmit() {
    this.error.set('');
    if (!this.email() || !this.password()) {
      this.error.set('Remplis tous les champs');
      return;
    }
    try {
      const res = await fetch('http://localhost:8080/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: this.email(), password: this.password() }),
      });
      if (!res.ok) throw new Error();
      alert('Connecté !');
    } catch {
      this.error.set('Identifiants incorrects');
    }
  }
}