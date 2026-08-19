# Stack dependencies

Platform branch: **`v2`** · Region: **`eu-west-1`** · Greenfield (no legacy user migration)

## Dependency graph

```text
github-oidc (bootstrap)
    ↓
shared → networking → security
    ↓
pre-token Lambda  →  cognito-core (pool + trigger permission)
    ↓
storage → databases → compute → monitoring → backup → compliance
```

## Stack details

| Stack | Depends on | Exports used by |
|-------|------------|-----------------|
| `github-oidc-deploy-role` | — | GitHub secret `AWS_ROLE_ARN_*` (manual) |
| `shared` | — | Artifact bucket |
| `networking` | — | VPC, subnets |
| `security` | networking | KMS, DB secret, security groups |
| `pre-token-claim-injector` | — | `PreTokenFunctionArn` |
| `cognito-core` | pre-token export | `UserPoolId`, `UserPoolClientId` |
| `storage` | — | Log buckets |
| `databases` | network, security | Aurora endpoints |
| `compute` | network, security | ECS cluster |
| `monitoring` | — | SNS alarms |
| `backup` | — | Backup vault |
| `compliance` | — | Security services |

## Runtime sequencing

1. Bootstrap **OIDC** (once per account) and configure GitHub secrets.
2. Deploy foundation: `shared`, `networking`, `security`.
3. Deploy **pre-token Lambda**, then **Cognito** (order is mandatory).
4. Deploy workload: `storage`, `databases`, `compute`.
5. Deploy controls: `monitoring`, `backup`, `compliance`.

## Application configuration

After Cognito deploy, point v2 Backend/Frontend at new outputs only—do not reuse legacy `me-central-1` pool IDs.
