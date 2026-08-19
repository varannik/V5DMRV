# Correction Engine

**Question answered:** What deterministic fix could we apply to this violation?

| Item | Detail |
|------|--------|
| Service | `datasentinel-correction-engine` |
| Trigger | `POST /api/v1/corrections/generate/{run_id}` |
| Input | Dataset URI + violations + correction rules snapshot |
| Output | Suggestions JSON on S3 (`suggestion_source: rule_engine`) |
| Events | `correction.requested` / `correction.completed` |

---

## Strategies

| Strategy | Typical use |
|----------|-------------|
| Linear interpolation | Spike / flatline on time-series |
| Forward-fill | Null imputation |
| Exclusion | Non-operational rows (e.g. REL-01) |
| Substitution | Fixed replacement |
| Formula | Parameterized logic |
| Auto-fallback | Default per DQA rule ID when no project rule matches |

---

## Human-in-the-loop

The engine **suggests** only. Nothing is written into the cleaned dataset until:

1. Approve (or bulk-approve)  
2. `POST /api/v1/corrections/apply/{dataset_id}`  
3. Optional export  

Approvals also create **AI training feedback**.
