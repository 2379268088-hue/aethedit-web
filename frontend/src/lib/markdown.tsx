import { useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';

const styles: Record<string, CSSProperties> = {
  code: {
    background: '#132835',
    border: '1px solid #29414d',
    borderRadius: 2,
    color: '#f6f8fa',
    overflow: 'auto',
    padding: '1rem 1.15rem',
  },
  pre: { margin: 0, whiteSpace: 'pre' },
  inlineCode: {
    background: '#e8edf0',
    color: '#132835',
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
    padding: '0.08em 0.3em',
  },
};

interface HighlightToken {
  text: string;
  kind: 'plain' | 'keyword' | 'string' | 'comment' | 'number';
}

function tokenize(source: string): HighlightToken[] {
  const pattern = /(\/\/[^\n]*|#[^\n]*|\/\*[\s\S]*?\*\/|'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|\b(?:const|let|var|function|return|if|else|for|while|class|interface|type|import|export|from|async|await|new|true|false|null|undefined|def|print|public|private|static)\b|\b\d+(?:\.\d+)?\b)/g;
  const result: HighlightToken[] = [];
  let cursor = 0;
  for (const match of source.matchAll(pattern)) {
    const index = match.index ?? cursor;
    if (index > cursor) result.push({ text: source.slice(cursor, index), kind: 'plain' });
    const text = match[0];
    let kind: HighlightToken['kind'] = 'plain';
    if (/^(\/\/|#|\/\*)/.test(text)) kind = 'comment';
    else if (/^['"]/.test(text)) kind = 'string';
    else if (/^\d/.test(text)) kind = 'number';
    else kind = 'keyword';
    result.push({ text, kind });
    cursor = index + text.length;
  }
  if (cursor < source.length) result.push({ text: source.slice(cursor), kind: 'plain' });
  return result;
}

const tokenColors: Record<HighlightToken['kind'], string> = {
  plain: '#e8edf0',
  keyword: '#d9ad86',
  string: '#b8c9b7',
  comment: '#8fa1a8',
  number: '#d7c49b',
};

export function CodeBlock({ code, language = '' }: { code: string; language?: string }) {
  const [copied, setCopied] = useState(false);
  const label = language.trim() || 'code';

  async function copyCode(): Promise<void> {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section style={{ margin: '1.4rem 0', background: '#132835', color: '#f6f8fa' }}>
      <header style={{
        alignItems: 'center',
        borderBottom: '1px solid #29414d',
        color: '#b8c5ca',
        display: 'flex',
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        fontSize: '0.72rem',
        justifyContent: 'space-between',
        letterSpacing: '0.08em',
        padding: '0.55rem 0.85rem',
        textTransform: 'uppercase',
      }}>
        <span>{label}</span>
        <button
          type="button"
          onClick={copyCode}
          aria-label={copied ? 'Code copied' : 'Copy code'}
          style={{ background: 'transparent', border: 0, color: '#dce5e8', cursor: 'pointer', font: 'inherit' }}
        >
          {copied ? 'Copied' : 'Copy'}
        </button>
      </header>
      <pre style={styles.code}><code style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', fontSize: '0.88rem', lineHeight: 1.65 }}>
        {tokenize(code).map((token, index) => (
          <span key={`${index}-${token.kind}`} style={{ color: tokenColors[token.kind] }}>{token.text}</span>
        ))}
      </code></pre>
    </section>
  );
}

function inlineNodes(source: string, keyPrefix: string): ReactNode[] {
  const pattern = /(`[^`\n]+`|\*\*[^*]+\*\*|__[^_]+__|\*[^*\n]+\*|_[^_\n]+_|https?:\/\/[^\s<]+)/g;
  const nodes: ReactNode[] = [];
  let cursor = 0;
  let index = 0;

  for (const match of source.matchAll(pattern)) {
    const start = match.index ?? cursor;
    if (start > cursor) nodes.push(source.slice(cursor, start));
    const token = match[0];
    if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(<code key={`${keyPrefix}-${index++}`} style={styles.inlineCode}>{token.slice(1, -1)}</code>);
    } else if ((token.startsWith('**') && token.endsWith('**')) || (token.startsWith('__') && token.endsWith('__'))) {
      nodes.push(<strong key={`${keyPrefix}-${index++}`}>{token.slice(2, -2)}</strong>);
    } else if ((token.startsWith('*') && token.endsWith('*')) || (token.startsWith('_') && token.endsWith('_'))) {
      nodes.push(<em key={`${keyPrefix}-${index++}`}>{token.slice(1, -1)}</em>);
    } else {
      const href = token.replace(/[),.!?;:]+$/, '');
      const trailing = token.slice(href.length);
      nodes.push(
        <a key={`${keyPrefix}-${index++}`} href={href} target="_blank" rel="noopener noreferrer">
          {href}
        </a>,
      );
      if (trailing) nodes.push(trailing);
    }
    cursor = start + token.length;
  }
  if (cursor < source.length) nodes.push(source.slice(cursor));
  return nodes;
}

function isRule(line: string): boolean {
  return /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line);
}

function isUnordered(line: string): boolean {
  return /^\s*[-*+]\s+/.test(line);
}

function isOrdered(line: string): boolean {
  return /^\s*\d+[.)]\s+/.test(line);
}

export function MarkdownView({ content, className }: { content: string; className?: string }) {
  const lines = content.replace(/\r\n?/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];

    if (!line.trim()) {
      index += 1;
      continue;
    }

    const fence = line.match(/^\s*```([\w.+-]*)\s*$/);
    if (fence) {
      const codeLines: string[] = [];
      index += 1;
      while (index < lines.length && !/^\s*```\s*$/.test(lines[index])) {
        codeLines.push(lines[index]);
        index += 1;
      }
      if (index < lines.length) index += 1;
      blocks.push(<CodeBlock key={`block-${blocks.length}`} code={codeLines.join('\n')} language={fence[1]} />);
      continue;
    }

    if (isRule(line)) {
      blocks.push(<hr key={`block-${blocks.length}`} style={{ border: 0, borderTop: '1px solid #cbd4d9', margin: '1.8rem 0' }} />);
      index += 1;
      continue;
    }

    const heading = line.match(/^\s{0,3}(#{1,3})\s+(.+?)\s*#*\s*$/);
    if (heading) {
      const level = heading[1].length;
      const text = inlineNodes(heading[2], `h-${blocks.length}`);
      const style: CSSProperties = { color: '#182e3b', fontWeight: 500, lineHeight: 1.25, margin: '1.5em 0 0.55em' };
      blocks.push(level === 1
        ? <h1 key={`block-${blocks.length}`} style={{ ...style, fontSize: '2rem' }}>{text}</h1>
        : level === 2
          ? <h2 key={`block-${blocks.length}`} style={{ ...style, fontSize: '1.55rem' }}>{text}</h2>
          : <h3 key={`block-${blocks.length}`} style={{ ...style, fontSize: '1.2rem' }}>{text}</h3>);
      index += 1;
      continue;
    }

    if (/^\s*&gt;/.test(line) || /^\s*>/.test(line)) {
      const quote: string[] = [];
      while (index < lines.length && /^\s*>/.test(lines[index])) {
        quote.push(lines[index].replace(/^\s*>\s?/, ''));
        index += 1;
      }
      blocks.push(
        <blockquote key={`block-${blocks.length}`} style={{ borderLeft: '2px solid #994c25', color: '#354f5d', margin: '1.3rem 0', padding: '0.15rem 1rem' }}>
          {quote.map((text, quoteIndex) => <p key={quoteIndex}>{inlineNodes(text, `q-${blocks.length}-${quoteIndex}`)}</p>)}
        </blockquote>,
      );
      continue;
    }

    if (isUnordered(line) || isOrdered(line)) {
      const ordered = isOrdered(line);
      const items: ReactNode[] = [];
      while (index < lines.length && (ordered ? isOrdered(lines[index]) : isUnordered(lines[index]))) {
        const text = lines[index].replace(ordered ? /^\s*\d+[.)]\s+/ : /^\s*[-*+]\s+/, '');
        items.push(<li key={`item-${items.length}`}>{inlineNodes(text, `li-${blocks.length}-${items.length}`)}</li>);
        index += 1;
      }
      blocks.push(ordered
        ? <ol key={`block-${blocks.length}`} style={{ lineHeight: 1.75, paddingLeft: '1.5rem' }}>{items}</ol>
        : <ul key={`block-${blocks.length}`} style={{ lineHeight: 1.75, paddingLeft: '1.5rem' }}>{items}</ul>);
      continue;
    }

    const paragraph: string[] = [line];
    index += 1;
    while (
      index < lines.length &&
      lines[index].trim() &&
      !/^\s*```/.test(lines[index]) &&
      !/^\s{0,3}#{1,3}\s+/.test(lines[index]) &&
      !/^\s*>/.test(lines[index]) &&
      !isRule(lines[index]) &&
      !isUnordered(lines[index]) &&
      !isOrdered(lines[index])
    ) {
      paragraph.push(lines[index]);
      index += 1;
    }
    blocks.push(
      <p key={`block-${blocks.length}`} style={{ lineHeight: 1.8, margin: '0.8rem 0' }}>
        {inlineNodes(paragraph.join('\n'), `p-${blocks.length}`)}
      </p>,
    );
  }

  return <div className={className} style={{ color: '#354f5d' }}>{blocks}</div>;
}
