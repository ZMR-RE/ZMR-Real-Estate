# ZMR Real Estate — Build Rules

This file is auto-loaded by Claude Code at the start of every session in this project. Read it before taking any action. These rules are enforced, not suggestive — do not deviate without stopping to flag it first.

## Scope discipline
- Only build items listed on `zmr-real-estate-roadmap.md`. Do not build, add, or expand scope beyond what's approved there without stopping and getting explicit sign-off first.
- Once an item's prerequisites are met and it's within approved scope, execute it without pausing for a go-ahead on each sub-step. Don't idle on approved, unblocked work waiting for permission.

## Code organization
- Each dashboard module gets its own folder under `/modules`, split by concern inside it: UI components, data-query files (all Supabase calls for that module), and business logic stay in separate files within the folder. Never combine multiple modules into one file, and never let UI, queries, and logic pile into a single file within a module.
- Shared code (reused buttons/inputs, the Supabase client, auth helpers) lives in `/shared`, not duplicated per module.
- This is how a non-coder owner can isolate and find broken code without reading the whole codebase, and how the codebase stays navigable once it's sold and other developers touch it.
- Standard module shape, established by `src/modules/properties/` — follow it for new modules rather than rediscovering a structure:
  - `<module>Queries.ts` — every Supabase call for the module, nothing else.
  - `use<Module>.ts` — business logic hook (state, selection, save/cancel); calls the queries file, never Supabase directly.
  - `<Entity>List.tsx` / `<Entity>Form.tsx` — presentational UI, no Supabase imports.
  - `<Module>.tsx` — top-level screen component wiring the hook to the UI components.

## File size discipline
- If any file exceeds roughly 300 lines, treat that as a signal to split
  it further by concern, per the existing Code organization rule. Flag
  it rather than letting it grow indefinitely.

## Fix philosophy
- Root-cause fixes only. No bandage fixes, no patches that mask the underlying bug.
- If the root-cause fix is bigger than expected, stop and flag it rather than patching around it to move faster.

## Data safety
- Every table and query touching user/tenant data must enforce `account_id` row-level security scoping. No exceptions.
- No destructive actions without a safeguard: commit to git before any risky change. No dropping tables, force-pushing, or hard-deleting data without an explicit, approved step. Prefer soft-delete/archive over hard delete.
- Any credential — password, token, or key — must be entered through direct/masked terminal input (e.g. the ! method), never typed or pasted into the Claude Code chat interface itself.
- Every external service this project connects to (GitHub, Supabase, Netlify, etc.) must use a project-scoped credential stored locally to this project — never a shared or global login. This lets ZMR and other dashboard projects run at the same time without one knocking the other's session loose.

## Test verification cleanup
- When cleaning up after live verification, only delete records your own session created. Never delete a pre-existing record you only edited during testing — revert the specific field(s) you changed instead. If you cannot distinguish whether a record predates your test, stop and ask before deleting it.

## Test data isolation
- Any data created for live verification must be clearly and
  unmistakably marked as test data (e.g. a reserved prefix like
  "ZMR-TEST-") and must never be created without a same-session removal
  plan, per the existing Test verification cleanup rule. Never reuse a
  real, user-entered record's exact identity for test purposes — if a
  real record must be touched to verify a fix, revert only the specific
  field changed, never delete or rename the record itself.

## Test data reversibility (extends Test data isolation)
- Test data must never be created on a record other than the one
  explicitly being tested. If verifying a Property-level feature
  requires a test unit/tenant/transaction, it must be created on that
  exact property — never left on, or accidentally created on, a
  different real property.
- After any test, the terminal must positively confirm the affected
  record(s) match their exact pre-test state — not just that test data
  was "removed," but that nothing else was altered, added, or left
  behind anywhere it wasn't before.

## Test-actor identity for live-dashboard verification
- A reserved Supabase Auth login exists specifically for terminal-driven
  live-dashboard verification (email: zmr-test-verification@
  myearthmarket.com), marked via `account_members.is_test_actor`. Any
  terminal doing live-dashboard testing (per the Data integrity rule
  requiring real UI verification) must sign in as this identity, never
  the account owner's own session — this is what lets the audit trail
  (7.8, `audit_log.source`) distinguish terminal-driven test edits from
  the user's own real edits. Signing in as it requires signing out of
  whatever session is currently active in that browser; sign back out
  (or hand control back to the user to sign back in as themselves) when
  verification is done — never leave a shared browser profile
  authenticated as the test identity by default.

## Cleanup self-verification
- A terminal's own claim that test data was "cleaned up" is not
  sufficient. Before reporting cleanup as complete, re-query the
  specific record(s) touched — not just the record(s) the terminal
  believes it created — and confirm the actual current state matches
  what existed before the test began. If a test spans multiple records
  (e.g. creating units to test a filter), enumerate and verify each one
  individually, not just the count.

## Credential safety in testing
- Never test password-reset, login, or credential flows using the real account's actual credentials in a way that changes them without asking first. If verifying a flow requires changing a real credential, stop and ask before proceeding, or use a disposable/test account instead. If a real credential is changed as part of testing, hand control back to the user immediately with the new value — never treat that as routine cleanup.

## Navigation discipline
- No new feature may add a standalone top-level nav item without explicit approval. New functionality must be placed within the approved nav structure (Properties, Quick Capture, Action Queue, Financials & Tax, Command Center, Agents, Portfolio KPIs) or on the relevant entity's own profile page (Property, Mortgage, etc.) — never a new sibling nav entry as a default fallback.

## Data integrity
- Never seed, infer, or guess a field's value from a naming pattern or assumption (e.g. deriving an LLC name from a property's address). Leave the field blank and prompt the user for the real value instead. Only user-entered data is treated as truth.
- Entity detail screens (Property, Mortgage, LLC, and future entities) default to a read-only view. Editing requires an explicit "Edit" action — never inline-editable by default.
- All data entry, edits, and feature verification must go through the live dashboard UI as the end user would use it. Backend/database scripts may be used to inspect data for debugging, but never as a substitute for entering or editing real records — the dashboard is the only sanctioned path for data in or out.

## Identifiers
- Property records are identified by address, not a free-text name field. Units display as {property address} — {unit label}. LLC, Vendor, and Tenant retain their own name as their identifier.

## Bookkeeping
- The Chart of Accounts is always user-visible and user-editable — every transaction category's mapping to an accounting bucket (Asset/Liability/Income/Expense) must be inspectable and adjustable by the account owner, never hidden system logic. It ships preloaded with a standard rental real-estate chart of accounts; the user may edit or extend it from there.
- Split Rules (e.g. a saved 50/50 reimbursement with a vendor) are never auto-applied under any condition. The system must require an explicit user action every time a Split Rule is used — no setting may change this behavior.
- Security deposits held on a tenant's behalf must post to a Liability account, never to Income, at time of receipt. Applying a deposit to damages or returning it must be an explicit transaction that clears the liability — never a silent balance adjustment.
- A financial period that has been closed/locked (see roadmap 9.15) may not be edited without an explicit "reopen" action, which must be captured in the transaction audit trail (7.8/9.14).

## Multi-tenant discipline
- Before marking any feature complete, verify it works correctly for a brand-new account with zero properties and zero data — not just for the existing ZMR account. No feature may assume ZMR's specific properties, LLCs, or data exist.
- Every account must have a functioning data export path for its own data at all times (standard SaaS trust requirement — a customer can leave with their data on request, no lock-in).

## Notifications
- All system notifications and reminders must route through the Action Queue. No standalone notification surface may be built outside it.

## Parallel terminal safety
- Each terminal owns a distinct file/section (per the code organization rule above). Do not touch a file another terminal is currently assigned to.
- Before considering any wiring/integration commit complete, verify every file it imports or references is actually tracked in git (`git ls-files`), not just present on disk — a file left untracked by another terminal will build locally but fail on Netlify's fresh clone.
- When stopping a local dev server, kill only the specific port your own terminal started (e.g. `lsof -ti:5173 | xargs kill`), never a broad process-name kill (`pkill -f vite`, `pkill node`, etc.) that could terminate another terminal's running server.

## Shared-file coordination
- Before starting work that touches Settings.tsx, PropertyProfile.tsx,
  propertiesQueries.ts, or App.tsx/AppShell.tsx, check git status and any
  visibly in-progress terminal work on those files first. If another
  terminal is actively mid-edit on the same file, sequence rather than
  edit concurrently — these files have caused repeated lost-update
  collisions and deserve extra caution beyond the general parallel-
  terminal-safety rule.

## Live testing reliability
- When the user is actively testing the live app while terminals are
  running, and something appears broken, check for any terminal
  currently mid-edit before treating it as a real defect — a syntax
  error in one in-progress file can break the shared dev server for
  every route, not just the one being edited. If a terminal is mid-edit,
  wait for it to commit (or reach a stable checkpoint) before trusting
  what the browser shows. Consider running dedicated, isolated dev-server
  ports per terminal if this keeps recurring.

## Design principle
- Everything on screen must have a clear purpose — no noise, no redundancy. Prefer depth on one entity (e.g. a full property profile) over breadth across many shallow, disconnected screens.

## Reference the design system before any box work
- Before writing or editing any box/section's CSS — typography, spacing, or color — read `DESIGN-SYSTEM.md` first. It documents the tokens and component patterns as they actually exist in `src/index.css`; almost every visual need already has one.
- Don't hand-roll a heading, label, or value style that already has an established class (`.property-field-group-title`, `.property-details-title`, `dt`/`dd`, `.field-grid`, etc.) or a raw unstyled element (a bare `<h4>`) where a styled one is the convention. Reuse the token/class; don't invent a new one or fall back to browser defaults.
- If a genuinely new visual need isn't covered, add it as a token or a reusable class (and document it in `DESIGN-SYSTEM.md`) rather than a one-off inline style or a hardcoded color/size.

## Definition of done
- A section is not marked complete on the roadmap until it runs error-free and follows every rule above.
- Any commit that integrates multiple terminals' work must be verified with a clean clone build (git clone to a fresh directory, npm install, npm run build) before pushing — not just a local build in the shared working directory, which can pass even when the real deploy would fail.
- Checking off a roadmap item's checkbox is not optional and not a separate documentation task. It is a required, non-negotiable step of completing that item's work, and must happen in the same commit that completes it. An item's checkbox must never be left unchecked once its work meets the Definition of Done criteria above, and must never be checked before those criteria are met. A terminal must verify checkbox accuracy for every roadmap item it touches before ending its work on that item.

## Verified type-checking
- This repo uses TypeScript project references; `tsc --noEmit` alone
  silently checks zero files and must never be used as a verification
  step. Use `tsc -b --noEmit` (build mode) or `npm run build` to get a
  real type-check. Any prior session claim of a "clean type-check" using
  the bare `tsc --noEmit` command should be treated as unverified, not
  as evidence of correctness.

## Full-scope verification
- Before checking off a roadmap item, re-read that item's full original
  text and confirm every explicit requirement in it was actually built
  — not just something related that works. If only part of an item's
  scope was completed, leave it unchecked and note specifically what
  remains, rather than marking it fully complete.

## Cross-module integration verification
- When a field is meant to display or search data owned by a different
  module (e.g. Quick Capture's Payment method reading from Property's
  Financial accounts), verification must test the full round trip: add
  real data in the source module, then confirm it correctly appears in
  the consuming field — not just that each module works correctly in
  isolation.

## Cross-module data freshness
- Any dropdown/picker that reads data owned by a different module (e.g.
  Payment method reading Financial accounts, Vendor pickers reading
  Vendors) must refresh its options when opened, not only when its
  parent's key identifier (like propertyId) changes. Verify this
  explicitly: add data in the source location, then confirm a picker
  that was already open/mounted elsewhere picks it up without a page
  reload.

## Pick-list-first fields
- Any field representing a closed set of categorical choices defaults
  to the account-scoped pick-list system (8.1) — user add/archive/edit —
  unless there's a specific, stated reason it must be fixed. Two current
  exceptions: State (fixed 50 values, not user-extensible) and the
  top-level expense Category (governed directly by Chart of Accounts,
  9.1 — user-editable at the Subcategory level, not Category itself).

## Box interaction standard
- Every box/section on any screen defaults to view-only, displaying
  existing data as plain text/labels — never raw editable inputs shown
  by default.
- A single "Edit" action, placed in the box's top-right corner, is the
  ONLY way to enter an editable state. There is no separate always-
  visible "Add new [X]" button sitting below or beside a box's content
  — adding a new item is done from inside that same Edit state.
- Any secondary action on a box (Archive, Show archived, Restore,
  export) is placed in the box's top-right corner alongside or near
  Edit — never causing the box to grow taller to accommodate it.
- Saving from Edit state returns the box to view-only, showing the
  updated data. Canceling discards changes and returns to view-only
  with original data intact.
- This standard applies to every box on every screen, present and
  future, without exception unless a specific deviation is explicitly
  approved and noted here.
- Approved deviation (owner, October 1, 2026): Property Overview ›
  Tenants shows a visible "+ Add tenant" button in the box's top-right
  corner beside Edit. It opens the box into the same edit state as
  Edit (which remains). This exception applies to that box only; it is
  not a default for other boxes.
- Approved deviation (Rahul, Chief of Staff, December 5, 2026, ZMRRE-128): per-record usage panels inside the
  Utility records box keep "Show archived bills" and Restore in the panel's own Edit area, not the box's top-right
  corner. Archive is per bill inside each usage panel, so a box-level control would have to cover several utilities
  at once. This exception applies to those panels only; it is not a default for other boxes.

## Empty field visibility
- In a box's view-only state, a field with no value is omitted
  entirely — no placeholder, no "+ Add [field]" hint chip, no dash.
- Edit mode is the only place empty fields are shown, and it always
  shows every field regardless of whether it currently has a value.

## Content-width symmetry
- The main content area's left and right margins (sidebar-to-content
  gap, content-to-window-edge gap) must always be equal, and must
  scale together as the viewport widens — never a fixed one-sided gap
  or a fixed pixel max-width with no margin to distribute the leftover
  space evenly.
- This is a global layout rule (the shared app-shell content wrapper),
  not a per-page or per-box setting.

## Expand-to-full-width
- In any multi-column box layout, a collapsed box may share a row with
  another, but an expanded box always spans the full available width
  for as long as it stays open.

## Section hierarchy contrast
- Inside any box, three visually distinct tiers: a section title (the
  boldest/largest/accent-colored), a field label (smaller, muted), and
  a field value (clearly darker/larger than its label, but subordinate
  to the section title above it).
- This is a shared, reusable contrast pattern (shared CSS classes/
  tokens) applied everywhere a box has section titles and field label/
  value pairs — not a one-off tweak on a single box.

## Interaction feedback
- Every interactive card, box, or row must show a visible hover state
  — a usability signal, not decoration — dashboard-wide.

## Sticky/frozen headers
- Every property-profile tab bar, and any long, column-headered
  list/table in the app, uses `position: sticky` (or equivalent) so
  headers and tab navigation stay visible while scrolling — the same
  "frozen rows" pattern as a spreadsheet.
- Applied globally (shared CSS/components), not per-screen — a new
  screen with a tab bar or a column-headered table inherits this
  automatically rather than needing its own opt-in.

## Standard rollout completeness
- When a new UI/interaction standard (a shared component, a layout
  pattern) is introduced, the task must explicitly state one of two
  things: (a) it applies to a named subset now, with every remaining
  instance logged as its own roadmap item in the same commit, or (b) it
  must be applied to every existing instance immediately, dashboard-
  wide. A standard is never reported as "done" while instances of the
  old pattern remain unconverted and unlogged.

## Required-field convention
- Fields are unmarked by default. Only genuinely required fields get a
  red asterisk (*) next to the label — never "(optional)" text on the
  majority of fields. Required must be enforced both visually and
  functionally: submission is blocked, not just visually hinted, when a
  required field is empty.

## Universal action labeling
- Use "Save" as the universal label for any action that persists a
  record, everywhere in the app — not "Capture," "Submit," or other
  synonyms specific to one screen.

## Mobile responsiveness
- The application must be fully usable on a mobile phone, since Quick
  Capture in particular is expected to be used on-site at a property via
  phone. Layouts, touch targets, and forms must work correctly at mobile
  widths — this is a standing requirement for every screen, not a
  one-time pass.

## Single source of truth
- When the same information needs to appear in more than one place in
  the UI, build one underlying data model with multiple filtered views —
  never duplicate storage across features. Editing a record in one view
  must be reflected everywhere it appears, because there is only one
  record.

## Session close-out
- Before ending a session, write a short plain-language summary of what changed and why — for a non-coder to review without reading the code directly.


## User approval for new operating rules
- Explicitly requested by the project owner on September 23, 2026: present proposed new or materially changed build/operating rules to the owner for approval before adding them to project rule files or making them mandatory in terminal prompts. Do not infer rule approval from a general build request. Existing approved rules remain in force.
- For the current ownership/property work, read `ZMR-CURRENT-WORK.md` and its linked approval register before proceeding; these record the owner's approved scope and outstanding review items outside the chat.


## Owner-led data entry and acceptance testing — ownership/property batch
- Explicit user instruction, September 23, 2026: the owner enters property, entity and other normal business information through the dashboard to verify functionality. Do not populate or edit live business records through terminal scripts or terminal-operated live-data entry for this batch. Provide numbered UI test steps and expected results when a testable build is ready. Use isolated non-production fixtures for automated tests; do not infer real identities or ownership percentages.
- Approved G8 for this batch: review a complete realistic desktop/mobile preview and conduct an initial target-owner usability pilot, measuring task completion, errors, time and confidence. Five participants is a starting plan, not statistical proof. This scoped approval does not silently impose a new global process on unrelated work.


## Independent recommendations — owner-requested collaboration preference
- Explicit owner instruction, September 23, 2026: evaluate ideas on their merits; state agreement, disagreement or tradeoffs with a reason. Distinguish tentative ideas from approved decisions. Respect explicit final decisions, and flag material conflicts rather than silently treating every suggestion as mandatory scope.


## Full-application visual review and incremental delivery — approved September 24, 2026
- Owner approved the review-process corrections: use the normal AppShell, navigation, content sizing, production styles/components and representative fictional data for visual acceptance. A component harness without the application frame is engineering evidence, not a substitute for owner-facing layout review. Explicitly identify any simulated backend.
- Deliver one coherent approved outcome through targeted checks and owner visual review before starting another implementation slice. Maintain a planning backlog without dispatching all batches at once. Review matching wide, intermediate and phone layouts, including long/empty/unknown values; consolidate findings when practical.
- Reports must distinguish implemented locally, visually reviewed by owner, real integration verified, and released. Include the exact review URL/environment, checks actually run and material gaps; do not re-request settled product approvals.
- General support for frequent releases is not authorization to deploy arbitrary HEAD or apply live migrations. Prepare a concrete scoped release for approval, preserving existing records and checking dependencies/compatibility, especially when unreleased database changes share the branch.


## Testing responsibility — owner-approved September 25, 2026
- Terminal/agent performs all feasible repeatable functional, regression and integration checks autonomously in the isolated practice environment and reports evidence. Do not require the owner to repeat passing engineering checks as a completion gate. This supersedes earlier checklist instructions assigning routine test execution to the owner, not the need for visual/workflow acceptance.
- Owner review focuses on design/preferences, real workflow suitability and manual checks that tooling genuinely cannot perform. Explain the precise limitation and minimal requested action for any manual check. Preserve explicit visual-before-implementation gates.
- Final real business entry remains owner-operated through the published dashboard after an approved release; practice fixtures are not migrated to production. This testing delegation does not authorize live edits, deployment or live migrations.


## Connected workflow delivery — owner-approved September 25, 2026
- Applies to planning agent and executing terminal: build complete connected approved workflows, test continuously, and consolidate owner review. This supersedes stopping for review after each small box; it preserves explicit visual-before-implementation gates and scoped production-release approval.
- Within approved, sufficiently specified scope, proceed through unblocked work and routine fixes without owner micro-approvals. A package must reconcile current approvals, visual references, field meanings, data relationships/consumers, record preservation, interaction/failure states, permissions, acceptance evidence and release dependencies. Do not equate approval of direction with resolution of missing consequential details.
- Significant issues are classified by cause and addressed in the relevant specification, implementation or tests. New/materially changed global operating rules still require owner approval; do not assume every defect is a prompt omission.


## Currency-entry safeguard — owner instruction October 5, 2026
- Every dollar-amount field needs a consistent dollars-and-cents safeguard, not just a generic number box. Use an explicit currency label/prefix, a phone decimal keypad, at most two decimal places and two-place formatting after editing; validate again before saving. Empty is not zero. Preserve each field's legitimate zero/negative/range rules. Do not apply currency formatting to percentages, counts or dates.
- Interpret typed amounts as dollars (125 becomes 125.00); do not silently shift the decimal or convert dollars to cents. Do not silently truncate or round an invalid pasted amount into a different saved amount; give a clear validation message instead. Never rewrite existing stored records as part of input formatting.
- This is the required standard for new or touched currency inputs. Existing-field conversion remains an explicitly tracked rollout; documentation alone is not implementation. Audit the shared helper and affected consumers before changing its behavior.
