# Kivo Basket API

Express 5 + MongoDB (Mongoose) + Cloudinary backend for the Kivo Basket admin dashboard (`dashboard/m`).
The storefront (`frontend/Kivo-Basket-`) uses the public routes below; every `/api/admin` route except login requires the admin login.

## Setup

```bash
cp .env.example .env      # fill in MONGODB_URI (with /kivobasket as the database), JWT_SECRET, CLOUDINARY_*, SEED_ADMIN_*
npm install
npm run seed              # cities, 61 Karachi delivery areas, default settings, admin account (safe to re-run)
npm run dev               # http://localhost:5000/api/health
```

- Products, categories, bundles and promo codes start empty: add them in the dashboard.
- `npm run admin:reset-password` sets the admin password from `SEED_ADMIN_PASSWORD` (use it if you change or forget it).

Dashboard: set `VITE_API_URL=http://localhost:5000` in `dashboard/m/.env`, then `npm run dev` there.
The backend's `CORS_ORIGINS` must include the dashboard and storefront addresses (defaults `http://localhost:5173`, `http://localhost:5174`). The storefront reads `VITE_API_URL` from `frontend/Kivo-Basket-/.env`.

## Structure

```
src/
  server.js            start: connect DB, listen, graceful shutdown
  app.js               express app: helmet, cors, json, rate limit, routes, errors
  config/              env, db, cloudinary
  models/              Mongoose schemas (one per collection)
  serializers/         DB documents -> the exact JSON the dashboard reads (snake_case, +92 phones)
  validators/          zod schemas for every request
  middlewares/         auth (JWT), validate, error handler, rate limits, multer upload
  services/            business logic (orders, payments, stock, catalog, promos, stats…)
  controllers/admin/   thin: request -> service -> JSON
  routes/admin/        every dashboard route in one file
  utils/               ApiError, constants, phone, slug, pagination, response
  seed/                seed.js + locations.json (cities & delivery areas), resetAdminPassword.js
```

Responses are plain JSON (no envelope), in the shapes the dashboard reads.
Errors are `{ message, code, details? }` with a 4xx/5xx status. Money is whole rupees.

## Public endpoints (storefront, no login)

| Method | Path | Does |
|---|---|---|
| GET | `/api/catalog` | Live categories, products with variants, bundles, delivery areas and settings, in the storefront's own shape |
| POST | `/api/promo/validate` | `{ code, subtotal }` → valid + discount, or the reason it isn't |
| POST | `/api/orders` | Checkout. Re-prices from the database, reserves stock, returns the real `KVO-` number and totals. Send `idempotencyKey` to make retries safe |
| GET | `/api/orders/:orderNumber?phone=` | Tracking; the phone must match |
| POST | `/api/contact-messages` | Contact form → dashboard Messages |

Orders, contact messages and tracking are rate limited per device.

## Admin endpoints (all under `/api/admin`)

| Area | Routes |
|---|---|
| Auth | `POST /login` → `{ token, user }` · `GET /me` · `PATCH /me/password` |
| Overview | `GET /stats?from=YYYY-MM-DD&to=YYYY-MM-DD` (Pakistan days) |
| Orders | `GET /orders?status=&area=&payment=&slot=&q=&page=` · `GET /orders/:id` (id or KVO number) · `PATCH /orders/:id/status` · `DELETE /orders/:id` · `GET /orders/:id/packing-slip` |
| Payments | `PATCH /payments/:id` `{ status: verified \| rejected \| collected, note }` |
| Products | `GET/POST /products` · `GET/PATCH/DELETE /products/:id` (DELETE is permanent; hide with `is_active`) · `POST /products/:id/variants` |
| Variants & stock | `GET /variants` · `PATCH/DELETE /variants/:id` · `PATCH /variants/:id/stock` · `POST /variants/bulk-price` · `GET /stock-movements` |
| Categories & bundles | `GET/POST /categories`, `PATCH/DELETE /categories/:id` (`{ move: 'up' \| 'down' }` reorders) · `GET/POST /bundles`, `PATCH/DELETE /bundles/:id` |
| Images | `POST /uploads` (multipart field `file`) → Cloudinary `{ url }` |
| Promo codes | `GET/POST /promo-codes` · `PATCH /promo-codes/:id` |
| Delivery areas | `GET /delivery-areas` → `{ cities, areas }` · `POST /delivery-areas` · `PATCH /delivery-areas/:id` |
| Messages | `GET /contact-messages?status=&topic=` · `PATCH /contact-messages/:id` |
| Settings | `GET /settings` · `PATCH /settings` |

DELETE deactivates bundles and variants, but permanently removes categories (only when they have no products), products (with their variants and images) and orders (putting held stock back). There is one admin type with full access (reported to the dashboard as role `owner`).

## Order lifecycle

`placed → confirmed` (cash) or `placed → payment_pending` (wallet / Raast).
`payment_pending → confirmed` when the admin verifies the TID; rejecting it cancels the order.
`confirmed → packing → out_for_delivery → delivered`; cancelling (reason required) returns stock and the promo use.
Cash is marked collected automatically on `delivered`. Every change is logged in the order's history.
