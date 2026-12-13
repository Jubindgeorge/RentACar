# DriveGo Rentals — Recommended Product Roadmap

> Working brand only. Replace with approved company name, logo and domain before public launch. This project is independent of DAR ERP.

## Product vision
A multi-branch car-rental and taxi operation with five coordinated portals: customer, rental agent, car lender, driver/operator, and administrator. Build reliability and financial controls before adding optional growth features.

## Product modules and scope

### Customer portal
- Account registration, secure sign-in, profile and booking history.
- Search/filter fleet by branch, dates, category, seats, transmission, fuel and price.
- Daily, weekly and monthly plans with transparent total-price breakdown.
- Booking request, availability, booking status, extension and early-return requests.
- Customer document upload for driving licence, government-issued identity documents as required by the approved Indian/Kerala operating process, with expiry tracking and restricted access.
- Digital rental agreement, consent and signature capture.
- Vehicle pickup/return checklist, mileage/fuel, condition photos and damage acknowledgement.
- Security-deposit records, payment history, invoices and refund status.
- Taxi requests, trip status, ratings and support.
- English/Malayalam language support, with accessibility and responsive-layout checks.

### Rental agent portal
- Admin-created accounts and generated Agent IDs.
- New/existing customer workflow with duplicate checks and customer consent.
- Referral codes and attributable booking links.
- Shared live availability; no agent can bypass reservation conflict rules.
- Booking handoff to customer for document verification and agreement acceptance.
- Own customer/booking visibility only, with controlled reassignment.
- Commission statements, eligibility rules, approvals and settlement history.
- Performance dashboard and branch-level targets.

### Driver/operator portal
- Driver account, generated Driver ID, shift and availability management.
- Assigned taxi trips, pickup/drop-off workflow and status updates.
- Customer contact only when operationally necessary.
- Optional live location sharing with explicit driver consent and retention limits.
- Vehicle handover checklist, mileage, fuel, incident/damage reporting.
- Trip fare and driver earnings records.
- Emergency/incident escalation.

### Car lender portal
- Individual/company lender registration with generated Lender ID and verification status.
- Identity and business-document upload with owner-scoped document access.
- Add vehicles using saved brand/model/category/location suggestions, with custom values allowed.
- Owner-only vehicle, booking-request and availability management.
- Accept/decline owner booking requests and track payout ledger entries.
- Admin review of lender accounts, documents, vehicle listings, platform fees and payout status.

### Admin portal
- Multi-branch setup, branch-specific fleet, staff and operating hours.
- [x] Role-based admin permissions with owner/super-admin, built-in role templates, custom roles, per-module permissions and staff assignment.
- Fleet records: acquisition cost, registration, insurance, service, maintenance blocks and document expiry alerts.
- Booking lifecycle: approval, assignment, amendment, extension, cancellation, return and damage handling.
- Pricing engine: branch/vehicle/category rates, duration tiers, seasonal pricing, mileage limits, late fees, delivery fees, discounts and promo codes.
- Customer and agent management, identity verification status and audit history.
- Taxi dispatch, driver shifts, vehicle assignment and fare rules.
- Payment ledger, deposits, partial payments, refunds, gateway reconciliation and commission settlements.
- Reports: revenue, receivables, fleet utilisation, vehicle profitability, branch performance, agent conversion and taxi utilisation.
- Operational dashboard, exportable reports and immutable audit events.

### Financial and compliance controls
- INR (₹) as the default display and business currency for the Kerala launch. Preserve explicitly stored historical booking currencies; do not bulk-convert existing financial records.
- Store monetary values in integer minor units or a decimal-safe representation; avoid binary floating-point for financial calculations.
- Separate booking, payment, refund, deposit and commission ledgers.
- Never mark an online payment successful from a browser callback alone; verify signed provider webhooks.
- Add India tax fields and exports only after a Kerala/India chartered accountant confirms applicable GST, TDS and invoicing treatment.
- Configurable cancellation, refund, deposit and late-return policies.
- Least-privilege access to identity documents; private object storage, expiring access links, retention and deletion policy.
- Privacy notice, consent records, data export/deletion process and security incident procedure.

### Communication and growth
- Email and WhatsApp booking confirmations, reminders, payment notices and return reminders.
- Agent commission and driver assignment notifications.
- Corporate accounts and negotiated rates.
- Airport transfers and chauffeur bookings.
- Loyalty and referral rewards.
- PWA/mobile-friendly installable customer experience.
- AI booking assistant and native mobile app are later-phase enhancements, not launch blockers.

## Delivery phases and acceptance gates

### Phase 0 — reliability and security (first)
- [x] MongoDB replica-set integration test in CI for transactional reservation concurrency.
- [x] Customer/agent/admin/driver HTTP authorization boundary tests.
- [ ] Verify ownership on every customer and agent read/write route.
- [ ] Complete endpoint-by-endpoint input and ownership audit (baseline rate limiting, session rotation, origin checks and browser security headers are implemented).
- [x] Dependency vulnerability triage and lockfile-based reproducible builds (clean npm ci and high-severity audit gate).
- [ ] Backups, restore drill, structured logs and health/readiness checks.

### Phase 1 — rental operations
- [ ] Multi-branch and branch-scoped inventory model.
- [ ] Vehicle maintenance, insurance/registration expiry and blocked periods.
- [ ] Complete booking lifecycle including extensions, return, mileage, late fees and damage.
- [ ] Pricing engine with server-calculated quote breakdown and immutable booking price snapshot.
- [ ] Customer document verification and secure storage.
- [ ] Digital rental agreement and pickup/return checklists.

### Phase 2 — finance and commissions
- [ ] Payment-provider adapter and provider-verified webhook processing.
- [ ] Deposits, partial refunds, full refunds and reconciliation.
- [ ] Decimal-safe money representation and migration plan for existing records.
- [ ] Commission adjustments, reversals and payout batch reconciliation.
- [ ] Finance reports and India tax-ready exports subject to chartered-accountant review.

### Phase 3 — taxi and workforce
- [ ] Driver shifts, availability and dispatch board.
- [ ] Optional consent-based live tracking.
- [ ] Taxi fare rules, receipts, trip incidents and driver settlement.
- [ ] Driver and operator audit trails.

### Phase 4 — customer experience and growth
- [ ] Search/filter and full responsive/browser QA.
- [ ] Email/WhatsApp notifications and template management.
- [ ] Malayalam/English language support and accessibility QA.
- [ ] Corporate accounts, airport/chauffeur options, loyalty and referral features.
- [ ] PWA and later AI/native app work.

### Phase 5 — launch
- [ ] End-to-end tests across all four portals.
- [ ] Independent security review and accessibility checks.
- [ ] Production database, private secrets, storage, email, payment provider, domain and monitoring.
- [ ] Backup/restore and rollback test.
- [ ] Owner approval of brand, legal terms, privacy, pricing and operating policies.
- [ ] Promote only from a reviewed, green, mergeable PR; deploy after explicit owner approval.

## Current implementation baseline
The deployed main branch now contains customer registration/sign-in with bcrypt and MongoDB-backed sessions; custom staff roles with server-enforced module permissions, staff account creation and role assignment; admin bootstrap and active-account checks; agent, driver and car-lender portals; lender document review and owner-scoped vehicle listings; saved vehicle brand/model suggestions; one-time customer claim for agent-created bookings; transactional reservation conflict protection; booking status transitions; payment/refund ledger tracking; commission eligibility and payout controls; taxi requests and driver dispatch; database-independent health probes and static-asset resilience; baseline browser security headers; and lockfile-based reproducible Node builds. GitHub Actions runs npm ci, a high-severity dependency audit, unit/source tests, JavaScript checks, and MongoDB 7 replica-set tests. The HTTP integration suite exercises the customer → agent booking → customer claim → admin completion/payment → commission approval/payout → taxi dispatch → driver trip-completion flow. The production deployment is an engineering release, not approval to accept live customer payments or represent all planned operations as complete. Full browser/accessibility QA, independent security review, backup/restore testing, endpoint-by-endpoint authorization review, customer identity-document workflows, real payment/email/WhatsApp providers, multi-branch operations and business/legal approvals remain unverified.

## Non-negotiable business rules
1. All booking availability checks are server-side and atomic across customer and agent channels.
2. Customer documents and personal information are private by default and role-scoped.
3. Money movements are ledgered; payment success is provider-verified.
4. Commission is calculated from immutable booking and rule snapshots.
5. Admin actions, booking changes, refunds and commission transitions are auditable.
6. Driver/customer location is optional, consent-based and time-limited.
7. No live payments or public launch until legal, privacy, insurance and operating policies are owner-approved.
