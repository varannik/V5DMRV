#!/usr/bin/env bash
set -euo pipefail

# Run once with an IAM principal that has iam:CreateOpenIDConnectProvider (account admin).
# After this, developers can run bootstrap-oidc.sh with CreateOidcProvider=false.

GITHUB_OIDC_URL="token.actions.githubusercontent.com"

log() { printf '%s\n' "$*"; }
err() { printf 'ERROR: %s\n' "$*" >&2; }

existing="$(aws iam list-open-id-connect-providers \
  --query "OpenIDConnectProviderList[?contains(Arn, '${GITHUB_OIDC_URL}')].Arn | [0]" \
  --output text 2>/dev/null || true)"

if [[ -n "${existing}" && "${existing}" != "None" ]]; then
  log "GitHub OIDC provider already exists:"
  log "  ${existing}"
  exit 0
fi

log "Creating GitHub OIDC provider in this AWS account..."
aws iam create-open-id-connect-provider \
  --url "https://${GITHUB_OIDC_URL}" \
  --client-id-list sts.amazonaws.com \
  --thumbprint-list \
    6938fd4d98bab03fa271dd112b49419fef6b8d75 \
    1c58f23a191dfd66c0e8a4372b2c0939c536dc16

existing="$(aws iam list-open-id-connect-providers \
  --query "OpenIDConnectProviderList[?contains(Arn, '${GITHUB_OIDC_URL}')].Arn | [0]" \
  --output text)"

log "Created:"
log "  ${existing}"
log ""
log "Developers can now run: ./infrastructure/scripts/bootstrap-dev-oidc.sh"
