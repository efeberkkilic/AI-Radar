export function modelNameParts(fullName: string) {
  let end = fullName.length;
  let boundary = end;
  while (fullName[end - 1] === ')') {
    let depth = 0, start = -1;
    for (let index = end - 1; index >= 0; index--) {
      if (fullName[index] === ')') depth++;
      if (fullName[index] === '(' && --depth === 0) { start = index; break; }
    }
    if (start <= 0 || !/\s/.test(fullName[start - 1])) break;
    boundary = start;
    end = start;
    while (end > 0 && /\s/.test(fullName[end - 1])) end--;
  }
  return { name: fullName.slice(0, boundary).trim(), variant: fullName.slice(boundary).trim() };
}
