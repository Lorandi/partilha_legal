import { describe, expect, it } from 'vitest';
import { bemComum, criarEspolio, filho } from '../../test-helpers';
import { sanitizarColacoes, sanitizarItensTestamento, sanitizarObservacoes, sanitizarVinculosDeHerdeirosVivos } from './espolio-sanitization';
import { LIMITE_CARACTERES_TEXTO, TipoLimiteTexto } from '../../shared/text-limits';

describe('sanitizarColacoes', () => {
  it('retorna false e não altera quando todas as colações estão corretas', () => {
    const espolio = criarEspolio({
      herdeiros: [filho('Ana', { id: 'h1' })],
      colacoes: [{ id: 'uuid-1', herdeiroId: 'h1', descricao: 'Doação de imóvel', valor: 1000 }]
    });

    const alterou = sanitizarColacoes(espolio);

    expect(alterou).toBe(false);
    expect(espolio.colacoes[0].id).toBe('uuid-1');
    expect(espolio.colacoes[0].descricao).toBe('Doação de imóvel');
  });

  it('gera novo UUID para colação com id vazio', () => {
    const espolio = criarEspolio({
      herdeiros: [filho('Ana', { id: 'h1' })],
      colacoes: [{ id: '', herdeiroId: 'h1', descricao: 'Doação', valor: 500 }]
    });

    const alterou = sanitizarColacoes(espolio);

    expect(alterou).toBe(true);
    expect(espolio.colacoes[0].id).not.toBe('');
    expect(espolio.colacoes[0].id.length).toBeGreaterThan(0);
  });

  it('trunca descrição acima de 30 caracteres', () => {
    const espolio = criarEspolio({
      herdeiros: [filho('Ana', { id: 'h1' })],
      colacoes: [{ id: 'uuid-1', herdeiroId: 'h1', descricao: 'Doação de imóvel urbano em 2020 extra', valor: 500 }]
    });

    const alterou = sanitizarColacoes(espolio);

    expect(alterou).toBe(true);
    expect(espolio.colacoes[0].descricao.length).toBe(30);
    expect(espolio.colacoes[0].descricao).toBe('Doação de imóvel urbano em 202');
  });

  it('trata descrição nula como string vazia e retorna true', () => {
    const espolio = criarEspolio({
      herdeiros: [filho('Ana', { id: 'h1' })],
      colacoes: [{ id: 'uuid-1', herdeiroId: 'h1', descricao: 'válida', valor: 500 }]
    });
    (espolio.colacoes[0] as Record<string, unknown>)['descricao'] = null;

    const alterou = sanitizarColacoes(espolio);

    expect(alterou).toBe(true);
    expect(espolio.colacoes[0].descricao).toBe('');
  });

  it('corrige id e descrição simultaneamente na mesma colação', () => {
    const espolio = criarEspolio({
      herdeiros: [filho('Ana', { id: 'h1' })],
      colacoes: [{ id: '', herdeiroId: 'h1', descricao: 'A'.repeat(40), valor: 500 }]
    });

    const alterou = sanitizarColacoes(espolio);

    expect(alterou).toBe(true);
    expect(espolio.colacoes[0].id).not.toBe('');
    expect(espolio.colacoes[0].descricao).toBe('A'.repeat(30));
  });

  it('retorna false com lista de colações vazia', () => {
    const espolio = criarEspolio({ herdeiros: [filho('Ana')], colacoes: [] });
    expect(sanitizarColacoes(espolio)).toBe(false);
  });
});

describe('sanitizarItensTestamento', () => {
  it('preenche id ausente com UUID', () => {
    const h = filho('Ana', { id: 'h1' });
    const bem = bemComum(100_000, 'bem-1');
    const espolio = criarEspolio({
      herdeiros: [h],
      bens: [bem],
      itensTestamento: [{ herdeiroId: 'h1', bemId: 'bem-1', modo: 'valor', valor: 10_000 }],
    });

    const alterou = sanitizarItensTestamento(espolio);

    expect(alterou).toBe(true);
    expect(espolio.itensTestamento[0].id).toBeTruthy();
  });

  it('preserva id existente sem alterar', () => {
    const h = filho('Ana', { id: 'h1' });
    const bem = bemComum(100_000, 'bem-1');
    const espolio = criarEspolio({
      herdeiros: [h],
      bens: [bem],
      itensTestamento: [{ id: 'it-existente', herdeiroId: 'h1', bemId: 'bem-1', modo: 'valor', valor: 10_000 }],
    });

    const alterou = sanitizarItensTestamento(espolio);

    expect(alterou).toBe(false);
    expect(espolio.itensTestamento[0].id).toBe('it-existente');
  });

  it('remove item com bemId apontando para bem inexistente', () => {
    const h = filho('Ana', { id: 'h1' });
    const espolio = criarEspolio({
      herdeiros: [h],
      bens: [],
      itensTestamento: [{ id: 'it-1', herdeiroId: 'h1', bemId: 'bem-inexistente', modo: 'valor', valor: 5_000 }],
    });

    const alterou = sanitizarItensTestamento(espolio);

    expect(alterou).toBe(true);
    expect(espolio.itensTestamento).toHaveLength(0);
  });

  it('preserva item legado sem bemId', () => {
    const h = filho('Ana', { id: 'h1' });
    const espolio = criarEspolio({
      herdeiros: [h],
      bens: [],
      itensTestamento: [{ herdeiroId: 'h1', valor: 5_000 }],
    });

    const alterou = sanitizarItensTestamento(espolio);

    // preenche id, mas mantém o item
    expect(espolio.itensTestamento).toHaveLength(1);
    expect(espolio.itensTestamento[0].valor).toBe(5_000);
  });

  it('retorna false quando lista está vazia', () => {
    const espolio = criarEspolio({ itensTestamento: [] });
    expect(sanitizarItensTestamento(espolio)).toBe(false);
  });
});

describe('sanitizarObservacoes', () => {
  const LIMITE_LONGO = LIMITE_CARACTERES_TEXTO[TipoLimiteTexto.TEXTO_LONGO];

  it('inicializa observacoes como [] quando campo ausente', () => {
    const espolio = criarEspolio({});
    (espolio as Record<string, unknown>)['observacoes'] = undefined;

    const alterou = sanitizarObservacoes(espolio);

    expect(alterou).toBe(true);
    expect(espolio.observacoes).toEqual([]);
  });

  it('retorna false quando lista vazia e ja e array', () => {
    const espolio = criarEspolio({ observacoes: [] });
    expect(sanitizarObservacoes(espolio)).toBe(false);
  });

  it('retorna false quando todas as observacoes ja estao corretas', () => {
    const espolio = criarEspolio({
      observacoes: [{ id: 'obs-1', texto: 'Nota valida', resolvida: false }]
    });
    expect(sanitizarObservacoes(espolio)).toBe(false);
  });

  it('gera UUID para observacao sem id', () => {
    const espolio = criarEspolio({
      observacoes: [{ id: '', texto: 'Nota sem id', resolvida: false }]
    });

    const alterou = sanitizarObservacoes(espolio);

    expect(alterou).toBe(true);
    expect(espolio.observacoes[0].id).toBeTruthy();
    expect(espolio.observacoes[0].id.length).toBeGreaterThan(0);
  });

  it('preenche resolvida como false quando ausente', () => {
    const espolio = criarEspolio({
      observacoes: [{ id: 'obs-1', texto: 'Nota', resolvida: false }]
    });
    (espolio.observacoes[0] as Record<string, unknown>)['resolvida'] = undefined;

    const alterou = sanitizarObservacoes(espolio);

    expect(alterou).toBe(true);
    expect(espolio.observacoes[0].resolvida).toBe(false);
  });

  it(`trunca texto acima de TEXTO_LONGO (${LIMITE_LONGO} chars) na sanitizacao de legado`, () => {
    const textoLongo = 'A'.repeat(LIMITE_LONGO + 50);
    const espolio = criarEspolio({
      observacoes: [{ id: 'obs-1', texto: textoLongo, resolvida: false }]
    });

    const alterou = sanitizarObservacoes(espolio);

    expect(alterou).toBe(true);
    expect(espolio.observacoes[0].texto.length).toBe(LIMITE_LONGO);
  });

  it('descarta observacao com texto vazio', () => {
    const espolio = criarEspolio({
      observacoes: [
        { id: 'obs-1', texto: '', resolvida: false },
        { id: 'obs-2', texto: '   ', resolvida: false },
        { id: 'obs-3', texto: 'Nota valida', resolvida: false },
      ]
    });

    const alterou = sanitizarObservacoes(espolio);

    expect(alterou).toBe(true);
    expect(espolio.observacoes).toHaveLength(1);
    expect(espolio.observacoes[0].id).toBe('obs-3');
  });

  it('preserva resolvida=true quando ja definida', () => {
    const espolio = criarEspolio({
      observacoes: [{ id: 'obs-1', texto: 'Resolvida', resolvida: true }]
    });
    expect(sanitizarObservacoes(espolio)).toBe(false);
    expect(espolio.observacoes[0].resolvida).toBe(true);
  });

  it('normaliza para [] quando observacoes e um objeto nao-array', () => {
    const espolio = criarEspolio({ observacoes: [] });
    (espolio as Record<string, unknown>)['observacoes'] = { texto: 'nota' };

    const alterou = sanitizarObservacoes(espolio);

    expect(alterou).toBe(true);
    expect(espolio.observacoes).toEqual([]);
  });

  it('normaliza para [] quando observacoes e uma string', () => {
    const espolio = criarEspolio({ observacoes: [] });
    (espolio as Record<string, unknown>)['observacoes'] = 'nota';

    const alterou = sanitizarObservacoes(espolio);

    expect(alterou).toBe(true);
    expect(espolio.observacoes).toEqual([]);
  });

  it('descarta item null dentro do array e preserva itens validos', () => {
    const espolio = criarEspolio({ observacoes: [] });
    (espolio as Record<string, unknown>)['observacoes'] = [null, { id: 'obs-1', texto: 'Nota valida', resolvida: false }];

    const alterou = sanitizarObservacoes(espolio);

    expect(alterou).toBe(true);
    expect(espolio.observacoes).toHaveLength(1);
    expect(espolio.observacoes[0].id).toBe('obs-1');
  });
});

describe('sanitizarVinculosDeHerdeirosVivos', () => {
  it('remove testamento de herdeiro pré-morto e preserva reembolsos históricos intactos', () => {
    const vivo = filho('Ana', { id: 'h1', falecido: false });
    const premorto = filho('Bruno', { id: 'h2', falecido: true });
    const espolio = criarEspolio({
      herdeiros: [vivo, premorto],
      itensTestamento: [
        { herdeiroId: 'h1', valor: 4_000 },
        { herdeiroId: 'h2', valor: 7_000 }
      ],
      reembolsos: [
        { id: 'r1', herdeiroId: 'h1', descricao: 'Funeral', valor: 500 },
        { id: 'r2', herdeiroId: 'h2', descricao: 'Inventário', valor: 900 }
      ]
    });

    const alterou = sanitizarVinculosDeHerdeirosVivos(espolio);

    expect(alterou).toBe(true);
    expect(espolio.itensTestamento).toEqual([{ herdeiroId: 'h1', valor: 4_000 }]);
    expect(espolio.reembolsos).toEqual([
      { id: 'r1', herdeiroId: 'h1', descricao: 'Funeral', valor: 500 },
      { id: 'r2', herdeiroId: 'h2', descricao: 'Inventário', valor: 900 }
    ]);
  });

  it('retorna false quando o espólio já está consistente', () => {
    const vivo = filho('Ana', { id: 'h1', falecido: false });
    const espolio = criarEspolio({
      herdeiros: [vivo],
      itensTestamento: [{ herdeiroId: 'h1', valor: 4_000 }],
      reembolsos: [{ id: 'r1', herdeiroId: 'h1', descricao: 'Funeral', valor: 500 }]
    });

    const alterou = sanitizarVinculosDeHerdeirosVivos(espolio);

    expect(alterou).toBe(false);
    expect(espolio.itensTestamento).toEqual([{ herdeiroId: 'h1', valor: 4_000 }]);
    expect(espolio.reembolsos).toEqual([{ id: 'r1', herdeiroId: 'h1', descricao: 'Funeral', valor: 500 }]);
  });
});
