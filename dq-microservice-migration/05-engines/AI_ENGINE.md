# AI Engine

**Question answered:** Given past approved fixes, what value should we suggest now?

| Item | Detail |
|------|--------|
| Service | `datasentinel-ai-engine` |
| Modes | Training + prediction |
| Model files | S3 `.joblib` registry |
| Min samples to train | **50** per `(project, field, error_type)` |
| Suggestion tag | `suggestion_source: ai_engine` |

---

## Modes

| Mode | Event | When |
|------|-------|------|
| Training | `ai.training.triggered` | Feedback count crosses threshold |
| Prediction | `ai.predict.requested` | After DQA when a model exists |

---

## Model (current implementation)

| Attribute | Value |
|-----------|-------|
| Algorithm | `GradientBoostingRegressor` (scikit-learn) |
| Features | `lag_1`, `lag_2`, `rolling_mean`, `rolling_std`, `hour_of_day` |
| Target | Analyst-approved corrected value |
| Path pattern | `s3://{models-bucket}/projects/{project}/{field}/{error_type}/model.joblib` |

---

## Learning loop

```mermaid
sequenceDiagram
    participant Analyst
    participant API as Platform API
    participant AI as AI Engine
    participant S3 as S3 Models

    Analyst->>API: POST /corrections/approve
    API->>API: Save ai_training_feedback
    API->>AI: ai.training.triggered when ready
    AI->>S3: Save model.joblib
    API->>AI: ai.predict.requested on later generate
    AI->>S3: Load model, write suggestions
```

Clients only see AI via Workbench suggestions and `GET /api/v1/ai/feedback/stats` / `GET /api/v1/ai/models`.
