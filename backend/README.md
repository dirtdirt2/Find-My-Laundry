# Find My Laundry API

Express 5 + MySQL 8 backend. See [`../BACKEND-MYSQL-QUICK-START.md`](../BACKEND-MYSQL-QUICK-START.md) for local setup, Railway deployment, API endpoints, and Git workflow.

## Folder structure

```text
backend/
├── database/
│   ├── migrations/
│   │   └── 002_add_laundry_shop_details.js
│   └── schema.sql
├── scripts/
│   └── init-db.js
├── src/
│   ├── config/
│   │   └── env.js
│   ├── db/
│   │   ├── init.js
│   │   └── pool.js
│   ├── middleware/
│   │   └── error-handler.js
│   ├── routes/
│   │   ├── auth.routes.js
│   │   └── shops.routes.js
│   ├── utils/
│   │   ├── otp.js
│   │   └── password.js
│   ├── app.js
│   └── server.js
├── tests/
│   └── security-utils.test.js
├── .env.example
├── package.json
└── railway.json
```

## Local commands

```powershell
Copy-Item .env.example .env
npm install
npm run db:init
npm test
npm run dev
```

Create the local MySQL database before running the initializer. The backend requires Node.js 22.13+ and a running MySQL server.

## Laundry shop details API

`GET /api/shops/:id` returns the active shop's listing fields plus:

- `phone`: public shop phone number, or `null` if it has not been added.
- `servicePricing`: active services with `name`, numeric `price`, and `unit`.
- `operatingHours`: configured days (`dayOfWeek` uses `0` for Sunday through `6` for Saturday), opening/closing times, and `isClosed`.
- `reviewSummary`: average rating and total visible review count. `averageRating` is `null` until reviews exist.
- `reviews`: up to the 10 most recent visible reviews.

The detail fields are read from `laundry_shop_services`, `laundry_shop_hours`, and `laundry_shop_reviews`; no detail or review examples are seeded. Fresh databases receive the current schema through `npm run db:init`. For databases initialized before this change, `npm run db:init` applies the pending migrations, including the shop detail schema migration.

## Security notes

- All database values are passed as SQL parameters.
- Passwords are hashed with Node.js `scrypt`.
- OTPs are hashed before being saved.
- OTPs are short-lived and limited to five incorrect attempts.
- Console OTP delivery is development-only. Production registration stays disabled until an email provider is configured.
- Never commit `.env` or real credentials.
