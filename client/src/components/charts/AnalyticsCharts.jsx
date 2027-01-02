import { memo } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/index.js';

const PALETTE = ['#2563EB', '#059669', '#D97706', '#DC2626', '#475569', '#7C3AED', '#0891B2'];

export const BarChartCard = memo(function BarChartCard({ title, description, data = [], valueSuffix = '' }) {
  const maxVal = Math.max(1, ...data.map((d) => Number(d.value || 0)));
  const isEmpty = data.length === 0 || data.every((d) => !d.value);

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>{title}</CardTitle>
          {description && <CardDescription>{description}</CardDescription>}
        </div>
      </CardHeader>
      <CardContent>
        {isEmpty ? (
          <p className="py-8 text-center text-xs text-ink-muted">No data for the selected date range.</p>
        ) : (
          <div className="space-y-3" role="img" aria-label={title}>
            {data.map((item, idx) => {
              const pct = Math.max(0, Math.min(100, ((item.value || 0) / maxVal) * 100));
              return (
                <div key={`${item.label}-${idx}`} className="space-y-1">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="truncate capitalize text-ink-secondary">{item.label}</span>
                    <span className="shrink-0 font-semibold tabular-nums text-ink-primary">
                      {item.value}{valueSuffix}
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full transition-all"
                      title={`${item.label}: ${item.value}${valueSuffix}`}
                      style={{ width: `${pct}%`, backgroundColor: PALETTE[idx % PALETTE.length] }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
});

export const DonutChartCard = memo(function DonutChartCard({ title, description, data = [] }) {
  const total = data.reduce((s, d) => s + Number(d.value || 0), 0);
  const radius = 38;
  const circumference = 2 * Math.PI * radius;

  let offset = 0;
  const segments = data
    .filter((d) => Number(d.value || 0) > 0)
    .map((d, idx) => {
      const val = Number(d.value || 0);
      const frac = total > 0 ? val / total : 0;
      const dash = frac * circumference;
      const seg = { ...d, dash, offset, color: PALETTE[idx % PALETTE.length], pct: Math.round(frac * 100) };
      offset += dash;
      return seg;
    });

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>{title}</CardTitle>
          {description && <CardDescription>{description}</CardDescription>}
        </div>
      </CardHeader>
      <CardContent>
        {total <= 0 ? (
          <p className="py-8 text-center text-xs text-ink-muted">No data for the selected date range.</p>
        ) : (
          <div className="flex flex-col items-center gap-4 sm:flex-row sm:justify-around">
            <svg viewBox="0 0 100 100" className="h-32 w-32 shrink-0" role="img" aria-label={title}>
              <circle cx="50" cy="50" r={radius} fill="none" stroke="#F1F5F9" strokeWidth="14" />
              {segments.map((seg, idx) => (
                <circle
                  key={`${seg.label}-${idx}`}
                  cx="50"
                  cy="50"
                  r={radius}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth="14"
                  strokeDasharray={`${seg.dash} ${circumference - seg.dash}`}
                  strokeDashoffset={-seg.offset}
                  transform="rotate(-90 50 50)"
                >
                  <title>{`${seg.label}: ${seg.value} (${seg.pct}%)`}</title>
                </circle>
              ))}
              <text x="50" y="54" textAnchor="middle" className="fill-slate-900 text-xs font-semibold">
                {total}
              </text>
            </svg>
            <ul className="space-y-1.5 text-xs">
              {segments.map((seg, idx) => (
                <li key={`${seg.label}-${idx}`} className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: seg.color }} />
                  <span className="capitalize text-ink-secondary">{seg.label}</span>
                  <span className="font-semibold tabular-nums text-ink-primary">{seg.value} ({seg.pct}%)</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
});

export const LineChartCard = memo(function LineChartCard({ title, description, data = [] }) {
  const isEmpty = data.length === 0 || data.every((d) => !d.value);
  const w = 320;
  const h = 110;
  const pad = 16;
  const maxVal = Math.max(1, ...data.map((d) => Number(d.value || 0)));

  const points = data.map((d, i) => {
    const x = data.length === 1 ? w / 2 : pad + (i / (data.length - 1)) * (w - pad * 2);
    const y = h - pad - ((Number(d.value || 0) / maxVal) * (h - pad * 2));
    return { x, y, ...d };
  });
  const polyline = points.map((p) => `${p.x},${p.y}`).join(' ');

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>{title}</CardTitle>
          {description && <CardDescription>{description}</CardDescription>}
        </div>
      </CardHeader>
      <CardContent>
        {isEmpty ? (
          <p className="py-8 text-center text-xs text-ink-muted">No trend data for the selected date range.</p>
        ) : (
          <div className="space-y-2">
            <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-36" role="img" aria-label={title}>
              <line x1={pad} y1={h - pad} x2={w - pad} y2={h - pad} stroke="#CBD5E1" strokeWidth="1" />
              <polyline fill="none" stroke="#2563EB" strokeWidth="2.5" points={polyline} />
              {points.map((p, idx) => (
                <circle key={`${p.label}-${idx}`} cx={p.x} cy={p.y} r="3.5" fill="#2563EB">
                  <title>{`${p.label}: ${p.value}`}</title>
                </circle>
              ))}
            </svg>
            <div className="flex justify-between text-[11px] text-ink-muted">
              <span>{data[0]?.label}</span>
              {data.length > 1 && <span>{data[data.length - 1]?.label}</span>}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
});
