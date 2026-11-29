import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const cache = new Map();
export function loadTsModule(path, environment = { BASE_URL: '/' }) {
  const url = new URL(path, import.meta.url);
  const key = url.href + JSON.stringify(environment);
  if (!cache.has(key)) cache.set(key, compile(url, environment));
  return cache.get(key);
}
async function compile(url, environment) {
  if (url.pathname.endsWith('.mjs')) return url.href;
  const source = await readFile(url, 'utf8');
  if (url.pathname.endsWith('.json')) return 'data:text/javascript;base64,' + Buffer.from('export default ' + source).toString('base64');
  let code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX }
  }).outputText.replaceAll('import.meta.env', '(' + JSON.stringify(environment) + ')');
  const matches = [...code.matchAll(/from\s+(['"])([^'"]+)\1/g)];
  const imports = await Promise.all(matches.map(async match => {
    const spec = match[2];
    if (!spec.startsWith('.') && !spec.startsWith('@/')) return import.meta.resolve(spec);
    const target = spec.startsWith('@/') ? new URL('../src/' + spec.slice(2), import.meta.url) : new URL(spec, url);
    if (/\.(?:mjs|json)$/.test(target.pathname)) return loadTsModule(target.href, environment);
    for (const extension of ['.ts', '.tsx']) {
      try { return await loadTsModule(target.href + extension, environment); }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
    throw new Error('Cannot resolve ' + target);
  }));
  for (let index = matches.length - 1; index >= 0; index--) {
    const match = matches[index];
    code = code.slice(0, match.index) + 'from ' + JSON.stringify(imports[index]) + code.slice(match.index + match[0].length);
  }
  return 'data:text/javascript;base64,' + Buffer.from(code).toString('base64');
}
