import type { StockIdeaNews } from '@myfinances/core/types';
import { formatDayLabel } from './ideaFormat';

interface BulletListProps {
  title: string;
  items: string[];
}

export function BulletList({ title, items }: BulletListProps) {
  if (items.length === 0) return null;
  return (
    <div className="space-y-1">
      <h4 className="text-sm font-semibold">{title}</h4>
      <ul className="list-disc space-y-1 pl-5 text-sm break-words">
        {items.map((item, index) => (
          <li key={index}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

interface NewsLinksProps {
  news: StockIdeaNews[];
}

export function NewsLinks({ news }: NewsLinksProps) {
  if (news.length === 0) return null;
  return (
    <div className="space-y-1">
      <h4 className="text-sm font-semibold">News</h4>
      <ul className="space-y-2 text-sm">
        {news.map((item) => (
          <li key={item.link} className="min-w-0">
            <a
              href={item.link}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-primary underline-offset-4 hover:underline break-words"
            >
              {item.title}
            </a>
            <div className="text-xs text-muted-foreground">
              {item.source} · {formatDayLabel(item.publishedAt)}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
