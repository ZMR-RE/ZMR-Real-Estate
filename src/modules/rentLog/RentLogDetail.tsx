import type { MessageKind, UnitRowModel } from './rentLogTypes'
import { money, longDate } from './rentLogFormat'

const KIND_LABEL: Record<MessageKind, string> = { invoice: 'Invoice', receipt: 'Receipt', late_notice: 'Late notice' }

function chip(state: string, sentOn: string | null, notNeeded = false) {
  if (state === 'sent') return <span className="rl-chip rl-ok">Sent{sentOn ? ` ${longDate(sentOn)}` : ''}</span>
  if (state === 'drafted') return <span className="rl-chip rl-due">Drafted · ready</span>
  return <span className="rl-chip rl-none">{notNeeded ? 'Not needed' : 'Not drafted'}</span>
}

// Read-only. Nothing in this component sends, pays or posts anything.
export function RentLogDetail({ row }: { row: UnitRowModel }) {
  const lease = row.lease
  return (
    <div className="rl-detail">
      <div className="rl-box">
        <h4>Payments this month</h4>
        {row.payments.length === 0 && <div className="rl-row"><span>No payments recorded</span></div>}
        {row.payments.map((p) => (
          <div className="rl-row" key={p.id}>
            <span>{p.payer_label ?? 'Payment'} · {longDate(p.received_on)}{p.method ? ` (${p.method === 'ach' ? 'ACH' : p.method[0].toUpperCase() + p.method.slice(1)})` : ''}</span>
            <span className="rl-money">{money(p.amount)}{p.proof_drive_url && <> · <a href={p.proof_drive_url} target="_blank" rel="noreferrer">proof ↗</a></>}</span>
          </div>
        ))}
        {row.owedLines.length > 0 && <h4 className="rl-sub">Owed, line by line</h4>}
        {row.owedLines.map((o) => <div className="rl-row" key={o.period_month}><span>{longDate(o.period_month, true)}</span><span className="rl-money rl-red">{money(o.owed)}</span></div>)}
      </div>
      <div className="rl-box">
        <h4>Paperwork</h4>
        {(Object.keys(KIND_LABEL) as MessageKind[]).map((k) => (
          <div className="rl-row" key={k}><span>{KIND_LABEL[k]}</span>{chip(row.messages[k].state, row.messages[k].sent_on, k === 'late_notice' && row.statusText.startsWith('Paid'))}</div>
        ))}
      </div>
      <div className="rl-box">
        <h4>Lease</h4>
        <div className="rl-row"><span>Term</span><span>{lease ? `${longDate(lease.start_date)} – ${lease.end_date ? longDate(lease.end_date) : 'open'}` : 'No lease on file'}</span></div>
        <div className="rl-row"><span>Renewal outreach</span><span>{lease?.renewal_outreach_date ? longDate(lease.renewal_outreach_date) : '—'}</span></div>
        <div className="rl-row"><span>Files</span><span>
          {lease?.lease_url ? <a href={lease.lease_url} target="_blank" rel="noreferrer">Lease ↗</a> : 'Lease: not linked'}
          {' · '}{row.unit.drive_folder_url ? <a href={row.unit.drive_folder_url} target="_blank" rel="noreferrer">Unit folder ↗</a> : 'Folder: not linked'}
        </span></div>
      </div>
    </div>
  )
}
