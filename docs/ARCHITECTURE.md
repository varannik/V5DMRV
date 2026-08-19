# MinRV Platform Architecture

> **MinRV** is an AI-powered Digital MRV (Monitoring, Reporting, and Verification) platform for carbon removal initiatives. It orchestrates and monitors carbon offset projects, providing real-time tracking, AI analytics, and verified carbon credits.

This document describes how the repository is structured, how components interact, and how data flows through the system.

---

## Table of Contents

1. [High-Level System View](#1-high-level-system-view)
2. [Repository Layout](#2-repository-layout)
3. [Tech Stack](#3-tech-stack)
4. [Request Flow](#4-request-flow)
5. [Authentication](#5-authentication)
6. [Frontend Architecture](#6-frontend-architecture)
7. [Backend Architecture](#7-backend-architecture)
8. [Data Model](#8-data-model)
9. [DQA Service](#9-dqa-service-anomaly-detection)
10. [External Integrations](#10-external-integrations)
11. [Frontend ↔ Backend Service Map](#11-frontend--backend-service-map)
12. [Deployment](#12-deployment)
13. [End-to-End MRV Workflow](#13-end-to-end-mrv-workflow)
14. [API Reference (Grouped)](#14-api-reference-grouped)
15. [Environment Variables](#15-environment-variables)
16. [Known Gaps & Legacy Code](#16-known-gaps--legacy-code)

---

## 1. High-Level System View

MinRV is **not a monolith**. It is three independently deployable applications plus ops config, wired together over HTTP.

```mermaid
flowchart TB
  subgraph Client["Browser"]
    UI[Next.js UI :3000]
  end

  subgraph Frontend["Frontend (Next.js 15)"]
    Pages[App Router Pages]
    Ctx[AuthContext + AppContext]
    APIClient[apiClient / schema.ts]
    NextAPI[Next.js API Routes<br>/api/chat, /api/methodology-details]
  end

  subgraph Backend["Backend (Express 5) :4000"]
    Security[Security Layer<br>DDoS, rate limit, helmet]
    AuthMW[authMiddleware]
    Routes[30+ Route Modules]
    Controllers[Controllers]
    Services[50+ Services]
  end

  subgraph DQA["DQA Service (FastAPI) :8000"]
    Heuristic[Heuristic Detector]
    Statistical[Statistical Detector]
    DL[LSTM Detector]
    Redis[(Redis Cache)]
  end

  subgraph External["External Services"]
    Cognito[AWS Cognito]
    S3[AWS S3]
    PG[(PostgreSQL / Supabase)]
    ISO[Isometric API]
    PURO[Puro / Verra Registries]
    Azure[Azure OpenAI]
  end

  UI --> Pages
  Pages --> Ctx
  Pages --> APIClient
  APIClient -->|"/api/*" rewrite| Routes
  Pages --> NextAPI
  NextAPI --> Azure

  Routes --> Security --> AuthMW --> Controllers --> Services
  Services --> PG
  Services --> S3
  Services --> Cognito
  Services --> ISO
  Services --> PURO
  Services --> DQA
  DQA --> Redis
```

| Layer | Location | Port | Role |
|-------|----------|------|------|
| **Frontend** | `/Frontend` | 3000 | UI, wizard, auth state, API client |
| **Backend** | `/Backend` | 4000 | REST API, business logic, security |
| **DQA** | `/DQA new` | 8000 | ML anomaly detection (optional sidecar) |
| **Ops** | root | — | PM2 (`ecosystem.config.js`), logs |

There is **no root `package.json`**. Each app has its own dependencies and scripts.

---

## 2. Repository Layout

```
minrv/
├── Frontend/              # Next.js 15 + React 19 + Ant Design
├── Backend/               # Express 5 API server (server.js entry)
├── DQA new/               # Python FastAPI anomaly detection
├── doc/                   # Documentation (this file)
├── logs/                  # Runtime logs
├── ecosystem.config.js    # PM2: backend :4000, frontend :3000
├── pm2-minrv.service      # systemd unit for PM2
└── AGENTS.md              # Project/agent conventions
```

### Backend Internal Structure

```
Backend/
├── server.js              # Entry point — security + route mounting
├── config/                # db, cognito, s3, aws
├── middleware/            # authMiddleware, cognitoHelper, errorHandler
├── routes/                # 34 route modules (HTTP surface)
├── controllers/           # Request handlers
├── service/               # Business logic (50+ modules)
│   └── calculation/       # Methodology engine, validation, formulas
├── db/                    # initDB + migrations
├── schemas/               # Registry YAML (puro.yml, etc.)
└── data/                  # Emission factors JSON
```

### Frontend Internal Structure

```
Frontend/src/
├── app/                   # Next.js App Router
│   ├── process/           # Main MRV wizard (center of product)
│   ├── login/, register/  # Auth pages
│   ├── portfolio/[token]/ # Public buyer portfolio
│   ├── services/          # apiClient + 26 API modules
│   ├── components/        # Sidebar, Header, StepProgress, Chat
│   └── api/               # Server-side Next routes (chat, methodology)
├── context/               # AuthContext, AppContext
└── routes/                # ProtectedRoute (role gating)
```

### DQA Service Structure

```
DQA new/
├── src/anomaly_detection/
│   ├── api/main.py              # FastAPI app (uvicorn :8000)
│   ├── services/anomaly_service.py
│   ├── core/                    # detectors + context_processor
│   ├── training/                # train_*.py, retraining_pipeline
│   ├── integrations/llm.py
│   └── config/settings.py
├── data/                        # thresholds, training CSVs, models
├── docker-compose.yml           # redis + anomaly-detection-api
├── Dockerfile
└── requirements.txt
```

---

## 3. Tech Stack

| Area | Technology |
|------|------------|
| **Frontend** | Next.js 15 (App Router), React 19, Ant Design 5, CSS Modules |
| **Backend** | Node.js, Express 5, ES modules, Bun-compatible |
| **Database** | PostgreSQL via Supabase (`pg` pool) |
| **Auth** | AWS Cognito (email/password) |
| **Storage** | AWS S3 (sensor CSVs, avatars) |
| **DQA** | Python 3.11, FastAPI, Redis, optional MLflow |
| **AI** | Azure OpenAI (chat assistant, validation recommendations) |
| **Process manager** | PM2 (production), systemd unit for auto-resurrect |
| **Containerization** | Docker (DQA service only) |

---

## 4. Request Flow

### 4.1 API Routing (Dev & Prod)

All backend calls go through a central client in `Frontend/src/app/services/schema.ts`:

- **Base URL**: `NEXT_PUBLIC_API_URL` or auto-detect:
  - Production: `https://minrv.4401.earth/api/`
  - Development: `http://localhost:4000/api/`
- **Headers**: `Authorization: Bearer <IdToken>` + static `x-api-key`
- **Auto-refresh**: Checks JWT expiry before each request; calls `POST /api/refresh-token` if needed

Next.js **rewrites** browser requests from `/api/*` → Express on port 4000 (configured in `Frontend/next.config.ts`). In production on a single host, PM2 runs both processes and Next proxies API traffic locally.

### 4.2 Request Pipeline (Backend)

Every request passes through a security stack before reaching routes:

1. DDoS detection (100 req/sec threshold)
2. Per-IP connection tracking (500/min)
3. Dynamic threat tracker (auto-block after 3 suspicious events)
4. Static IP/UA/path blocklists + attack regex patterns
5. Helmet (CSP, HSTS)
6. Rate limiting (`/api/` 500/15min, `/api/auth/` 30/15min)
7. `express-slow-down`, `hpp()`
8. Honeypot routes (`/admin`, `/.env`, etc.)
9. `authMiddleware` (on protected routes)
10. Controller → Service → DB / S3 / external API

On boot, `safeInitializeDatabase()` creates core tables and runs migrations.

### 4.3 Backend Layer Pattern

```
HTTP Request
    ↓
Route (routes/*.js)        — defines paths, applies middleware
    ↓
Controller (controllers/)  — parses req, sends res
    ↓
Service (service/)         — business logic, orchestration
    ↓
Data layer                 — PostgreSQL, S3, external APIs
```

**Example — uploading sensor CSV data:**

```
DataMappings.tsx → uploadCSV.ts → POST /api/measurements/upload-csv
  → measurementController → measurementService → PostgreSQL measurements table
                                              → optional S3 sync via s3Service
```

---

## 5. Authentication

### Auth Flow

```mermaid
sequenceDiagram
  participant User
  participant Login as /login
  participant AuthCtx as AuthContext
  participant API as apiClient
  participant BE as Express /api
  participant CG as AWS Cognito
  participant DB as PostgreSQL

  User->>Login: email + password
  Login->>API: POST /api/login
  API->>BE: login request
  BE->>CG: InitiateAuth
  CG-->>BE: IdToken, RefreshToken, AccessToken
  BE->>DB: lookup user_tenants by email
  BE-->>API: tokens + tenantId + roles
  API-->>AuthCtx: store in localStorage
  AuthCtx->>User: redirect to /process

  Note over API,BE: On each request: check JWT exp → POST /api/refresh-token if needed
  Note over API,BE: Authorization: Bearer IdToken + x-api-key header
```

### Key Behaviors

- Tokens stored in `localStorage` under `auth` and `jwttoken`
- `apiClient` auto-refreshes expired tokens via `POST /api/refresh-token`
- Public endpoints skip refresh: `login`, `register`, `forgot-password`, `reset-password`
- Backend `authMiddleware` decodes JWT (Cognito or legacy Azure AD), then enriches from `user_tenants` (tenant_id, role)
- Access token lifetime: ~1 hour; refresh token: ~5 days

### Roles

| Role | Description |
|------|-------------|
| `Analyst` | Data analysis and validation |
| `ProjectManager` | Project management |
| `SuperAdmin` | Full platform access |
| `TenantAdmin` | Tenant-level administration |
| `Viewer` | Read-only access |

### Key Auth Files

| File | Purpose |
|------|---------|
| `Frontend/src/context/AuthContext.tsx` | Auth state, timers, redirects |
| `Frontend/src/routes/ProtectedRoute.tsx` | Role-based route gating |
| `Frontend/src/app/services/api/login.ts` | Login, forgot/reset password |
| `Backend/service/userService.js` | Cognito integration |
| `Backend/middleware/authMiddleware.js` | JWT decode + DB enrichment |
| `Backend/config/cognitoConfig.js` | Cognito pool/client config |

---

## 6. Frontend Architecture

### 6.1 App Router Pages

| Route | File | Role |
|-------|------|------|
| `/` | `Frontend/src/app/page.tsx` | Marketing landing |
| `/login` | `Frontend/src/app/login/page.tsx` | Cognito email/password login |
| `/register` | `Frontend/src/app/register/page.tsx` | Sign-up + OTP |
| `/process` | `Frontend/src/app/process/page.tsx` | Main MRV wizard |
| `/process/LCA` | `Frontend/src/app/process/LCA/page.tsx` | LCA sub-route |
| `/process/compliance` | `Frontend/src/app/process/compliance/page.tsx` | Compliance UI |
| `/process/diagnostics` | `Frontend/src/app/process/diagnostics/page.tsx` | Methodology diagnostics |
| `/carbon-data-management` | `Frontend/src/app/carbon-data-management/page.tsx` | Carbon data hub |
| `/stakeholder-review` | `Frontend/src/app/stakeholder-review/page.tsx` | Stakeholder review |
| `/subscription` | `Frontend/src/app/subscription/page.tsx` | Subscription (bare layout) |
| `/portfolio/[token]` | `Frontend/src/app/portfolio/[token]/page.tsx` | Public buyer portfolio (no auth) |

### 6.2 Layout & Providers

Root layout (`Frontend/src/app/layout.tsx`) wraps children in `Providers.tsx`, which nests:

```
AuthProvider
  └── AppContextProvider
        └── Ant Design ConfigProvider + Registry
              └── LayoutWrapper (route-aware chrome)
```

The layout wrapper picks one of four chrome modes:

| Route pattern | Layout |
|---------------|--------|
| `/`, `/login`, `/register` | Minimal (no sidebar) |
| `/landingpage`, `/subscription` | Full-bleed landing |
| `/portfolio/:token` | Dark bare (public, no auth) |
| Everything else | `ProtectedRoute` + sidebar + header + chat |

### 6.3 Main UI Components

| Component | Path | Purpose |
|-----------|------|---------|
| `SidebarMenu` | `Frontend/src/app/components/SidebarMenu.tsx` | Navigation sidebar |
| `HeaderBar` | `Frontend/src/app/components/HeaderBar.tsx` | Top header bar |
| `StepProgress` | `Frontend/src/app/components/StepProgress.tsx` | Wizard step indicator |
| `FloatingChatButton` | `Frontend/src/app/components/FloatingChatButton.tsx` | AI chat assistant |
| `NetworkBackground` | `Frontend/src/app/components/NetworkBackground.tsx` | Animated background |
| `ContentArea` | `Frontend/src/app/components/ContentArea.tsx` | Main content wrapper |

### 6.4 The Core Product: `/process` Wizard

The main workflow lives at `/process`. It is a **multi-step wizard** whose steps depend on the selected carbon registry.

#### Isometric Flow (13 steps)

Registry Selection → Project Setup → Project Design → Carbon Accounting (LCA) → Project Emissions → Feedstock → Data Ingestion → Data Validation → Documents → VVB Engagement → GHG Statement → Submission → Registry Hub

#### Non-Isometric Flow (12 steps)

Registry Selection → Project Management → Data Mapping → LCA Calculation → Project Emissions → Data Validation → Data Monitoring → Report Generation → Documents → VVB Engagement → Issues → Data Flow

#### Process Module Map

| Module | Path | Purpose |
|--------|------|---------|
| `CreditRegistry` | `process/components/CreditRegistry.tsx` | Registry selection |
| `ProjectForm` | `process/components/ProjectForm.tsx` | Project/subproject setup |
| `DataMappings` | `process/components/DataMappings.tsx` | Data ingestion & mapping |
| `DataValidation` | `process/components/DataValidation.tsx` | Methodology validation |
| `DataQualityDashboard` | `process/components/DataQualityDashboard.tsx` | DQA anomaly dashboard |
| `LCACalculation` | `process/LCA/LCACalculation.tsx` | Life-cycle accounting |
| `ProjectEmissions` | `process/ProjectEmissions/` | Project-level emissions |
| `Monitoring` | `process/Monitoring/` | Real-time monitoring |
| `ReportGeneration` | `process/Report/` | Report generation |
| `DocumentManagement` | `process/Documents/` | Document versioning |
| `IsometricRegistryHub` | `process/Isometric/` | Isometric credit sync |
| `IsometricSubmission` | `process/Isometric/` | Certify submission |
| `GHGStatement` | `process/GHGStatement/` | GHG statement builder |
| `FeedstockManager` | `process/Feedstock/` | Feedstock tracking |
| `VVBManager` | `process/VVB/` | Validation & verification body |
| `IssuesInbox` | `process/Issues/` | Issue tracking |
| `DataFlowVisualization` | `process/DataFlow/` | Data flow diagrams |
| `ComplianceGate` | `process/compliance/` | Compliance checks |

### 6.5 Shared State (AppContext)

`Frontend/src/context/AppContext.tsx` holds wizard navigation and cross-step state:

| State | Purpose |
|-------|---------|
| `current` | Current wizard step index |
| `formSaved` | Whether current form is saved |
| `errorReport` | Validation errors from backend |
| `isSandbox` | Sandbox project flag (from parity API) |
| `sandboxStage` | Current sandbox lifecycle stage |
| `hideNav` / `collapsed` | Sidebar UI state |

Project/subproject selection is persisted in `localStorage` (`selectedProjectId`, `selectedRegistry`, etc.) and drives most API calls.

### 6.6 Next.js Server-Side API Routes

These run inside Next.js, not Express:

| Route | File | Purpose |
|-------|------|---------|
| `POST /api/chat` | `Frontend/src/app/api/chat/route.ts` | Azure OpenAI assistant |
| `GET /api/methodology-details?code=` | `Frontend/src/app/api/methodology-details/route.ts` | Static methodology metadata |

---

## 7. Backend Architecture

### 7.1 Route Mounting (Logical Groups)

Defined in `Backend/server.js`:

| Group | Mount Path | Route Module |
|-------|------------|--------------|
| Auth & Users | `/api` | `userRoutes.js` |
| Projects | `/api` | `projectRoutes.js`, `subprojectRoutes.js` |
| Registries | `/api` | `registryRoutes.js` |
| Templates & Uploads | `/api` | `csvTemplateRoutes.js`, `uploadRoutes.js`, `fileUploadRoutes.js` |
| Measurements & S3 | `/api` | `measurementRoutes.js`, `s3Routes.js` |
| Validation | `/api` | `validationRoutes.js`, `dataValidationRoutes.js` |
| AI Recommendations | `/api/ai` | `aiRecommendation.js` |
| LCA | `/api/lca` | `lcaRoutes.js` |
| Emission Factors | `/api/emission-factors` | `emissionFactorRoutes.js` |
| DQA | `/api/dqa` | `dqaRoutes.js` |
| Anomaly Feedback | `/api/anomaly-feedback` | `anomalyFeedbackRoutes.js` |
| Calculation Metrics | `/api/calculation-metrics` | `dynamicCalculationMetricsRoutes.js` |
| Corrections | `/api/corrections` | `correctionRoutes.js` |
| Monitoring | `/api` | `monitorRoutes.js` |
| Calculations & Reports | `/api` | `calculationRoutes.js`, `reportRoutes.js`, `intelligentParameterRoutes.js` |
| Visualization | `/api` | `visualizationRoutes.js` |
| Compliance | `/api/compliance` | `complianceRoutes.js` |
| Data Mappings | `/api/data-mappings` | `dataMappingRoutes.js` |
| Isometric | `/api/isometric` | `isometricRoutes.js` |
| Parity Blueprint | `/api/parity` | `parityRoutes.js` |
| Buyer Portfolio | `/api/public/portfolio`, `/api/portfolio` | `buyerPortfolioRoutes.js` |
| Documents | `/api/documents` | `documentRoutes.js` |
| Static Assets | `/public` | Express static (GHG reports) |

### 7.2 Backend Domain Map

| Domain | Routes Prefix | Key Services | Purpose |
|--------|---------------|--------------|---------|
| **Auth & Users** | `/api/login`, `/api/register`, etc. | `userService.js` | Cognito auth, user CRUD |
| **Projects** | `/api/projects`, `/api/subprojects` | `projectService.js`, `subprojectService.js` | Multi-tenant project hierarchy |
| **Registries** | `/api/:tenantId/.../registries` | `registryService.js`, `methodologyLoader.js` | Puro, Verra, Isometric methodologies |
| **Data Ingest** | `/api/measurements/*`, `/api/file-upload/*` | `measurementService.js`, `uploadService.js` | CSV/JSON upload, parsing |
| **S3 Sensor Data** | `/api/s3data/*` | `s3Service.js` | Time-series CSV storage in AWS S3 |
| **Validation** | `/api/validate-measurements`, `/api/data` | `validationService.js`, `dataValidationService.js` | Methodology rule checks |
| **DQA** | `/api/dqa/*`, `/api/anomaly-feedback/*` | `dqaAnomalyService.js`, `anomalyFeedbackService.js` | ML anomaly detection |
| **Calculations** | `/api/calculate`, `/api/calculation-metrics/*` | `calculationEngine.js`, `universalDynamicCalculationEngine.js` | Credit/removal math |
| **LCA** | `/api/lca/*` | LCA services | Life-cycle emissions accounting |
| **Emission Factors** | `/api/emission-factors/*` | `emissionFactorService.js` | UAE/Oman optimized factors |
| **Compliance** | `/api/compliance/*` | `complianceEngine.js` | Reversals, permits, uncertainty, radiocarbon |
| **Isometric** | `/api/isometric/*` (~80 endpoints) | `isometricApiClient.js`, `isometricCertifyService.js` | Certify + Registry API |
| **Parity Blueprint** | `/api/parity/*` | `lifecycleService.js`, `ghgReportService.js` | Unified certify lifecycle, VVB, webhooks |
| **Documents** | `/api/documents/*` | `documentService.js` | Versioned document management |
| **Reports** | `/api/generate-report` | `reportService.js`, `reportTemplate.js` | PDF/HTML report generation |
| **AI** | `/api/ai/*` | `aiRecommendationService.js` | Validation error recommendations |
| **Monitoring** | `/api/monitor`, `/api/visualization/*` | `monitorService.js`, `visualizationService.js` | Dashboards, charts |
| **Portfolio** | `/api/public/portfolio/:token` | buyer portfolio routes | Public share links for buyers |

### 7.3 Calculation Engine

Located in `Backend/service/calculation/`:

| Module | Purpose |
|--------|---------|
| `calculationEngine.js` | Core calculation orchestrator |
| `universalDynamicCalculationEngine.js` | Dynamic methodology calculations |
| `dynamicCalculationEngine.js` | Methodology-specific engine |
| `validationEngine.js` | Input validation before calculation |
| `formulaEvaluator.js` | Formula parsing and evaluation |
| `schemaParser.js` | Methodology schema parsing |
| `eligibilityChecker.js` | Project eligibility checks |
| `qualityAssurance.js` | QA checks on results |
| `scopeBuilder.js` | Emission scope construction |
| `performanceBenchmark.js` | Performance benchmarking |

---

## 8. Data Model

The database is **multi-tenant**. Core hierarchy:

```mermaid
erDiagram
  tenants ||--o{ user_tenants : has
  tenants ||--o{ projects : owns
  projects ||--o{ subprojects : contains
  subprojects ||--o{ measurements : records
  subprojects ||--o{ calculation_jobs : runs
  projects ||--o{ s3_data : stores

  tenants {
    uuid tenant_id PK
    text industry
    text company_name
  }
  user_tenants {
    text email PK
    uuid tenant_id FK
    text role
  }
  projects {
    uuid project_id PK
    uuid tenant_id FK
    text name
    jsonb metadata
  }
  subprojects {
    uuid subproject_id PK
    uuid project_id FK
    text name
  }
  measurements {
    uuid measurement_id
    uuid subproject_id FK
    timestamptz timestamp
    text parameter
    text value
    text unit
  }
```

### Core Tables (created by `initDB.js`)

| Table | Purpose |
|-------|---------|
| `tenants` | Multi-tenant organizations |
| `user_tenants` | User-to-tenant mapping with roles |
| `projects` | Carbon removal projects |
| `subprojects` | Sub-units within projects |
| `measurements` | Time-series parameter measurements |
| `s3_data` | Parsed sensor data from S3 CSVs |
| `calculation_jobs` | Calculation run history |

### Additional Tables (via migrations)

| Migration | Tables Created |
|-----------|----------------|
| `createComplianceTables.js` | Reversal events, storage permits, biomass, radiocarbon, uncertainty |
| `createIsometricTables.js` | Isometric sync state, mappings |
| `createDocumentManagementTable.js` | Document versions |
| `createLifecycleTables.js` | Project lifecycle state, sandbox flags |
| `createIntelligentParametersTable.js` | AI-generated parameters |
| `createBuyerPortfolioTable.js` | Public portfolio share links |
| `createFileUploadTable.js` | File upload tracking |
| `createProjectCertifyColumns.js` | Certify-specific project columns |

### S3 Storage

AWS S3 holds raw sensor CSV files keyed by tenant/project. Fields include:

- CO2 flowrate (kg/hr)
- Water flowrate (m3/hr)
- Liquid tracer flowrate (L/hr)
- Injection pressure (bar)
- Tubing/annulus pressure (bar)
- Water-to-CO2 ratio
- CO2 purity percentage
- Total energy (kWh)
- CO2 totalizer (kg)

The `s3_data` PostgreSQL table mirrors parsed time-series for fast queries.

---

## 9. DQA Service (Anomaly Detection)

A **Python FastAPI microservice** running separately on port 8000, containerized with Docker.

### Architecture

```mermaid
flowchart LR
  UI[DataQuality.tsx] -->|POST /api/dqa/detect-anomalies| BE[dqaController]
  BE -->|cache check| PG[(dqa_results table)]
  BE -->|if miss| SVC[dqaAnomalyService.js]
  SVC -->|parallel| H[/detect/heuristic]
  SVC -->|parallel| ST[/detect/statistical]
  SVC -->|parallel| DL[/detect/dl]
  H & ST & DL --> Redis[(Redis)]
  SVC --> BE
  BE --> UI

  FB[Operator feedback] -->|POST /api/anomaly-feedback/submit| BE2[anomalyFeedbackService]
  BE2 -->|retrain| DQA[/retrain endpoint]
```

### Three Detection Models

| Model | Type | Endpoint | Description |
|-------|------|----------|-------------|
| **Heuristic** | Rule-based | `POST /detect/heuristic` | Threshold-based rules |
| **Statistical** | Statistical | `POST /detect/statistical` | IQR/window analysis |
| **Deep Learning** | ML | `POST /detect/dl` | LSTM model |

### DQA FastAPI Endpoints

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/health` | Health check |
| POST | `/detect/heuristic` | Heuristic anomaly detection |
| POST | `/detect/statistical` | Statistical anomaly detection |
| POST | `/detect/dl` | Deep learning anomaly detection |
| GET | `/forecast` | Predictive forecasting |
| GET | `/stats` | Detection statistics |
| POST | `/upload-training-data` | Upload training data |
| POST | `/retrain`, `/retrain/sync` | Model retraining |
| GET | `/mlflow/info`, `/mlflow/recent-runs` | MLflow model registry |

### Integration Flow

1. Frontend calls `POST /api/dqa/detect-anomalies` with `{ tenantId, projectId, subprojectId, csvData }`
2. `dqaController.js` checks PostgreSQL cache (15 min TTL), falls back to S3 cached data
3. `dqaAnomalyService.js` transforms rows, calls all three DQA models in parallel
4. Results merged and cached in `dqa_results` table
5. Operator feedback via `POST /api/anomaly-feedback/submit` can trigger model retraining

### Docker Setup

```bash
# From DQA new/
docker-compose up    # Starts Redis + API on port 8000
```

Files: `DQA new/docker-compose.yml`, `DQA new/Dockerfile`

---

## 10. External Integrations

```mermaid
flowchart TB
  BE[Express Backend]

  BE --> Cognito[AWS Cognito<br>Identity]
  BE --> S3[AWS S3<br>Sensor CSVs + Avatars]
  BE --> PG[PostgreSQL / Supabase<br>System of record]
  BE --> ISO[Isometric Certify + Registry<br>Credit issuance]
  BE --> PURO[Puro Earth / Verra<br>Registry metadata]
  BE --> DQA[DQA FastAPI<br>Anomaly ML]

  FE[Next.js Frontend] --> Azure[Azure OpenAI<br>Floating chat assistant]
  BE --> AzureBE[Azure OpenAI<br>Validation recommendations]
```

| Integration | Where Used | Config |
|-------------|------------|--------|
| **AWS Cognito** | Login, register, refresh, password reset | `COGNITO_*` env vars |
| **AWS S3** | Sensor CSV storage, avatar uploads | `S3_BUCKET_NAME`, `AVATAR_BUCKET_NAME` |
| **Isometric** | Full certify lifecycle, GHG statements, credit sync | `ISOMETRIC_*` env vars |
| **Puro / Verra** | Registry & methodology metadata | YAML schemas in `Backend/schemas/` |
| **Azure OpenAI** | Chat + AI recommendations | `AZURE_OPENAI_*` |
| **DQA** | Anomaly detection sidecar | `DQA_SERVICE_URL` (default `localhost:8000`) |

Optional background job: `ENABLE_ISSUANCE_POLLER=true` starts `issuancePoller.js` to sync credit issuance from Isometric.

---

## 11. Frontend ↔ Backend Service Map

The frontend has **26 API service modules** in `Frontend/src/app/services/api/`:

| Frontend Module | Backend Domain |
|-----------------|----------------|
| `login.ts`, `postRegister.ts` | Auth (`/api/login`, `/api/register`) |
| `postProjectForm.ts`, `postSubProject.ts` | Projects |
| `getAllRegistry.ts`, `getMethodology.ts` | Registries & methodologies |
| `uploadCSV.ts`, `fileUploadService.ts` | Data ingest |
| `send-Json-to-S3.ts` | S3 sync |
| `getDashboardDatavalidation.ts` | Validation jobs |
| `calculateEngine.ts` | Calculations |
| `complianceAPI.ts` | Compliance |
| `isometricAPI.ts` | Isometric integration |
| `parityAPI.ts` | Parity blueprint / lifecycle |
| `documentAPI.ts` | Documents |
| `report.ts` | Report generation |
| `dataMappings.ts` | Data mapping persistence |
| `intelligentParameterService.ts` | AI-generated parameters |
| `chatService.ts` | Next.js chat route (not Express) |
| `userProfile.ts` | Profile (backend route not mounted — see gaps) |
| `getDashboardData.ts` | Dashboard data |
| `getSpecificRule.ts` | Validation rules |
| `azureOpenAI.ts` | Azure OpenAI direct calls |
| `yamlCorrectionService.ts` | YAML unit corrections |
| `sampleExellDownload.ts` | Template downloads |
| `postEndpoint.ts` | Generic POST helper |

All modules use the shared `apiClient` from `Frontend/src/app/services/schema.ts`.

---

## 12. Deployment

### Production Architecture

```mermaid
flowchart LR
  Internet --> Nginx[Nginx / HTTPS<br>minrv.4401.earth]
  Nginx -->|:3000| Next[Next.js Frontend]
  Next -->|:4000 proxy| Express[Express Backend]
  Express --> PG[(Supabase PostgreSQL)]
  Express --> S3[(AWS S3)]
  Express --> CG[AWS Cognito]
  Express -->|:8000| DQA[DQA Docker]
  DQA --> Redis[(Redis)]
```

### PM2 Configuration

Defined in `ecosystem.config.js`:

| Process | Script | Port | CWD |
|---------|--------|------|-----|
| `minrv-backend` | `server.js` | 4000 | `/home/mohammed/apps/backend` |
| `minrv-frontend` | `next start -p 3000` | 3000 | `/home/mohammed/apps/frontend` |

Both processes: 1 instance, fork mode, 1GB memory limit, auto-restart.

### systemd

`pm2-minrv.service` runs `pm2 resurrect` as user `mohammed` on boot.

### Local Development

```bash
# Terminal 1 — Backend
cd Backend && npm run dev    # nodemon server.js on :4000

# Terminal 2 — Frontend
cd Frontend && npm run dev   # next dev on :3000

# Terminal 3 — DQA (optional)
cd "DQA new" && docker-compose up   # :8000
```

---

## 13. End-to-End MRV Workflow

The typical path a carbon removal project takes through the system:

```mermaid
flowchart TD
  A[1. Login via Cognito] --> B[2. Create Project + Subproject]
  B --> C[3. Select Registry + Methodology]
  C --> D[4. Upload Sensor CSV / Map Data]
  D --> E[5. Validate against Methodology Rules]
  E --> F[6. DQA Anomaly Detection]
  F --> G[7. Apply Corrections if needed]
  G --> H[8. Run LCA + Emission Calculations]
  H --> I[9. Compliance Checks]
  I --> J[10. Generate GHG Statement / Report]
  J --> K{Registry?}
  K -->|Isometric| L[11. Submit to Isometric Certify]
  L --> M[12. Sync Credits via Registry Hub]
  K -->|Puro/Verra| N[11. Generate Regulatory Report]
  N --> O[12. Share Buyer Portfolio Link]
```

Each step maps to specific frontend components under `Frontend/src/app/process/` and backend route groups.

---

## 14. API Reference (Grouped)

### Auth & Users

| Method | Path |
|--------|------|
| POST | `/api/register` |
| POST | `/api/confirm` |
| POST | `/api/resend-code` |
| POST | `/api/login` |
| POST | `/api/logout` |
| POST | `/api/refresh-token` |
| POST | `/api/forgot-password` |
| POST | `/api/reset-password` |
| GET | `/api/users` |
| PUT | `/api/users/:username` |

### Projects & Subprojects

| Method | Path |
|--------|------|
| POST | `/api/projects` |
| GET | `/api/projects/:tenantId` |
| PUT | `/api/projects/:projectId` |
| DELETE | `/api/projects/:projectId` |
| POST | `/api/subprojects` |
| GET | `/api/subprojects/:tenantId/:projectId` |
| PUT | `/api/subprojects/:subprojectId` |
| DELETE | `/api/subprojects/:subprojectId` |

### Registry & Methodology

| Method | Path |
|--------|------|
| GET | `/api/:tenantId/:projectId/:subprojectId/registries` |
| GET | `/api/.../registries/:registryName/methodologies` |
| GET | `/api/.../methodologies/:methodologyName` |
| GET | `/api/verify-apikey` |

### Data Ingest & Measurements

| Method | Path |
|--------|------|
| POST | `/api/measurements/upload-csv` |
| POST | `/api/measurements/upload-json` |
| GET | `/api/manual-input/:tenantId/:methodologyCode/:subProjectId` |
| DELETE | `/api/measurements/:subprojectId` |
| POST | `/api/file-upload/measurements` |
| GET | `/api/file-upload/measurements/:subprojectId` |
| PATCH | `/api/file-upload/measurements/:uploadId` |
| GET | `/api/file-upload/validate/:subprojectId` |

### S3 Sensor Data

| Method | Path |
|--------|------|
| GET | `/api/s3data/:tenantId/:projectId/fetch` |
| POST | `/api/s3data/:tenantId/:projectId/update` |
| GET | `/api/s3data/:projectId/calculation-data` |

### Validation & Data Quality

| Method | Path |
|--------|------|
| GET | `/api/validate-measurements` |
| POST | `/api/validate-measurements-direct` |
| GET | `/api/data` |
| GET | `/api/data/:subprojectId/:jobId` |
| POST | `/api/dqa/detect-anomalies` |
| GET | `/api/dqa/health` |
| GET | `/api/dqa/statistics` |
| POST | `/api/anomaly-feedback/submit` |
| GET | `/api/anomaly-feedback/history` |
| POST | `/api/corrections/apply/:subprojectId` |

### AI, LCA, Calculations

| Method | Path |
|--------|------|
| POST | `/api/ai/recommendation` |
| POST | `/api/ai/recommendations/batch` |
| GET/POST | `/api/lca/*` |
| GET | `/api/emission-factors/metadata`, `/countries`, `/emirates` |
| POST | `/api/emission-factors/intelligent-get`, `/for-project` |
| GET | `/api/calculation-metrics/:methodologyCode/config` |
| POST | `/api/calculation-metrics/:methodologyCode/calculate` |
| POST | `/api/calculate` |
| POST | `/api/intelligent-parameters/generate` |
| POST | `/api/intelligent-parameters/save` |

### Monitoring, Reports, Visualization

| Method | Path |
|--------|------|
| GET | `/api/monitor` |
| GET | `/api/generate-report` |
| GET | `/api/visualization/:tenantId/:projectId/all-flow-metrics` |
| GET | `/api/visualization/.../all-pressure-metrics` |

### Compliance

All under `/api/compliance/subprojects/:subprojectId/...`:

- Reversals, storage permits, biomass, radiocarbon
- Uncertainty (+ Monte Carlo), embodied emissions
- Subproject lock, compliance dashboard

### Isometric Integration (~80 endpoints)

Key groups under `/api/isometric`:

- Connection: `/connect`, `/status`, `/dashboard`
- Registry: projects, issuances, credit-batches, orders, deliveries, retirements
- Certify: sources, datapoints, components, removals, GHG statements, monitoring, sensors, feedstock
- LCA sync: `/lca/template/:projectId`, `/lca/sync`, `/lca/sync-inputs`
- Project mapping, webhooks, geochemistry, `/ai-precheck`

Full list: `Backend/routes/isometricRoutes.js`

### Parity Blueprint

Key groups under `/api/parity`:

- Lifecycle (incl. SSE `/lifecycle/:projectId/stream`)
- Feedstock, project-design, VVB, sandbox
- Credits mirror, issues, compliance evaluate
- Registry transfers/retirements, GHG report generation
- Webhook `/webhooks/certify`

Full list: `Backend/routes/parityRoutes.js`

### Buyer Portfolio

| Method | Path | Auth |
|--------|------|------|
| GET | `/api/public/portfolio/:token` | Public |
| POST | `/api/portfolio` | Yes |
| DELETE | `/api/portfolio/:token` | Yes |

### System

| Method | Path |
|--------|------|
| GET | `/api/health` |
| GET | `/api/security-status` |
| Static | `/public/*` (GHG reports) |

---

## 15. Environment Variables

| Variable | Used By | Purpose |
|----------|---------|---------|
| `DATABASE_URL` | Backend | PostgreSQL connection (Supabase) |
| `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | Backend | Cognito, S3 |
| `COGNITO_USER_POOL_ID`, `COGNITO_CLIENT_ID`, `COGNITO_CLIENT_SECRET` | Backend | Auth |
| `S3_BUCKET_NAME` | Backend | Sensor CSV storage |
| `AVATAR_BUCKET_NAME` | Backend | Profile avatars |
| `FRONTEND_URL` | Backend | CORS origin |
| `PORT` | Backend | Server port (default 4000) |
| `DQA_SERVICE_URL`, `DQA_TIMEOUT` | Backend | DQA microservice |
| `NEXT_PUBLIC_API_URL` | Frontend | API base URL |
| `AZURE_OPENAI_*` | Frontend + Backend | LLM integration |
| `ISOMETRIC_*`, `PURO_*`, `VERRA_*` | Backend | External registries |
| `ENABLE_ISSUANCE_POLLER`, `ISSUANCE_POLL_INTERVAL_MS` | Backend | Credit issuance sync |
| `REDIS_HOST`, `REDIS_PORT` | DQA | Cache |
| `MLFLOW_TRACKING_URI` | DQA | Model registry |

Example DQA env template: `DQA new/.env.example`

---

## 16. Known Gaps & Legacy Code

| Item | Status |
|------|--------|
| `Backend/routes/userProfileRoutes.js` | **Not mounted** in `server.js` — frontend `userProfile.ts` may 404 |
| `Backend/routes/demoRequestRoutes.js` | **Not mounted** |
| `Backend/routes/microsoftSSORoutes.js` | **Not mounted** — SSO removed per project guidelines |
| `MicrosoftSSOButton.tsx` | Legacy UI component, unused |
| `mongoose` in Backend `package.json` | Listed but **not used** — PostgreSQL only |
| `/landingpage` route | Referenced in `Providers.tsx` but landing renders at `/` |

---

## Summary

MinRV follows a **classic three-tier architecture**:

1. **Presentation** — Next.js SPA with a registry-aware 12-step MRV wizard, role-based access, and a centralized API client with JWT auto-refresh
2. **Application** — Express API with 100+ endpoints, heavy security middleware, and deep integrations with Isometric, Puro, and Azure OpenAI
3. **Data** — PostgreSQL (multi-tenant projects/measurements) + S3 (sensor time-series) + optional DQA sidecar (ML anomaly detection)

The **center of gravity** is `/process` — everything else (auth, portfolio sharing, carbon data management, stakeholder review) supports or surrounds that wizard. The deepest integration surface is **Isometric Certify + Registry** via `/api/isometric` and the **Parity blueprint** via `/api/parity`, which together model the full carbon credit lifecycle from data ingestion to credit issuance and retirement.
