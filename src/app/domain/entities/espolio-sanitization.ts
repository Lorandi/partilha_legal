import type { Espolio, Observacao } from './espolio.types';
import { herdeiroEstaVivo } from '../herdeiro-utils';
import { TipoLimiteTexto, LIMITE_CARACTERES_TEXTO } from '../../shared/text-limits';

/** Retorna clone operacional do espólio com reembolsos sempre vazios (funcionalidade desativada). */
export function projetarEspolioOperacional(espolio: Espolio): Espolio {
  const bens = espolio.bens.map(b =>
    b.tipo === 'Imóvel' ? b : { ...b, ufItcmd: null }
  );
  return { ...espolio, reembolsos: [], bens };
}

export function sanitizarColacoes(espolio: Espolio): boolean {
  const originais = espolio.colacoes ?? [];
  const sanitizadas = originais.map(c => ({
    ...c,
    id: c.id || crypto.randomUUID(),
    descricao: (c.descricao ?? '').slice(0, 30)
  }));
  const alterou = sanitizadas.some((c, i) => c.id !== originais[i].id || c.descricao !== originais[i].descricao);
  if (alterou) espolio.colacoes = sanitizadas;
  return alterou;
}

/** Garante que todo ItemTestamento tenha um `id`, preenchendo com UUID quando ausente. */
export function sanitizarItensTestamento(espolio: Espolio): boolean {
  const bemIds = new Set(espolio.bens.map(b => b.id));
  const originais = espolio.itensTestamento ?? [];
  let alterou = false;

  const sanitizados = originais
    .filter(item => {
      // Remove item com bemId explícito mas referenciando bem inexistente
      if (item.bemId && !bemIds.has(item.bemId)) {
        alterou = true;
        return false;
      }
      return true;
    })
    .map(item => {
      if (!item.id) {
        alterou = true;
        return { ...item, id: crypto.randomUUID() };
      }
      return item;
    });

  if (alterou) espolio.itensTestamento = sanitizados;
  return alterou;
}

export function sanitizarObservacoes(espolio: Espolio): boolean {
  const limite = LIMITE_CARACTERES_TEXTO[TipoLimiteTexto.TEXTO_LONGO];
  const rawObs: unknown = espolio.observacoes;
  const originais: Observacao[] = Array.isArray(rawObs) ? (rawObs as Observacao[]) : [];
  let alterou = !Array.isArray(rawObs);

  const sanitizadas = originais
    .filter(o => {
      const item = o as unknown;
      if (item == null || typeof item !== 'object') { alterou = true; return false; }
      const texto = typeof o.texto === 'string' ? o.texto : String(o.texto ?? '');
      if (texto.trim().length === 0) {
        alterou = true;
        return false;
      }
      return true;
    })
    .map(o => {
      const id = o.id || crypto.randomUUID();
      const texto = (typeof o.texto === 'string' ? o.texto : String(o.texto ?? '')).slice(0, limite);
      const resolvida = typeof o.resolvida === 'boolean' ? o.resolvida : false;
      if (id !== o.id || texto !== o.texto || resolvida !== o.resolvida) alterou = true;
      return { id, texto, resolvida };
    });

  if (alterou) espolio.observacoes = sanitizadas;
  return alterou;
}

export function sanitizarParentescos(espolio: Espolio): boolean {
  const mapa: Record<string, string> = {
    'Cônjuge': 'Cônjuge/Companheiro(a)',
    'Sobrinho': 'Sobrinho(a)',
    'Tio': 'Tio(a)',
    'Primo': 'Primo(a)',
  };
  let alterou = false;
  for (const h of espolio.herdeiros) {
    const novo = mapa[h.parentesco];
    if (novo) { h.parentesco = novo; alterou = true; }
  }
  return alterou;
}

export function sanitizarVinculosDeHerdeirosVivos(espolio: Espolio): boolean {
  const itensOriginais = espolio.itensTestamento ?? [];
  const itensValidos = itensOriginais.filter(item =>
    herdeiroEstaVivo(espolio, item.herdeiroId)
  );

  const alterouTestamento = itensValidos.length !== itensOriginais.length;

  if (alterouTestamento) espolio.itensTestamento = itensValidos;

  return alterouTestamento;
}
