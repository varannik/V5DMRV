# MinRV — Connect Frontend to AWS & Deploy Next.js (Step-by-Step Plan)

Region: **eu-west-1** · Naming: **`minrv-{env}-*`** · Platform branch: **`v2`** · Repo: `4401digitalisation/minrv`

This plan takes the **already-deployed platform baseline** (VPC, Cognito, Aurora, ECS cluster, KMS/Secrets, S3) and adds everything needed to run the **Express Backend** and the **Next.js Frontend** on AWS, wired to those resources, following best practice.

---

## 0. TL;DR — What exists vs. what we build

### Already deployed (CloudFormation, per env)

| Capability | Stack | Key exports you will consume |
|------------|-------|------------------------------|
| Network | `minrv-{env}-network` | `minrv-{env}-VpcId`, `minrv-{env}-AppSubnetIds`, `minrv-{env}-DataSubnetIds` |
| Security | `minrv-{env}-security` | `minrv-{env}-AppKmsKeyArn`, `minrv-{env}-DbSecretArn`, `minrv-{env}-AppTaskSgId`, `minrv-{env}-DbSgId` |
| Identity | `minrv-{env}-identity` | `minrv-{env}-UserPoolId`, `minrv-{env}-UserPoolClientId`, `minrv-{env}-UserPoolArn` |
| Database | `minrv-{env}-db` | `minrv-{env}-AuroraWriterEndpoint`, `minrv-{env}-AuroraReaderEndpoint` |
| Compute | `minrv-{env}-compute` | `minrv-{env}-EcsClusterArn` (+ a backend task-def skeleton) |
| Storage/Logs | `minrv-{env}-storage` | `minrv-{env}-SecurityLogBucketName` |

### Missing — we build these (the core of this plan)

1. **VPC completion** — route tables, IGW/NAT routes, **public subnet export**, ALB SG rules.
2. **ECR repositories** — `minrv-backend`, `minrv-frontend`.
3. **Container images** — add `Dockerfile` for Backend (none exists) and Frontend (none exists, no `output: standalone`).
4. **Edge/Ingress** — ACM certificate, **ALB** in public subnets, target groups, HTTPS listener, Route53 records.
5. **Application S3 bucket** — Backend file/avatar storage (separate from log buckets).
6. **ECS services + task definitions** — Backend (port 4000) and Frontend (port 3000), in **private app subnets**, with **task roles** and secrets from Secrets Manager.
7. **App CI/CD** — build → push to ECR → update ECS service.
8. **App-code adjustments** — `NEXT_PUBLIC_API_URL`, Next rewrites, CORS, auth token consistency, remove prod local-bypass.

### Recommended topology (host-based routing — avoids `/api` collisions)

```mermaid
flowchart LR
  U[Browser] -->|HTTPS app.minrv.4401.earth| ALB
  U -->|HTTPS api.minrv.4401.earth| ALB
  subgraph Public Subnets
    ALB[Application Load Balancer + ACM TLS]
  end
  subgraph Private App Subnets
    FE[ECS Fargate: Next.js :3000]
    BE[ECS Fargate: Express :4000]
  end
  subgraph Private Data Subnets
    DB[(Aurora PostgreSQL)]
  end
  ALB -->|Host: app.*| FE
  ALB -->|Host: api.*| BE
  FE -->|NEXT_PUBLIC_API_URL = https://api.*/api/| BE
  BE --> COG[Cognito User Pool]
  BE --> DB
  BE --> S3[(App S3 bucket)]
  COG --> L[Pre-Token Lambda]
```

> **Why two subdomains instead of one ALB with `/api/*` path routing?**
> The Next.js app serves its **own** server routes at `/api/chat` and `/api/methodology-details`. If the ALB sent all `/api/*` to the Backend, those Next routes would break. Splitting `app.` (frontend) and `api.` (backend) by **host header** removes the collision and is cleaner for CORS, cookies, and WAF.

---

## 1. Decisions to confirm before starting

| Decision | Recommendation | Notes |
|----------|----------------|-------|
| Frontend hosting | **ECS Fargate** (matches your infra + supports SSR/Next API routes) | Alternative: **AWS Amplify Hosting** (managed SSR) — see Appendix B |
| Routing | **Host-based**: `app.<domain>` + `api.<domain>` | Avoids `/api/*` collision with Next route handlers |
| Domain | `minrv.4401.earth` already used in code → use `app.minrv.4401.earth` + `api.minrv.4401.earth` (dev: `dev-app.` / `dev-api.`) | Confirm Route53 hosted zone owner |
| Backend AWS auth | **ECS task role** (drop static `AWS_ACCESS_KEY_ID/SECRET`) | Requires a small code-safe change (SDK auto-detects role); see Step 9 |
| Secrets delivery | **ECS `secrets:` from Secrets Manager** | DB creds + Cognito client secret + registry keys |
| Cognito client secret | App client currently has **`GenerateSecret: false`**, but Backend code needs a secret (`SECRET_HASH`) | **Action required** — see Step 8 (must reconcile) |

> ⚠️ **Critical mismatch to resolve first:** Backend (`generateSecretHash`) assumes the Cognito app client **has a secret**, but `cognito-core.yml` sets `GenerateSecret: false`. Either (a) add a secret-bearing app client, or (b) make the Backend secret-hash optional. Decide in Step 8 — nothing will log in until this is consistent.

---

## 2. Prerequisites

- AWS CLI v2 logged in to the **dev** account (`aws sts get-caller-identity`), region `eu-west-1`.
- Docker installed locally (for first manual image push) / or rely on CI.
- The OIDC deploy role exists (`minrv-dev-github-actions-cfn`) and `AWS_ROLE_ARN_DEV` is set in GitHub.
- Route53 **public hosted zone** for your domain (or ability to create DNS records).
- Confirm the platform stacks are healthy:

```bash
aws cloudformation describe-stacks --region eu-west-1 \
  --query "Stacks[?starts_with(StackName,'minrv-dev-')].[StackName,StackStatus]" --output table
```

---

## 3. Phase 1 — Complete the VPC (routing + public subnet export)

The VPC template has subnets and NAT gateways but **no route tables/routes** and **does not export public subnet IDs** (the ALB needs them). Add to `infrastructure/templates/networking/vpc.yml`:

- Public route table → `0.0.0.0/0` via Internet Gateway; associate both public subnets.
- App route tables (per AZ) → `0.0.0.0/0` via the matching NAT gateway; associate app subnets.
- (Optional) Data route tables (no internet egress).
- Wire `VPCEndpointS3.RouteTableIds` to the app/data route tables.
- **New export** `PublicSubnetIds`:

```yaml
Outputs:
  PublicSubnetIds:
    Value: !Join [',', [!Ref PublicSubnetAz1, !Ref PublicSubnetAz2]]
    Export:
      Name: !Sub '${SystemName}-${Environment}-PublicSubnetIds'
```

**Validate & deploy** (CI on push to `v2`, or manually):

```bash
cfn-lint infrastructure/templates/networking/vpc.yml
```

> Best practice: keep this in the existing `minrv-{env}-network` stack so the export is available to the new ingress stack.

---

## 4. Phase 2 — ECR repositories

Create a small stack `infrastructure/templates/compute/ecr.yml` (or add to compute) with two repos and lifecycle policies:

```yaml
Resources:
  BackendRepo:
    Type: AWS::ECR::Repository
    Properties:
      RepositoryName: !Sub '${SystemName}-${Environment}-backend'
      ImageScanningConfiguration: { ScanOnPush: true }
      EncryptionConfiguration: { EncryptionType: KMS, KmsKey: !ImportValue { 'Fn::Sub': '${SystemName}-${Environment}-AppKmsKeyArn' } }
      LifecyclePolicy:
        LifecyclePolicyText: |
          { "rules": [ { "rulePriority": 1, "description": "keep last 10",
            "selection": { "tagStatus": "any", "countType": "imageCountMoreThan", "countNumber": 10 },
            "action": { "type": "expire" } } ] }
  FrontendRepo:
    Type: AWS::ECR::Repository
    Properties:
      RepositoryName: !Sub '${SystemName}-${Environment}-frontend'
      ImageScanningConfiguration: { ScanOnPush: true }
Outputs:
  BackendRepoUri:
    Value: !GetAtt BackendRepo.Arn
    Export: { Name: !Sub '${SystemName}-${Environment}-BackendRepoName' }
```

Add the stack to `.github/workflows/cloudformation-infrastructure.yml` `STACKS` (before `compute`).

---

## 5. Phase 3 — Containerize the apps

### 5.1 Backend `Dockerfile` (new — `Backend/Dockerfile`)

```dockerfile
FROM node:20-slim AS base
WORKDIR /app
# puppeteer/chromium deps if Certify automation is used in this env; otherwise omit
ENV NODE_ENV=production

FROM base AS deps
COPY package*.json ./
RUN npm ci --omit=dev

FROM base AS runtime
COPY --from=deps /app/node_modules ./node_modules
COPY . .
EXPOSE 4000
# Health: GET /api/health on 4000
CMD ["node", "server.js"]
```

Add `Backend/.dockerignore` (`node_modules`, `.env`, `*.log`, `test*`, `uploads`, etc.).

> Note: `puppeteer` is a dependency (Isometric Certify automator). If `CERTIFY_AUTO_CREATE_ENABLED` is off in this env, the slim image is fine. If on, switch to an image with Chromium and the required libs.

### 5.2 Frontend — enable standalone output

In `Frontend/next.config.ts` add:

```ts
const nextConfig = {
  output: 'standalone',
  // ... keep existing headers/compiler
};
```

Rework the **rewrites**. Today they hard-proxy `/api/:path*` to `localhost:4000`, which is wrong for split hosts. With a dedicated `api.` subdomain the app already uses absolute `NEXT_PUBLIC_API_URL`, so remove (or guard) the rewrite so it does **not** shadow the Next route handlers (`/api/chat`, `/api/methodology-details`):

```ts
async rewrites() {
  // No backend proxy needed: browser calls NEXT_PUBLIC_API_URL directly.
  // Keep Next's own /api/chat and /api/methodology-details on the frontend.
  return [];
}
```

Also widen the CSP `connect-src` in `next.config.ts` to include the new `https://api.<domain>` origin (it currently allows `http://localhost:4000`).

### 5.3 Frontend `Dockerfile` (new — `Frontend/Dockerfile`)

```dockerfile
FROM node:20-slim AS deps
WORKDIR /app
COPY package*.json ./
RUN npm ci

FROM node:20-slim AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# NEXT_PUBLIC_* must be present at BUILD time (they are inlined into the bundle)
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_AZURE_OPENAI_ENDPOINT
ARG NEXT_PUBLIC_AZURE_OPENAI_KEY
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL \
    NEXT_PUBLIC_AZURE_OPENAI_ENDPOINT=$NEXT_PUBLIC_AZURE_OPENAI_ENDPOINT \
    NEXT_PUBLIC_AZURE_OPENAI_KEY=$NEXT_PUBLIC_AZURE_OPENAI_KEY
RUN npm run build

FROM node:20-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production PORT=3000
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
EXPOSE 3000
# Server-only vars (AZURE_OPENAI_*) injected at RUNTIME by ECS
CMD ["node", "server.js"]
```

Add `Frontend/.dockerignore`.

> **Key Next.js gotcha:** `NEXT_PUBLIC_*` values are **baked at build time**. The API URL must be passed as a Docker **build arg** in CI, not just a runtime env var. Server-only vars for `/api/chat` (`AZURE_OPENAI_*`) are injected at **runtime** via the ECS task definition.

---

## 6. Phase 4 — Application S3 bucket (Backend storage)

Backend reads `S3_BUCKET_NAME` (sensor CSVs) and `AVATAR_BUCKET_NAME` (avatars), plus a legacy `S3_BUCKET`. Add one app bucket (with prefixes) to a new `infrastructure/templates/storage/app-data.yml` or extend `storage/log-archive.yml`:

```yaml
  AppDataBucket:
    Type: AWS::S3::Bucket
    Properties:
      BucketName: !Sub '${SystemName}-${Environment}-${AWS::AccountId}-app-data'
      BucketEncryption:
        ServerSideEncryptionConfiguration:
          - ServerSideEncryptionByDefault: { SSEAlgorithm: aws:kms, KMSMasterKeyID: !ImportValue { 'Fn::Sub': '${SystemName}-${Environment}-AppKmsKeyArn' } }
      PublicAccessBlockConfiguration: { BlockPublicAcls: true, BlockPublicPolicy: true, IgnorePublicAcls: true, RestrictPublicBuckets: true }
      VersioningConfiguration: { Status: Enabled }
Outputs:
  AppDataBucketName:
    Value: !Ref AppDataBucket
    Export: { Name: !Sub '${SystemName}-${Environment}-AppDataBucketName' }
```

Map all three Backend bucket env vars to this one bucket (or split later).

---

## 7. Phase 5 — TLS certificate + DNS

1. **ACM certificate** in `eu-west-1` (same region as ALB) covering both subdomains:
   - `app.minrv.4401.earth`, `api.minrv.4401.earth` (and dev variants).
   - Use DNS validation via Route53.
2. Put the cert in a small `infrastructure/templates/edge/acm.yml` (or inline in the ingress stack) and **export the ARN**.

```yaml
  Certificate:
    Type: AWS::CertificateManager::Certificate
    Properties:
      DomainName: !Sub 'app.${BaseDomain}'
      SubjectAlternativeNames: [ !Sub 'api.${BaseDomain}' ]
      ValidationMethod: DNS
      DomainValidationOptions:
        - { DomainName: !Sub 'app.${BaseDomain}', HostedZoneId: !Ref HostedZoneId }
        - { DomainName: !Sub 'api.${BaseDomain}', HostedZoneId: !Ref HostedZoneId }
```

Add `BaseDomain` / `HostedZoneId` to `infrastructure/parameters/{env}/*.json`.

---

## 8. Phase 6 — Ingress stack (ALB + target groups + listener + SG)

New `infrastructure/templates/edge/alb.yml`. Imports: `PublicSubnetIds`, `VpcId`, `AppTaskSgId`, ACM cert ARN.

Resources:
- **ALB security group** — inbound 80/443 from `0.0.0.0/0`.
- **ALB** — internet-facing, in `PublicSubnetIds`.
- **Target groups** (IP target type, for Fargate):
  - `FrontendTG` → port 3000, health check `GET /` (or `/login`).
  - `BackendTG` → port 4000, health check **`GET /api/health`**.
- **HTTPS listener (443)** with the ACM cert:
  - Default action → `FrontendTG`.
  - **Host-header rule** `Host = api.<domain>` → `BackendTG`.
- **HTTP listener (80)** → redirect to 443.
- **Allow ALB → tasks**: add an ingress rule on the existing `AppTaskSecurityGroup` (`minrv-{env}-AppTaskSgId`) allowing 3000 and 4000 **from the ALB SG** (the security stack created the SG with no ingress yet).

Export `AlbDnsName`, `AlbHostedZoneId`, `FrontendTGArn`, `BackendTGArn`, `AlbSecurityGroupId`.

Then **Route53 alias records**:
- `app.<domain>` → ALB
- `api.<domain>` → ALB

```mermaid
flowchart TD
  L443[HTTPS :443 listener] -->|default| FTG[Frontend TG :3000]
  L443 -->|Host = api.*| BTG[Backend TG :4000]
  L80[HTTP :80] -->|redirect| L443
```

> Best practice: also attach **AWS WAF** to the ALB (rate limiting, managed rule sets). Your `middleware.ts` does app-layer filtering today; WAF at the edge is stronger and offloads the app.

---

## 9. Phase 7 — ECS task definitions & services

Extend `infrastructure/templates/compute/ecs-fargate-platform.yml` (cluster already exists).

### 9.1 IAM roles

- **Execution role** (exists) — ensure it can pull from ECR, write logs, **and read the required Secrets Manager secrets** (add `secretsmanager:GetSecretValue` for the DB + app secrets, and `kms:Decrypt` on `AppKmsKeyArn`).
- **Backend task role** (new) — least-privilege app permissions:
  - `s3:*Object` on the app bucket,
  - `cognito-idp:*` admin actions used by `userService.js` (AdminAddUserToGroup, ListUsers, etc.),
  - `secretsmanager:GetSecretValue` if reading at runtime (not needed if injected via task `secrets`).
  - This **replaces static `AWS_ACCESS_KEY_ID/SECRET`** — the AWS SDK auto-uses the task role.
- **Frontend task role** (new, minimal) — logs only (the `/api/chat` route calls Azure over HTTPS, no AWS perms needed).

### 9.2 Secrets (from Secrets Manager → task `secrets:`)

Create app secrets (one JSON secret or several). Minimum:

| Secret key | Source |
|------------|--------|
| `DATABASE_URL` | Built from `minrv-{env}-AuroraWriterEndpoint` + DB master secret (`minrv-{env}-DbSecretArn`) |
| `COGNITO_CLIENT_SECRET` | From the Cognito app client (see ⚠️ below) |
| `SMTP_USER`, `SMTP_PASS` | Email |
| Registry keys | `ISOMETRIC_*`, `PURO_*`, `VERRA_*` as needed |

> ⚠️ **Resolve the Cognito client-secret mismatch now.** The deployed app client has `GenerateSecret: false`, but Backend computes `SECRET_HASH`. Pick one:
> - **Option A (recommended, minimal code change):** make secret-hash conditional in `Backend/middleware/cognitoHelper.js` + callers — only send `SECRET_HASH` when `COGNITO_CLIENT_SECRET` is set. Then keep the public client and **don't** set the secret. Cleanest for an SPA-style flow.
> - **Option B:** add a **second** Cognito app client with `GenerateSecret: true` and `ExplicitAuthFlows: [ALLOW_USER_PASSWORD_AUTH, ALLOW_REFRESH_TOKEN_AUTH]` in `cognito-core.yml`, export its ID + secret, and point the Backend at it. Frontend stays Backend-only so it's unaffected.

### 9.3 Backend task definition (update the skeleton)

- Image: `…/minrv-{env}-backend:latest` (replace `REPLACED_BY_PIPELINE`).
- Port 4000; assign `TaskRoleArn` = Backend task role.
- `environment:` non-secret config — `AWS_REGION=eu-west-1`, `PORT=4000`, `NODE_ENV=production`, `FRONTEND_URL=https://app.<domain>`, `COGNITO_USER_POOL_ID` / `COGNITO_CLIENT_ID` (from exports via parameters), `S3_BUCKET_NAME`/`AVATAR_BUCKET_NAME`/`S3_BUCKET`, `DQA_SERVICE_URL`, etc.
- `secrets:` — `DATABASE_URL`, `COGNITO_CLIENT_SECRET`, SMTP, registry keys.

### 9.4 Frontend task definition (new)

- Image: `…/minrv-{env}-frontend:latest`; port 3000.
- `environment:` — `NODE_ENV=production`, `PORT=3000`.
- `secrets:`/`environment:` — server-only Azure vars for `/api/chat`: `AZURE_OPENAI_API_KEY`, `AZURE_OPENAI_ENDPOINT`, `AZURE_OPENAI_API_VERSION`, `AZURE_OPENAI_DEPLOYMENT_NAME`.
- (`NEXT_PUBLIC_*` are already baked at build — not needed here.)

### 9.5 ECS services (new)

- **BackendService** — desired count ≥2, in `AppSubnetIds`, SG `AppTaskSgId`, `assignPublicIp: DISABLED`, attach to `BackendTG` (container `backend:4000`). `HealthCheckGracePeriodSeconds` ~60.
- **FrontendService** — desired count ≥2, in `AppSubnetIds`, SG `AppTaskSgId`, attach to `FrontendTG` (container `frontend:3000`).
- Add **Service Auto Scaling** (CPU target tracking, e.g. 60%).

> Order: ingress (ALB/TGs) must exist before services reference target groups. Keep ingress stack before the services in the CI `STACKS` list.

---

## 10. Phase 8 — Application CI/CD (build & deploy images)

Add a **separate** workflow `.github/workflows/app-deploy.yml` (keep infra workflow as-is). On push to `v2` affecting `Backend/**` or `Frontend/**`:

1. Configure AWS via OIDC (`AWS_ROLE_ARN_DEV`).
2. `aws ecr get-login-password | docker login …`.
3. **Backend:** `docker build -t $ECR/minrv-dev-backend:$SHA Backend && docker push …`.
4. **Frontend:** `docker build --build-arg NEXT_PUBLIC_API_URL=https://api.<domain>/api/ --build-arg NEXT_PUBLIC_AZURE_OPENAI_ENDPOINT=… --build-arg NEXT_PUBLIC_AZURE_OPENAI_KEY=… -t $ECR/minrv-dev-frontend:$SHA Frontend && docker push …`.
5. Register new task-def revisions and `aws ecs update-service --force-new-deployment` (or use `aws ecs deploy`).
6. Wait for service stability.

> Best practice: tag images with the commit SHA (not just `latest`) and roll the service to that tag for traceable, reversible deploys. Store `NEXT_PUBLIC_*` build args as GitHub Actions variables/secrets.

---

## 11. Phase 9 — Wire the resources to the apps (env mapping)

### Backend env (ECS task) — source of each value

| Env var | Value / source |
|---------|----------------|
| `AWS_REGION` | `eu-west-1` |
| `COGNITO_USER_POOL_ID` | export `minrv-{env}-UserPoolId` |
| `COGNITO_CLIENT_ID` | export `minrv-{env}-UserPoolClientId` |
| `COGNITO_CLIENT_SECRET` | secret (Option B) or unset (Option A) |
| `DATABASE_URL` | `postgresql://minrv_master:<pw>@<AuroraWriterEndpoint>:5432/minrv?sslmode=require` (pw from `minrv-{env}-DbSecretArn`) |
| `S3_BUCKET_NAME` / `AVATAR_BUCKET_NAME` / `S3_BUCKET` | export `minrv-{env}-AppDataBucketName` |
| `FRONTEND_URL` | `https://app.<domain>` |
| `PORT` | `4000` |
| `NODE_ENV` | `production` |
| AWS creds | **none** — use task role |
| Registry/SMTP/DQA | as required (`ISOMETRIC_*`, `PURO_*`, `VERRA_*`, `SMTP_*`, `DQA_SERVICE_URL`) |

### Frontend env

| Env var | When | Value |
|---------|------|-------|
| `NEXT_PUBLIC_API_URL` | **build arg** | `https://api.<domain>/api/` |
| `NEXT_PUBLIC_AZURE_OPENAI_ENDPOINT` / `_KEY` | build arg | if client-side Azure help UI is used |
| `AZURE_OPENAI_API_KEY` / `_ENDPOINT` / `_API_VERSION` / `_DEPLOYMENT_NAME` | **runtime** | for `/api/chat` route handler |

> The Frontend needs **no** Cognito IDs — all auth goes Frontend → Backend → Cognito.

---

## 12. Phase 10 — Required app-code fixes (do before go-live)

These are real issues found in the code; fold them into the deploy PRs:

1. **CORS** (`Backend/server.js`) — add `https://app.<domain>` (and dev variant) to the `origin` list, or refactor to rely on `FRONTEND_URL` only. Remove stale hardcoded IPs for production.
2. **Auth token consistency** (`Frontend`):
   - `login/page.tsx` stores `IdToken` as `jwttoken` and omits `loginTime`; `AuthContext` expects `AccessToken` + `loginTime` and will auto-logout without it. Align both to the same token and set `loginTime`. (See [Frontend audit](b33fd191-d3ac-406c-990c-1676e2e8a76c).)
3. **Remove/gate `localBypassLogin`** in `userController` for production so auth is strictly Cognito.
4. **Token verification** — `authMiddleware.js` uses `jwt.decode()` (no signature check). `jwks-rsa` is already a dependency; verify Cognito JWTs against the pool JWKS before trusting claims. Strongly recommended before exposing publicly.
5. **Next rewrites/CSP** — applied in Step 5.2 (remove localhost proxy, add `api.<domain>` to `connect-src`).
6. **`unauthorized` page** — `ProtectedRoute` redirects to `/unauthorized`, which doesn't exist; add it.

---

## 13. Phase 11 — Deploy order & commands

CI `STACKS` order (add the new stacks in this sequence):

```
shared → network(+public export) → security → token → identity →
storage(+app-data) → db → ecr → edge/acm → edge/alb → compute(services) →
monitoring → backup → compliance
```

First-time manual image seed (so services have something to run):

```bash
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
ECR=$ACCOUNT.dkr.ecr.eu-west-1.amazonaws.com
aws ecr get-login-password --region eu-west-1 | docker login --username AWS --password-stdin $ECR

docker build -t $ECR/minrv-dev-backend:bootstrap Backend && docker push $ECR/minrv-dev-backend:bootstrap
docker build --build-arg NEXT_PUBLIC_API_URL=https://dev-api.minrv.4401.earth/api/ \
  -t $ECR/minrv-dev-frontend:bootstrap Frontend && docker push $ECR/minrv-dev-frontend:bootstrap
```

Then deploy the infra stacks (push to `v2` or `workflow_dispatch`).

---

## 14. Phase 12 — Verification & smoke tests

```bash
# ALB DNS resolves and HTTPS works
curl -sI https://app.<domain> | head
curl -s  https://api.<domain>/api/health        # -> {"status":"OK", ...}

# ECS services stable
aws ecs describe-services --cluster minrv-dev-ecs \
  --services minrv-dev-frontend minrv-dev-backend \
  --query "services[].[serviceName,runningCount,desiredCount]" --output table
```

Functional checklist:
- [ ] `https://app.<domain>` loads the login page.
- [ ] Register → OTP email arrives → confirm works (Cognito + SMTP wired).
- [ ] Login returns tokens; dashboard loads; `tenant_id`/`roles` present in JWT (pre-token Lambda working).
- [ ] An authenticated API call to `api.<domain>` succeeds (CORS + token accepted).
- [ ] Floating chatbot `/api/chat` works (frontend server route + Azure env).
- [ ] DB writes persist (Aurora reachable from Backend task in app subnet).
- [ ] File upload to S3 works (task role permissions).

---

## 15. Phase 13 — Hardening & operations (best practice)

- **WAF** on the ALB (managed rules + rate limit).
- **HTTPS everywhere**; HSTS already set in `next.config.ts`.
- **Least-privilege task roles** (no `*` once flows are confirmed).
- **Secrets only via Secrets Manager**; rotate DB + registry keys.
- **Drop the hardcoded `x-api-key`** in `Frontend/services/schema.ts` in favor of the JWT (or move to a server-side proxy).
- **Autoscaling** on both services; ECS **circuit breaker + rollback** on deploy.
- **Alarms**: the monitoring stack already watches `HTTPCode_Target_5XX_Count` on `AWS/ApplicationELB` — it will start producing data once the ALB exists. Add target-group health + ECS CPU/Mem alarms to `minrv-{env}-AlarmTopicArn`.
- **Container Insights** is already enabled on the cluster — use it for FE/BE dashboards.
- **Logs**: backend already logs to `/aws/ecs/minrv/{env}/backend`; add a frontend log group.

---

## Appendix A — New CloudFormation stacks summary

| New stack | File | Purpose | Key new exports |
|-----------|------|---------|-----------------|
| (extend) network | `networking/vpc.yml` | route tables + `PublicSubnetIds` | `minrv-{env}-PublicSubnetIds` |
| ecr | `compute/ecr.yml` | image registries | repo names |
| app-data | `storage/app-data.yml` | Backend S3 bucket | `minrv-{env}-AppDataBucketName` |
| acm | `edge/acm.yml` | TLS cert | cert ARN |
| alb | `edge/alb.yml` | ALB, TGs, listener, SG, DNS | `…-FrontendTGArn`, `…-BackendTGArn`, `…-AlbDnsName` |
| (extend) compute | `compute/ecs-fargate-platform.yml` | task roles, FE task def, FE+BE services, autoscaling | — |

---

## Appendix B — Alternative: AWS Amplify Hosting for the Frontend

If you prefer not to containerize the Frontend:

- **Amplify Hosting** supports Next.js App Router SSR + server routes (`/api/chat`) natively (managed build/deploy from the `v2` branch, `Frontend/` as app root).
- Set `NEXT_PUBLIC_API_URL=https://api.<domain>/api/` and the `AZURE_OPENAI_*` runtime vars in Amplify env.
- Backend still runs on **ECS behind the ALB** at `api.<domain>` (Steps 6–9 unchanged).
- Pros: no Dockerfile, no FE task/service, managed TLS/CDN. Cons: another deploy system outside CloudFormation, less network co-location with the VPC.

Decision: use **ECS Fargate** (Appendix A) to keep everything in one VPC/CloudFormation flow; use **Amplify** only if you want managed FE hosting with less infra to maintain.

---

## Appendix C — Open items / risks

1. **Cognito client secret mismatch** (Step 8/9.2) — must be reconciled before any login works.
2. **JWT signature verification** not implemented in Backend (Step 12.4) — security gap for public exposure.
3. **VPC routing** currently incomplete (Step 3) — app subnets need NAT routes for outbound (Cognito/SMTP/registries) and the S3 gateway endpoint should be wired.
4. **`puppeteer`/Certify** automation needs a Chromium-capable image if enabled in this env (Step 5.1).
5. **Static AWS keys → task role** migration (Step 9.1) — confirm all SDK clients pick up the role (they will with the v3 default chain; the v2 `aws-sdk` S3 client also uses the chain when keys are absent).
