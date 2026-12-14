# Find My Laundry API

Express 5 + MySQL 8 backend. See [`../BACKEND-MYSQL-QUICK-START.md`](../BACKEND-MYSQL-QUICK-START.md) for local setup, Railway deployment, API endpoints, and Git workflow.

## Folder structure

```text
backend/
├── database/
│   ├── migrations/
│   │   ├── 001_add_laundry_shop_coordinates.js
│   │   ├── 002_add_laundry_shop_details.js
│   │   ├── 003_add_admin_and_reviews.js
│   │   └── 004_add_reviews_and_laundry_orders.js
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
│   │   ├── admin.routes.js
│   │   ├── auth-session.routes.js
│   │   ├── auth.routes.js
│   │   ├── orders.routes.js
│   │   ├── reviews.routes.js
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

## Customer reviews

Reviews are visible in `GET /api/shops/:id`. Authenticated customers can:

- `GET /api/shops/:id/reviews/mine` to retrieve their review (`404` when none exists).
- `POST /api/shops/:id/reviews` with `{ "rating": 1, "comment": "..." }`.
- `PUT /api/shops/:id/reviews/mine` to edit their own rating and comment.
- `DELETE /api/shops/:id/reviews/mine` to remove their own review.

Ratings must be whole numbers from 1 to 5; comments are limited to 2,000 characters. The database enforces one review per customer per shop, and reviewer names are taken from the authenticated account.

## Laundry status tracking

- `GET /api/orders` returns only orders belonging to the authenticated customer.
- `POST /api/orders` lets an assigned shop owner or administrator register an order with `{ "shopId": 1, "customerId": "<user UUID>", "orderNumber": "FML-0001" }`; new orders start as `pending`.
- `PATCH /api/orders/:orderId/status` accepts `pending`, `washing`, or `ready_for_pickup` and is limited to the assigned shop owner or an administrator.

The customer orders page refreshes from the API every 30 seconds. Set `users.account_role` to `shop_owner` and link the account with `laundry_shops.owner_user_id` to grant shop status-update access; `admin` accounts may update any shop's order. Assign these elevated roles only through trusted administrative database access.

Customers do not place orders through the current frontend. A shop staff application or other trusted integration must call the authenticated order API when laundry is received; no sample orders are seeded.

## Security notes

- All database values are passed as SQL parameters.
- Passwords are hashed with Node.js `scrypt`.
- OTPs are hashed before being saved.
- OTPs are short-lived and limited to five incorrect attempts.
- Console OTP delivery is development-only. Production registration stays disabled until an email provider is configured.
- Never commit `.env` or real credentials.
