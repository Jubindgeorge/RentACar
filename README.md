# DriveGo Rentals

DriveGo Rentals is an Express + MongoDB rental and taxi platform with customer, rental-agent, driver, car-lender and administrator portals. The main branch is deployed to Vercel production. The platform includes core booking, payment-ledger, commission, lender marketplace and taxi workflows; see the release-readiness document for features that still need real provider credentials, QA or owner decisions.

## Requirements

- Node.js **20.19 or newer**.
- MongoDB replica set or Atlas cluster with transaction support.
- A private session secret and one-time administrator bootstrap token.

## Local setup

1. Copy `.env.example` to `.env`.
2. Set `MONGODB_URI` to a transaction-capable MongoDB connection string.
3. Set `SESSION_SECRET` to a unique random value (32+ characters).
4. Set `ADMIN_BOOTSTRAP_TOKEN` to a separate random one-time value.
5. Install and start:

```sh
npm ci
npm start
```

Open `http://localhost:3000`. Visit `/admin/setup` once to create the first administrator. After setup, remove `ADMIN_BOOTSTRAP_TOKEN` from the running environment. The setup endpoint refuses to create a second administrator.

## Portals

- Customer: `/login`, `/fleet`, `/taxi`, `/account`.
- Rental agent: `/agent/login`, `/agent/dashboard`.
- Car lender: `/lender/login`, `/lender/dashboard` (registration, verification, vehicle submissions and payout history).
- Driver: `/driver/login`, `/driver/dashboard`.
- Administrator: `/admin/login`, `/admin/dashboard`.

## Core API areas

- Public: `GET /api/health`, `GET /api/cars`, `GET /api/rental-plans`, `POST /api/taxi-rides`.
- Customer: registration/sign-in under `/users`; booking, claim, payment history and taxi history under `/api/my`.
- Agent: `/api/agents/login`, `/api/agents/me`, `/api/agents/bookings`; administration under `/api/agents/admin`.
- Driver: `/api/drivers/login`, `/api/drivers/me`, assigned-trip status updates under `/api/drivers/rides`.
- Car lender: `/api/lenders/register`, `/api/lenders/login`, owner-scoped vehicles/documents/bookings and payout history; administrator review under `/api/lenders/admin`.
- Administrator: session-based endpoints under `/api/admin`; first-admin bootstrap at `POST /api/admin/auth/bootstrap`.

Administrator and staff APIs use server-side role sessions, not a shared browser API key. Agent-created bookings receive a one-time claim code; the customer must sign in with the matching email to claim the booking.

## Verification

GitHub Actions runs:

- `npm ci` to verify the committed lockfile.
- `npm audit --audit-level=high`.
- Unit/source regression tests and JavaScript syntax checks.
- MongoDB replica-set integration tests, including transactional booking conflict handling and HTTP workflows across customer, agent, admin and driver portals.

## Current limitations before a real launch

- Payments are recorded in a ledger after funds are received/verified elsewhere. There is **no live card/payment gateway**, provider webhook, or automatic bank/card refund integration.
- Email and WhatsApp delivery are not connected to production providers.
- Customer document storage/verification, digital rental agreements/signatures, vehicle pickup/return inspections, maintenance/insurance workflows, multi-branch operations and Arabic/RTL QA remain unfinished.
- The HTTP integration suite is not a substitute for full cross-browser visual/accessibility testing or an independent security review.
- UAE VAT, rental terms, deposits, cancellation/refund policies, privacy notices and operating procedures require owner/accountant/legal approval.

## Render deployment

A Render Blueprint is provided in `render.yaml`. Before creating a production service, set `MONGODB_URI`, verify the database network/access policy, and confirm the selected Render plan supports the required uptime and networking. Keep the service on a reviewed, approved branch. Do not merge or deploy this draft PR without owner approval.

Never commit `.env`, database credentials, payment secrets, bootstrap tokens or customer documents.
