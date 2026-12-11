import { useEffect, useMemo, useState } from 'react';
import { money, plainPct, sizeLabel } from '../lib/format.js';

export function rulesColumns(program) {
  const r = program.rules || {};
  const cols = (r.phases || []).map((p) => ({ name: (r.phases.length > 1 ? p.name : 'Evaluation'), ...p }));
  cols.push({ name: 'Funded', ...r.funded, funded: true });
  return cols;
}

export function RulesTable({ program }) {
  const r = program.rules || {};
  const cols = rulesColumns(program);
  const trailing = r.drawdown === 'trailing';
  const rows = [
    ['Profit target', (c) => (c.funded ? 'None' : `${plainPct(c.profit_target)}`)],
    ['Daily loss limit', (c) => (c.daily_loss ? plainPct(c.daily_loss) : 'None')],
    [trailing ? 'Max loss (trailing)' : 'Max loss', (c) => plainPct(c.max_loss)],
    ['Minimum trading days', (c) => (c.funded ? '—' : c.min_days || 'None')],
  ];
  return (
    <table className="rules">
      {cols.length > 1 && (
        <thead>
          <tr>
            <th scope="col"><span className="sr-only">Rule</span></th>
            {cols.map((c) => <th key={c.name} scope="col">{c.name}</th>)}
          </tr>
        </thead>
      )}
      <tbody>
        {rows.map(([label, fn]) => (
          <tr key={label}>
            <th scope="row">{label}</th>
            {cols.map((c) => <td key={c.name}>{fn(c)}</td>)}
          </tr>
        ))}
        <tr>
          <th scope="row">Leverage</th>
          <td colSpan={cols.length}>Up to 1:{r.max_leverage}</td>
        </tr>
        <tr>
          <th scope="row">Profit split</th>
          <td colSpan={cols.length}>{r.profit_split}% to you</td>
        </tr>
        <tr>
          <th scope="row">Time limit</th>
          <td colSpan={cols.length}>None</td>
        </tr>
      </tbody>
    </table>
  );
}

function MoneyRules({ program, size }) {
  const r = program.rules || {};
  const first = r.phases?.[0];
  const lim = first || r.funded || {};
  const items = [];
  if (first) items.push([money(size * first.profit_target / 100, 0), r.phases.length > 1 ? `to pass ${first.name}` : 'profit to pass']);
  items.push([money(size * (lim.daily_loss || 0) / 100, 0), 'you can lose in a day']);
  items.push([money(size * (lim.max_loss || 0) / 100, 0), r.drawdown === 'trailing' ? 'max loss, trailing' : 'max loss overall']);
  if (!first) items.unshift([`${r.profit_split}%`, 'of profit from the first trade']);
  items.push([money(size * 0.1 * (r.profit_split || 0) / 100, 0), 'your share of a 10% gain once funded']);
  return (
    <div className="money-rules" aria-label={`In dollars on a ${money(size, 0)} account`}>
      {items.map(([v, l]) => <div key={l}><b>{v}</b><span>{l}</span></div>)}
    </div>
  );
}

export default function ProgramPicker({ programs, initialProgram, initialSize, onChoose, ctaLabel = 'Start this challenge', busy }) {
  const list = useMemo(() => programs || [], [programs]);
  const [pid, setPid] = useState(initialProgram || null);
  const program = list.find((p) => p.id === Number(pid)) || list[0];
  const [size, setSize] = useState(initialSize || null);

  useEffect(() => {
    if (!program) return;
    if (!program.sizes.some((s) => Number(s.size) === Number(size))) {
      const mid = program.sizes[Math.min(1, program.sizes.length - 1)];
      setSize(mid?.size);
    }
  }, [program, size]);

  if (!program) return null;
  const row = program.sizes.find((s) => Number(s.size) === Number(size)) || program.sizes[0];
  const maxSize = Math.max(...program.sizes.map((s) => s.size));

  return (
    <div className="picker">
      <div className="picker-tabs" role="tablist" aria-label="Challenge programs">
        {list.map((p) => (
          <button key={p.id} role="tab" className="picker-tab" aria-selected={p.id === program.id} onClick={() => setPid(p.id)}>
            <b>{p.name}</b>
            {p.tagline}
          </button>
        ))}
      </div>
      <div className="picker-body">
        <div className="picker-left">
          <div className="spread">
            <h3 className="h3">Account size</h3>
            <span className="muted" style={{ fontSize: '.9rem' }}>{program.sizes.length} sizes</span>
          </div>
          <div className="sizes" role="group" aria-label="Account size">
            {program.sizes.map((s) => (
              <button key={s.size} className="size-block" aria-pressed={Number(s.size) === Number(row.size)} onClick={() => setSize(s.size)}>
                <i style={{ height: `${18 + 82 * Math.sqrt(s.size / maxSize)}%` }} />
                <span>{sizeLabel(s.size)}</span>
              </button>
            ))}
          </div>
          <p className="muted" style={{ marginTop: 18, marginBottom: 0 }}>{program.description}</p>
          <MoneyRules program={program} size={Number(row.size)} />
        </div>
        <div className="picker-right">
          <div>
            <div className="price-big">{money(row.price, 0)}</div>
            <div className="price-note">
              {program.type === 'pay_after_pass'
                ? <>entry fee, then {money(row.pass_fee, 0)} activation fee only if you pass</>
                : <>one-time fee for a {money(row.size, 0)} account</>}
            </div>
          </div>
          <RulesTable program={program} />
          <button className="btn btn-primary btn-lg btn-block" disabled={busy} onClick={() => onChoose(program, row.size)}>
            {ctaLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
