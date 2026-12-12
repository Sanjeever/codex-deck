import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useRef, type ReactNode } from 'react';
import { Copy } from 'lucide-react';
import { IconButton } from '../app/IconButton';
import { copyToClipboard } from '../bridge/clipboard';
import { t } from '../i18n';

function CodeBlock({ children }: { children?: ReactNode }) {
  const ref = useRef<HTMLPreElement>(null);
  return (
    <div className="session-code">
      <IconButton
        label={t('sessions:copyCode')}
        onClick={() => void copyToClipboard(ref.current?.textContent ?? '', t('sessions:code'))}
      >
        <Copy />
      </IconButton>
      <pre ref={ref}>{children}</pre>
    </div>
  );
}

// 历史正文不创建导航、外部资源或可交互表单。
export default function MarkdownMessage({ text }: { text: string }) {
  return (
    <div className="session-markdown">
      <Markdown
        remarkPlugins={[remarkGfm]}
        skipHtml
        allowedElements={[
          'p',
          'strong',
          'em',
          'del',
          'pre',
          'code',
          'blockquote',
          'ol',
          'ul',
          'li',
          'br',
          'hr',
          'h1',
          'h2',
          'h3',
          'h4',
          'h5',
          'h6',
          'table',
          'thead',
          'tbody',
          'tr',
          'td',
          'th',
          'a',
          'img',
        ]}
        components={{
          pre: CodeBlock,
          img: ({ alt }) => <span>{alt}</span>,
          a: ({ children, href }) => (
            <span>
              {children}
              {href && href !== children ? ' (' + href + ')' : ''}
            </span>
          ),
        }}
      >
        {text}
      </Markdown>
    </div>
  );
}
