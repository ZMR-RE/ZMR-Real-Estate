import { DOT_SYMBOL } from './rentLogLogic'
import { MONTH_NAMES } from './rentYearLogic'
import { useRentYear } from './useRentYear'
import type { Dot } from './rentLogTypes'

const LEGEND: [Dot, string][] = [['g', 'on time'], ['y', 'paid in grace'], ['r', 'late or short'], ['o', 'due, not paid yet'], ['n', 'no record']]
const dot = (d: Dot, label: string, key?: number) => <i key={key} className={`rl-d-${d}`} title={label} role="img" aria-label={label}>{DOT_SYMBOL[d]}</i>

// Read-only year grid. Nothing here sends anything.
export function RentYear({ initialYear, onMonth }: { initialYear: number; onMonth: () => void }) {
  const { year, model, error, prev, next } = useRentYear(initialYear)
  return (
    <div className="rent-log">
      <div className="rl-top">
        <div><h1>Rent</h1><div className="rl-subtitle">Year view · {year}</div></div>
        <div className="rl-pills">
          <button type="button" className="rl-pill" onClick={onMonth}>Month view</button>
          <span className="rl-pill rl-on">Year view</span>
          <button type="button" className="rl-pill" onClick={prev}>‹ {year - 1}</button>
          <button type="button" className="rl-pill" onClick={next}>{year + 1} ›</button>
        </div>
      </div>
      {error && <p role="alert">{error}</p>}
      {!model && !error && <p>Loading…</p>}
      {model?.map((p) => (
        <section className="rl-prop" key={p.property.id}>
          <header className="rl-ph"><div><div className="rl-nm">{p.name}</div><div className="rl-ent">{p.rows.length} unit{p.rows.length === 1 ? '' : 's'}</div></div><div className="rl-s rl-sum">{year} · rent payments by month</div></header>
          <div className="rl-ygrid">
            <div className="rl-yh rl-yu">Unit</div>{MONTH_NAMES.map((m) => <div className="rl-yh" key={m}>{m}</div>)}<div className="rl-yh" title={`Months paid on time in ${year}`}>On time ({year})</div>
            {p.rows.map((r) => (
              <div className="rl-yrow" key={r.unit.id}>
                <div className="rl-yu">{r.unit.unit_label}</div>
                {r.dots.map((d, i) => <div className="rl-ycell" key={i}>{dot(d, r.labels[i])}</div>)}
                <div className="rl-yr">{r.rate === null ? '—' : `${r.rate}%`}</div>
                <div className="rl-ycard">
                  <div className="rl-yrow2"><span>{r.unit.unit_label}</span><span>{r.rate === null ? 'No history' : `${r.rate}% on time`}</span></div>
                  <div className="rl-ymg">{r.dots.map((d, i) => <div key={i}>{MONTH_NAMES[i]}{dot(d, r.labels[i])}</div>)}</div>
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}
      <div className="rl-legend">{LEGEND.map(([d, t]) => <span key={d}>{dot(d, t)}{t}</span>)}</div>
      <div className="rl-note">On-time = months paid on time out of months with a result. Months with no rent record or still due are not counted. Each property's money stays in its own entity.</div>
    </div>
  )
}
