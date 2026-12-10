# DriveGo Rentals — production release gates

## Current engineering state

- Core customer, agent, driver and administrator flows are implemented.
- Booking reservations use MongoDB transactions and are tested against a replica set.
- CI uses the committed lockfile with `npm ci`, checks high-severity dependency advisories, runs unit/source checks, and exercises the four-portal HTTP workflow against MongoDB.
- Payment records and refund status are ledger entries only; no funds are moved by the application.
- This branch is still under review in a draft pull request. It has not been approved for production deployment.

## Owner/provider inputs still required

1. **Payments:** choose a UAE-supported payment provider and supply sandbox credentials, webhook signing secret, merchant account details, refund rules and settlement requirements. Never use production credentials in CI.
2. **Email and WhatsApp:** choose the email service and WhatsApp Business/Meta provider, verify sending domains/numbers, supply templates and approved message wording.
3. **Business rules:** approve AED pricing, VAT treatment with the accountant, deposits, mileage, fuel, late fees, cancellation/refund policy, agent commission rules and driver compensation.
4. **Legal/privacy:** approve rental agreement, customer/driver terms, privacy notice, location-consent wording, identity-document retention and deletion policy, and incident escalation process.
5. **Documents/storage:** choose private object storage, access controls, encryption, file-size/type limits, malware scanning and retention policy before collecting Emirates ID, passport or driving-licence files.
6. **Operations:** confirm branches, fleet records, registration/insurance dates, maintenance blocks, operating hours, pickup/return checklists and staff roles.
7. **Production hosting:** provision MongoDB replica-set/Atlas, private secrets, domain, TLS, backups, monitoring and log retention. Run a restore drill and verify production network access.
8. **Acceptance:** perform full desktop/mobile browser testing, Arabic/RTL QA if required, accessibility checks and an independent security review.

## Deployment safety

- Keep the pull request in draft until the owner reviews the implementation and accepts the remaining scope.
- Render auto-deploy is disabled in the blueprint.
- Do not merge or deploy until the owner explicitly approves.
- Remove the one-time `ADMIN_BOOTSTRAP_TOKEN` after creating the first administrator.
- Never paste credentials, customer documents or payment secrets into GitHub issues, commits or chat.
