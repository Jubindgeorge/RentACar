# DriveGo local setup

## Requirements

- Node.js 20.19+ and npm 10+.
- MongoDB Atlas or another MongoDB replica-set deployment with transaction support.
- A private session secret and a separate one-time administrator bootstrap token.

## Configure

1. Copy `.env.example` to `.env`.
2. Set `MONGODB_URI` to a database URI for a replica-set/transaction-capable MongoDB deployment.
3. Set `SESSION_SECRET` to a unique random secret of at least 32 characters.
4. Set `ADMIN_BOOTSTRAP_TOKEN` to a separate random secret.
5. Keep `.env`, database credentials, payment secrets and bootstrap tokens out of Git.

## Run

```sh
npm ci
npm start
```

Open `http://localhost:3000`. The API readiness endpoint is `/api/health`.

Open `/admin/setup` once and create the first administrator using the configured bootstrap token. After the first admin exists, the setup page redirects to `/admin/login` and the API refuses additional bootstrap attempts. Remove `ADMIN_BOOTSTRAP_TOKEN` from the running environment after setup.

Administrators can create rental agents and drivers, and manage lender applications and vehicle approvals. Agent accounts sign in at `/agent/login`; drivers sign in at `/driver/login`; car lenders apply/sign in at `/lender/login` and manage their vehicles at `/lender/dashboard`. Customers register/sign in through `/users/login`, browse `/fleet`, request a taxi at `/taxi`, and view their account at `/account`.

## Operational notes

- Reservation creation uses MongoDB transactions. Standalone MongoDB without replica-set transaction support is not suitable for booking operations.
- Agent-created bookings use a one-time claim code. The customer must register/sign in using the matching booking email before claiming.
- Customer passwords are bcrypt-hashed. Authentication rotates the session ID; sessions are stored in MongoDB with expiry.
- Admin, agent and driver APIs enforce server-side role and active-account checks.
- The payment ledger records receipts/refunds for reconciliation. It does not connect to a card processor or execute refunds with a bank/payment provider.
- Taxi requests and dispatch are operational workflows; there is no live GPS tracking, shift scheduling or external dispatch integration.
- Use HTTPS in production. Configure backups and restore drills, monitoring, email/WhatsApp delivery, a payment provider, domain, legal terms and privacy policy before accepting real customers.
