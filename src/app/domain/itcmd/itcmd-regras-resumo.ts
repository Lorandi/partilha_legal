import type { StatusIndexadorItcmd } from './itcmd-parametros.port';
import type { TipoRegraItcmd } from './itcmd-tipo';

export interface RegraItcmdResumo {
  uf: string;
  tipo: TipoRegraItcmd;
  indexador: string | null;
  valorIndexador: number | null;
  statusIndexador: StatusIndexadorItcmd | null;
  vigenciaIndexador: string | null;
  observacaoIndexador: string | null;
  aliquotaFlat: number | null;
  faixas: Array<{ limite: number | null; aliquota: number }>;
}
