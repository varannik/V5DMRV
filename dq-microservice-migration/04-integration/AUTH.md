# Authentication

## Mode A — User login (browsers / operators)

```http
POST /api/v1/auth/token
Content-Type: application/x-www-form-urlencoded

username=admin@datasentinel.io&password=<password>
```

Response includes `access_token` and `user` profile. Send on every call:

```http
Authorization: Bearer <access_token>
```

Validate session with `GET /api/v1/auth/me`.

**SPA guidance:** Prefer memory or httpOnly cookie via your BFF. If using `localStorage`, accept XSS risk and keep token lifetime short.

Default **dev** credentials (change in production): `admin@datasentinel.io` / `admin123`.

---

## Mode B — Client credentials (server-to-server)

For ETL jobs, partner backends, and BFFs.

```http
POST /api/v1/auth/client-token
Content-Type: application/json

{
  "client_id": "partner-portal-v1",
  "client_secret": "<secret>"
}
```

Requires an `api_clients` row provisioned by a platform admin (`client_id`, hashed secret, `tenant_id`, scopes).

**Never** ship `client_secret` to browsers or mobile apps.

---

## Scopes

| Scope | Used for |
|-------|----------|
| `dqa:run` | Trigger DQA runs |
| `datasets:write` | Upload datasets |
| `corrections:write` | Generate / approve corrections |
| `webhooks:write` | Register webhooks |
| `admin:*` | Full access |

User tokens receive default scopes. Client tokens receive only assigned scopes. Missing scope → **403**.

---

## JWT claims (conceptual)

| Claim | Meaning |
|-------|---------|
| `sub` | User or client identity |
| `tenant_id` | Data isolation boundary |
| `role` | Human role (user tokens) |
| `scopes` | Capability list |
| `type` | `user` \| `client` (when present) |

All resource queries on the Platform API are tenant-filtered from the token.
