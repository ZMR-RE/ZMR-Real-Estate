import { useState } from 'react'
import { getDocumentSignedUrl } from '../documents/documentsQueries'
import { safeLink } from '../documents/libraryLogic'
import { docDisplayName } from './utilityUsageLogic'
import type { DocOption } from './utilityUsageQueries'

// Opens the bill's source document: a saved link directly, or a short-lived signed URL for a stored file.
export function BillDocumentLink({ doc }: { doc: DocOption }) {
  const [error, setError] = useState<string | null>(null)
  const label = docDisplayName(doc)
  if (doc.link_url) {
    const href = safeLink(doc.link_url)
    return href ? <a href={href} target="_blank" rel="noopener noreferrer">{label}</a> : <span>Check web address</span>
  }
  if (!doc.storage_path) return <>{label}</>
  const open = async () => {
    const { data, error: e } = await getDocumentSignedUrl(doc.storage_path as string)
    if (e || !data?.signedUrl) { setError('Could not open the document'); return }
    setError(null)
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer')
  }
  return <><button type="button" onClick={open}>{label}</button>{error && <span role="alert"> {error}</span>}</>
}
