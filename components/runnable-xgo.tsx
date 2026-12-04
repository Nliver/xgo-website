'use client';

import { Code2, FileCode2, Play, RotateCcw } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

const messages = {
  en: {
    summary: 'Try this example', editor: 'XGo source', run: 'Run', running: 'Running…',
    output: 'Program output', expected: 'Expected output', changed: 'Run to see your output.',
    noOutput: 'Program finished without output.', exitCode: 'Program exited with status',
    failed: 'Could not reach the XGo Playground. Try again or run the example locally.',
    service: 'Run sends the editor contents to the official XGo Playground.',
    reset: 'Reset example', compare: 'Compare with Go', original: 'Go equivalent of the original example',
  },
  'zh-CN': {
    summary: '在线运行示例', editor: 'XGo 源代码', run: '运行', running: '正在运行…',
    output: '程序输出', expected: '预期输出', changed: '运行以查看你的输出。',
    noOutput: '程序已结束，未产生输出。', exitCode: '程序退出状态',
    failed: '无法连接 XGo Playground。请重试，或在本地运行此示例。',
    service: '点击运行后，编辑器中的代码会发送到官方 XGo Playground。',
    reset: '重置示例', compare: '对照 Go 写法', original: '原始示例的等价 Go 源码',
  },
};

type RunResponse = { Events?: { Message: string }[]; Errors?: string; Status?: number };
type Highlight = Awaited<ReturnType<typeof import('../lib/runnable-xgo-highlight').highlightRunnableXGo>>;
type Workbench = { filename: string; expected: string; go: string; active: boolean };

export function RunnableXGo({ initialSource, locale, workbench }: {
  initialSource: string;
  locale: keyof typeof messages;
  workbench?: Workbench;
}) {
  const sourceId = useId();
  const message = messages[locale];
  const [source, setSource] = useState(initialSource);
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState<{ source: string; tokens: Highlight }>();
  const [result, setResult] = useState<{ source: string; text: string; failed: boolean }>();
  const [running, setRunning] = useState(false);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const mirror = useRef<HTMLPreElement>(null);
  const tokens = highlight?.source === source ? highlight.tokens : undefined;
  const visible = workbench?.active ?? open;
  const currentResult = result?.source === source ? result : undefined;
  const canRun = !running && source.trim().length > 0;

  function syncScroll() {
    if (mirror.current && textarea.current) {
      mirror.current.scrollTop = textarea.current.scrollTop;
      mirror.current.scrollLeft = textarea.current.scrollLeft;
    }
  }

  useEffect(() => {
    if (!visible) return;
    let current = true;
    void import('../lib/runnable-xgo-highlight')
      .then(({ highlightRunnableXGo }) => current ? highlightRunnableXGo(source) : undefined)
      .then(tokens => { if (current && tokens) setHighlight({ source, tokens }); })
      .catch(() => { /* Plain source is visible while highlighting is unavailable. */ });
    return () => { current = false; };
  }, [visible, source]);

  useLayoutEffect(syncScroll, [tokens]);

  async function run() {
    if (!canRun) return;
    setRunning(true);
    try {
      const response = await fetch('https://seplay.xgo.dev/compile', {
        method: 'POST',
        body: new URLSearchParams({ version: '2', body: source, withVet: 'false', goplus: 'true' }),
        signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) throw new Error('Playground request failed');
      const payload: RunResponse = await response.json();
      const events = payload.Events?.map(event => event.Message).join('') ?? '';
      const error = payload.Errors || (payload.Status ? message.exitCode + ' ' + payload.Status : '');
      setResult({ source, failed: Boolean(error), text: [events.trimEnd(), error].filter(Boolean).join('\n') || message.noOutput });
    } catch {
      setResult({ source, failed: true, text: message.failed });
    } finally {
      setRunning(false);
    }
  }

  const editor = (
    <div className="runnable-xgo__editor" data-highlighted={tokens ? true : undefined}>
      {tokens && <pre className="runnable-xgo__highlight" ref={mirror} aria-hidden="true" tabIndex={-1}>
        {tokens.map(({ content, color }, index) => <span key={index} data-syntax={color}>{content}</span>)}{'\n'}
      </pre>}
      <textarea id={sourceId} ref={textarea} aria-label={message.editor} value={source}
        onChange={event => setSource(event.target.value)} onScroll={syncScroll}
        rows={workbench ? 4 : Math.min(Math.max(initialSource.split('\n').length + 1, 4), 15)}
        spellCheck={false} autoCapitalize="off" autoComplete="off" wrap="off" dir="ltr" />
    </div>
  );
  const runButton = (
    <button type="button" className="xgo-run" onClick={run} aria-disabled={!canRun} title={message.service}>
      <Play aria-hidden="true" size={14} /> {running ? message.running : message.run}
    </button>
  );
  const output = running ? message.running : currentResult?.text;

  if (workbench) {
    const preview = !running && !currentResult && source === initialSource;
    return (
      <div className="runnable-xgo workbench">
        <div className="workbench__bar">
          <label htmlFor={sourceId}><FileCode2 size={16} aria-hidden="true" />{workbench.filename}</label>
          <span className="workbench__tools">
            <button type="button" title={message.reset} aria-label={message.reset} disabled={running || (source === initialSource && !result)}
              onClick={() => { setSource(initialSource); setResult(undefined); textarea.current?.focus(); }}>
              <RotateCcw size={14} aria-hidden="true" />
            </button>
            {runButton}
          </span>
        </div>
        {editor}
        <div className="workbench__output" role="status" aria-live="polite">
          <span>{preview ? message.expected : message.output}</span>
          <samp data-failed={currentResult?.failed || undefined}>{output ?? (preview ? workbench.expected : message.changed)}</samp>
        </div>
        <details className="workbench__compare">
          <summary><Code2 size={15} aria-hidden="true" /> {message.compare}</summary>
          <p>{message.original}</p>
          <pre tabIndex={0} dir="ltr"><code>{workbench.go}</code></pre>
        </details>
      </div>
    );
  }

  return (
    <details className="runnable-xgo not-prose" onToggle={event => setOpen(event.currentTarget.open)}>
      <summary>{message.summary}</summary>
      <div className="runnable-xgo__panel">
        <label htmlFor={sourceId}>{message.editor}</label>
        {editor}
        <div className="runnable-xgo__actions">{runButton}<p>{message.service}</p></div>
        <div aria-label={message.output} role="status">
          {output && <pre data-failed={currentResult?.failed || undefined}>{output}</pre>}
        </div>
      </div>
    </details>
  );
}
