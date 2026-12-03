export enum TipoLimiteTexto {
  TEXTO_CURTO = 'TEXTO_CURTO',
  TEXTO_LONGO = 'TEXTO_LONGO',
  TEXTO_ENORME = 'TEXTO_ENORME',
}

export const LIMITE_CARACTERES_TEXTO: Record<TipoLimiteTexto, number> = {
  [TipoLimiteTexto.TEXTO_CURTO]: 30,
  [TipoLimiteTexto.TEXTO_LONGO]: 500,
  [TipoLimiteTexto.TEXTO_ENORME]: 3000,
};
