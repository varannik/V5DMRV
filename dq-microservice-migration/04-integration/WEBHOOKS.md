# Webhooks

Use webhooks when your backend should react to DQA completion without polling.

Requires scope `webhooks:write`.

---

## Register

```http
POST /api/v1/webhooks/
Authorization: Bearer <token>
Content-Type: application/json

{
  "url": "https://your-service.example.com/hooks/datasentinel",
  "events": ["dqa.run.completed"]
}
```

Response includes a **one-time** `secret`. Store it in your secrets manager; it is not shown again.

---

## Delivery payload (example)

```json
{
  "event": "dqa.run.completed",
  "run_id": "550e8400-e29b-41d4-a716-446655440000",
  "project_id": "880e8400-e29b-41d4-a716-446655440003",
  "status": "completed",
  "gate_passed": false,
  "readiness_score": 72.5,
  "timestamp": "2026-06-27T10:02:15Z"
}
```

Header:

```http
X-DataSentinel-Signature: sha256=<hex-digest>
```

---

## Verify signature (Python)

HMAC-SHA256 over the JSON body with **sorted keys** and compact separators:

```python
import hashlib
import hmac
import json

def verify_webhook(body: dict, secret: str, signature_header: str) -> bool:
    prefix = "sha256="
    if not signature_header.startswith(prefix):
        return False
    received = signature_header[len(prefix):]
    payload = json.dumps(body, sort_keys=True, separators=(",", ":")).encode("utf-8")
    computed = hmac.new(secret.encode("utf-8"), payload, hashlib.sha256).hexdigest()
    return hmac.compare_digest(computed, received)
```

Reject requests that fail verification. After verify, fetch the full report with `GET /api/v1/runs/{run_id}/report` if you need violations detail.
