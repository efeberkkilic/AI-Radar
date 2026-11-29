import { readFile, writeFile, mkdir, rename, copyFile, unlink } from 'node:fs/promises';
import { dirname } from 'node:path';

export async function writeIfChanged(path, value) {
  const next = JSON.stringify(value, null, 2) + '\n';
  let old;
  try { old = await readFile(path, 'utf8'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (old !== undefined && JSON.stringify(JSON.parse(old)) === JSON.stringify(value)) return false;
  await mkdir(dirname(path), { recursive: true });
  const temporary = path + '.tmp';
  await writeFile(temporary, next);
  try { await rename(temporary, path); }
  catch (error) {
    if (process.platform !== 'win32' || !['EPERM', 'EACCES', 'EEXIST'].includes(error.code)) throw error;
    await copyFile(temporary, path);
    await unlink(temporary);
  }
  return true;
}
