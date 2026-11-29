import { expect, it } from 'vitest';
import { highlightRunnableXGo } from '../lib/runnable-xgo-highlight';

it('highlights an edited XGo example without changing its text', async () => {
  const source = 'func greet(name string) {\n\techo "Hello", name\n}\n\ngreet "Ada"\n';
  const tokens = await highlightRunnableXGo(source);
  expect(tokens.map(({ content }) => content).join('')).toBe(source);
  expect(tokens).toContainEqual({ content: 'func', color: 'token-keyword' });
  expect(tokens.some(({ content, color }) => content.startsWith('greet') && color === 'token-function')).toBe(true);
  expect(tokens).toContainEqual({ content: '"Hello"', color: 'token-string-expression' });
});

it('preserves Playground file markers and resets highlighting between files', async () => {
  const source = '-- old.go --\n/* unfinished comment\n-- main.xgo --\nfunc greet() {}';
  const tokens = await highlightRunnableXGo(source);
  expect(tokens.map(({ content }) => content).join('')).toBe(source);
  expect(tokens).toContainEqual({ content: '-- main.xgo --', color: undefined });
  expect(tokens).toContainEqual({ content: 'func', color: 'token-keyword' });
});
