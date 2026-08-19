# MinRV V4 local deployment (isolated)

Generation-4 parallel environment in **eu-west-1**. Stack prefix: `minrv-v4-*`.

## Network quotas (eu-west-1)

If IGW / VPC / EIP quotas are exhausted, V4 reuses capacity **without deleting** anything:

- `ExistingInternetGatewayId` — attach orphan unattached IGW (you can **attach**, even when **delete** is denied)
- `ExistingVpcId` — reuse leftover empty `minrv-v4-vpc`
- `NatGatewayMode=None` — no new Elastic IPs; app tasks use public IPs (`AssignPublicIp=ENABLED`)

See [`parameters/v4/network.json`](../../parameters/v4/network.json).

## Network quotas (eu-west-1)

Account often hits VPC / IGW / EIP limits. V4 **reuses** (no delete needed):

| Parameter | Value used |
|-----------|------------|
| `ExistingVpcId` | leftover `minrv-v4-vpc` |
| `ExistingInternetGatewayId` | unattached orphan IGW (attach is allowed; delete is denied) |
| `NatGatewayMode` | `None` (no new Elastic IPs) |

Configured in [`parameters/v4/network.json`](../../parameters/v4/network.json). After network is up, continue:

```bash
export MINRV_DEPLOY_ROLE_ARN=arn:aws:iam::625239230739:role/minrv-v4-local-deploy
# Do NOT set MINRV_SKIP_ASSUME_ROLE=1 for CloudFront — your user lacks cloudfront:Create*
./infrastructure/scripts/v4/local-v4-release.sh --force-infra --infra-only
```

Do **not** clear `Existing*` params or you will hit the same create-limit errors again.

Your IAM user cannot create CloudFront policies or Backup vaults. Always run releases while assuming `minrv-v4-local-deploy` (do not use `MINRV_SKIP_ASSUME_ROLE=1` for backup/cloudfront/compliance).

## Isolation rules

- Use **only** scripts in this folder for V4.
- Do **not** run [`../local-dev-release.sh`](../local-dev-release.sh) for V4 (that script stays for pre-deploy `dev`).
- Never update or invalidate `minrv-dev-*` CloudFront as part of a V4 release.
- `local-v4-release.sh` hardcodes `TARGET_ENV=v4` and rejects `--env`.

## One-time bootstrap

```bash
export AWS_REGION=eu-west-1
# credentials for the same account as pre-deploy, with permission to create IAM roles

./infrastructure/scripts/v4/bootstrap-v4-local-deploy-role.sh

export MINRV_DEPLOY_ROLE_ARN=arn:aws:iam::ACCOUNT:role/minrv-v4-local-deploy
```

Ensure your IAM user can assume `minrv-v4-local-deploy` (see `infrastructure/docs/local-deploy-assume-role-policy.json`; add a statement for the v4 role ARN).

## Full platform + app

```bash
./infrastructure/scripts/v4/local-v4-release.sh --force-infra
```

## App-only (images → ECS → V4 CloudFront invalidate)

```bash
./infrastructure/scripts/v4/local-v4-release.sh --app-only
```

## Infra-only

```bash
./infrastructure/scripts/v4/local-v4-release.sh --infra-only --force-infra
```

## Manifest and parameters

- Stacks: [`../../environments/v4/stacks.yaml`](../../environments/v4/stacks.yaml)
- Parameters: [`../../parameters/v4/`](../../parameters/v4/)

Shared helpers called (not modified): `deploy.sh`, `refresh-aws-oidc-creds.sh`.

## DataSentinel (DQ)

V4 compute sets `DATASENTINEL_ENABLED=true`. After `minrv-v4-security` exists, put credentials in Secrets Manager secret `minrv/v4/datasentinel`:

- `DATASENTINEL_API_URL`
- `DATASENTINEL_CLIENT_ID`
- `DATASENTINEL_CLIENT_SECRET`

Until those values are set, Pre-flight falls back to heuristic checks.

## After first successful deploy

Record from CloudFormation exports:

- `minrv-v4-AppBaseUrl` — public CloudFront URL
- `minrv-v4-CloudFrontDistributionId`
- Cognito pool / client IDs from `minrv-v4-identity`

See also [`../../docs/v4-isolated-env.md`](../../docs/v4-isolated-env.md).
