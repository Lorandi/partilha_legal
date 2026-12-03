import { describe, expect, it } from 'vitest';
import { analisarVocacaoHereditaria } from './vocacao-hereditaria';
import { avo, conjuge, criarEspolio, filho, irmao, mae, neto, outro, pai, primo, sobrinho, tio } from '../../test-helpers';

describe('analisarVocacaoHereditaria', () => {
  it('desconsidera conjuge fantasma quando temConjuge=false', () => {
    const espolio = criarEspolio({
      temConjuge: false,
      herdeiros: [filho('Ana'), conjuge()]
    });

    const analise = analisarVocacaoHereditaria(espolio);

    expect(analise.herdeiroValidos.map(h => h.nome)).toEqual(['Ana']);
    expect(analise.detalhesDesconsideracao).toContainEqual({
      herdeiroId: espolio.herdeiros[1].id,
      motivo: 'conjuge_fantasma'
    });
  });

  it('exclui ascendentes quando ha descendentes', () => {
    const espolio = criarEspolio({
      herdeiros: [filho('Ana'), pai()]
    });

    const analise = analisarVocacaoHereditaria(espolio);

    expect(analise.herdeiroValidos.map(h => h.nome)).toEqual(['Ana']);
    expect(analise.detalhesDesconsideracao.some(d => d.motivo === 'classe_preferencial_excludente')).toBe(true);
  });

  it('mantem netos diretos quando nao ha filhos vivos nem stirpe ativa', () => {
    const espolio = criarEspolio({
      herdeiros: [neto('N1'), neto('N2')]
    });

    const analise = analisarVocacaoHereditaria(espolio);

    expect(analise.herdeiroValidos.map(h => h.nome)).toEqual(['N1', 'N2']);
    expect(analise.herdeiroDesconsiderados).toHaveLength(0);
  });

  it('desconsidera neto sem representaId quando ha filho vivo', () => {
    const espolio = criarEspolio({
      herdeiros: [filho('Ana'), neto('N1')]
    });

    const analise = analisarVocacaoHereditaria(espolio);

    expect(analise.herdeiroValidos.map(h => h.nome)).toEqual(['Ana']);
    expect(analise.detalhesDesconsideracao.some(d => d.motivo === 'neto_sem_representacao')).toBe(true);
  });

  it('mantem netos representantes de filho pre-morto', () => {
    const preMorto = filho('Carlos', { falecido: true, id: 'filho-pre-morto' });
    const espolio = criarEspolio({
      herdeiros: [preMorto, neto('N1', { representaId: preMorto.id }), neto('N2', { representaId: preMorto.id })]
    });

    const analise = analisarVocacaoHereditaria(espolio);

    expect(analise.herdeiroValidos.map(h => h.nome)).toEqual(['N1', 'N2']);
    expect(analise.detalhesDesconsideracao).toContainEqual({
      herdeiroId: preMorto.id,
      motivo: 'filho_pre_morto_representado'
    });
  });

  it('mantem representante final em cadeia de filho pre-morto para neto pre-morto', () => {
    const mariana = filho('Mariana', { falecido: true, id: 'mariana' });
    const jose = neto('Jose', { falecido: true, id: 'jose', representaId: mariana.id });
    const rodrigo = outro('Rodrigo', { representaId: jose.id });
    const espolio = criarEspolio({
      herdeiros: [mariana, jose, rodrigo]
    });

    const analise = analisarVocacaoHereditaria(espolio);

    expect(analise.temDescendente).toBe(true);
    expect(analise.herdeiroValidos.map(h => h.nome)).toEqual(['Rodrigo']);
    expect(analise.herdeiroDesconsiderados.map(h => h.nome)).toEqual(
      expect.arrayContaining(['Mariana', 'Jose'])
    );
  });

  it('desconsidera Outro quando o neto pre-morto nao representa filho vivo', () => {
    const mariana = filho('Mariana', { falecido: false, id: 'mariana' });
    const jose = neto('Jose', { falecido: true, id: 'jose', ascendenteId: mariana.id });
    const rodrigo = outro('Rodrigo', { representaId: jose.id });
    const espolio = criarEspolio({
      herdeiros: [mariana, jose, rodrigo]
    });

    const analise = analisarVocacaoHereditaria(espolio);

    expect(analise.temDescendente).toBe(true);
    expect(analise.herdeiroValidos.map(h => h.nome)).toEqual(['Mariana']);
    expect(analise.herdeiroDesconsiderados.map(h => h.nome)).toEqual(
      expect.arrayContaining(['Jose', 'Rodrigo'])
    );
  });

  it('nao inclui sobrinho na vocacao quando ha descendentes', () => {
    const irmaoFalecido = { id: 'irmao-1', nome: 'Carlos', parentesco: 'Irmão/Irmã', falecido: true, ascendenteId: null, representaId: null };
    const paulo = sobrinho('Paulo', { ascendenteId: irmaoFalecido.id, representaId: irmaoFalecido.id });
    const espolio = criarEspolio({
      herdeiros: [filho('Ana'), irmaoFalecido, paulo]
    });

    const analise = analisarVocacaoHereditaria(espolio);

    expect(analise.herdeiroValidos.map(h => h.nome)).toEqual(['Ana']);
    expect(analise.herdeiroDesconsiderados.map(h => h.nome)).toEqual(expect.arrayContaining(['Carlos', 'Paulo']));
  });

  it('exclui conjuge da heranca com descendentes na separacao obrigatoria', () => {
    const espolio = criarEspolio({
      temConjuge: true,
      regimeBens: 'separacao_obrigatoria',
      herdeiros: [filho('Ana'), conjuge()]
    });

    const analise = analisarVocacaoHereditaria(espolio);

    expect(analise.herdeiroValidos.map(h => h.nome)).toEqual(['Ana']);
    expect(analise.detalhesDesconsideracao.some(d => d.motivo === 'conjuge_excluido_por_regime')).toBe(true);
  });
});

describe('analisarVocacaoHereditaria - heranca colateral', () => {
  it('marca ehColateral quando so ha irmaos sem classes preferenciais', () => {
    const e = criarEspolio({ herdeiros: [irmao('Ana'), irmao('Joao', { natureza: 'UNILATERAL' })] });
    const r = analisarVocacaoHereditaria(e);
    expect(r.ehColateral).toBe(true);
    expect(r.herdeiroValidos.map(h => h.nome)).toContain('Ana');
    expect(r.herdeiroValidos.map(h => h.nome)).toContain('Joao');
  });

  it('marca ehColateral quando ha irmao falecido com sobrinho', () => {
    const i = irmao('Pedro', { falecido: true });
    const sob = sobrinho('Maria', { ascendenteId: i.id });
    const e = criarEspolio({ herdeiros: [i, sob] });
    const r = analisarVocacaoHereditaria(e);
    expect(r.ehColateral).toBe(true);
    expect(r.herdeiroValidos.map(h => h.nome)).toContain('Maria');
  });

  it('nao marca ehColateral quando ha descendentes', () => {
    const e = criarEspolio({ herdeiros: [filho('Filho'), irmao('Irmao')] });
    const r = analisarVocacaoHereditaria(e);
    expect(r.ehColateral).toBe(false);
  });

  it('nao marca ehColateral quando existe apenas irmao falecido sem representante', () => {
    const e = criarEspolio({ herdeiros: [irmao('Pedro', { falecido: true })] });
    const r = analisarVocacaoHereditaria(e);
    expect(r.ehColateral).toBe(false);
    expect(r.herdeiroValidos).toEqual([]);
  });

  it('nao marca ehColateral e exclui irmao quando ha ascendente pai', () => {
    const p = pai();
    const i = irmao('Carlos');
    const e = criarEspolio({ herdeiros: [p, i] });
    const r = analisarVocacaoHereditaria(e);
    expect(r.ehColateral).toBe(false);
    expect(r.herdeiroValidos.map(h => h.nome)).toContain('Pai');
    expect(r.herdeiroValidos.map(h => h.nome)).not.toContain('Carlos');
    expect(r.herdeiroDesconsiderados.map(h => h.nome)).toContain('Carlos');
  });

  it('nao marca ehColateral e exclui irmao quando ha ascendente mae', () => {
    const m = mae();
    const i = irmao('Carlos');
    const e = criarEspolio({ herdeiros: [m, i] });
    const r = analisarVocacaoHereditaria(e);
    expect(r.ehColateral).toBe(false);
    expect(r.herdeiroValidos.map(h => h.nome)).not.toContain('Carlos');
  });

  it('nao marca ehColateral e exclui irmao quando ha conjuge sem descendentes', () => {
    const c = conjuge();
    const i = irmao('Ana');
    const e = criarEspolio({ temConjuge: true, herdeiros: [c, i] });
    const r = analisarVocacaoHereditaria(e);
    expect(r.ehColateral).toBe(false);
    expect(r.herdeiroValidos.map(h => h.parentesco)).toContain('Cônjuge/Companheiro(a)');
    expect(r.herdeiroValidos.map(h => h.nome)).not.toContain('Ana');
    expect(r.herdeiroDesconsiderados.map(h => h.nome)).toContain('Ana');
  });

  it('registra irmao excluido com motivo classe_preferencial_excludente', () => {
    const p = pai();
    const i = irmao('Carlos');
    const e = criarEspolio({ herdeiros: [p, i] });
    const r = analisarVocacaoHereditaria(e);
    const detalhe = r.detalhesDesconsideracao.find(d => d.herdeiroId === i.id);
    expect(detalhe?.motivo).toBe('classe_preferencial_excludente');
  });

  it('exclui representante em cadeia do ramo colateral quando ha ascendente preferencial', () => {
    const p = pai();
    const irmaoFalecido = irmao('Pedro', { id: 'irmao-colateral', falecido: true });
    const sobrinhoFalecido = sobrinho('Maria', {
      id: 'sobrinha-falecida',
      falecido: true,
      ascendenteId: irmaoFalecido.id,
      representaId: irmaoFalecido.id
    });
    const representanteFinal = outro('Clara', { representaId: sobrinhoFalecido.id });
    const e = criarEspolio({ herdeiros: [p, irmaoFalecido, sobrinhoFalecido, representanteFinal] });
    const r = analisarVocacaoHereditaria(e);
    expect(r.ehColateral).toBe(false);
    expect(r.herdeiroValidos.map(h => h.nome)).toEqual(['Pai']);
    expect(r.herdeiroDesconsiderados.map(h => h.nome)).toContain('Clara');
  });

  it('desconsidera sobrinho sem ligacao valida no ramo colateral', () => {
    const sob = sobrinho('Paulo');
    const e = criarEspolio({ herdeiros: [sob] });
    const r = analisarVocacaoHereditaria(e);
    expect(r.ehColateral).toBe(false);
    expect(r.herdeiroValidos).toEqual([]);
    expect(r.herdeiroDesconsiderados.map(h => h.nome)).toContain('Paulo');
    expect(r.detalhesDesconsideracao.some(d => d.motivo === 'colateral_sem_representacao')).toBe(true);
  });

  it('preserva motivo colateral_sem_representacao para sobrinho invalido mesmo com ascendente preferencial', () => {
    const p = pai();
    const sob = sobrinho('Paulo');
    const e = criarEspolio({ herdeiros: [p, sob] });
    const r = analisarVocacaoHereditaria(e);
    const detalhe = r.detalhesDesconsideracao.find(d => d.herdeiroId === sob.id);
    expect(r.herdeiroValidos.map(h => h.nome)).toEqual(['Pai']);
    expect(detalhe?.motivo).toBe('colateral_sem_representacao');
  });

  it('nao marca ehColateral quando seria colateral mas ha descendentes e conjuge excluido por regime', () => {
    const f = filho('Filho');
    const i = irmao('Irmao');
    const c = conjuge();
    const e = criarEspolio({
      temConjuge: true,
      regimeBens: 'separacao_obrigatoria',
      herdeiros: [f, c, i]
    });
    const r = analisarVocacaoHereditaria(e);
    expect(r.ehColateral).toBe(false);
    expect(r.herdeiroDesconsiderados.map(h => h.nome)).toContain('Irmao');
  });
});

describe('analisarVocacaoHereditaria - tios e primos', () => {
  it('habilita tios quando não há irmãos nem sobrinhos aptos', () => {
    const e = criarEspolio({ herdeiros: [tio('Carlos'), primo('Lia')] });
    const r = analisarVocacaoHereditaria(e);

    expect(r.ehColateral).toBe(true);
    expect(r.herdeiroValidos.map(h => h.nome)).toEqual(['Carlos']);
    expect(r.herdeiroDesconsiderados.map(h => h.nome)).toContain('Lia');
  });

  it('habilita primos apenas quando não há tios vivos', () => {
    const e = criarEspolio({ herdeiros: [primo('Lia'), primo('Rui')] });
    const r = analisarVocacaoHereditaria(e);

    expect(r.ehColateral).toBe(true);
    expect(r.herdeiroValidos.map(h => h.nome)).toEqual(['Lia', 'Rui']);
  });

  it('primo não representa tio pré-morto', () => {
    const tioFalecido = tio('Carlos', { falecido: true });
    const e = criarEspolio({ herdeiros: [tioFalecido, primo('Lia')] });
    const r = analisarVocacaoHereditaria(e);

    expect(r.ehColateral).toBe(false);
    expect(r.herdeiroValidos).toEqual([]);
  });

  it('irmãos continuam prevalecendo sobre tios', () => {
    const e = criarEspolio({ herdeiros: [irmao('Ana'), tio('Carlos')] });
    const r = analisarVocacaoHereditaria(e);

    expect(r.herdeiroValidos.map(h => h.nome)).toContain('Ana');
    expect(r.herdeiroValidos.map(h => h.nome)).not.toContain('Carlos');
    expect(r.herdeiroDesconsiderados.map(h => h.nome)).toContain('Carlos');
  });

  it('tio com irmão vivo recebe motivo colateral_ordem_posterior', () => {
    const i = irmao('Ana');
    const t = tio('Carlos');
    const e = criarEspolio({ herdeiros: [i, t] });
    const r = analisarVocacaoHereditaria(e);

    const detalhe = r.detalhesDesconsideracao.find(d => d.herdeiroId === t.id);
    expect(detalhe?.motivo).toBe('colateral_ordem_posterior');
  });

  it('primo com tio vivo recebe motivo colateral_ordem_posterior', () => {
    const t = tio('Carlos');
    const p = primo('Lia');
    const e = criarEspolio({ herdeiros: [t, p] });
    const r = analisarVocacaoHereditaria(e);

    const detalhe = r.detalhesDesconsideracao.find(d => d.herdeiroId === p.id);
    expect(detalhe?.motivo).toBe('colateral_ordem_posterior');
  });

  it('tios são excluídos quando há ascendente pai', () => {
    const e = criarEspolio({ herdeiros: [pai(), tio('Carlos')] });
    const r = analisarVocacaoHereditaria(e);

    expect(r.ehColateral).toBe(false);
    expect(r.herdeiroValidos.map(h => h.nome)).toContain('Pai');
    expect(r.herdeiroValidos.map(h => h.nome)).not.toContain('Carlos');
  });

  it('tio falecido sem representante não gera ehColateral', () => {
    const e = criarEspolio({ herdeiros: [tio('Carlos', { falecido: true })] });
    const r = analisarVocacaoHereditaria(e);

    expect(r.ehColateral).toBe(false);
    expect(r.herdeiroValidos).toEqual([]);
  });
});

describe('grau ascendente ativo', () => {
  it('mantem apenas ascendentes de primeiro grau quando ha pai e avo cadastrados', () => {
    const e = criarEspolio({ herdeiros: [pai('Carlos'), avo('Alzira')] });
    const r = analisarVocacaoHereditaria(e);
    expect(r.herdeiroValidos.map(h => h.nome)).toEqual(['Carlos']);
    expect(r.herdeiroDesconsiderados.map(h => h.nome)).toContain('Alzira');
  });

  it('mantem apenas ascendentes de primeiro grau quando ha mae e avo cadastrados', () => {
    const e = criarEspolio({ herdeiros: [mae('Maria'), avo('Vovô')] });
    const r = analisarVocacaoHereditaria(e);
    expect(r.herdeiroValidos.map(h => h.nome)).toEqual(['Maria']);
    expect(r.herdeiroDesconsiderados.map(h => h.nome)).toContain('Vovô');
  });

  it('mantém avos quando nao ha pai nem mae cadastrados', () => {
    const e = criarEspolio({ herdeiros: [avo('A1'), avo('A2')] });
    const r = analisarVocacaoHereditaria(e);
    expect(r.herdeiroValidos.map(h => h.nome)).toEqual(['A1', 'A2']);
    expect(r.herdeiroDesconsiderados).toHaveLength(0);
  });
});
