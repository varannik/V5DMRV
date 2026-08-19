# DataSentinel Platform API — OpenAPI

Machine-readable contract for partner and UI integrations.

| File | Description |
|------|-------------|
| [`datasentinel-platform-api.openapi.json`](./datasentinel-platform-api.openapi.json) | OpenAPI 3.1 spec (39 endpoints, `/api/v1/*`) |

## Live spec (when API is running)

| URL | Format |
|-----|--------|
| `/openapi.json` | JSON |
| `/api/docs` | Swagger UI |
| `/api/redoc` | ReDoc |

## Regenerate from code

After changing FastAPI routes or Pydantic schemas:

```bash
cd DQA
python3 scripts/export-openapi.py
```

Requires Python dependencies from `datasentinel-platform-api/requirements.txt` and `PYTHONPATH` to `datasentinel-contracts` (handled by the script).

## Import into tools

- **Postman:** Import → Upload `datasentinel-platform-api.openapi.json`
- **Insomnia:** Import → From File
- **Code generators:** `openapi-generator`, `datamodel-code-generator`, etc.

Human-readable integration steps: [`../PARTNER_API_GUIDE.md`](../PARTNER_API_GUIDE.md)

**Meeting / feature map:** [`../OPENAPI_BY_FUNCTIONALITY.md`](../OPENAPI_BY_FUNCTIONALITY.md) — which endpoint powers each Admin UI screen and product workflow.

**Engine services:** [`../ENGINES_OVERVIEW.md`](../ENGINES_OVERVIEW.md) — DQA, Correction, and AI workers; what each covers and why they are separate microservices.
