# Workflows

Replace `HOST` with your Platform API base URL.

## End-to-end curl (demo / smoke test)

```bash
HOST="${DATASENTINEL_API_URL:-http://localhost:8000}"

# 1. Login
TOKEN=$(curl -s -X POST "$HOST/api/v1/auth/token" \
  -d "username=admin@datasentinel.io&password=admin123" \
  | jq -r .access_token)

# 2. Project
PROJECT=$(curl -s "$HOST/api/v1/projects/" \
  -H "Authorization: Bearer $TOKEN" | jq -r '.[0].id')

# 3. Seed rules (once per project)
curl -s -X POST "$HOST/api/v1/rules/seed/$PROJECT" \
  -H "Authorization: Bearer $TOKEN"

# 4. Upload
DATASET=$(curl -s -X POST "$HOST/api/v1/datasets/upload" \
  -H "Authorization: Bearer $TOKEN" \
  -F "project_id=$PROJECT" -F "file=@sample.csv" | jq -r .id)

# 5. Run DQA (async)
RUN=$(curl -s -X POST "$HOST/api/v1/runs/" \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d "{\"dataset_id\":\"$DATASET\",\"project_id\":\"$PROJECT\"}" | jq -r .id)

# 6. Poll
until [[ $(curl -s "$HOST/api/v1/runs/$RUN" \
  -H "Authorization: Bearer $TOKEN" | jq -r .status) == "completed" ]]; do
  sleep 2
done

# 7. Report
curl -s "$HOST/api/v1/runs/$RUN/report" \
  -H "Authorization: Bearer $TOKEN" | jq .

# 8. Corrections (optional)
curl -s -X POST "$HOST/api/v1/corrections/generate/$RUN" \
  -H "Authorization: Bearer $TOKEN"
```

---

## Client implementation notes

### Create run

- Expect **HTTP 202** and `status: "queued"` in AWS / SQS mode.
- Axios / fetch: treat 202 as success; do not require 200.

### Polling

```
interval: 1–3s
stop when status ∈ {completed, failed}
then GET /runs/{id}/report or /violations
```

Cap attempts (`DATASENTINEL_RUN_POLL_MAX_ATTEMPTS`) and surface timeout errors.

### Response conventions

| Field | Convention |
|-------|------------|
| `readiness_score` | Often **0–1**; multiply ×100 for UI % |
| `dimension_scores` keys | **lowercase** (`integrity`, `completeness`, …) |
| Run terminal states | `completed`, `failed` |

### Corrections in SQS mode

`POST /corrections/generate/{run_id}` may return before suggestions are persisted. Poll:

```
GET /corrections/suggestions?dataset_id=…&status=pending
```

until `count > 0` or a timeout.

### Correction journey

1. DQA `completed`  
2. `POST /corrections/generate/{run_id}`  
3. List pending suggestions  
4. `POST /corrections/approve` or `bulk-approve`  
5. `POST /corrections/apply/{dataset_id}`  
6. `GET /corrections/export/{dataset_id}`  

Approvals write `ai_training_feedback` for the AI engine.

---

## Partner vs Admin UI

| Need | Approach |
|------|----------|
| Same workflow as operators | Auth → projects → upload → seed → runs → report → corrections |
| Unattended automation | `POST /auth/client-token` |
| Push instead of poll | Webhooks — see [`WEBHOOKS.md`](./WEBHOOKS.md) |
| Codegen | Import OpenAPI from `03-api-contract/openapi/` |
