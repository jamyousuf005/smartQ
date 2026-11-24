// Prints only paths/booleans, never credentials. Run after a production build.
import '../server/config/env.js';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const keys = ['SAFEPAY_SECRET_KEY', 'SAFEPAY_MERCHANT_API_KEY', 'SAFEPAY_WEBHOOK_SECRET'];
const values = keys.map(key => process.env[key]).filter(Boolean);
const files = (args) => execFileSync('git', args, { encoding: 'utf8' }).split('\0').filter(Boolean);
const sources = [...files(['ls-files', '-z']), ...files(['ls-files', '--others', '--exclude-standard', '-z'])];
const client = [];
function walk(directory) {
  if (!existsSync(directory)) return;
  for (const name of readdirSync(directory)) {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) walk(path);
    else client.push(path);
  }
}
walk('.next/static');
const exposureFiles = [...new Set([...sources, ...client])].filter(path => {
  if (!existsSync(path)) return false;
  const bytes = readFileSync(path);
  return values.some(value => bytes.includes(Buffer.from(value)));
});
const result = {
  credentialsConfigured: values.length === keys.length,
  rootEnvIgnored: execFileSync('git', ['check-ignore', '.env.local'], { encoding: 'utf8' }).trim() === '.env.local',
  backendEnvPresent: existsSync('backend/.env'),
  publicSafepayVariablesPresent: Object.keys(process.env).some(key => key.startsWith('NEXT_PUBLIC_SAFEPAY')),
  clientFilesChecked: client.length,
  exposureFiles,
};
console.log(JSON.stringify(result, null, 2));
if (!result.credentialsConfigured || !result.rootEnvIgnored || result.backendEnvPresent || result.publicSafepayVariablesPresent || !client.length || exposureFiles.length) process.exitCode = 1;
