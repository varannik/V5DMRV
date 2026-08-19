# MinRV v2 platform bootstrap (greenfield, eu-west-1)

This guide covers the **first-time** setup for a new v2 AWS account. There is **no user migration** from legacy MinRV.

## Branch and repo

- Platform line: Git branch **`v2`** (legacy app remains on `main`)
- GitHub repo: `4401digitalisation/minrv`

## Stack order (CloudFormation)

1. `github-oidc-deploy-role` — GitHub Actions OIDC + deploy role
2. `shared` → `network` → `security`
3. `pre-token-claim-injector` — Lambda (must exist before Cognito)
4. `cognito-core` — **new** User Pool with Pre Token trigger wired
5. `storage` → `database` → `compute` → `monitoring` → `backup` → `compliance`

## One-time bootstrap per AWS account

GitHub Actions cannot assume a role until the OIDC stack exists. First account setup:

### IAM permissions

Creating the GitHub OIDC provider requires **`iam:CreateOpenIDConnectProvider`** (usually account admin only).

If your IAM user lacks that permission:

1. An admin runs once: `./infrastructure/scripts/create-github-oidc-provider.sh`
2. You run: `./infrastructure/scripts/bootstrap-dev-oidc.sh` (uses existing provider, creates deploy role only)

Admin policy reference: `infrastructure/docs/iam-bootstrap-admin-policy.json`

If bootstrap failed with `CREATE_FAILED` / `ROLLBACK_COMPLETE`, delete the stack and retry:

```bash
aws cloudformation delete-stack --stack-name minrv-dev-oidc --region eu-west-1
aws cloudformation wait stack-delete-complete --stack-name minrv-dev-oidc --region eu-west-1
```

### Option A — Bootstrap script (recommended)

From the repository root, with AWS credentials for the **dev** account:

```bash
export AWS_REGION=eu-west-1
# optional: export AWS_PROFILE=minrv-dev

./infrastructure/scripts/bootstrap-dev-oidc.sh
```

The script is **idempotent**:

1. Refuses to run if stack `minrv-dev-oidc` is in a failed state (delete stack first)
2. Runs `cloudformation deploy` to create or **update** the deploy role policy from the latest template
3. Validates IAM deploy role and GitHub OIDC provider exist

Re-run bootstrap after changing `github-oidc-deploy-role.yml` (for example when new platform APIs such as ECR or ACM are added to the policy).

For staging/production:

```bash
./infrastructure/scripts/bootstrap-oidc.sh staging
./infrastructure/scripts/bootstrap-oidc.sh production
```

### Option B — Manual AWS CLI

```bash
export AWS_REGION=eu-west-1
aws cloudformation deploy \
  --stack-name minrv-dev-oidc \
  --template-file infrastructure/templates/identity/github-oidc-deploy-role.yml \
  --parameter-overrides file://infrastructure/parameters/dev/oidc.json \
  --capabilities CAPABILITY_NAMED_IAM \
  --region eu-west-1
```

Copy the role ARN into GitHub repository secret:

| Secret | Environment |
|--------|-------------|
| `AWS_ROLE_ARN_DEV` | dev account role ARN |
| `AWS_ROLE_ARN_STAGING` | staging account role ARN |
| `AWS_ROLE_ARN_PRODUCTION` | production account role ARN |

Create GitHub **Environments** `dev`, `staging`, `production` (required reviewers on staging/production).

### Option B — After secrets are set

Push to **`v2`** or run **Actions → cloudformation-infrastructure → Run workflow** (pick environment).

## Cognito v2 (new users only)

- New User Pool per environment (`minrv-{env}-v2-users`)
- Groups: SuperAdmin, TenantAdmin, ProjectManager, Analyst, Viewer
- JWT claims injected at token issue: `tenant_id`, `roles`, `email`
- Set app config from stack outputs:
  - `COGNITO_USER_POOL_ID`
  - `COGNITO_CLIENT_ID`
  - `AWS_REGION=eu-west-1`

Users **register fresh** on v2; no import from legacy pool.

## OIDC trust policy

The deploy role trusts:

- `repo:4401digitalisation/minrv:ref:refs/heads/v2`
- `repo:4401digitalisation/minrv:environment:{dev|staging|production}`

Adjust `DeployBranch` in `infrastructure/parameters/*/oidc.json` if the integration branch name changes.

## Ingress (CloudFront → ALB)

Public HTTPS uses **CloudFront in front of the ALB** (no custom domain required
for dev). Stack order: `alb` → `cloudfront` → `compute`.

| Export | Value |
|--------|--------|
| `AppBaseUrl` | `https://dxxxx.cloudfront.net` (or custom domain when configured) |
| `AlbDnsName` | Internal ALB origin (HTTP only) |

The frontend is built with `NEXT_PUBLIC_API_URL=/api/` so browser calls stay
same-origin through CloudFront; ALB path rules still route `/api/*` to backend
vs Next.js server routes.

**Optional custom domain:** set `CustomDomainName` and `AcmCertificateArn`
(us-east-1) in `infrastructure/parameters/{env}/cloudfront.json`, then add a
DNS CNAME/alias to the distribution.

**Migrate `AppBaseUrl` from ALB to CloudFront** (if compute already exists):

1. Deploy `minrv-{env}-cloudfront` (creates the `AppBaseUrl` export).
2. Update `minrv-{env}-alb` (removes the old HTTP `AppBaseUrl` export).
3. Redeploy `minrv-{env}-compute` so `FRONTEND_URL` picks up the HTTPS URL.

If step 2 fails because the export is still imported, deploy cloudfront first,
then update alb, then update compute.

Delete a failed `minrv-{env}-acm` stack if present from an earlier attempt (not
used by the CloudFront path):

```bash
aws cloudformation delete-stack --stack-name minrv-dev-acm --region eu-west-1
aws cloudformation wait stack-delete-complete --stack-name minrv-dev-acm --region eu-west-1
```

Re-run `./infrastructure/scripts/bootstrap-dev-oidc.sh` after pulling IAM changes
that add `cloudfront:*` to the deploy role.

### Browser shows raw text (`1:"$Sreact.fragment"`, `I[...]`) on any page

This is Next.js **RSC flight payload** (`Content-Type: text/x-component`), not a
bug in a single route like `/process`. It can appear on **any** App Router page
(`/login`, `/process`, `/stakeholder`, etc.) when CloudFront cached an RSC response
and later serves it for a normal HTML navigation.

The `minrv-{env}-cloudfront` stack uses `NextAppCachePolicy`, which puts RSC headers
and query strings in the cache key for **all** paths on the distribution. After
deploying an updated cloudfront stack, create a CloudFront invalidation for `/*`:

```bash
DIST_ID=$(aws cloudformation list-exports --region eu-west-1 \
  --query "Exports[?Name=='minrv-dev-CloudFrontDistributionId'].Value" --output text)
aws cloudfront create-invalidation --distribution-id "$DIST_ID" --paths "/*"
```

Then hard-refresh the browser (Cmd+Shift+R).

## Troubleshooting

### `ecr:CreateRepository` AccessDenied during CI

The GitHub deploy role policy lives in the **OIDC bootstrap stack**, not in the CI pipeline. If CI fails with `not authorized to perform: ecr:CreateRepository` on `minrv-{env}-github-actions-cfn`, the live IAM policy is stale.

1. Re-sync bootstrap (with admin or bootstrap-capable AWS credentials):

   ```bash
   ./infrastructure/scripts/bootstrap-dev-oidc.sh
   ```

2. Delete the failed CloudFormation stack (example: ECR):

   ```bash
   aws cloudformation delete-stack --stack-name minrv-dev-ecr --region eu-west-1
   aws cloudformation wait stack-delete-complete --stack-name minrv-dev-ecr --region eu-west-1
   ```

3. Re-run **cloudformation-infrastructure** or deploy the stack again.

## Notes

- **IAM OIDC provider** is one per AWS account; a second create fails—import or skip if it already exists.
- Tighten `GitHubActionsDeployPolicy` after the platform stabilizes (replace broad `*` actions with scoped resources).
