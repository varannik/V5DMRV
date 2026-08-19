# MinRV v2 Infrastructure (CloudFormation)

Greenfield AWS platform for MinRV **v2** (`v2` branch, `eu-west-1`). New Cognito pool, new data plane, new users—**no migration** from legacy `main`.

## Directory layout

- `templates/`: reusable CloudFormation templates grouped by domain
- `parameters/`: shared parameter files consumed by pipelines
- `environments/`: stack deployment manifests per environment
- `pipelines/`: CI/CD definitions for CloudFormation deployments
- `scripts/`: helper scripts for validation, change sets, and deploys
- `docs/`: architecture, dependencies, and migration notes

## Stack deployment order

1. `identity/github-oidc-deploy-role.yml` (bootstrap per account)
2. `shared/globals.yml`
3. `networking/vpc.yml`
4. `security/kms-and-secrets.yml`
5. `identity/pre-token-claim-injector.yml` (Lambda **before** Cognito)
6. `identity/cognito-core.yml` (new v2 User Pool + trigger)
7. `storage/log-archive.yml`
8. `databases/aurora-postgres.yml`
9. `compute/ecs-fargate-platform.yml`
10. `monitoring/observability.yml`
11. `backup/aws-backup.yml`
12. `compliance/security-baseline.yml`

See `docs/stack-dependencies.md` and `docs/bootstrap-v2.md`.

## AWS region

- **Primary region:** `eu-west-1` (Ireland) — EU data residency, strong enterprise/GDPR adoption, and full service coverage for this stack.
- **DR (recommended later):** `eu-central-1` (Frankfurt) for cross-region Aurora snapshots and failover runbooks.

All environment manifests and the GitHub Actions workflow deploy to `eu-west-1`.

## Deployment model

- One AWS account per environment (`dev`, `staging`, `production`)
- Parameterized templates with environment-specific values in `environments/*`
- GitHub Actions deploys via Change Sets and explicit approval gates (`staging`, `production`)

## GitHub Actions workflow

- Active workflow: `.github/workflows/cloudformation-infrastructure.yml`
- Platform branch: **`v2`** (legacy `main` is not auto-deployed)
- Trigger behavior:
  - `pull_request`: validate/lint/security-scan only
  - `push` to **`v2`**: plan + apply `dev` → `staging` → `production`
  - `workflow_dispatch`: deploy one environment (`dev`, `staging`, or `production`)
- Manual approvals: GitHub Environments on `staging` and `production` apply jobs

### Bootstrap (required once per AWS account)

1. Run `./infrastructure/scripts/bootstrap-dev-oidc.sh` (see `docs/bootstrap-v2.md`).
2. Set GitHub secrets from stack output `GitHubActionsDeployRoleArn`:
   - `AWS_ROLE_ARN_DEV`
   - `AWS_ROLE_ARN_STAGING`
   - `AWS_ROLE_ARN_PRODUCTION`
3. Push to `v2` or run workflow manually.

OIDC trust allows branch `v2` and GitHub environments `dev` / `staging` / `production`.

## Parameter files

- Environment-specific CloudFormation parameters are in `infrastructure/parameters/{dev|staging|production}/*.json`
- Each stack has its own parameter file to keep template inputs explicit and least-privilege.

## Deployment script

- `infrastructure/scripts/deploy.sh` performs:
  - deterministic Change Set naming per stack + commit SHA
  - idempotent re-runs (existing Change Set deletion before re-create)
  - no-change handling (`didn't contain changes`)
  - execute mode with create/update wait logic

## Notes

- The templates are intentionally modular to reduce blast radius and allow phased migration.
- Existing Supabase/PostgreSQL workloads can coexist during migration to Aurora.
# CI re-trigger 2026-06-08T07:55:22Z
# CI re-trigger 2026-06-08T08:30:07Z
