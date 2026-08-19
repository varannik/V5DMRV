#!/usr/bin/env bash
# Refresh AWS credentials via GitHub Actions OIDC (no-op outside GHA).
set -euo pipefail

refresh_aws_oidc_creds() {
  local role_arn="${AWS_ROLE_ARN:-}"
  local region="${AWS_REGION:-eu-west-1}"

  if [[ -z "${role_arn}" ]]; then
    return 0
  fi

  if [[ -z "${ACTIONS_ID_TOKEN_REQUEST_URL:-}" || -z "${ACTIONS_ID_TOKEN_REQUEST_TOKEN:-}" ]]; then
    return 0
  fi

  local token creds
  token="$(curl -fsSL \
    -H "Authorization: bearer ${ACTIONS_ID_TOKEN_REQUEST_TOKEN}" \
    "${ACTIONS_ID_TOKEN_REQUEST_URL}&audience=sts.amazonaws.com" \
    | python3 -c 'import json,sys; print(json.load(sys.stdin)["value"])')"

  creds="$(aws sts assume-role-with-web-identity \
    --role-arn "${role_arn}" \
    --role-session-name "gha-${GITHUB_RUN_ID:-local}-${GITHUB_RUN_ATTEMPT:-1}-$(date +%s)" \
    --web-identity-token "${token}" \
    --duration-seconds 3600 \
    --region "${region}")"

  export AWS_ACCESS_KEY_ID
  export AWS_SECRET_ACCESS_KEY
  export AWS_SESSION_TOKEN
  AWS_ACCESS_KEY_ID="$(printf '%s' "${creds}" | python3 -c 'import json,sys; print(json.load(sys.stdin)["Credentials"]["AccessKeyId"])')"
  AWS_SECRET_ACCESS_KEY="$(printf '%s' "${creds}" | python3 -c 'import json,sys; print(json.load(sys.stdin)["Credentials"]["SecretAccessKey"])')"
  AWS_SESSION_TOKEN="$(printf '%s' "${creds}" | python3 -c 'import json,sys; print(json.load(sys.stdin)["Credentials"]["SessionToken"])')"

  echo "Refreshed AWS OIDC credentials for ${role_arn}"
}

if [[ "${BASH_SOURCE[0]}" == "${0}" ]]; then
  refresh_aws_oidc_creds
fi
