import { createMDX } from 'fumadocs-mdx/next';

const withMDX = createMDX();
const localePrefixes = ['', '/zh-CN'];
const pageRoutes = [
  ['/docs', '/docs'],
  ['/en/docs', '/docs'],
  ['/zh-CN/docs', '/zh-CN/docs'],
  ['/blog', '/blog'],
  ['/en/blog', '/blog'],
  ['/zh-CN/blog', '/zh-CN/blog'],
];
const movedDocs = [
  ['ecosystem/gsh', 'toolchain/gsh'],
  ['ecosystem/hdq', 'versions/hdq'],
  ['examples/overview', 'examples'],
  ['examples/readings-cli', 'tutorials/readings-cli'],
  ['ecosystem/:project(ixgo|xbuilder|spx|mcp|yap|cobra)', ':project'],
  ['ecosystem/ixgo-host', 'ixgo/embedding'],
  ['ecosystem/spx-cli', 'spx/cli'],
  ['ecosystem/spx-animation-audio', 'spx/animation-audio'],
  ['examples/:game(aircraft-war|flappy-calf|maze-play)', 'spx/examples/:game'],
];

/** @type {import('next').NextConfig} */
const config = {
  reactStrictMode: true,
  experimental: { globalNotFound: true },
  async redirects() {
    return localePrefixes.flatMap((locale) => [
      ...['/:path*', '.md', '.txt'].map((suffix) => ({
        source: `${locale}/docs/blog${suffix}`,
        destination: `${locale}/blog${suffix}`,
        permanent: true,
      })),
      ...['', '.md', '.txt'].map((suffix) => ({
        source: `${locale}/docs/tutorials/how-to${suffix}`,
        destination: suffix ? `${locale}/docs${suffix}` : `${locale}/docs#${locale ? '实作指南' : 'how-to-guides'}`,
        permanent: true,
      })),
      ...movedDocs.flatMap(([from, to]) => ['', '.md', '.txt'].map((suffix) => ({
        source: `${locale}/docs/${from}${suffix}`,
        destination: `${locale}/docs/${to}${suffix}`,
        permanent: true,
      }))),
    ]);
  },
  async rewrites() {
    return [
      { source: '/AGENTS.md', destination: '/llms.mdx/docs/ai.md' },
      ...pageRoutes.flatMap(([base, target]) => [
        { source: `${base}/:path*/llms-full.txt`, destination: `/llms.mdx${target}/:path*/llms-full.txt` },
        ...['md', 'txt'].flatMap((extension) => [
          { source: `${base}.${extension}`, destination: `/llms.mdx${target}.md` },
          { source: `${base}/:path+.${extension}`, destination: `/llms.mdx${target}/:path+.md` },
        ]),
      ]),
    ];
  },
};

export default withMDX(config);
