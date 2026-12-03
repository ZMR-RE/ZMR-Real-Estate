import './rentLog.css'
import { RentLogProperty } from './RentLogProperty'
import { useRentLog } from './useRentLog'
import { longDate, money } from './rentLogFormat'
import { DOT_LABEL, DOT_SYMBOL, addMonths, feedStale } from './rentLogLogic'

const shortMD = (iso: string) => longDate(iso).replace(/, \d{4}$/, '')

export function RentLog() {
  const { month, model, loading, error, open, prev, next, toggle } = useRentLog()
  const t = model?.totals
  return (
    <div className="rent-log">
      <div className="rl-top">
        <div><h1>Rent</h1><div className="rl-subtitle">{longDate(month, true)} · {model?.dueOn ? `due ${shortMD(model.dueOn)}` : 'due the 1st'} · {model?.graceEnd ? `grace through ${shortMD(model.graceEnd)}` : 'grace from each lease'}</div></div>
        <div className="rl-pills">
          <button type="button" className="rl-pill" onClick={prev}>‹ {longDate(addMonths(month, -1), true).split(' ')[0].slice(0, 3)}</button>
          <span className="rl-pill rl-on">{longDate(month, true)}</span>
          <button type="button" className="rl-pill" onClick={next}>{longDate(addMonths(month, 1), true).split(' ')[0].slice(0, 3)} ›</button>
        </div>
      </div>
      {error && <p role="alert">{error}</p>}
      {loading && <p>Loading…</p>}
      {model && feedStale(model.computedAt) && (
        <div className="rl-stale" role="status">Feed is stale: rent status was last refreshed {new Date(model.computedAt as string).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}. Numbers below may be out of date.</div>
      )}
      {model && t && (
        <>
          <div className="rl-kpis">
            <div className="rl-kpi"><div className="rl-l">Collected this month</div><div className="rl-big">{money(t.collected)}</div><div className="rl-s">of {money(t.expected)} expected</div>
              <div className="rl-bar"><i style={{ width: `${t.expected > 0 ? Math.min(100, (100 * t.collected) / t.expected) : 0}%` }} /></div></div>
            <div className="rl-kpi"><div className="rl-l">Units paid in full</div><div className="rl-big">{t.unitsPaid} of {t.units}</div></div>
            <div className="rl-kpi"><div className="rl-l">Still owed</div><div className={t.owed > 0 ? 'rl-big rl-red' : 'rl-big'}>{money(t.owed)}</div><div className="rl-s">{t.owedUnits} unit{t.owedUnits === 1 ? '' : 's'}</div></div>
            <div className="rl-kpi"><div className="rl-l">On-time rate, last 12 months</div><div className="rl-big">{t.onTimeRate === null ? '—' : `${t.onTimeRate}%`}</div>
              <div className="rl-s">{t.onTimeCounted > 0 ? `${t.onTimeOf} of ${t.onTimeCounted} rent payments` : 'No history yet'}</div></div>
          </div>
          {t.owed > 0 && (
            <div className="rl-needs"><div><b>Needs you:</b> {model.properties.filter((p) => p.owed > 0).map((p) => `${p.name}: ${money(p.owed)} unpaid${p.graceEnd ? `, grace ends ${shortMD(p.graceEnd)}` : ''}`).join(' · ')}. Next step: open the row, check the bank, then send the notice yourself if rent is still unpaid.
              <div className="rl-note">Nothing on this page sends anything. You send all tenant messages.</div></div></div>
          )}
          {model.properties.map((p) => <RentLogProperty key={p.property.id} model={p} open={open} onToggle={toggle} />)}
          <div className="rl-legend">{(['g', 'y', 'r', 'o', 'n'] as const).map((d) => <span key={d}><i className={`rl-d-${d}`}>{DOT_SYMBOL[d]}</i>{DOT_LABEL[d].toLowerCase()}</span>)}
            <span className="rl-end">Each property's money stays in its own entity; the top numbers are an owner overview only.</span></div>
          <div className="rl-note">Statuses: Due (before grace ends) · Paid on time · Paid in grace · Partly paid · Late. "Owed" includes anything unpaid from earlier months, shown line by line when you open the row.</div>
        </>
      )}
    </div>
  )
}
