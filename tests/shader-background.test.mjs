import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const source = await readFile(new URL('../src/components/ui/shader-background.tsx', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX }
}).outputText
  .replaceAll("from 'react'", `from ${JSON.stringify(import.meta.resolve('react'))}`)
  .replaceAll('from "react/jsx-runtime"', `from ${JSON.stringify(import.meta.resolve('react/jsx-runtime'))}`);
const { default: ShaderBackground, getShaderBudget, createShaderLoop } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);

test('bounds drawing work on phones, high-resolution desktops, and ultrawide displays', () => {
  for (const [width, height] of [[390, 844], [320, 568], [767, 1024], [768, 1024], [1920, 1080], [3840, 2160], [7680, 4320], [5120, 1440]]) {
    const budget = getShaderBudget(width, height);
    assert.ok(budget.width * budget.height <= (width < 768 ? 100_000 : 240_000));
    assert.ok(budget.width <= 1000);
    assert.ok(budget.width > 0 && budget.height > 0);
    assert.ok(budget.fps <= (width < 768 ? 15 : 20));
    assert.ok(budget.lines <= (width < 768 ? 6 : 8));
  }
});

test('background sleeps between draws and cancels all work on pause and unmount', () => {
  let id = 0, now = 0, draws = 0;
  const frames = new Map(), timers = new Map();
  const scheduler = {
    requestAnimationFrame(fn) { frames.set(++id, fn); return id; },
    cancelAnimationFrame(key) { frames.delete(key); },
    setTimeout(fn, delay) { timers.set(++id, { fn, due: now + delay }); return id; },
    clearTimeout(key) { timers.delete(key); }
  };
  const loop = createShaderLoop(() => { draws++; }, () => 20, scheduler);
  const tick = () => {
    now += 1000 / 120; // A high-refresh display must not drive 120 callbacks/sec.
    for (const [key, timer] of [...timers]) if (timer.due <= now) { timers.delete(key); timer.fn(); }
    for (const [key, frame] of [...frames]) { frames.delete(key); frame(now); }
  };
  loop.resume(); loop.resume();
  assert.equal(frames.size, 1, 'resume must not create duplicate loops');
  for (let i = 0; i < 120; i++) tick();
  assert.ok(draws >= 15 && draws <= 20, `bounded drawing work: ${draws}`);
  assert.equal(frames.size, 0, 'no RAF polling between actual draws');
  loop.stop();
  const pausedDraws = draws;
  for (let i = 0; i < 120; i++) tick();
  assert.equal(draws, pausedDraws);
  assert.equal(timers.size + frames.size, 0);
  loop.resume(); tick(); assert.equal(draws, pausedDraws + 1);
  loop.stop();
  loop.resume(); loop.stop(); // Cancel the first frame before it runs too.
  tick(); assert.equal(draws, pausedDraws + 1);
  assert.equal(timers.size + frames.size, 0);
});

test('handles an initially collapsed viewport without zero-sized drawing buffers', () => {
  const budget = getShaderBudget(0, 0);
  assert.equal(budget.width, 1);
  assert.equal(budget.height, 1);
});

test('renders the decorative fallback without creating a canvas during initial rendering', () => {
  const markup = renderToStaticMarkup(React.createElement(ShaderBackground));
  assert.match(markup, /aria-hidden="true"/);
  assert.match(markup, /shader-background/);
  assert.doesNotMatch(markup, /<canvas/);
});
