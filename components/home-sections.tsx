import Link from 'next/link';
import { ArrowRight, ArrowUpRight, AudioLines, Boxes, Braces, ChevronRight, Cpu, Gamepad2, PencilRuler, Terminal } from 'lucide-react';
import { XGoMark } from './xgo-logo';
import type { HomeLocale } from '@/lib/home-scenarios';

const projects = [
  { name: 'LLGo', slug: 'llgo', icon: Cpu, en: ['LLVM compiler', 'Use C libraries and call Python from Go.'], zh: ['LLVM 编译器', '在 Go 里复用 C 库、调用 Python。'] },
  { name: 'SPX', slug: 'spx', icon: Gamepad2, en: ['2D game engine', 'Give sprites scripts, events and messages.'], zh: ['2D 游戏引擎', '用脚本、事件和消息驱动精灵。'] },
  { name: 'XBuilder', slug: 'xbuilder', icon: PencilRuler, en: ['Browser editor', 'Build and preview an SPX game in your browser.'], zh: ['浏览器编辑器', '在网页上搭建和预览 SPX 游戏。'] },
  { name: 'iXGo', slug: 'ixgo', icon: Terminal, en: ['Go & XGo interpreter', 'Evaluate Go and XGo interactively in a REPL.'], zh: ['Go 与 XGo 解释器', '在交互式命令行里求值和试验。'] },
] as const;

export function HomeSections({ locale, prefix }: { locale: HomeLocale; prefix: string }) {
  const zh = locale === 'zh-CN';
  const docs = prefix + '/docs';
  const principles = [
    { icon: Braces, title: zh ? '从一句指令开始' : 'Start with a command', body: zh ? '写下 println "Hello world" 就能运行第一个程序。' : 'A first program can be as short as println "Hello world".', href: '/getting-started/hello-world' },
    { icon: AudioLines, title: zh ? '用领域的词写代码' : 'Use the words of a field', body: zh ? '在 SPX 里，用 say 让角色说话，用 broadcast 传递消息。' : 'In SPX, say gives a sprite a voice and broadcast sends a message.', href: '/toolchain/classfiles' },
    { icon: Boxes, title: zh ? '逐步接入 Go' : 'Grow into a Go project', body: zh ? '保留已有的 Go 包，在同一个目录写下第一份 XGo 源码。' : 'Keep your Go packages. Add an XGo file when a task calls for it.', href: '/interoperability/go' },
  ];

  return (
    <>
      <nav className="home-index home-inner" aria-label={zh ? '首页目录' : 'On this page'}>
        <span>{zh ? '本页导览' : 'On this page'}</span>
        <a href="#language">{zh ? '语言设计' : 'Language design'}</a>
        <a href="#go">{zh ? 'Go 互操作' : 'Go interoperability'}</a>
        <a href="#ecosystem">{zh ? '生态工具' : 'Ecosystem'}</a>
      </nav>
      <section className="home-band" id="language">
        <div className="home-inner">
          <div className="section-cap"><p>{zh ? '语言设计' : 'Language design'}</p>
            <Link href={docs + '/concepts/why-xgo'}>{zh ? '为什么设计 XGo' : 'Why XGo exists'} <ArrowRight size={15} /></Link>
          </div>
          <h2>{zh ? '代码可以读起来像指令。' : 'Code that reads like instructions.'}</h2>
          <div className="principles">
            {principles.map(({ icon: Icon, title, body, href }) => <Link key={href} href={docs + href}>
              <Icon aria-hidden="true" /><h3>{title}</h3><p>{body}</p>
            </Link>)}
          </div>
        </div>
      </section>
      <section className="home-interop home-inner" id="go">
        <div className="interop-intro">
          <p className="home-kicker">{zh ? 'Go 互操作' : 'Go interoperability'}</p>
          <h2>{zh ? <>两种语言，<br />同一个包。</> : <>Two languages.<br />One package.</>}</h2>
          <p>{zh ? 'XGo 调用 Go 的 p，p 再调回 XGo 的 sayMix。两个文件放在同一目录，用一条命令运行。' : 'XGo calls p in the Go file. That function calls sayMix back in XGo. Put the files in one directory and run them together.'}</p>
          <Link className="home-link" href={docs + '/interoperability/go'}>{zh ? '打开完整项目' : 'Open the mixed project'} <ArrowRight size={16} /></Link>
        </div>
        <figure className="mixed-package">
          <figcaption><Boxes size={17} aria-hidden="true" /> mixgo/</figcaption>
          <div className="mixed-files">
            <div><h3><i />b.xgo</h3><pre tabIndex={0} aria-label="b.xgo"><code>{'func sayMix() {\n    println "Mix Go and XGo"\n}\n\np "world"'}</code></pre></div>
            <div><h3><i />a.go</h3><pre tabIndex={0} aria-label="a.go"><code>{'package main\nimport "fmt"\n\nfunc p(a interface{}) {\n    sayMix()\n    fmt.Println("Hello,", a)\n}'}</code></pre></div>
          </div>
          <div className="mixed-result"><code>$ xgo run .</code><samp>{'Mix Go and XGo\nHello, world'}</samp></div>
        </figure>
      </section>
      <section className="home-ecosystem home-inner" id="ecosystem">
        <div className="section-cap"><p>{zh ? 'XGo 生态' : 'The XGo ecosystem'}</p>
          <Link href={docs + '/ecosystem'}>{zh ? '生态文档' : 'Ecosystem docs'} <ArrowRight size={15} /></Link>
        </div>
        <h2>{zh ? '选择你的工具。' : 'Choose your tools.'}</h2>
        <div className="project-list">{projects.map(({ icon: Icon, name, slug, en, zh: chinese }) => {
          const [kind, description] = zh ? chinese : en;
          return <Link href={docs + '/' + slug} key={slug} data-tool={slug}>
            <div className="project-symbol"><Icon size={25} strokeWidth={1.5} aria-hidden="true" /></div>
            <h3>{name}</h3><span>{kind}</span><p>{description}</p><ArrowUpRight size={18} aria-hidden="true" />
          </Link>;
        })}</div>
      </section>
      <footer className="home-footer">
        <div className="home-inner footer-inner">
          <div><div className="footer-brand"><XGoMark /><span>XGo</span></div><p className="home-kicker">{zh ? '开始使用' : 'Getting started'}</p><h2>{zh ? '写下你的第一个程序。' : 'Write your first program.'}</h2>
            <Link className="home-install" href={docs + '/getting-started/installation'}>{zh ? '安装 XGo' : 'Install XGo'} <ArrowRight size={16} /></Link>
            <p className="footer-note">{zh ? 'XGo 让每个人都能成为世界的创造者。' : 'XGo is designed for engineering, STEM education, and data science.'}</p>
          </div>
          <nav aria-label={zh ? '更多资源' : 'More resources'}>
            {[
              [zh ? '语言教程' : 'Language tour', docs + '/tutorials/language-tour'],
              [zh ? '语言参考' : 'Language reference', docs + '/reference/language'],
              [zh ? '发版日志' : 'Release notes', docs + '/versions/changelog'],
              ['GitHub', 'https://github.com/goplus/xgo'],
              ['Discord', 'https://discord.gg/mYjWCJDcAr'],
            ].map(([title, href]) => <Link key={href} href={href}>{title}<ChevronRight size={14} aria-hidden="true" /></Link>)}
          </nav>
        </div>
      </footer>
    </>
  );
}
