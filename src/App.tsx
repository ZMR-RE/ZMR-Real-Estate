import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './shared/auth/AuthContext'
import { AppShell } from './shared/AppShell'
import { LoginForm } from './modules/auth/LoginForm'
import { PropertyRegistry } from './modules/properties/PropertyRegistry'
import { PropertyProfile } from './modules/properties/PropertyProfile'
import { TenantProfile } from './modules/tenants/TenantProfile'
import { EntityProfile } from './modules/llcs/EntityProfile'
import { CaptureInbox } from './modules/capture/CaptureInbox'
import { ReconciliationQueue } from './modules/captureTriage/ReconciliationQueue'
import { RentOps } from './modules/rentOps/RentOps'
import { RentLog } from './modules/rentLog/RentLog'
import { Financials } from './modules/financials/Financials'
import { MortgagePortfolio } from './modules/mortgagePayoff/MortgagePortfolio'
import { CommandCenter } from './modules/commandCenter/CommandCenter'
import { Automations } from './modules/automations/Automations'
import { Settings } from './modules/settings/Settings'
import { Reports } from './modules/reports/Reports'

function App() {
  const { session, loading } = useAuth()

  if (loading) {
    return <p className="page-loading">Loading…</p>
  }

  if (!session) {
    return <LoginForm />
  }

  return (
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <Routes>
        <Route element={<AppShell />}>
          <Route path="/" element={<Navigate to="/properties" replace />} />
          <Route path="/properties" element={<PropertyRegistry />} />
          <Route path="/properties/:id" element={<PropertyProfile />} />
          <Route path="/tenants/:id" element={<TenantProfile />} />
          <Route path="/entities/:id" element={<EntityProfile />} />
          <Route path="/capture" element={<CaptureInbox />} />
          <Route path="/reconciliation" element={<ReconciliationQueue />} />
          <Route path="/rent" element={<RentLog />} />
          <Route path="/rent-ops" element={<RentOps />} />
          <Route path="/financials" element={<Financials />} />
          <Route path="/command-center" element={<CommandCenter />} />
          <Route path="/agents" element={<Automations />} />
          {/* Automations → Agents rename (owner-approved Sept 30, 2026): keep
              old bookmarks and links working. */}
          <Route path="/automations" element={<Navigate to="/agents" replace />} />
          <Route path="/mortgage-portfolio" element={<MortgagePortfolio />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/reports" element={<Reports />} />
          <Route path="*" element={<Navigate to="/properties" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}

export default App
