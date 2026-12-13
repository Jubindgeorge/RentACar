# DriveGo Rentals — production release readiness

## Current deployment status (13 December 2026)

- The Express application is deployed from the GitHub `main` branch to the Vercel production project `drivego-rentacar`.
- The latest production deployment checked during this review was marked **READY** and carried the main-branch release containing the customer-account improvements.
- CI runs `npm ci`, `npm audit --audit-level=high`, the Node test suite, JavaScript syntax checks, inline-page script checks and MongoDB 7 replica-set integration tests.
- The lender marketplace, saved vehicle selection, role-workspace reliability, health/readiness endpoints and repository cleanup are included in the deployed main branch.
- No Vercel runtime error groups were returned for the latest 30-minute observation window at the time of review. Historical MongoDB readiness errors were associated with older deployments; this does not replace ongoing monitoring.
- This is a deployed engineering release, **not** a declaration that every planned business workflow is launch-ready or that live payment processing is enabled.

## Implemented engineering baseline

- Customer registration/sign-in, bcrypt password hashing, MongoDB-backed sessions and customer booking/payment/taxi history.
- Fleet browsing and transactional reservation conflict protection shared by customer and rental-agent booking channels.
- Agent portal with customer booking creation, one-time claim-code handoff and commission ledger.
- Driver portal with assigned taxi trips and forward-only trip status changes.
- Car-lender registration, verification workflow, document upload, owner-scoped vehicle management, saved brand/model suggestions, booking decisions and payout history.
- Administrator dashboard, role-based staff permissions, fleet/booking/payment/taxi controls, lender review and payout management.
- Payment and refund ledger records, commission eligibility and lender payout controls. These are application records; they do not move funds through a payment provider.
- Baseline security headers, session rotation, MongoDB session storage, login throttling, origin checks and role/ownership checks in protected routes.
- Static assets and health probes remain available independently of the database/session readiness gate.
- Reproducible dependency installation from `package-lock.json`; generated `node_modules` are not tracked in Git.

## Owner/provider inputs still required before a real commercial launch

1. **Payments:** choose an India-supported provider with the required UPI, card and net-banking methods and supply sandbox credentials, webhook signing secret, merchant account details, refund rules and settlement requirements. Never use production credentials in CI.
2. **Email and WhatsApp:** choose delivery providers, verify sending domains/numbers, supply templates and approve message wording.
3. **Business rules:** approve INR pricing and applicable GST/other tax treatment with a Kerala/India chartered accountant, deposits, mileage, fuel, late fees, cancellation/refund policy, agent commission rules and driver compensation.
4. **Legal/privacy:** approve rental agreement, customer/driver terms, privacy notice, location-consent wording, identity-document retention/deletion policy and incident escalation procedure.
5. **Customer documents/storage:** choose private object storage, encryption, access controls, expiring links, malware scanning and retention policy before collecting Indian government-issued identity and driving-licence documents. The current lender document workflow is not a complete customer KYC/document lifecycle.
6. **Operations:** confirm branches, fleet records, registration/insurance dates, maintenance blocks, operating hours, pickup/return checklists and staff roles.
7. **Production operations:** verify MongoDB Atlas replica-set health and network access, stable session secrets, automated backups, monitoring, log retention and alerting. Perform and document a backup restore drill.
8. **Financial correctness:** define and approve a decimal-safe money representation and migration approach for existing monetary records before expanding financial features. Reconcile payment, refund, deposit, commission and payout ledgers.
9. **Quality assurance:** complete desktop/mobile cross-browser testing, accessibility checks, Malayalam/English and accessibility QA, load testing and an independent security review.
10. **Acceptance:** obtain owner/accountant/legal approval for brand, pricing, terms, privacy and operating procedures.

## Known functional limitations

- There is **no live card/payment gateway**, signed provider webhook processing, automatic bank/card refund execution or provider reconciliation.
- Email and WhatsApp notifications are not connected to production providers.
- Customer KYC document upload/verification, digital rental agreements/signatures, pickup/return inspections, vehicle maintenance/insurance workflows and multi-branch inventory are not complete.
- Taxi requests and dispatch exist, but driver shift scheduling, live GPS tracking and external dispatch integrations are not complete.
- Full Malayalam/English language QA, accessibility testing and an independent penetration/security review remain outstanding.
- The current test suite is not a substitute for end-to-end testing with real provider sandboxes and real role accounts.

## Deployment and rollback controls

- Changes should be delivered through reviewable pull requests with green CI before merge to `main`.
- Vercel automatically deploys the connected production branch. Verify the resulting deployment is `READY` and aliases the production domain before announcing a release.
- Keep the previous known-good Vercel deployment available as a rollback candidate; do not overwrite production environment secrets during ordinary feature releases.
- Keep `MONGODB_URI`, `SESSION_SECRET`, administrator bootstrap/reset tokens and any future payment/provider credentials private.
- Remove the one-time `ADMIN_BOOTSTRAP_TOKEN` from the running environment after first-admin setup.
- Never paste credentials, customer documents or payment secrets into GitHub issues, commits or chat.
