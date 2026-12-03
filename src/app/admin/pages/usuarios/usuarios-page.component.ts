import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AdminDataService, UsuarioAdmin } from '../../admin-data.service';

@Component({
  selector: 'app-usuarios-page', standalone: true, imports: [DatePipe, FormsModule, RouterLink],
  templateUrl: './usuarios-page.component.html', styleUrl: './usuarios-page.component.css'
})
export class UsuariosPageComponent implements OnInit {
  private adminData = inject(AdminDataService);
  readonly users = signal<UsuarioAdmin[]>([]);
  readonly loading = signal(true);
  readonly erro = signal<string | null>(null);
  busca = '';
  filtroPlano: 'todos' | 'free' | 'pro' = 'todos';

  get usuariosFiltrados(): UsuarioAdmin[] {
    const termo = this.busca.trim().toLowerCase();
    return this.users().filter(usuario =>
      (this.filtroPlano === 'todos' || usuario.plano === this.filtroPlano) &&
      (!termo || usuario.nome.toLowerCase().includes(termo) || usuario.email.toLowerCase().includes(termo) || usuario.uid.toLowerCase().includes(termo))
    );
  }

  async ngOnInit(): Promise<void> {
    try { this.users.set(await this.adminData.getUsers()); }
    catch { this.erro.set('Erro ao carregar usuários.'); }
    finally { this.loading.set(false); }
  }
}
