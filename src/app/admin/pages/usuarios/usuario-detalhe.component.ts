import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AdminDataService, UsuarioAdmin } from '../../admin-data.service';

@Component({
  selector: 'app-usuario-detalhe', standalone: true, imports: [RouterLink],
  templateUrl: './usuario-detalhe.component.html', styleUrl: './usuario-detalhe.component.css'
})
export class UsuarioDetalheComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private adminData = inject(AdminDataService);
  readonly usuario = signal<UsuarioAdmin | null>(null);
  readonly loading = signal(true);
  readonly salvando = signal(false);
  readonly erro = signal<string | null>(null);

  async ngOnInit(): Promise<void> {
    try { this.usuario.set(await this.adminData.getUser(this.route.snapshot.paramMap.get('uid') ?? '')); }
    catch { this.erro.set('Erro ao carregar usuário.'); }
    finally { this.loading.set(false); }
  }

  async togglePlano(): Promise<void> {
    const usuario = this.usuario();
    if (!usuario) return;
    const novoPlano = usuario.plano === 'pro' ? 'free' : 'pro';
    if (!confirm(`Alterar plano de ${usuario.nome || usuario.email} para ${novoPlano}?`)) return;
    this.salvando.set(true);
    this.erro.set(null);
    try {
      await this.adminData.updateUserPlan(usuario.uid, novoPlano);
      this.usuario.set({ ...usuario, plano: novoPlano });
    } catch { this.erro.set('Erro ao alterar plano.'); }
    finally { this.salvando.set(false); }
  }
}
