import React, { useEffect, useState } from 'react';
import { getGameActivity } from '../services/familyApi';

const DAY = 86_400_000;
const dayKey = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const firstTryPct = (rows) => (rows.length ? Math.round((100 * rows.filter(r => r.first_try).length) / rows.length) : null);
const count = (n, one) => `${n} ${n === 1 ? one : `${one}s`}`;

/** This week (today and the six days before, by this device's clock) and the week before it. */
export function practiceSummary(practice, now = new Date()) {
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (6 - i));
    return { key: dayKey(date), label: date.toLocaleDateString('en-US', { weekday: 'short' }), times: 0 };
  });
  const before = new Set(Array.from({ length: 7 }, (_, i) => dayKey(new Date(now.getTime() - (7 + i) * DAY))));
  const week = [];
  const lastWeek = [];
  for (const row of practice) {
    const key = dayKey(new Date(row.at));
    const day = days.find(d => d.key === key);
    if (day) { day.times += 1; week.push(row); } else if (before.has(key)) lastWeek.push(row);
  }
  return {
    words: new Set(week.map(r => r.word)).size,
    times: week.length,
    days,
    firstTry: firstTryPct(week),
    firstTryBefore: firstTryPct(lastWeek)
  };
}

/** On a child's card: the game is connected, and how much he practiced in it this week. Nothing shows until it is. */
export default function GameActivityCard({ learnerId, refresh }) {
  const [data, setData] = useState(null);

  useEffect(() => {
    let cancelled = false;
    getGameActivity(learnerId)
      .then(r => { if (!cancelled) setData(r); })
      .catch(() => { /* the card is extra: without it the child's card still works */ });
    return () => { cancelled = true; };
  }, [learnerId, refresh]);

  if (!data?.linked) return null;
  const s = practiceSummary(data.practice || []);
  const most = Math.max(1, ...s.days.map(d => d.times));
  const change = s.firstTry !== null && s.firstTryBefore !== null ? s.firstTry - s.firstTryBefore : 0;

  return (
    <section aria-label="Practice in the game" style={{ border: '1px solid var(--card-border)', borderRadius: 'var(--radius-lg)', padding: '0.75rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
        <strong>Vocab&apos;s Construction</strong>
        <span style={{ color: '#16a34a', fontWeight: 700 }}><span aria-hidden="true">✓ </span>Connected</span>
      </div>
      {s.times === 0 ? (
        <p style={{ margin: '0.5rem 0 0', color: 'var(--muted-foreground)' }}>No words practiced in the game this week.</p>
      ) : (
        <>
          <p style={{ margin: '0.5rem 0', fontSize: '1.05rem' }}>This week: {count(s.words, 'word')}, practiced {count(s.times, 'time')}</p>
          <ul aria-label="Times practiced each day" style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '0.4rem', alignItems: 'end', margin: 0, padding: 0, listStyle: 'none', textAlign: 'center', fontSize: '0.75rem', color: 'var(--muted-foreground)' }}>
            {s.days.map(d => (
              <li key={d.key} aria-label={`${d.label}: ${count(d.times, 'time')}`}>
                <span aria-hidden="true">
                  {d.times}
                  <span style={{ display: 'block', height: d.times ? `${Math.round((48 * d.times) / most)}px` : '2px', borderRadius: '4px', background: d.times ? 'var(--primary, #534AB7)' : 'var(--card-border)' }} />
                  {d.label}
                </span>
              </li>
            ))}
          </ul>
          <p style={{ margin: '0.6rem 0 0', fontSize: '0.9rem' }}>
            Right on the first try: {s.firstTry}%
            {change !== 0 && ` (${change > 0 ? 'up' : 'down'} from ${s.firstTryBefore}% last week)`}
          </p>
        </>
      )}
    </section>
  );
}
