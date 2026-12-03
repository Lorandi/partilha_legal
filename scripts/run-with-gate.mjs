import { spawnSync } from 'node:child_process';

function executar(argumentos) {
  const npmCli = process.env.npm_execpath;
  if (!npmCli) throw new Error('Este script deve ser executado por um comando npm.');
  const resultado = spawnSync(process.execPath, [npmCli, ...argumentos], { stdio: 'inherit', shell: false });

  if (resultado.error) throw resultado.error;
  if (resultado.status !== 0) process.exit(resultado.status ?? 1);
}

executar(['run', 'check:unsafe-casts']);

const [comando, ...argumentos] = process.argv.slice(2);
if (!comando) {
  console.error('Comando obrigatório não informado.');
  process.exit(1);
}

// npm exec resolve o binário local; os argumentos seguem sem shell e sem expansão de glob.
executar(['exec', '--', comando, ...argumentos]);
