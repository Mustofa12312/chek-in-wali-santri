/**
 * Lightweight codebase syntax & import integrity check (for `npm run lint`).
 */
import fs from 'node:fs';
import path from 'node:path';
import { transform } from 'esbuild';

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (fs.statSync(full).isDirectory()) out.push(...walk(full));
    else if (/\.(js|jsx|ts|tsx)$/.test(full)) out.push(full);
  }
  return out;
}

let errors = 0;
const srcFiles = walk('src');

for (const file of srcFiles) {
  const code = fs.readFileSync(file, 'utf8');
  // 1. Validate relative and @/ imports resolve to existing files
  const re = /from\s+['"](@\/[^'"]+|\.\.?\/[^'"]+)['"]/g;
  let m;
  while ((m = re.exec(code))) {
    const imp = m[1];
    const target = imp.startsWith('@/')
      ? path.join('src', imp.slice(2))
      : path.resolve(path.dirname(file), imp);
    const candidates = [
      target,
      `${target}.js`,
      `${target}.jsx`,
      path.join(target, 'index.js'),
      path.join(target, 'index.jsx'),
    ];
    if (!candidates.some((c) => fs.existsSync(c))) {
      console.error(`Missing import in ${file}: ${imp}`);
      errors++;
    }
  }

  // 2. Validate JS/JSX syntax using esbuild
  try {
    await transform(code, { loader: file.endsWith('.jsx') ? 'jsx' : 'js' });
  } catch (err) {
    console.error(`Syntax error in ${file}:`, err.message);
    errors++;
  }
}

const fnFiles = walk('supabase/functions');
for (const file of fnFiles) {
  const code = fs.readFileSync(file, 'utf8');
  try {
    await transform(code, { loader: 'ts' });
  } catch (err) {
    console.error(`TypeScript syntax error in ${file}:`, err.message);
    errors++;
  }
}

if (errors > 0) {
  console.error(`Lint failed with ${errors} error(s).`);
  process.exit(1);
}

console.log(`Lint OK: checked ${srcFiles.length} src files and ${fnFiles.length} Edge Function files (0 errors).`);
