import './rentLog.css'
import { useState } from 'react'
import { RentLogProperty } from './RentLogProperty'
import { RentYear } from './RentYear'
import { useRentLog } from './useRentLog'
import { longDate, money } from './rentLogFormat'
import { DOT_LABEL, DOT_SYMBOL, addMonths, feedStale, isoDay } from './rentLogLogic'

const shortMD = (iso: string) => longDate(iso).replace(/, \d{4}$/, '')

export function RentLog() {
  const [view, setView] = useState<'month' | 'year'>('month')
  const { month, model, loading, error, open, prev, next, toggle } = useRentLog()
  const t = model?.totals
  const today = isoDay()
  if (view === 'year') return <RentYear initialYear={Number(month.slice(0, 4))} onMonth={() => setView('month')} />
  return (
    <div className="rent-log">
      <div className="rl-top">
        <div><h1>Rent</h1><div className="rl-subtitle">{longDate(month, true)} · {model?.dueOn ? `due ${shortMD(model.dueOn)}` : 'due the 1st'} · {model?.graceEnd ? `grace through ${shortMD(model.graceEnd)}` : 'grace from each lease'}</div></div>
        <div className="rl-pills">
          <button type="button" className="rl-pill" onClick={prev}>‹ {longDate(addMonths(month, -1), true).split(' ')[0].slice(0, 3)}</button>
          <span className="rl-pill rl-on">{longDate(month, true)}</span>
          <button type="button" className="rl-pill" onClick={next}>{longDate(addMonths(month, 1), true).split(' ')[0].slice(0, 3)} ›</button>
          <button type="button" className="rl-pill" onClick={() => setView('year')}>Year view</button>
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
          {model.leaseEnds.length > 0 && (
            <div className="rl-strip"><div aria-hidden="true">🗓</div><div>
              <b>{model.leaseEnds.length} lease{model.leaseEnds.length === 1 ? ' ends' : 's end'} within 90 days:</b>
              {model.leaseEnds.map((l) => (
                <div key={`${l.propertyName}-${l.unitLabel}`}>{l.propertyName}, {l.unitLabel}, ends {longDate(l.endDate)} ({l.days} days), rent {money(l.rent)}/mo.{l.outreach ? ` Renewal outreach (day after lease end, minus three months) ${l.outreach <= today ? `was ${longDate(l.outreach)}; it is due now.` : `is due ${longDate(l.outreach)}.`}` : ''}</div>
              ))}
              <div className="rl-note">Shown only when a lease is within 90 days of ending. Nothing here sends anything.</div>
            </div></div>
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
