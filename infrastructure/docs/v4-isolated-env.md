# MinRV V4 isolated environment

Parallel **generation-4** platform in `eu-west-1`, separate from pre-deploy (`minrv-dev-*`).

| Item | Value |
|------|--------|
| Environment | `v4` |
| Stacks | `minrv-v4-*` |
| Region | `eu-west-1` |
| Deploy scripts | [`infrastructure/scripts/v4/`](../scripts/v4/) |
| Pre-deploy scripts | unchanged — [`local-dev-release.sh`](../scripts/local-dev-release.sh) |

## Do not

- Redeploy or invalidate `minrv-dev-cloudfront` while bringing up V4
- Pass `--env v4` to `local-dev-release.sh` (unsupported; use V4 scripts)
- Share Cognito users or Aurora data with pre-deploy

## Do

```bash
./infrastructure/scripts/v4/bootstrap-v4-local-deploy-role.sh
export MINRV_DEPLOY_ROLE_ARN=arn:aws:iam::ACCOUNT:role/minrv-v4-local-deploy
./infrastructure/scripts/v4/local-v4-release.sh --force-infra
```

## Template note

`AllowedValues` on shared/oidc/local-deploy templates include `v4`. That does not change running `dev` stacks until those stacks are redeployed (do not redeploy them for V4).

ECS task definitions can inject DataSentinel secrets when the security stack export `*-DataSentinelSecretArn` exists. Deploy **v4-security before v4-compute**. Leave pre-deploy compute alone so it is not forced onto the new import until you intentionally update `minrv-dev-security` first.
