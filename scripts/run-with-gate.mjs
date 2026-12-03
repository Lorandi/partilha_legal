import { execSync } from 'node:child_process';
import { exit } from 'node:process';

execSync('npm run check:unsafe-casts', { stdio: 'inherit' });
execSync(process.argv.slice(2).join(' '), { stdio: 'inherit' });
