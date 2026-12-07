import { createMDX } from 'fumadocs-mdx/next';

const withMDX = createMDX();
const pageRoutes = [
  ['/docs', '/docs'],
  ['/en/docs', '/docs'],
  ['/zh-CN/docs', '/zh-CN/docs'],
  ['/blog', '/blog'],
  ['/en/blog', '/blog'],
  ['/zh-CN/blog', '/zh-CN/blog'],
];
/** @type {import('next').NextConfig} */
const config = {
  reactStrictMode: true,
  experimental: { globalNotFound: true },
  async rewrites() {
    return [
      { source: '/AGENTS.md', destination: '/llms.mdx/docs/ai.md' },
      ...['', '/en', '/zh-CN'].flatMap((prefix) => {
        const target = '/api/release-markdown/' + (prefix.slice(1) || 'en');
        return [
          { source: prefix + '/changelog.md', destination: target + '/1' },
          { source: prefix + '/changelog/:page.md', destination: target + '/:page' },
        ];
      }),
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
