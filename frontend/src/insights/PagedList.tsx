import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { IconButton } from '../app/IconButton';
import { t } from '../i18n';

export function PagedList<T>({
  title,
  action,
  items,
  rowHeight,
  resetOn,
  selectedIndex = 0,
  empty,
  children,
}: {
  title: string;
  action?: ReactNode;
  items: T[];
  rowHeight: number;
  resetOn: unknown;
  selectedIndex?: number;
  empty: string;
  children: (item: T, index: number) => ReactNode;
}) {
  const list = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(5);
  const [position, setPosition] = useState({ source: resetOn, index: Math.max(0, selectedIndex) });
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const height = entry.contentRect.height;
      if (height > 0) setSize(Math.max(1, Math.floor(height / rowHeight)));
    });
    observer.observe(list.current!);
    return () => observer.disconnect();
  }, [rowHeight]);

  // 窗口缩放后仍显示原页首项，筛选变化后定位到选中项。
  const index = position.source === resetOn ? position.index : Math.max(0, selectedIndex);
  const pages = Math.ceil(items.length / size);
  const page = Math.max(0, Math.min(Math.floor(index / size), pages - 1));
  const move = (next: number) => setPosition({ source: resetOn, index: next * size });
  return (
    <div className="insight-list">
      <div className="insight-list-header">
        <h3 className="truncate" title={title}>
          {title}
        </h3>
        {action}
        {pages > 1 && (
          <div className="flex items-center text-xs text-muted-foreground">
            <IconButton
              size="icon-xs"
              label={t('insights:previousPage', { title })}
              disabled={!page}
              onClick={() => move(page - 1)}
            >
              <ChevronLeft />
            </IconButton>
            <span aria-live="polite">
              {page + 1}/{pages}
            </span>
            <IconButton
              size="icon-xs"
              label={t('insights:nextPage', { title })}
              disabled={page + 1 === pages}
              onClick={() => move(page + 1)}
            >
              <ChevronRight />
            </IconButton>
          </div>
        )}
      </div>
      <div
        ref={list}
        className="insight-page"
        style={{ gridAutoRows: `min(${100 / size}%, ${rowHeight * 1.25}px)` }}
      >
        {items.slice(page * size, (page + 1) * size).map(children)}
        {!items.length && <p>{empty}</p>}
      </div>
    </div>
  );
}
