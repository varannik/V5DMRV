# Registry Submission vs Registry Ledger

MinRV talks to carbon registries through **two separate modules**. They share tenant credentials from Settings, but never share orchestration code.

## Domain flow

1. **Connect** registry in Settings (one connection per registry).
2. **Submission** — fetch projects/facilities, submit monitoring data & evidence, registry + VVB review, findings or verified package.
3. **Issuance** — registry issues credits onto their platform.
4. **Issuance Bridge** — MinRV detects issuance and mirrors inventory / lifecycle (`credits.issued`).
5. **Ledger** — hold, deliver, transfer, retire, buy credits.

```text
Settings credentials
        │
        ├──────────────► Registry Submission (/r/{registry}/p/…)
        │                 Certify / dMRV APIs
        │
        └──────────────► Registry Ledger (/ledger)
                          Registry credit APIs (mock|live)
```

## Module map

| Concern | Frontend | Backend |
|---------|----------|---------|
| Submission | `/r/...`, shell `listProjects`, Settings connect | `isometricClient`, `isometricCertifyService`, `/api/puro/*` |
| Ledger | `/ledger` + `ledgerAPI.ts` | `Backend/service/ledger/**`, `/api/ledger/*` |
| Credentials | Settings → Registries | `Backend/service/registryCredentials.js` |
| Bridge only | — | `issuancePoller.js` + `ledger/issuanceBridge.js` |

## Isometric modes

- **Submission** always uses the real Certify HTTP client (`isometricApiClient`).
- **Ledger** uses `ISOMETRIC_LEDGER_MODE=mock|live` (default `mock`) via `isometricProviderRegistry.js`.
- Until real credits exist, leave ledger on **mock**. Set `live` when Registry credit inventory should hit the live API.

## Legacy paths

`POST /api/isometric/registry/{deliveries,transfers,retirements}` and Stripe checkout still exist as **deprecated shims** that delegate to `/api/ledger/isometric/...`. Prefer ledger routes for all new credit UI.

## Adding a registry

1. Implement a **submission** façade (shell adapter + `/api/{registry}`).
2. Optionally implement a **ledger** adapter in `registryLedgerRouter` (Puro CORC / Registry Connect later).
3. Do not put deliver/retire into submission workspace pages.

## Evidence ↔ measured values

Isometric Certify requires sources linked to datapoints before verification. See [sources-datapoints-ux.md](./sources-datapoints-ux.md) for the Monitoring + Evidence UX and registry-adapter contract (`listEvidenceArtifacts`, `createMeasuredValue`). Puro maps evidence-requests/values later without cloning Certify Sources UI.
