import { readFileSync, readdirSync } from 'node:fs';
import { join, extname } from 'node:path';

const SRC_DIR = 'src';
const PATTERN = /as\s+unknown\s+as|as\s+any\b/g;
let found = false;

function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full);
      continue;
    }
    if (extname(entry.name) !== '.ts') continue;

    const lines = readFileSync(full, 'utf8').split('\n');
    for (let i = 0; i < lines.length; i++) {
      PATTERN.lastIndex = 0;
      const line = lines[i];
      if (PATTERN.test(line)) {
        console.log(`${full}:${i + 1}: ${line.trim()}`);
        found = true;
      }
    }
  }
}

walk(SRC_DIR);

if (found) {
  console.error('\nErro: casts inseguros encontrados. Remova "as unknown as" e "as any".');
  process.exit(1);
}

console.log('OK: nenhum cast inseguro encontrado em src/');
