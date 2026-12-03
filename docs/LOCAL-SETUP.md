# DriveGo local setup

## Requirements
- Node.js 20+
- MongoDB Atlas or another MongoDB replica-set deployment with transaction support
- A private, random session secret and one-time administrator bootstrap token

## Configure
1. Copy .env.example to .env locally, or configure the same variables as private environment secrets in your host.
2. Set MONGODB_URI to the database URI for a replica-set/transaction-capable MongoDB deployment.
3. Set SESSION_SECRET to a random secret (at least 32 characters).
4. Set ADMIN_BOOTSTRAP_TOKEN to a separate random one-time secret.
5. Do not commit .env, database credentials, payment secrets or bootstrap tokens.

## Run locally
    npm install
    npm start

Open /admin/setup once and create the first administrator using the configured bootstrap token. After the first admin exists, the setup page redirects to /admin/login and the API refuses further bootstrap attempts. Remove ADMIN_BOOTSTRAP_TOKEN from the running environment after initial setup.

The administrator can create rental agents and taxi drivers in the admin dashboard. Agent accounts sign in at /agent/login; driver accounts sign in at /driver/login. Customers register/sign in through the customer login page, browse /fleet, request a taxi at /taxi, and view their account at /account.

## Operational notes
- Vehicle reservation creation uses MongoDB transactions. Standalone MongoDB without replica-set transaction support is not suitable for production bookings.
- The payment ledger records receipts/refunds for reconciliation; it does not connect to a live card processor or execute bank transfers.
- Taxi fares and driver assignments are entered by operations staff. Live GPS dispatch, shift scheduling and driver location tracking are not implemented.
- Customer-entered booking identity is tied to the authenticated customer account. Agent-entered bookings remain unclaimed until a customer identity-verification/claim workflow is implemented.
- Use HTTPS in production. Configure a durable MongoDB backup/restore plan, monitoring, email/SMS delivery, payment provider, legal terms, privacy policy, and domain before accepting real customers.
- Keep the feature branch and draft PR unmerged until the full integration, browser, security and operational acceptance tests are complete.
