export type TipoRegraItcmd = 'flat' | 'progressivo simples' | 'progressivo gradual';

/** Inclui os literais legados para compatibilidade com fixtures antigos em runtime. */
export type TipoRegraItcmdLegado = TipoRegraItcmd | 'escalonado' | 'progressivo';

const MAPA_LEGADO: Record<string, TipoRegraItcmd> = {
  escalonado: 'progressivo simples',
  progressivo: 'progressivo gradual',
};

export function normalizarTipoRegraItcmd(tipo: TipoRegraItcmdLegado): TipoRegraItcmd {
  return (MAPA_LEGADO[tipo] ?? tipo) as TipoRegraItcmd;
}

const ROTULOS: Record<TipoRegraItcmd, string> = {
  'flat': 'flat',
  'progressivo simples': 'progressivo simples',
  'progressivo gradual': 'progressivo gradual',
};

export function obterRotuloTipoRegraItcmd(tipo: TipoRegraItcmdLegado): string {
  return ROTULOS[normalizarTipoRegraItcmd(tipo)] ?? tipo;
}
