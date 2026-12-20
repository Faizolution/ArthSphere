# ArthSphere

**Multi-tenant SMB Financial Management & 13-Week Cash-Flow Intelligence Platform**

ArthSphere helps small and mid-sized businesses track receivables, payables, operating expenses, GST exposure, bank reconciliation, and 13-week probabilistic cash-flow forecasts — with **exact integer-paise arithmetic** (`₹1.00 = 100 paise`) to prevent floating-point rounding drift.

![CI Pipeline](https://github.com/Faizolution/ArthSphere/actions/workflows/ci.yml/badge.svg)

---

## Key Features

- **Multi-Tenant Organizations & RBAC** — Atomic user + business provisioning with role-based access control (`OWNER`, `ADMIN`, `MEMBER`, `VIEWER`), JWT access tokens, rotating refresh tokens with reuse detection, and immutable audit logs.
- **Exact Integer-Paise Accounting Ledger** — Server-derived totals and strict lifecycle invariants across:
  - **Customers & Suppliers** (soft deactivation, GSTIN validation, tenant-scoped uniqueness)
  - **Invoices & Payment Receipts** (`DRAFT → ISSUED → PARTIALLY_PAID → PAID` / `CANCELLED`, idempotent payments, GST tax invoice PDF generation with embedded NPCI UPI QR codes)
  - **Supplier Bills & Payments** (`DRAFT → RECEIVED → PARTIALLY_PAID → PAID` / `CANCELLED`, idempotent retries, cross-bill conflict detection)
  - **Operating Expenses** (`UNPAID → PAID` / `CANCELLED`, category aggregation)
- **Authoritative Working-Capital & GST Summary** — Real-time cash balance, safety-threshold headroom, AR/AP aging buckets (`Current`, `1–30`, `31–60`, `61+` days), and Output GST vs. Input Tax Credit (ITC) net payable.
- **13-Week Cash-Flow Forecasting & ML Service** — Probabilistic P10 / P50 / P90 cash-flow projections via a Python **FastAPI + scikit-learn** microservice (with automatic Node.js fallback if offline), What-If scenario simulations, statistical expense anomaly detection, smart category suggestions, and closed-loop forecast accuracy (MAPE) tracking.
- **Automation, Payments & Open Banking** — Recurring rules, scheduled payment reminders (`node-cron` / BullMQ + Redis), CSV bank statement reconciliation, Razorpay payment links & HMAC-verified webhooks, and Plaid Sandbox / Setu Account Aggregator (AA v2) integrations.
- **Reports, Caching & Real-Time Updates** — P&L, Direct Cash Flow, and GST reports exported as **CSV, Excel (`.xlsx`), and PDF**; Redis cache-aside with in-memory fallback and instant invalidation; real-time Server-Sent Events (SSE) for payment updates.
- **Interactive API Docs** — Built-in Swagger UI at `/api/docs` and OpenAPI 3.0.3 spec at `/api/docs.json`.

---

## Architecture

```mermaid
flowchart LR
    U["Browser / User"] --> FE["Frontend (React 19)\n:3000"]
    U --> DB["Dashboard (React 18 + MUI)\n:3001"]
    DB --> API["Backend API (Node 22 + Express 5)\n:3002"]
    FE --> API
    API --> MONGO[("MongoDB 7.0\n(Replica Set rs0)")]
    API --> REDIS[("Redis 7.4\nCache & Queues")]
    API --> ML["ML Service (FastAPI + scikit-learn)\n:8001"]
    API --> MINIO[("MinIO (S3-compatible)\n:9000 / :9001")]
```

---

## Tech Stack

| Layer | Technologies |
|---|---|
| **Marketing Frontend** | React 19, React Router 7, Axios, Bootstrap, Jest / React Testing Library |
| **Financial Dashboard** | React 18, Material UI (MUI), Chart.js (`react-chartjs-2`), React Router 6, Axios |
| **Backend API** | Node.js 22, Express 5, Mongoose 9, Zod, JWT + `bcryptjs`, Helmet, Rate Limiting, `pdfkit`, `qrcode`, `exceljs`, `csv-parse`, `bullmq`, `ioredis`, `node-cron`, `nodemailer`, Swagger UI |
| **ML Service** | Python 3.13, FastAPI, Uvicorn, scikit-learn, Pandas, NumPy, Pydantic, Pytest |
| **Infrastructure** | Docker & Docker Compose, MongoDB 7.0, Redis 7.4, MinIO, Nginx, GitHub Actions CI |

---

## Repository Structure

```text
ArthSphere/
├── Backend/               # Express 5 REST API, Mongoose models, services, jobs, queues, tests
│   ├── docs/              # OpenAPI 3.0.3 spec & financial data model invariants
│   ├── middleware/        # Auth, business context, RBAC, sanitization & rate limiting
│   ├── model/ & schemas/  # Multi-tenant ledger, auth, automation & forecast collections
│   ├── routes/            # REST endpoints (auth, ledger, invoices, bills, reports, etc.)
│   ├── services/          # Business logic, PDF/QR, exports, forecasting, reconciliation
│   ├── scripts/           # Idempotent demo data seeder (seedDemoData.js)
│   └── tests/             # Node native test runner suite (15 files)
├── dashboard/             # React 18 + MUI working-capital terminal (port 3001)
├── frontend/              # React 19 landing page & interactive cash-flow sandbox (port 3000)
├── ml-service/            # Python FastAPI forecasting, anomaly & categorization service (port 8001)
├── scripts/               # MongoDB backup scripts (.ps1 and .sh)
├── .github/workflows/     # GitHub Actions CI pipeline (ci.yml)
└── docker-compose.yml     # Full multi-service container stack
```

---

## Quick Start (Local Development)

### Prerequisites
- **Node.js 22+** and `npm`
- **Python 3.13+** (for the optional ML service)
- **MongoDB** (Atlas URI or local MongoDB 7.0)
- **Redis** *(optional — falls back to in-memory cache automatically)*

### 1. Configure Environment Variables

Copy the example templates and fill in your values (never commit `.env` files):

```powershell
# PowerShell
Copy-Item Backend\.env.example Backend\.env
Copy-Item dashboard\.env.example dashboard\.env
Copy-Item frontend\.env.example frontend\.env
```

Minimum required in `Backend/.env`:
```env
PORT=3002
NODE_ENV=development
MONGO_URL=<your-mongodb-connection-string>
JWT_SECRET=<random-string-at-least-32-characters>
FRONTEND_URL=http://localhost:3000
DASHBOARD_URL=http://localhost:3001
```

Optional integrations in `Backend/.env`: `REDIS_URL`, `ML_SERVICE_URL`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `SMTP_*`, `PLAID_*`, and `SETU_*`.

### 2. Install Dependencies

```powershell
# Backend
cd "Backend"
npm install

# Dashboard
cd "..\dashboard"
npm install

# Frontend
cd "..\frontend"
npm install

# ML Service (optional)
cd "..\ml-service"
python -m venv .venv
.\.venv\Scripts\pip install -r requirements.txt
```

### 3. Run the Services

Open a separate terminal for each service:

| Service | Command | URL |
|---|---|---|
| **Backend API** | `cd Backend` → `npm start` | http://localhost:3002 (Docs: `/api/docs`) |
| **Dashboard** | `cd dashboard` → `npm start` | http://localhost:3001 |
| **Frontend** | `cd frontend` → `npm start` | http://localhost:3000 |
| **ML Service** *(optional)* | `cd ml-service` → `.\.venv\Scripts\uvicorn.exe app:app --host 127.0.0.1 --port 8001` | http://127.0.0.1:8001/health |

### 4. Seed Demo Data *(optional)*

1. Sign up and create a business in the Dashboard (`http://localhost:3001`).
2. Run:
   ```powershell
   cd Backend
   npm run seed:demo
   ```
   This idempotently seeds customers, suppliers, invoices (with late payments), supplier bills, operating expenses (including an anomaly outlier), recurring rules, a historical forecast snapshot, and audit log entries.

---

## Quick Start (Docker Compose)

Runs MongoDB (replica set `rs0`), Redis, MinIO, ML Service, Backend, Dashboard, and Frontend together:

```bash
docker compose up --build
```

| Service | URL |
|---|---|
| Frontend | http://localhost:3000 |
| Dashboard | http://localhost:3001 |
| Backend API / Swagger UI | http://localhost:3002 / http://localhost:3002/api/docs |
| ML Service | http://localhost:8001/health |
| MinIO Console | http://localhost:9001 |

---

## API Overview

Full interactive documentation is available at `http://localhost:3002/api/docs` (spec in `Backend/docs/openapi.yaml`).

| Prefix | Purpose |
|---|---|
| `/api/health` | Service, MongoDB topology, cache, and ML service readiness |
| `/api/auth` | Register, login, refresh token rotation, logout, `/me`, business context |
| `/api/businesses` | Multi-org creation, settings, legacy paise conversion, `/members` RBAC |
| `/api/customers` & `/api/suppliers` | Counterparty CRUD & soft deactivation |
| `/api/invoices` | Invoice lifecycle, idempotent payment receipts, PDF + UPI QR, payment links |
| `/api/supplier-bills` | Bill lifecycle & idempotent supplier payments |
| `/api/operating-expenses` | Expense tracking, settlement & category breakdown |
| `/api/ledger` | Authoritative cash balance, AR/AP aging & GST summary |
| `/api/forecast` | 13-week P10/P50/P90 forecast, What-If simulator, anomalies, category suggestion, snapshots |
| `/api/reports` | P&L, cash-flow, and GST reports + CSV / XLSX / PDF exports |
| `/api/automation` & `/api/reconciliation` | Recurring rules, reminders & CSV bank statement matching |
| `/api/open-banking` & `/api/webhooks` | Plaid / Setu AA bank sync & HMAC-verified Razorpay webhooks |
| `/api/events` & `/api/audit-logs` | Real-time SSE stream & RBAC-protected audit trail |

### ML Service Endpoints (`:8001`)
- `GET /health`
- `POST /predict/cashflow-13w`
- `POST /detect/anomalies`
- `POST /suggest/expense-category`

---

## Testing & Verification

```bash
# Backend (15 test suites via Node native test runner)
cd Backend && npm test

# Validate OpenAPI spec
cd Backend && node -e "require('yamljs').load('docs/openapi.yaml'); console.log('OpenAPI YAML valid')"

# ML Service
cd ml-service && pytest -v test_ml_service.py

# Dashboard tests & production build
cd dashboard && CI=true npm test -- --watchAll=false && CI=true npm run build

# Frontend tests & production build
cd frontend && CI=true npm test -- --watchAll=false && CI=true npm run build
```

All suites, production builds, OpenAPI validation, and `docker compose config -q` run automatically via GitHub Actions on pushes and pull requests to `main` / `master`.

---

## Database Backups

MongoDB backup scripts are provided under `scripts/`:
- **Windows (PowerShell):** `.\scripts\backup-mongo.ps1`
- **Linux / macOS:** `./scripts/backup-mongo.sh`

---

## Documentation

- [Financial Data Model & Accounting Invariants](Backend/docs/financial-data-model.md)
- [OpenAPI 3.0.3 Specification](Backend/docs/openapi.yaml)

---

## Security Notes

- Never commit `.env` files or API secrets; `.gitignore` protects `**/.env` and allows only `*.env.example`.
- All monetary values use server-validated safe integers (paise), preventing client-side total tampering and floating-point precision errors.
- Includes Helmet headers, strict CORS allowlisting, request payload caps (`256kb`), input sanitization, auth/API rate limiters, rotating refresh tokens with reuse revocation, and HMAC webhook signature verification.
- Legacy stock-trading prototype endpoints (`/allHoldings`, `/allPositions`, `/newOrder`) are disabled by default in production unless `ENABLE_LEGACY_TRADING_ROUTES=true`.
