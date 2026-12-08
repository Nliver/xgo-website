import { PHASE_DEVELOPMENT_SERVER, PHASE_PRODUCTION_BUILD } from 'next/constants.js';
import { expect, it, vi } from 'vitest';
import nextConfig from '../next.config.mjs';

vi.mock('node:os', async (original) => ({
  ...await original<typeof import('node:os')>(),
  networkInterfaces: () => ({
    wifi: [{ family: 'IPv4', address: '192.0.2.10', internal: false }],
    loopback: [{ family: 'IPv4', address: '127.0.0.1', internal: true }],
  }),
}));
vi.mock('fumadocs-mdx/next', () => ({ createMDX: () => (config: object) => config }));

it('allows the phone preview to connect to the local dev server', async () => {
  expect((await nextConfig(PHASE_DEVELOPMENT_SERVER)).allowedDevOrigins).toEqual(['192.0.2.10']);
  expect((await nextConfig(PHASE_PRODUCTION_BUILD)).allowedDevOrigins).toBeUndefined();
});
