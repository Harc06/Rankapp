import { useLiveQuery } from 'dexie-react-hooks';
import { Star } from 'lucide-react';
import { db } from '@/storage/db';
import type { Template } from '@/types/project';
import { cn } from '@/components/ui';
import { fontStack } from '@/core/fonts';

export function TemplateSwatch({ t, className }: { t: Template; className?: string }) {
  const s = t.style;
  return (
    <div className={cn('overflow-hidden rounded-lg border border-line', className)} style={{ background: s.canvasBg }}>
      <div className="flex h-7 items-center justify-center gap-1 px-1 text-[11px] leading-none" style={{ background: s.title.headerBg, fontFamily: fontStack(s.title.fontFamily) }}>
        <span style={{ color: s.title.topColor }}>TOP 5</span>
        <span style={{ color: s.title.keywordColor }}>CATS</span>
      </div>
      <div className="space-y-0.5 px-1.5 py-1.5" style={{ background: s.videoArea.background === '#000000' ? '#1d2330' : s.videoArea.background }}>
        {[1, 2, 3].map((p) => (
          <div key={p} className="flex items-center gap-1 text-[11px] leading-none" style={{ fontFamily: fontStack(s.numbers.fontFamily) }}>
            <span style={{ color: s.numbers.colors[p - 1] ?? s.numbers.defaultColor, WebkitTextStroke: '0.5px #000' }}>{p}.</span>
            <span className="h-1.5 flex-1 rounded-full" style={{ background: s.names.color, opacity: 0.8 }} />
          </div>
        ))}
      </div>
    </div>
  );
}

export function TemplatePicker({ value, onChange, layout = 'scroll' }: { value: string; onChange: (t: Template) => void; layout?: 'scroll' | 'grid' }) {
  const templates = useLiveQuery(() => db.templates.toArray(), []) ?? [];
  const sorted = [...templates].sort((a, b) => Number(b.favorite) - Number(a.favorite) || Number(b.builtin) - Number(a.builtin) || a.name.localeCompare(b.name));
  return (
    <div className={cn(layout === 'scroll' ? '-mx-1 flex gap-2 overflow-x-auto px-1 pb-2' : 'grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4')}>
      {sorted.map((t) => (
        <button
          key={t.id}
          onClick={() => onChange(t)}
          className={cn('w-32 shrink-0 rounded-xl border p-1.5 text-left transition-colors', layout === 'grid' && 'w-auto', value === t.id ? 'border-accent bg-accent/5' : 'border-line hover:border-line-2')}
          data-testid={`template-${t.id}`}
        >
          <TemplateSwatch t={t} />
          <div className="mt-1.5 flex items-center gap-1 truncate px-0.5 text-[11px] font-semibold">
            {t.favorite && <Star size={10} className="shrink-0 fill-warn text-warn" />}
            <span className="truncate">{t.name}</span>
          </div>
        </button>
      ))}
    </div>
  );
}
