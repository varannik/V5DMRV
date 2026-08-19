# MinRV Target-State AWS Architecture (CloudFormation Standard)

## 1) Executive summary

MinRV currently has a strong functional baseline (Cognito + shared PostgreSQL tenancy model) but has critical security and enterprise-readiness gaps:

- JWTs are decoded and trusted without JWKS signature verification.
- `tenantId` is frequently client-supplied and not consistently server-authorized.
- Tenant isolation is app-enforced only (no PostgreSQL RLS).
- Some admin surfaces are not protected by middleware.
- Audit attribution is inconsistent (`system`/`unknown` fallback paths).

The target architecture moves MinRV to a secure, scalable SaaS platform with:

- Verified JWT authentication + Cognito custom claim injection for `tenant_id`.
- Centralized policy-based authorization middleware.
- Database-enforced tenant isolation with PostgreSQL RLS.
- Aurora PostgreSQL Serverless v2 (HA + PITR + backup controls).
- Multi-account, multi-environment CloudFormation stack model.
- Enterprise security controls (GuardDuty, Security Hub, Config, Inspector, IAM Access Analyzer).
- Full auditability and compliance-ready logging retention.

## 2) Current-state analysis mapped to risks

| Current behavior | Risk | Target control |
|---|---|---|
| `jwt.decode()` in backend middleware | Token forgery / impersonation | JWKS signature validation + issuer/audience checks |
| No `tenant_id` in token | Ambiguous principal context | Pre Token Generation trigger injects canonical `tenant_id` |
| Client-controlled `tenantId` in query/body | Horizontal privilege escalation | Derive tenant from verified token/session context only |
| Shared schema, no RLS | Cross-tenant data exposure on dev mistake | RLS ON + FORCE with restrictive policies |
| Inconsistent authorization checks | Privilege bypass | Central policy engine middleware + route guards |
| Partial audit actor attribution | Compliance/audit failure | Mandatory structured audit envelope on every state change |
| Unprotected admin endpoints | Unauthorized tenant/user operations | Dedicated admin API with strict role + scope controls |
| Tenant creation by `industry` uniqueness | Tenant collision between companies | Org identity model (`organization_id`) + domain verification |

## 3) Deliverable 1 - infrastructure repository structure and stack dependencies

Implemented baseline structure:

- `infrastructure/templates/networking/vpc.yml`
- `infrastructure/templates/security/kms-and-secrets.yml`
- `infrastructure/templates/identity/cognito-core.yml`
- `infrastructure/templates/identity/pre-token-claim-injector.yml`
- `infrastructure/templates/databases/aurora-postgres.yml`
- `infrastructure/templates/compute/ecs-fargate-platform.yml`
- `infrastructure/templates/storage/log-archive.yml`
- `infrastructure/templates/monitoring/observability.yml`
- `infrastructure/templates/backup/aws-backup.yml`
- `infrastructure/templates/compliance/security-baseline.yml`
- `infrastructure/templates/shared/globals.yml`

Environment manifests:

- `infrastructure/environments/dev/stacks.yaml`
- `infrastructure/environments/staging/stacks.yaml`
- `infrastructure/environments/production/stacks.yaml`

Pipeline and scripts:

- `infrastructure/pipelines/github-actions-cfn.yml`
- `infrastructure/scripts/deploy.sh`

### Stack dependency order

1. shared
2. networking
3. security
4. identity-core
5. identity-pre-token
6. storage
7. databases
8. compute
9. monitoring
10. backup
11. compliance

Rationale: deploy identity + network controls before workloads; apply observability/compliance after services exist.

## 4) Deliverable 2 - target AWS architecture

### Networking

- One AWS account per environment (`dev/staging/prod`) under AWS Organizations.
- Multi-AZ VPC with dedicated subnet tiers:
  - Public subnets: ALB, NAT gateways.
  - Private app subnets: ECS tasks, Lambda.
  - Private data subnets: Aurora, ElastiCache, internal endpoints.
- Route tables:
  - Public route: IGW.
  - Private app route: NAT per AZ.
  - Data subnets: no direct internet route.
- VPC endpoints (PrivateLink/Gateway): S3, ECR API/DKR, CloudWatch Logs, Secrets Manager, STS, KMS.
- Security groups: least privilege, explicit source SG references.
- NACLs: coarse subnet guardrails (deny risky ingress ranges, stateless fallback control).
- Route53: hosted zone + weighted/latency routing for DR failover.
- ACM: TLS certs for ALB/API/custom domains.

### Compute decision: ECS Fargate vs App Runner vs EKS

Recommendation: **ECS Fargate** for MinRV primary workloads.

- Why ECS Fargate:
  - Best fit for existing Node.js/Express + Next.js containerized workloads.
  - Lower operational overhead than EKS.
  - Better network/security control and service composition than App Runner.
  - Native integration for task IAM roles, autoscaling, ALB, private networking.

- When to use App Runner:
  - Lightweight internal tools/prototypes; not primary production control plane.

- Why not EKS now:
  - Higher control-plane complexity, cluster operations burden, and platform team requirements.
  - Adopt later only if multi-runtime platform standardization justifies Kubernetes economics.

### Database target: Aurora PostgreSQL Serverless v2

- Multi-AZ writer/reader architecture.
- Backups: 35-day retention + PITR.
- Read scaling: reader endpoint for analytics/reporting workloads.
- DR:
  - Cross-region snapshot replication + warm standby cluster in secondary region.
  - Route53 failover runbook with tested RTO/RPO.
- Connection pooling:
  - RDS Proxy in front of Aurora for Node.js connection burst smoothing.
  - App-level pool limits + retry policy.

## 5) Deliverable 3 - identity architecture

### Authentication controls

- Cognito User Pool with:
  - MFA required for admins, adaptive MFA optional for others.
  - Strong password policy (>=14 chars, complexity, breached password checks via custom challenge if needed).
  - Account lockout and rate limits.
  - Secure account recovery (verified email + admin reset workflows).
- Session strategy:
  - Access/ID token 60m, refresh token 30d (shorter for privileged users).
  - Refresh token rotation policy and revoke on suspicious events.

### Token architecture (migration)

Target JWT claims:

- `sub`
- `email`
- `roles`
- `tenant_id`

Implementation:

- Cognito Pre Token Generation Lambda resolves canonical tenant from authoritative mapping and injects `tenant_id` and normalized `roles`.
- Backend verifies JWT using Cognito JWKS:
  - Validate signature, `iss`, `aud`, `token_use`, `exp`.
  - Cache JWKS with key rotation handling.
- Backend no longer accepts tenant from client payloads for authorization decisions.

### Authorization model

- Keep RBAC role catalog (SuperAdmin, TenantAdmin, ProjectManager, Analyst, Viewer).
- Introduce tenant-aware authorization middleware:
  - Authenticate principal.
  - Bind tenant context from verified token.
  - Evaluate policy matrix (role x action x resource x tenant scope).
- Least privilege defaults:
  - Deny by default.
  - Explicit policy grants.
  - Separate break-glass admin role with MFA + audit tags.

## 6) Deliverable 4 - multi-tenant security model options

### Option A: shared database + shared schema + RLS

Pros:

- Lowest cost and operational complexity.
- Fast onboarding for many SMB/mid-market tenants.
- Easy centralized schema migrations.

Cons:

- Strong dependency on flawless RLS and policy testing.
- Some enterprise buyers may request stricter physical isolation.

### Option B: shared database + schema per tenant

Pros:

- Better blast-radius and customization boundary than Option A.
- Easier tenant-specific extensions.

Cons:

- Migration complexity grows with tenant count.
- Operational overhead for schema lifecycle management.

### Option C: database per tenant

Pros:

- Strongest tenant isolation and compliance story.
- Enterprise premium tier fit for strict contractual controls.

Cons:

- Highest cost and operations overhead.
- Harder fleet-wide migrations and analytics.

### Recommended strategy for MinRV

Primary pattern: **Option A (RLS) + selective Option C for premium enterprise tenants.**

- Carbon registry integrations (Puro.earth, Isometric) usually need shared platform capabilities and centralized integration orchestration; Option A keeps integration velocity high.
- For enterprise customers with strict data residency/isolation clauses, provide Option C as an account/DB isolation tier.
- Avoid Option B unless a specific use case requires schema-level customization without full DB isolation.

## 7) Deliverable 5 - PostgreSQL RLS architecture

### RLS design

- Enable RLS on all tenant-scoped tables.
- Use `ALTER TABLE ... FORCE ROW LEVEL SECURITY`.
- Require session variables per request:
  - `app.tenant_id`
  - `app.user_id`
  - `app.roles`

Example policy pattern:

```sql
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE projects FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation_projects
ON projects
USING (tenant_id = current_setting('app.tenant_id', true)::uuid)
WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);
```

### Session context strategy

- On each DB transaction begin, backend sets:
  - `SET LOCAL app.tenant_id = '<verified tenant uuid>'`
  - `SET LOCAL app.user_id = '<sub>'`
  - `SET LOCAL app.roles = '<json array>'`
- Use transaction-scoped settings to prevent leakage across pooled connections.

### Migration approach from current filtering

1. Add `NOT NULL tenant_id` + FKs where missing.
2. Backfill tenant IDs and validate referential integrity.
3. Add RLS policies in report-only verification mode (parallel checks).
4. Turn on RLS + FORCE for low-risk tables first.
5. Expand to all tenant tables; remove legacy client tenant param usage.
6. Add automated tests that assert cross-tenant reads/writes are denied.

Outcome: developer omission of tenant filter cannot bypass database isolation.

## 8) Deliverable 6 - audit and compliance architecture

### Audit envelope (mandatory fields)

Every action emits structured event with:

- `cognito_sub`
- `email`
- `tenant_id`
- `ip_address`
- `user_agent`
- `action`
- `entity_type`
- `before_state`
- `after_state`
- `timestamp`
- `correlation_id`

### Storage and retention

- App audit events:
  - CloudWatch Logs (hot search 30-90d)
  - Kinesis Firehose -> S3 immutable archive (1-7 years by policy)
- AWS API activity:
  - Organization CloudTrail to dedicated log archive bucket.
- Retention controls:
  - WORM/object lock for regulated logs.
  - KMS encryption at rest.

### Compliance controls

- SOC 2: access control evidence, change management, audit trails.
- ISO 27001: asset inventory/configuration monitoring via AWS Config.
- Data privacy: minimization and redaction for PII in logs.

## 9) Deliverable 7 - security architecture

- GuardDuty: threat detection across account and VPC telemetry.
- Security Hub: central findings aggregation.
- Inspector: ECR/Lambda/EC2 vulnerability scanning.
- AWS WAF on ALB/CloudFront: managed rules + rate-based controls.
- Secrets Manager: DB and integration secrets rotation.
- KMS CMKs: data, logs, and backup encryption.
- AWS Config: conformance packs for CIS/AWS Foundational controls.
- IAM Access Analyzer: external/public access detection.

### Incident response workflow

1. Finding generated (GuardDuty/Security Hub/Config).
2. EventBridge routes high severity findings.
3. SNS/PagerDuty/Slack notification to on-call.
4. SSM automation runbook executes containment (e.g., block SG egress, disable IAM key).
5. Ticket auto-created and post-incident evidence preserved in S3.

## 10) Deliverable 8 - CI/CD architecture

- Source: GitHub Actions with OIDC federation to AWS role (no long-lived AWS keys).
- Pipeline stages:
  1. Template lint (`cfn-lint`), policy checks (`cfn-guard`), security scans (`checkov`).
  2. Create Change Sets for target environment.
  3. Manual approval for staging/prod.
  4. Execute Change Set and monitor rollback alarms.
- Rollback strategy:
  - CloudFormation automatic rollback.
  - Blue/green service deployments in ECS where applicable.
- Environment promotion:
  - `dev -> staging -> production` via immutable artifacts and parameter overrides.

## 11) Deliverable 9 - operations and observability

- CloudWatch dashboards:
  - Auth failures, token refresh failures, 4xx/5xx rates, p95 latency, DB CPU/ACU, queue depth.
- Centralized logging:
  - Structured JSON logs with `correlation_id`, `tenant_id`, `sub`, route/action.
- Distributed tracing:
  - AWS X-Ray / OpenTelemetry collector for backend API and async jobs.
- Alarms and SLOs:
  - Availability SLO (99.9% API monthly).
  - Latency SLO (p95 < 400ms for key endpoints).
  - Error budget burn alerts.
- Runbooks:
  - Auth outage, DB failover, high error rate, token verification failure, registry integration outage.

## 12) Deliverable 10 - phased migration roadmap

### Phase 1 (2-3 weeks): authentication hardening and audit reliability

Scope:

- Replace decode-only auth with Cognito JWKS verification middleware.
- Standardize request identity context (`sub`, `email`, `roles`, `tenant_id` fallback from DB only).
- Fix audit logger attribution fields and correlation IDs.

Dependencies:

- Stable Cognito pool/client metadata.
- Backward-compatible middleware wrappers.

Risks:

- Token validation rejects previously accepted invalid tokens.

Rollback:

- Feature flag old middleware for emergency fallback (timeboxed).

### Phase 2 (2-4 weeks): claim-based tenant context + authorization middleware

Scope:

- Deploy Pre Token Generation Lambda for `tenant_id`/`roles` claim injection.
- Introduce centralized authorization guard on all protected routes.
- Lock down admin endpoints and enforce role + tenant scope checks.

Dependencies:

- Tenant mapping data quality in `user_tenants`.

Risks:

- Incorrect claim injection can lock users out.

Rollback:

- Revert token trigger and retain DB tenant lookup fallback.

### Phase 3 (4-6 weeks): RLS rollout + tenant model redesign

Scope:

- Add canonical `organization` model (replace industry-based uniqueness).
- Enable RLS policies incrementally and remove client tenant trust.
- Add integration tests for cross-tenant denial.

Dependencies:

- Data migration scripts and reconciliation checks.

Risks:

- Query regressions/perf shifts under RLS.

Rollback:

- Table-by-table policy disable with guardrails; revert app queries behind feature flags.

### Phase 4 (6-10 weeks): Aurora migration + platform modernization

Scope:

- Provision Aurora + RDS Proxy + backups.
- Set up CDC/replication from Supabase.
- Run dual-read validation, then cut over writes.
- Migrate compute to ECS Fargate with autoscaling and observability.

Dependencies:

- Migration window planning, data validation tooling.

Risks:

- Data drift during dual-write period.

Rollback:

- Controlled failback to Supabase write path until reconciliation pass.

### Phase 5 (3-5 weeks): enterprise security/compliance controls

Scope:

- Full Security Hub/GuardDuty/Inspector/Config baseline.
- WAF tuning and incident automation.
- Formalize retention and evidence collection for audits.

Dependencies:

- Security operations ownership and on-call model.

Risks:

- Alert fatigue from untuned controls.

Rollback:

- Gradual severity gating and tuned suppression rules.

## 13) Architecture review findings and recommendations

### Security vulnerabilities

- JWT acceptance without cryptographic verification is critical and must be remediated first.
- Untrusted tenant context from client request payload allows potential cross-tenant access.
- Admin endpoints require immediate authentication + authorization middleware.

### Multi-tenancy risks

- Tenant identity based on `industry` uniqueness is structurally unsafe.
- Lack of RLS creates latent cross-tenant data exposure risk.

### Scalability bottlenecks

- Shared single deployment environment limits safe release velocity.
- Missing connection pooling strategy risks DB exhaustion under burst traffic.

### Compliance gaps

- Incomplete actor attribution in audit logs.
- Inconsistent retention/immutability controls for logs and evidence.

### Operational risks

- No formalized runbooks and error-budget based alarms for enterprise operations.
- Limited observability around authorization denials and token lifecycle anomalies.

### Cost optimization opportunities

- Use Aurora Serverless v2 min/max ACU tuning per environment.
- Use Savings Plans for steady ECS baseline capacity.
- Tiered log retention (hot CloudWatch + cold S3 archive).
- VPC endpoint strategy reduces NAT data-processing cost for AWS API traffic.

### Missing/improvement services

- Add WAF, RDS Proxy, EventBridge incident routing, AWS Backup centralized plans.
- Consider AWS RAM / Organizations policy packs for multi-account governance.

---

## Reference implementation files in this repository

- Infrastructure baseline: `infrastructure/`
- Dependency map: `infrastructure/docs/stack-dependencies.md`
- Pipeline baseline: `infrastructure/pipelines/github-actions-cfn.yml`
