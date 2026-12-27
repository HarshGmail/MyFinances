import type { ReactNode } from 'react';

interface IdeaStatBlockProps {
  label: string;
  value: ReactNode;
  valueClassName?: string;
}

export function IdeaStatBlock({ label, value, valueClassName = '' }: IdeaStatBlockProps) {
  return (
    <div className="min-w-0">
      <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className={`text-lg font-semibold break-words ${valueClassName}`}>{value}</div>
    </div>
  );
}
