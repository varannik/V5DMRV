# Environment & configuration

## Host application (your repo)

| Variable | Required | Description |
|----------|----------|-------------|
| `DATASENTINEL_API_URL` | Yes | Platform API origin |
| `DATASENTINEL_CLIENT_ID` | If M2M | OAuth client id |
| `DATASENTINEL_CLIENT_SECRET` | If M2M | OAuth client secret |
| `DATASENTINEL_RUN_POLL_INTERVAL_MS` | No | Default `2000` |
| `DATASENTINEL_RUN_POLL_MAX_ATTEMPTS` | No | Default `60`–`90` |
| `DATASENTINEL_WEBHOOK_SECRET` | If webhooks | From register response |

Frontend variants: `VITE_DATASENTINEL_API_URL`, `NEXT_PUBLIC_DATASENTINEL_API_URL`.

---

## Platform services (operators only)

| Variable | Service | Purpose |
|----------|---------|---------|
| `DQA_EXECUTION_MODE` | Platform API | `inprocess` \| `sqs` |
| `CORRECTION_EXECUTION_MODE` | Platform API | `inprocess` \| `sqs` |
| `INTERNAL_MESSAGE_SIGNING_KEY` | API + engines | HMAC for SQS envelopes |
| `SQS_*_URL` | API + engines | Request / result queues |
| `S3_DATASETS_BUCKET` | API + engines | Dataset / result objects |
| `AWS_REGION` | All | e.g. `eu-west-1` |
| `DATABASE_URL` | Platform API only | RDS |

Host apps should **not** set SQS/S3/signing keys unless they operate the platform.
