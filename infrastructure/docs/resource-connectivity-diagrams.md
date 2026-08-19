# MinRV Infrastructure Resource Connectivity (Diagrams + Best Practices)

This document explains how infrastructure resources in `infrastructure/` connect to each other, both at:
- **deployment time** (CloudFormation stack dependencies)
- **runtime** (request flow, identity flow, data flow, and controls)

It is aligned with:
- `infrastructure/environments/dev/stacks.yaml`
- `infrastructure/environments/staging/stacks.yaml`
- `infrastructure/environments/production/stacks.yaml`
- `infrastructure/docs/stack-dependencies.md`
- `infrastructure/docs/minrv-target-aws-architecture.md`

---

## 1) Deployment Dependency Diagram (Stack-Level)

This is the canonical order across `dev`, `staging`, and `production`.

```mermaid
flowchart TD
    A[github-oidc-deploy-role] --> B[shared / globals]
    B --> C[networking / vpc]
    C --> D[security / kms-and-secrets]
    D --> G[databases / aurora-postgres]
    D --> H[compute / ecs-fargate-platform]
    C --> G
    C --> H

    E[identity / pre-token-claim-injector] --> F[identity / cognito-core]

    B --> I[storage / log-archive]
    G --> H

    H --> J[monitoring / observability]
    G --> J
    I --> J

    G --> K[backup / aws-backup]
    I --> K

    H --> L[compliance / security-baseline]
    G --> L
    J --> L
```

### Why this order is best practice

- deploy trust/bootstrap first (`github-oidc-deploy-role`) so CI/CD can assume least-privilege roles
- create shared and network foundation before stateful workloads
- deploy secrets/KMS/security before DB and compute consume them
- deploy pre-token Lambda before Cognito so trigger wiring is deterministic
- deploy monitoring/backup/compliance after core workloads exist, so controls attach to real resources

---

## 2) Runtime Connectivity Diagram (Application Path)

This shows user/API traffic and backend dependencies.

```mermaid
flowchart LR
    U[User Browser] -->|HTTPS| ALB[ALB / Ingress]
    ALB --> FE[Frontend Service]
    FE -->|API calls| BE[Backend Service]

    BE -->|Auth verify| COG[Cognito User Pool]
    COG -->|Pre token trigger| PTG[Pre-Token Lambda]

    BE -->|Secrets + keys| SEC[KMS + Secrets Manager]
    BE -->|SQL via private subnets| DB[Aurora PostgreSQL]
    BE -->|Logs/artifacts| S3[S3 Log/Archive Buckets]

    BE -->|Metrics/logs/traces| CW[CloudWatch / Observability]
```

### Runtime principles

- all app services run in private networking tiers where possible
- backend is the only component calling sensitive dependencies (DB/secrets)
- identity is centralized in Cognito + trigger-based claim enrichment
- observability is out-of-band and non-blocking to core request path

---

## 3) Identity and Authorization Connectivity

This is the security-critical auth chain.

```mermaid
sequenceDiagram
    participant User as User
    participant FE as Frontend
    participant COG as Cognito
    participant PTG as Pre-Token Lambda
    participant BE as Backend API
    participant DB as Aurora

    User->>FE: Sign in
    FE->>COG: Authenticate
    COG->>PTG: Invoke pre-token trigger
    PTG-->>COG: Inject tenant/role claims
    COG-->>FE: Return JWT
    FE->>BE: API request with JWT
    BE->>COG: Verify JWT (JWKS)
    BE->>DB: Execute tenant-scoped queries
    DB-->>BE: Result set
    BE-->>FE: Response
```

### Best-practice controls in this path

- never trust client-supplied tenant context over verified token claims
- verify JWT cryptographically (JWKS, issuer, audience, expiry)
- enforce tenant scoping in DB layer (RLS target model)
- keep authorization checks centralized in middleware/policy layer

---

## 4) CI/CD Connectivity Diagram (GitHub OIDC + CloudFormation)

This explains how pipeline resources connect to AWS deployment resources.

```mermaid
flowchart LR
    GH[GitHub Actions] -->|OIDC federated assume-role| OIDC[github-oidc-deploy-role]
    OIDC --> CFN[CloudFormation Deploy]

    CFN --> S1[minrv-*-shared]
    CFN --> S2[minrv-*-network]
    CFN --> S3[minrv-*-security]
    CFN --> S4[minrv-*-token]
    CFN --> S5[minrv-*-identity]
    CFN --> S6[minrv-*-storage]
    CFN --> S7[minrv-*-db]
    CFN --> S8[minrv-*-compute]
    CFN --> S9[minrv-*-monitoring]
    CFN --> S10[minrv-*-backup]
    CFN --> S11[minrv-*-compliance]
```

### CI/CD best practices

- OIDC federation only (no long-lived AWS keys in GitHub)
- deploy by ordered stacks from environment manifests
- enforce manual approval at least for production
- use change sets for predictable updates and rollback visibility

---

## 5) Observability, Backup, and Compliance Connectivity

These are cross-cutting controls connected to runtime resources.

```mermaid
flowchart TD
    APP[Compute / ECS Services] --> OBS[Observability Stack]
    DB[Aurora DB] --> OBS
    NET[VPC + Security] --> OBS

    DB --> BAK[AWS Backup Stack]
    S3[S3 Log Archive] --> BAK

    APP --> CMP[Compliance Stack]
    DB --> CMP
    OBS --> CMP
    NET --> CMP
```

### Control-plane best practices

- treat monitoring/backup/compliance as mandatory platform resources, not optional add-ons
- connect alarms to incident channels and runbooks
- ensure backup plans include retention and restore testing
- ensure compliance services are enabled consistently per environment

---

## 6) Environment Isolation Model

Each environment has the same stack topology but separate account context.

```mermaid
flowchart LR
    DEV[Dev Account\n111111111111] -->|promotion source| STG[Staging Account\n222222222222]
    STG -->|promotion source| PRD[Production Account\n333333333333]
```

### Best practices for environment boundaries

- separate AWS accounts per environment (already modeled)
- no shared stateful runtime resources across envs
- promote artifacts/config forward (`dev -> staging -> production`)
- keep region and stack topology consistent to reduce drift

---

## 7) Resource Connection Matrix (Quick Reference)

| Resource/Stack | Connected To | Connection Type | Why |
|---|---|---|---|
| `github-oidc-deploy-role` | GitHub Actions | trust/federation | secure keyless CI access |
| `shared` | all stacks | foundational exports | global names and shared config |
| `networking` | security, db, compute | runtime network boundary | isolation and routing |
| `security` | db, compute | secret and encryption dependency | least privilege and key mgmt |
| `pre-token-claim-injector` | cognito-core | trigger integration | inject normalized claims |
| `cognito-core` | frontend/backend | identity provider | authn/authz root of trust |
| `storage` | monitoring, backup, app logs | data sink/archive | logs/artifacts retention |
| `databases` | backend, backup, monitoring | stateful data plane | persistence and restore |
| `compute` | db, cognito, monitoring | service execution | app runtime |
| `monitoring` | compute/db/storage/network | telemetry + alarms | operational visibility |
| `backup` | db/storage | policy-based backup | disaster recovery |
| `compliance` | all critical resources | security governance | enterprise baseline controls |

---

## 8) Implementation Guardrails (Do/Don't)

### Do

- keep stack order exactly as defined in environment `stacks.yaml`
- keep identity trigger dependency strict: pre-token before Cognito
- keep DB and compute in private subnets with least-privilege SG rules
- enforce same baseline topology across all environments
- document all exported/imported stack values

### Don't

- don't bypass stack order with ad hoc manual deploys
- don't store static AWS credentials in CI
- don't let frontend directly access secrets/data plane resources
- don't deploy monitoring/compliance after go-live as an afterthought
- don't couple dev and prod resources in the same account

---

## 9) Recommended Next Documentation Split

To keep docs maintainable, keep this as the diagram hub and split details into:
- `infrastructure/docs/stack-dependencies.md` (deployment sequencing details)
- `infrastructure/docs/minrv-target-aws-architecture.md` (security and target-state deep dive)
- `infrastructure/docs/runbooks/` (incident and recovery procedures)

