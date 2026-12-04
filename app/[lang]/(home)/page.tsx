import './home.css';
import type { Metadata } from 'next';
import { HomeSections } from '@/components/home-sections';
import { HomeLanding } from '@/components/home-landing';
import { getPageImageUrl, homePaths } from '@/lib/shared';

const metadata: Metadata = {
  alternates: { canonical: homePaths.en, languages: homePaths },
  description: 'Install XGo, run your first program, and learn how XGo works with Go.',
};

export async function generateMetadata({ params }: { params: Promise<{ lang?: string }> }): Promise<Metadata> {
  const { lang } = await params;
  if (lang !== 'zh-CN') return metadata;
  const description = '从第一个程序开始学习 XGo，并逐步掌握它与 Go 的协作方式。';
  const image = getPageImageUrl({ slugs: [], locale: 'zh-CN' }).url;
  return { alternates: { canonical: homePaths['zh-CN'], languages: homePaths }, description, openGraph: { type: 'website', url: '/zh-CN', title: 'XGo 文档', description, images: [image] }, twitter: { card: 'summary_large_image', title: 'XGo 文档', description, images: [image] } };
}

export function generateStaticParams() {
  return [{ lang: 'en' }, { lang: 'zh-CN' }];
}

export default async function HomePage({ params = Promise.resolve({}) }: { params?: Promise<{ lang?: string }> }) {
  const { lang } = await params;
  const chinese = lang === 'zh-CN';
  const prefix = chinese ? '/zh-CN' : '';
  return (
    <div id="main-content" className="home-shell" tabIndex={-1}>
      <HomeLanding locale={chinese ? 'zh-CN' : 'en'} prefix={prefix} />
      <HomeSections locale={chinese ? 'zh-CN' : 'en'} prefix={prefix} />
    </div>
  );
}
