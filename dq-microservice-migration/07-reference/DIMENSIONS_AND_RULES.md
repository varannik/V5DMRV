# Dimensions and rules

Default seed installs **28 rules** across **8 dimensions** (CO₂ / sensor-oriented). Projects can disable or retune via `PATCH /api/v1/rules/{id}`.

## Dimension weights

| Dimension | Weight |
|-----------|--------|
| Completeness | 0.15 |
| Integrity | 0.20 |
| Timeliness | 0.10 |
| Uniqueness | 0.10 |
| Accuracy | 0.20 |
| Consistency | 0.15 |
| Relevance | 0.10 |
| Readiness | Gate logic (not a simple weight) |

## Hard gates (examples)

| Rule | Role |
|------|------|
| **I-03** | Timestamp sequence — fail fast if time is broken |
| **READ-02 / READ-03** | Final readiness gates (critical violations / coverage) |

## Client tips

- Seed with `POST /api/v1/rules/seed/{project_id}` before the first run.  
- Filter rules in UI with `?dimension=`.  
- Report `dimension_scores` keys are typically **lowercase**; seed metadata may use title case — normalize in one place in your client.
