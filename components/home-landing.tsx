'use client';

import { ArrowDownToLine, ArrowRight, ArrowUpRight, Braces, ChartNoAxesColumn, Gamepad2, Pause, Play } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent } from 'react';
import { XGoMark } from './xgo-logo';
import { HomeWordRoll } from './home-word-roll';
import { RunnableXGo } from './runnable-xgo';
import { homeScenarios, type HomeLocale } from '@/lib/home-scenarios';

const icons = [Braces, ChartNoAxesColumn, Gamepad2];
const motionQuery = '(prefers-reduced-motion: reduce)';
function watchMotion(changed: () => void) {
  const media = matchMedia(motionQuery);
  media.addEventListener('change', changed);
  return () => media.removeEventListener('change', changed);
}

export function HomeLanding({ locale, prefix }: { locale: HomeLocale; prefix: string }) {
  const cn = locale === 'zh-CN';
  const [active, setActive] = useState(0);
  const [cycling, setCycling] = useState(true);
  const [hovered, setHovered] = useState(false);
  const hero = useRef<HTMLElement>(null);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const reduced = useSyncExternalStore(watchMotion, () => matchMedia(motionQuery).matches, () => false);
  const words = homeScenarios.map(scene => scene[locale].word);
  const scene = homeScenarios[active];

  useEffect(() => {
    if (!cycling || hovered || reduced) return;
    const timer = window.setInterval(() => {
      const bounds = hero.current?.getBoundingClientRect();
      if (document.hidden || !bounds || bounds.bottom < 140 || bounds.top >= window.innerHeight) return;
      setActive(value => (value + 1) % homeScenarios.length);
    }, 8000);
    return () => clearInterval(timer);
  }, [cycling, hovered, reduced]);

  function keySelect(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = homeScenarios.length - 1;
    const next: Record<string, number> = {
      ArrowRight: index === last ? 0 : index + 1, ArrowLeft: index === 0 ? last : index - 1, Home: 0, End: last,
    };
    if (!(event.key in next)) return;
    event.preventDefault();
    setCycling(false);
    setActive(next[event.key]);
    tabs.current[next[event.key]]?.focus();
  }

  return (
    <section className="home-hero home-inner" ref={hero} aria-labelledby="home-title" data-scene={scene.id}
      onPointerEnter={event => { if (event.pointerType === 'mouse') setHovered(true); }}
      onPointerLeave={() => setHovered(false)}
      onFocusCapture={event => { if (!event.target.closest('[data-cycle]')) setCycling(false); }}>
      <div className="hero-intro">
        <p className="home-kicker"><span className="language-mark" aria-hidden="true"><XGoMark /></span>
          {cn ? 'XGo 编程语言' : 'The XGo programming language'}
        </p>
        <p className="home-equation" aria-label="XGo equals C times Go times Python times JavaScript and TypeScript plus Scratch">
          <strong>XGo</strong><span aria-hidden="true"> := </span><span>C</span><b aria-hidden="true"> * </b><span>Go</span><b aria-hidden="true"> * </b><span>Python</span><b aria-hidden="true"> * </b><span>JavaScript</span><b aria-hidden="true"> + </b><span>Scratch</span>
        </p>
        <h1 id="home-title" aria-label={cn ? '立刻为' + words[active] + '编程' : 'Code for ' + words[active] + ' with XGo'}>
          <span>{cn ? '立刻为' : 'Code for'}</span>
          <span className="hero-word"><HomeWordRoll words={words} active={active} /></span>
          {cn && <span>编程。</span>}
        </h1>
        <p className="hero-lede">{cn
          ? 'XGo 是一种读起来像日常英语的编程语言，同时可以调用 C/C++、Go、Python 和 JavaScript/TypeScript 的资产。'
          : 'XGo is a programming language that reads like plain English. It also lets you use assets from C/C++, Go, Python, and JavaScript/TypeScript.'}</p>
        <p className="hero-vision">{cn ? '让每个人都能成为世界的创造者。' : 'Our vision is to enable everyone to become a builder of the world.'}</p>
        <div className="hero-actions">
          <Link className="home-install" href={prefix + '/docs/getting-started/installation'}>
            <ArrowDownToLine size={17} aria-hidden="true" />{cn ? '安装 XGo' : 'Install XGo'}
          </Link>
          <a className="home-link" href="https://play.xgo.dev/">Playground <ArrowUpRight size={16} aria-hidden="true" /></a>
          <Link className="home-link" href={prefix + '/docs'}>{cn ? '读文档' : 'Read the docs'} <ArrowRight size={15} aria-hidden="true" /></Link>
        </div>
      </div>
      <div className="hero-switch">
        <div className="hero-tabs" role="tablist" aria-label={cn ? '选择应用场景' : 'Choose a scenario'}>
          {homeScenarios.map((item, index) => {
            const Icon = icons[index];
            return <button key={item.id} ref={el => { tabs.current[index] = el; }} id={'tab-' + item.id}
              type="button" role="tab" aria-controls={'panel-' + item.id} aria-selected={index === active}
              tabIndex={index === active ? 0 : -1} onKeyDown={event => keySelect(event, index)}
              onClick={() => { setCycling(false); setActive(index); }}>
              <Icon size={15} aria-hidden="true" />{item[locale].tab}
            </button>;
          })}
        </div>
        {!reduced && <button type="button" data-cycle="" className="hero-cycle" onClick={() => setCycling(!cycling)}
          aria-label={cycling ? (cn ? '暂停场景轮播' : 'Pause scenario rotation') : (cn ? '播放场景轮播' : 'Play scenario rotation')}
          title={cycling ? (cn ? '暂停轮播' : 'Pause rotation') : (cn ? '播放轮播' : 'Play rotation')}>
          {cycling ? <Pause size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
        </button>}
      </div>
      {homeScenarios.map((item, index) => (
        <div key={item.id} className="hero-lab" role="tabpanel" id={'panel-' + item.id} aria-labelledby={'tab-' + item.id} hidden={active !== index}>
          <div className="hero-plate">
            <Image src={'/home/' + item.id + '.webp'} alt="" width={640} height={186}
              loading={index === 0 ? 'eager' : 'lazy'} unoptimized />
            <div className="plate-caption"><span>{item[locale].plate}</span><strong>{item[locale].symbol}</strong></div>
          </div>
          <RunnableXGo initialSource={item.source} locale={locale}
            workbench={{ filename: item.filename, expected: item.expected, go: item.go, active: index === active }} />
          <div className="lab-caption">
            <p>{item[locale].description}</p>
            <Link href={prefix + item.href}>{item[locale].link}<ArrowRight size={14} aria-hidden="true" /></Link>
          </div>
        </div>
      ))}
    </section>
  );
}
