import { Component, OnInit, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { take } from 'rxjs/operators';
import { AuthService } from '../infrastructure/auth.service';

@Component({
  selector: 'app-landing',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './landing.component.html',
  styleUrl: './landing.component.css',
})
export class LandingComponent implements OnInit {
  private auth = inject(AuthService);
  private router = inject(Router);

  readonly descricao = 'Simulação clara e organizada da partilha sucessória.';

  ngOnInit(): void {
    this.auth.user$.pipe(take(1)).subscribe(usuario => {
      if (usuario) void this.router.navigate(['/inventario']);
    });
  }
}
