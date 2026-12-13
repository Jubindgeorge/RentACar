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
- Customer document storage/verification, digital rental agreements/signatures, vehicle pickup/return inspections, maintenance/insurance workflows, multi-branch operations and Malayalam/English accessibility QA remain unfinished.
- The HTTP integration suite is not a substitute for full cross-browser visual/accessibility testing or an independent security review.
- Kerala/India operating terms, applicable GST and other tax treatment, deposits, cancellation/refund policies, privacy notices and operating procedures require owner/chartered-accountant/legal approval.

## Vercel production deployment

The current production application is deployed on Vercel from the `main` branch. Keep `MONGODB_URI`, `SESSION_SECRET` and any one-time administrator bootstrap/reset tokens in private Vercel environment variables. Verify the MongoDB Atlas network policy and production health endpoint after each release. Do not expose secret values in logs, source control or chat. `render.yaml` is a legacy alternative configuration and is not the active production deployment.

Never commit `.env`, database credentials, payment secrets, bootstrap tokens or customer documents.
