import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const VARIAVEIS_OBRIGATORIAS = [
  'PL_FIREBASE_API_KEY',
  'PL_FIREBASE_AUTH_DOMAIN',
  'PL_FIREBASE_PROJECT_ID',
  'PL_FIREBASE_STORAGE_BUCKET',
  'PL_FIREBASE_MESSAGING_SENDER_ID',
  'PL_FIREBASE_APP_ID',
];

export const VARIAVEL_OPCIONAL = 'PL_FIREBASE_MEASUREMENT_ID';

/** Retorna os nomes (nunca os valores) das variáveis obrigatórias ausentes ou vazias. */
export function listarVariaveisAusentes(env) {
  return VARIAVEIS_OBRIGATORIAS.filter((nome) => !env[nome] || env[nome].trim() === '');
}

/** Monta a configuração Firebase a partir do ambiente; lança erro listando somente os nomes ausentes. */
export function lerConfiguracao(env) {
  const ausentes = listarVariaveisAusentes(env);
  if (ausentes.length > 0) {
    throw new Error(`Variáveis de ambiente obrigatórias ausentes: ${ausentes.join(', ')}`);
  }
  return {
    apiKey: env.PL_FIREBASE_API_KEY.trim(),
    authDomain: env.PL_FIREBASE_AUTH_DOMAIN.trim(),
    projectId: env.PL_FIREBASE_PROJECT_ID.trim(),
    storageBucket: env.PL_FIREBASE_STORAGE_BUCKET.trim(),
    messagingSenderId: env.PL_FIREBASE_MESSAGING_SENDER_ID.trim(),
    appId: env.PL_FIREBASE_APP_ID.trim(),
    measurementId: (env[VARIAVEL_OPCIONAL] ?? '').trim(),
  };
}

/** Gera o conteúdo TypeScript do ambiente; os valores são serializados via JSON para escaping seguro. */
export function gerarConteudoAmbiente(firebase, production) {
  const linhas = Object.entries(firebase).map(([chave, valor]) => `    ${chave}: ${JSON.stringify(valor)}`);
  return `export const environment = {\n  production: ${production},\n  firebase: {\n${linhas.join(',\n')}\n  }\n};\n`;
}

/** Escreve environment.ts e environment.prod.ts somente no diretório informado. */
export async function gerarAmbientes(env, diretorioSaida) {
  const firebase = lerConfiguracao(env);
  const destino = resolve(diretorioSaida);
  await mkdir(destino, { recursive: true });
  await writeFile(join(destino, 'environment.ts'), gerarConteudoAmbiente(firebase, false), 'utf-8');
  await writeFile(join(destino, 'environment.prod.ts'), gerarConteudoAmbiente(firebase, true), 'utf-8');
  return destino;
}

const executadoComoCli = process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (executadoComoCli) {
  const saida = process.argv[2] ?? 'src/environments';
  gerarAmbientes(process.env, saida)
    .then(() => console.log('Ambientes Firebase gerados.'))
    .catch((erro) => {
      console.error(erro instanceof Error ? erro.message : 'Falha ao gerar ambientes.');
      process.exit(1);
    });
}
