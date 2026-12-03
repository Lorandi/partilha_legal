import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import {
  VARIAVEIS_OBRIGATORIAS,
  gerarAmbientes,
  gerarConteudoAmbiente,
  lerConfiguracao,
  listarVariaveisAusentes,
} from './generate-environments.mjs';

function envValido() {
  return Object.fromEntries(VARIAVEIS_OBRIGATORIAS.map((nome) => [nome, `valor-${nome}`]));
}

describe('generate-environments', () => {
  let diretorio;

  beforeEach(async () => {
    diretorio = await mkdtemp(join(tmpdir(), 'pl-env-'));
  });

  afterEach(async () => {
    await rm(diretorio, { recursive: true, force: true });
  });

  it('rejeita quando falta qualquer variável obrigatória', () => {
    for (const nome of VARIAVEIS_OBRIGATORIAS) {
      const env = envValido();
      delete env[nome];
      assert.throws(() => lerConfiguracao(env), (erro) => erro.message.includes(nome));
    }
  });

  it('trata valor vazio como ausente', () => {
    const env = { ...envValido(), PL_FIREBASE_APP_ID: '   ' };
    assert.deepEqual(listarVariaveisAusentes(env), ['PL_FIREBASE_APP_ID']);
  });

  it('lista apenas os nomes faltantes, sem imprimir valores', () => {
    const env = { PL_FIREBASE_API_KEY: 'segredo-que-nao-pode-vazar' };
    try {
      lerConfiguracao(env);
      assert.fail('deveria lançar');
    } catch (erro) {
      assert.ok(erro.message.includes('PL_FIREBASE_AUTH_DOMAIN'));
      assert.ok(!erro.message.includes('segredo-que-nao-pode-vazar'));
    }
  });

  it('gera environment.ts com production false e environment.prod.ts com production true', async () => {
    await gerarAmbientes(envValido(), diretorio);

    const dev = await readFile(join(diretorio, 'environment.ts'), 'utf-8');
    const prod = await readFile(join(diretorio, 'environment.prod.ts'), 'utf-8');
    assert.match(dev, /production: false/);
    assert.match(prod, /production: true/);
    assert.match(prod, /apiKey: "valor-PL_FIREBASE_API_KEY"/);
  });

  it('serializa via JSON para escapar aspas, barras e quebras de linha', () => {
    const firebase = lerConfiguracao({ ...envValido(), PL_FIREBASE_API_KEY: 'a"b\c\nd\'e' });
    const conteudo = gerarConteudoAmbiente(firebase, true);

    assert.ok(conteudo.includes(JSON.stringify('a"b\c\nd\'e')));
    assert.ok(!conteudo.includes('\nd'));
  });

  it('measurementId é opcional', () => {
    assert.equal(lerConfiguracao(envValido()).measurementId, '');
    assert.equal(lerConfiguracao({ ...envValido(), PL_FIREBASE_MEASUREMENT_ID: 'G-TESTE' }).measurementId, 'G-TESTE');
  });

  it('escreve somente no diretório informado e não cria arquivos quando falta variável', async () => {
    await assert.rejects(gerarAmbientes({}, diretorio));
    assert.deepEqual(await readdir(diretorio), []);

    await gerarAmbientes(envValido(), diretorio);
    assert.deepEqual((await readdir(diretorio)).sort(), ['environment.prod.ts', 'environment.ts']);
  });
});
