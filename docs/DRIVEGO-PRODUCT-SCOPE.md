# DriveGo Rentals — Product Scope and Delivery Plan

> Working brand only. Replace with the approved company name, logo and domain before public launch.

## Product goal
Build an independent car-rental and taxi-booking platform with a public customer experience and secure role-based operations portals. This project is separate from DAR ERP.

## Agreed product areas

### Customer portal
- Account registration, sign-in, sign-out and profile.
- Browse searchable/filterable vehicles with images, specifications and transparent rates.
- Rental periods: daily, weekly and monthly.
- Pickup/return date, time and location selection.
- Booking request, status tracking, rental history and payment history.
- Taxi booking request and trip status.
- Customer consent controls for optional location sharing.

### Admin portal
- Secure admin authentication and role/permission controls.
- Vehicle catalogue, images, categories, rates, availability and maintenance blocks.
- Rental plans and pricing rules.
- Booking approval, assignment, cancellation and completion.
- Customer and agent management.
- Taxi fleet/service/operator management.
- Payment ledger, balances, refunds and reconciliation records.
- Commission rules, approvals, settlements and reports.
- Audit trail and operational reports.

### Rental-agent portal
- Agent accounts created or approved by an administrator.
- Automatically generated unique Agent ID.
- Agent-only dashboard and permitted customer/booking access.
- Create bookings for new or existing customers.
- Availability checks shared across all agents to prevent overlapping reservations.
- Booking status and payment visibility according to permissions.
- Commission statement and booking-performance history.
- Admin reassignment of bookings with an audit record.

### Commission policy agreed
- Commission is earned on completed rental bookings.
- Admin configures each agent's rate as a percentage or fixed amount.
- Commission lifecycle: pending → approved → paid (with reversal/adjustment records for cancelled or refunded cases).
- Agents see only their own commission; admins see agent-wise totals and settlement history.

### Taxi operations
- Taxi booking intake and dispatch.
- Operator/driver assignment.
- Trip lifecycle and customer-visible status.
- Separate taxi fare and settlement records; do not calculate rental-agent commission on taxi trips unless a later policy explicitly enables it.

## Core business rules
1. A vehicle cannot be confirmed for overlapping active rental periods.
2. Availability must be checked again on the server when a booking is confirmed; browser checks are informational only.
3. Booking status changes are permission-checked and audited.
4. Only completed, eligible rental bookings create commission entries.
5. Commission calculations use a stored booking-price snapshot and the commission rule snapshot active at completion.
6. Payment records are separate from booking status; a booking is not marked paid merely because it is completed.
7. Customer location sharing is off by default and requires explicit, revocable consent.
8. Customer, agent and admin data access is enforced on the server, not just hidden in the UI.
9. Monetary amounts store currency and use decimal-safe calculations; default business currency is AED until confirmed.
10. Production credentials and payment-provider secrets are environment-managed and never committed.

## Suggested technical direction
- Keep the existing independent `Jubindgeorge/RentACar` repository as the starting codebase; do not touch DAR ERP.
- Preserve the existing Express/Mongoose foundation initially, while hardening authentication, authorization, booking conflict protection and persistent sessions.
- Use MongoDB Atlas with least-privilege database credentials.
- Deploy only after production secrets, database access, email/payment providers, backups and monitoring are configured.
- Payment gateway remains unselected; implement payment records and provider abstraction before enabling live collection.

## Delivery gates

### Gate 1 — secure foundation
- [x] Add first-admin bootstrap, password-hashed admin sign-in, and server-side admin session authorization. Additional admin roles/permissions remain to be built.
- [ ] Enforce customer ownership on booking read/status routes.
- [x] Add agent role, agent profile, password login and unique Agent ID.
- [ ] Add server-side validation, rate limiting, CSRF protection and durable session storage.
- [ ] Add full integration tests for authorization boundaries and booking conflicts (current tests are schema/route smoke tests).

### Gate 2 — rental operations
- [x] Add daily/weekly/monthly plan records and configurable duration/discount calculation. Customer/agent UI pricing confirmation still needs end-to-end verification.
- [ ] Agent booking creation and admin assignment/reassignment.
- [x] Add transactional vehicle write-lock and overlap check for customer and agent booking creation. Requires MongoDB replica-set transactions in deployed environment.
- [ ] Booking lifecycle, extensions, returns and cancellation rules.
- [x] Add receipt ledger, partial/full balance tracking and full-refund reconciliation endpoint. Deposits, gateway settlement and external-provider verification remain.

### Gate 3 — commissions and taxi
- [x] Add percentage/fixed rules, booking snapshots and completion-triggered commission ledger.
- [x] Add approval/payout states, transition validation and audit events. Paid-commission adjustment workflow remains.
- [x] Add taxi request intake, driver accounts with generated IDs, driver sign-in, assigned-trip dashboard, driver status updates, and admin fare/driver assignment. Live dispatch/GPS and shift scheduling remain.
- [ ] Reports for fleet utilization, revenue, receivables and agent performance.

### Gate 4 — customer experience and launch
- [x] Add initial customer account, booking/payment history and taxi request pages. Search/filter, responsive QA and full account/profile experience remain.
- [ ] Notifications and booking documents.
- [ ] Arabic/English and RTL readiness if required.
- [ ] Accessibility, security, regression and end-to-end testing.
- [ ] Production database, payment gateway, email/SMS, backups, monitoring and rollback verified.
- [ ] Final company branding, domain and production deployment.

## Launch blockers to confirm before accepting real bookings
- Legal company name, approved logo and domain.
- Operating country/cities and rental terms.
- Payment provider and merchant account.
- Insurance/deposit/driver eligibility rules and required customer documents.
- Privacy policy, location-sharing notice and retention policy.
- Production database and service credentials, configured privately by the owner.

## Implementation status on `feature/drivego-platform-foundation`\n\nThe branch now contains the first delivery increment for agent and driver accounts, MongoDB-backed sessions, admin bootstrap/login, transactional rental booking creation, configurable rental plans, payment receipts/refunds, taxi request intake/dispatch controls, customer account history pages, and an expanded admin dashboard. These additions have been committed to the feature branch and are not merged or deployed. The repository CI workflow has been expanded, but no successful workflow run or live MongoDB integration test has yet been observed; treat runtime behavior as unverified until CI and replica-set tests pass.\n\n## Current repository baseline
The repository already has an Express/Mongoose application, customer registration/login, a basic vehicle catalogue, booking requests, an admin API and an admin dashboard. These are a starter baseline, not a finished production platform. Existing documentation explicitly identifies incomplete authentication/session hardening and production setup; the delivery gates above must be completed and tested before launch.
