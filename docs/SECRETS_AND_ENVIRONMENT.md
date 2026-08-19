# Secrets and environment reference

This document is the source of truth for **where secrets live**. Real values belong in local `.env` files, AWS Secrets Manager, or GitHub Actions secrets — never in git.

GitHub push protection blocked `refs/heads/main` because live credentials were committed. Those values have been removed from the tree. **Rotate every secret that was previously in git** — removing it from the repo does not invalidate it.

Templates:

- Backend: `Backend/.env.example`
- DQA: `DQA new/.env.example`

---

## 1. Secrets GitHub blocked (removed)

| GitHub detector | Where it was | What to use instead | Rotate? |
|-----------------|--------------|---------------------|---------|
| Azure Active Directory Application Secret | `Backend/config/microsoftSSOConfig.js` | `MICROSOFT_CLIENT_SECRET` | **Yes** — Azure Portal → App registrations → Certificates & secrets. Create a new secret, delete the leaked one. |
| Microsoft Azure Entra ID Token (× many) | `logs/backend-out.log` (SSO callback dumped `accessToken` / `idToken`) | Runtime only. Do not persist. Logs are gitignored. | Tokens expire; no action unless still valid. Stop logging token bodies (done). |
| AWS Cognito access JWTs | `Backend/4401_Fetro.postman_collection` `Authorization` headers | Postman collection variable `{{Token}}` | Tokens expire. Paste a fresh token locally; never commit it. |

GitHub reported **154 additional detections**, almost all Entra JWTs in `logs/backend-out.log` (158 JWT matches in that file). The same log also contained OAuth authorization codes and user emails.

Removed from version control (still ignored locally):

- `logs/backend-out.log`
- `logs/backend-error.log`
- `logs/frontend-out.log`
- `logs/frontend-error.log`
- `logs/health-check.log`
- `logs/chkrootkit-final-20251208_191744.log`
- `logs/rkhunter-final-20251208_191909.log`
- `Frontend/frontend.log`

---

## 2. How to set values

### Local development

```bash
cp Backend/.env.example Backend/.env
# fill in values — Backend/.env is gitignored
```

Microsoft SSO (legacy, not mounted in `server.js`):

```bash
MICROSOFT_CLIENT_ID=<Azure app (client) ID>
MICROSOFT_CLIENT_SECRET=<Azure client secret — never commit>
MICROSOFT_TENANT_ID=<Entra tenant ID>
MICROSOFT_REDIRECT_URI=http://localhost:4000/api/sso/microsoft/callback
```

### Production / AWS

Store the same keys in Secrets Manager (see `infrastructure/templates/security/kms-and-secrets.yml`) and inject them into ECS task definitions. Do not bake values into `task-def.json` snapshots.

---

## 3. Environment catalog

Empty in `.env.example` means **required at runtime for that feature**. IDs that are not secret (region, public client id) are still listed so operators have one checklist.

### Backend — core

| Variable | Secret? | Used by | Purpose |
|----------|---------|---------|---------|
| `PORT` | No | `server.js` | HTTP port (default `4000`) |
| `NODE_ENV` | No | many | `development` / `production` |
| `FRONTEND_URL` | No | CORS, redirects, mock URLs | Frontend origin |
| `LOG_LEVEL` | No | `logger.js` | Winston level |
| `JWT_SECRET` | **Yes** | `userService.js` | Local JWT signing when Cognito is bypassed |
| `DATABASE_URL` | **Yes** | `config/db.js` | Postgres connection string |
| `DB_HOST` | No | migrations / correction routes | Discrete DB host if URL unused |
| `DB_PORT` | No | same | Default `5432` |
| `DB_USER` | No | same | DB user |
| `DB_PASSWORD` | **Yes** | same | DB password |
| `DB_NAME` | No | same | Database name |

### Backend — AWS & Cognito

| Variable | Secret? | Used by | Purpose |
|----------|---------|---------|---------|
| `AWS_REGION` | No | Cognito, S3, Bedrock | Default `eu-west-1` |
| `AWS_ACCESS_KEY_ID` | **Yes** | AWS SDK (local only; ECS uses the task role) | Access key |
| `AWS_SECRET_ACCESS_KEY` | **Yes** | AWS SDK | Secret key |
| `AWS_SESSION_TOKEN` | **Yes** | AWS SDK | Temporary session token |
| `COGNITO_USER_POOL_ID` | No | `cognitoConfig.js`, `userService.js` | User pool |
| `COGNITO_CLIENT_ID` | No | same | App client id (public for SPAs) |
| `COGNITO_CLIENT_SECRET` | **Yes** | `cognitoHelper.js` | App client secret if the client is confidential |
| `S3_BUCKET_NAME` | No | `s3Config.js` | Sensor / CSV bucket |
| `AVATAR_BUCKET_NAME` | No | `userProfileController.js` | Avatar bucket |
| `BEDROCK_MODEL_ID` | No | `bedrockService.js` | Bedrock model id |

### Backend — Microsoft Entra ID (legacy SSO)

| Variable | Secret? | Used by | Purpose |
|----------|---------|---------|---------|
| `MICROSOFT_CLIENT_ID` | No | `microsoftSSOConfig.js` | Azure app (client) ID |
| `MICROSOFT_CLIENT_SECRET` | **Yes** | `microsoftSSOConfig.js` | Azure app secret (was hardcoded; **rotate**) |
| `MICROSOFT_TENANT_ID` | No | `microsoftSSOConfig.js` | Entra tenant ID |
| `MICROSOFT_REDIRECT_URI` | No | `microsoftSSOConfig.js` | OAuth callback URL |

### Backend — email

| Variable | Secret? | Used by | Purpose |
|----------|---------|---------|---------|
| `SMTP_HOST` | No | `emailService.js` | SMTP host |
| `SMTP_PORT` | No | same | Default `587` |
| `SMTP_SECURE` | No | same | `true` for 465 |
| `SMTP_USER` | No | same | SMTP username |
| `SMTP_PASS` | **Yes** | same | SMTP password / app password |

### Backend — registries

| Variable | Secret? | Used by | Purpose |
|----------|---------|---------|---------|
| `ISOMETRIC_API_BASE` | No | `isometricApiClient.js` | API base URL |
| `ISOMETRIC_ACCESS_TOKEN` | **Yes** | same | Fallback access token (prefer DB per tenant) |
| `ISOMETRIC_CLIENT_SECRET` | **Yes** | same | Fallback client secret |
| `ISOMETRIC_CLIENT_ID` | No | `registryService.js` | Client id |
| `ISOMETRIC_TOKEN_ENDPOINT` | No | same | Token URL |
| `ISOMETRIC_WEBHOOK_SECRET` | **Yes** | `certifyWebhookController.js` | Webhook HMAC |
| `ISOMETRIC_LEDGER_MODE` | No | ledger adapters | `mock` or live |
| `ISOMETRIC_DESIGN_SYNC` | No | `projectDesignController.js` | Feature flag |
| `PURO_API_BASE` | No | `puroApiClient.js` | API base |
| `PURO_PARTNER_CLIENT_SECRET` | **Yes** | `puroService.js` | Partner secret (prefer DB) |
| `PURO_ACCESS_TOKEN` | **Yes** | same | Partner access token |
| `ENABLE_PURO_INTEGRATION` | No | `puroService.js` | Feature flag |
| `PURO_ALLOW_PRODUCTION_WRITES` | No | `puroService.js` | Write guard |
| `VERRA_CLIENT_ID` | No | `registryService.js` | Verra client |
| `VERRA_CLIENT_SECRET` | **Yes** | same | Verra secret |
| `VERRA_API_BASE` | No | same | API base |
| `VERRA_TOKEN_ENDPOINT` | No | same | Token URL |

### Backend — DataSentinel / DQA

| Variable | Secret? | Used by | Purpose |
|----------|---------|---------|---------|
| `DATASENTINEL_ENABLED` | No | `datasentinelConfig.js` | Feature flag |
| `DATASENTINEL_API_URL` | No | same | Platform URL |
| `DATASENTINEL_CLIENT_ID` | No | same | M2M client id |
| `DATASENTINEL_CLIENT_SECRET` | **Yes** | same | M2M client secret (never `NEXT_PUBLIC_*`) |
| `DATASENTINEL_RUN_POLL_INTERVAL_MS` | No | same | Poll interval |
| `DATASENTINEL_RUN_POLL_MAX_ATTEMPTS` | No | same | Poll cap |
| `DQA_SERVICE_URL` | No | `dqaAnomalyService.js` | Local DQA service |
| `DQA_TIMEOUT` | No | same | Timeout ms |

### Backend — other flags

| Variable | Secret? | Purpose |
|----------|---------|---------|
| `ENABLE_ISSUANCE_POLLER` | No | Credit issuance sync |
| `ISSUANCE_POLL_INTERVAL_MS` | No | Poller interval |
| `ALLOW_SANDBOX_IN_PROD` | No | Sandbox guard |
| `ENABLE_MOCK_HEALTH` | No | Mock health in production |
| `MONITORING_MAX_UPLOAD_BYTES` | No | Upload size cap |
| `MONITORING_MAX_UPLOAD_ROWS` | No | Row cap |
| `CERTIFY_LOGIN_EMAIL` | No | Isometric UI automator |
| `CERTIFY_LOGIN_PASSWORD` | **Yes** | Isometric UI automator |

### Frontend

| Variable | Secret? | Used by | Purpose |
|----------|---------|---------|---------|
| `NEXT_PUBLIC_API_URL` | No | `schema.ts`, `next.config.ts` | API base (public) |
| `AWS_REGION` / `AWS_DEFAULT_REGION` | No | `lib/bedrock.ts` | Bedrock region if used from Next |
| `BEDROCK_MODEL_ID` | No | same | Model id |
| `E2E_EMAIL` / `E2E_PASSWORD` | **Yes** | Playwright | Local e2e only — keep in a gitignored env file |

### DQA (`DQA new/.env.example`)

| Variable | Secret? | Purpose |
|----------|---------|---------|
| `AZURE_OPENAI_API_KEY` | **Yes** | Azure OpenAI |
| `AZURE_OPENAI_ENDPOINT` | No | Resource endpoint |
| `REDIS_PASSWORD` | **Yes** | Redis (empty if local unsecured) |
| `REDIS_HOST` / `REDIS_PORT` | No | Cache |

---

## 4. Postman

`Backend/4401_Fetro.postman_collection` uses `Authorization: Bearer {{Token}}`.

1. Sign in locally and copy a Cognito access token.
2. Set collection variable `Token`.
3. Do not export the collection with a filled `Token` back into git.

---

## 5. What must never be committed

- `.env`, `.env.local`, `*.pem`
- `logs/`, `*.log` (SSO used to print full Entra tokens)
- Live JWTs, refresh tokens, API keys, client secrets
- Database dumps with credentials

If GitHub push protection fires again, do **not** click “allow the secret”. Remove it from the commit (including history of unpushed commits) and rotate the value.
