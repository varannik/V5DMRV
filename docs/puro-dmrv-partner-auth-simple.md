# Puro dMRV Partner authentication (simple)

**Source:** [Getting access as a dMRV Partner](https://docs.api.puro.earth/dmrv/guides/getting-access/prerequisites#getting-access-as-a-drmv-partner) · [Redeeming Partner Access Tokens](https://docs.api.puro.earth/dmrv/guides/getting-access/redeeming-access-tokens) · [Authentication](https://docs.api.puro.earth/dmrv/concepts/authentication)

---

## Who is who

| Role | Meaning |
|------|---------|
| **Supplier** | Carbon-removal account holder in MyPuro (owns facilities) |
| **Partner** | MinRV / dMRV platform — acts **on behalf of** the Supplier via API |

You connect as a **Partner**, not as the Supplier.

---

## Two different secrets (easy to mix up)

| What | Typical prefix | What it is for |
|------|----------------|----------------|
| **Partner Client Secret** | `pcs_…` | **Only** to redeem access. From Puro.earth to you as Partner. |
| **Partner Access Token** | usually `poa_…` | **All normal API calls** (facilities, periods, evidence, …). |

Rule of thumb:

- Secret = “key to get a token”
- Access token = “key to use the API”

---

## How auth works (3 steps)

```text
1. Puro gives Partner a Client Secret (pcs_…)
2. Supplier grants Partner access in MyPuro → one-time authorization code
3. Partner redeems that code with pcs_… → gets Access Token (poa_…)
4. Partner calls the API with Bearer poa_…
```

### Step 1 — Get Partner Client Secret

Puro gives you a **Partner Client Secret** (`pcs_…`).

**Check it works** (from the docs):

```bash
curl -X POST "https://api.portal.puro.earth/v0/partners/auth/access-tokens" \
  -H "Accept: application/json" \
  -H "Authorization: Bearer pcs_YOUR_SECRET"
# (no body)
```

| Response | Meaning |
|----------|---------|
| **400** | Secret is **valid** (empty body is expected to fail with 400) |
| **401** | Secret is **invalid** |

### Step 2 — Supplier grants you access

In **MyPuro** the Supplier:

1. Goes to **Settings → API Access**
2. Clicks **+ Add Partner Access**
3. Gets an **authorization code** (shown once)
4. Shares that code with you (the Partner)

Code expires in **3 days** if not redeemed.

### Step 3 — Redeem → Partner Access Token

You exchange the code for an access token:

```bash
curl -X POST "https://api.portal.puro.earth/v0/partners/auth/access-tokens" \
  -H "Accept: application/json" \
  -H "Authorization: Bearer pcs_YOUR_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"authorizationCode":"CODE_FROM_SUPPLIER"}'
```

Response (example):

```json
{ "accessToken": "poa_abc123xyz..." }
```

**Save this token.** It is shown once. If you lose it, the Supplier must create a new authorization code.

### Step 4 — Call the API

Every normal request uses the **access token** as Bearer:

```bash
curl "https://api.portal.puro.earth/v0/facilities" \
  -H "Accept: application/json" \
  -H "Authorization: Bearer poa_YOUR_ACCESS_TOKEN"
```

First useful call after connect: **list facilities**.

---

## Picture

```mermaid
sequenceDiagram
  participant Puro as Puro.earth
  participant Partner as Partner (MinRV)
  participant Supplier as Supplier (MyPuro)

  Puro->>Partner: Partner Client Secret (pcs_…)
  Supplier->>Supplier: Add Partner Access
  Supplier->>Partner: Authorization code
  Partner->>Puro: POST /partners/auth/access-tokens<br/>Bearer pcs_… + authorizationCode
  Puro->>Partner: Partner Access Token (poa_…)
  Partner->>Puro: GET /facilities<br/>Bearer poa_…
  Puro->>Partner: Facilities list
```

---

## What does *not* work

- Using **only** the Partner Client Secret (`pcs_…`) as the Bearer for `/facilities` — that secret is for **redeem**, not day-to-day API use (unless Puro explicitly gave you that value as an API token).
- Skipping Supplier grant — without an authorization code (or an already-redeemed access token), you cannot act for that Supplier.
- Reusing an expired / revoked access token — Supplier can revoke Partner access anytime; then you need a new code + redeem.

---

## Supplier vs Partner (one line)

| Path | How you get the API Bearer |
|------|----------------------------|
| **Supplier** | Puro gives you an access token directly (support / portal) |
| **Partner (MinRV)** | `pcs_…` + Supplier auth code → redeem → `poa_…` (then use `poa_…`) |

MinRV follows the **Partner** path.

---

## What to put where in MinRV

| You have | Put it in |
|----------|-----------|
| `pcs_…` | Settings → Registries → **Partner Client Secret** |
| Supplier authorization code | Settings → **Redeem** |
| Already-redeemed access token (`poa_…` or working Bearer) | Settings → **Paste access token** → Verify & save |

Then **Test connection** — MinRV calls live `GET /v0/facilities` to confirm.
