import { Fragment } from 'react'
import type { PropertyModel } from './rentLogTypes'
import { RentLogDetail } from './RentLogDetail'
import { money, longDate } from './rentLogFormat'
import { DOT_LABEL, DOT_SYMBOL } from './rentLogLogic'

interface Props { model: PropertyModel; open: string | null; onToggle: (unitId: string) => void }

export function RentLogProperty({ model, open, onToggle }: Props) {
  return (
    <section className="rl-prop">
      <header className="rl-ph">
        <div><div className="rl-nm">{model.name}</div><div className="rl-ent">{model.rows.length} unit{model.rows.length === 1 ? '' : 's'}</div></div>
        <div className="rl-sum">
          {model.allPaid
            ? <div className="rl-v rl-green">All paid ✓</div>
            : <div className={model.owed > 0 ? 'rl-v rl-red' : 'rl-v'}>{model.owed > 0 ? `${money(model.owed)} owed` : 'In progress'}</div>}
          <div className="rl-s">{money(model.paid)} of {money(model.due)}{model.receiptsReady > 0 ? ` · ${model.receiptsReady} receipt${model.receiptsReady === 1 ? '' : 's'} ready to send` : model.owed > 0 && model.graceEnd ? ` · grace ends ${longDate(model.graceEnd).replace(/, \d{4}$/, '')}` : ''}</div>
        </div>
      </header>
      <div className="rl-scroll">
        <table className="rl-table"><colgroup><col className="c-unit" /><col className="c-ten" /><col className="c-num" /><col className="c-num" /><col className="c-num" /><col className="c-st" /><col className="c-dots" /><col className="c-chev" /></colgroup>
          <thead><tr><th>Unit</th><th>Tenant(s)</th><th>Rent</th><th>Paid</th><th>Owed</th><th>Status</th><th>Last 6 months</th><th /></tr></thead>
          <tbody>
            {model.rows.map((r) => (
              <Fragment key={r.unit.id}>
                <tr className="rl-unitrow" onClick={() => onToggle(r.unit.id)}>
                  <td data-label="Unit" className="rl-unit">{r.unit.unit_label}</td>
                  <td data-label="Tenant(s)"><div>{r.tenants.length === 0 ? '—' : r.tenants.length > 2 ? <>{r.tenants.length} tenants<small>{r.tenants.join(' · ')}</small></> : r.tenants.join(' · ')}</div></td>
                  <td data-label="Rent" className="rl-money">{money(r.rent)}</td>
                  <td data-label="Paid" className="rl-money">{money(r.paid)}</td>
                  <td data-label="Owed" className={r.owed > 0 ? 'rl-money rl-red' : 'rl-money'}>{money(r.owed)}</td>
                  <td data-label="Status"><div className="rl-stat"><span className={`rl-st rl-${r.statusTone}`}>{r.statusText}</span>{r.leaseEnd && <span className="rl-lease90">⏳ Lease ends {longDate(r.leaseEnd.endDate)} · {r.leaseEnd.days} days · rent {money(r.leaseEnd.rent)}/mo</span>}</div></td>
                  <td data-label="Last 6 months"><div className="rl-dots">{r.dots.map((d, i) => <i key={i} className={`rl-d-${d}`} title={DOT_LABEL[d]} role="img" aria-label={DOT_LABEL[d]}>{DOT_SYMBOL[d]}</i>)}</div></td>
                  <td className="rl-chev"><button type="button" aria-expanded={open === r.unit.id} aria-label={`Details for ${r.unit.unit_label}`} onClick={(e) => { e.stopPropagation(); onToggle(r.unit.id) }}>{open === r.unit.id ? '▾' : '▸'}</button></td>
                </tr>
                {open === r.unit.id && <tr className="rl-exp"><td colSpan={8}><RentLogDetail row={r} /></td></tr>}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
