# Glossary

| Term | Meaning |
|------|---------|
| **Platform API** | Public REST service; only integration surface for clients |
| **Engine / worker** | Private SQS consumer (DQA, Correction, or AI) |
| **Project** | Named workspace; holds rules and datasets |
| **Dataset** | Uploaded CSV/Excel stored in S3 with metadata in RDS |
| **Rule** | Quality check configuration (dimension, severity, parameters) |
| **Run** | One execution of DQA against a dataset |
| **Violation** | Single rule failure instance (row/field/severity) |
| **Gate** | Hard fail that can short-circuit or block readiness |
| **Readiness score** | Aggregate quality score (often 0–1) |
| **Suggestion** | Proposed correction; not applied until approved |
| **Tenant** | Isolation boundary in JWT / data model |
| **Job envelope** | Signed SQS message wrapper with expiry |
| **OpenAPI contract** | Machine-readable API source of truth in this pack |
