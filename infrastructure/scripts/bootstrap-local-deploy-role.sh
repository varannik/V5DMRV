#!/usr/bin/env bash
set -euo pipefail

# Bootstrap IAM role for local developer deployments (ECR push, ECS, CloudFormation).
# GitHub Actions uses OIDC; local machines must assume this role instead.
#
# Usage:
#   ./infrastructure/scripts/bootstrap-local-deploy-role.sh          # dev
#   ./infrastructure/scripts/bootstrap-local-deploy-role.sh staging
#
# After bootstrap, an admin attaches to each developer IAM user:
#   infrastructure/docs/local-deploy-assume-role-policy.json
# (edit account ID / environment if needed)

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"

ENVIRONMENT="${1:-dev}"
AWS_REGION="${AWS_REGION:-eu-west-1}"
SYSTEM_NAME="${SYSTEM_NAME:-minrv}"
STACK_NAME="${SYSTEM_NAME}-${ENVIRONMENT}-local-deploy"
TEMPLATE_PATH="${REPO_ROOT}/infrastructure/templates/identity/local-deploy-role.yml"
PARAMETERS_FILE="${REPO_ROOT}/infrastructure/parameters/${ENVIRONMENT}/local-deploy.json"
EXPECTED_ROLE_NAME="${SYSTEM_NAME}-${ENVIRONMENT}-local-deploy"
ASSUME_POLICY_DOC="${REPO_ROOT}/infrastructure/docs/local-deploy-assume-role-policy.json"

log() { printf '%s\n' "$*"; }
err() { printf 'ERROR: %s\n' "$*" >&2; }

require_cmd() {
  command -v "$1" >/dev/null 2>&1 || { err "Required command not found: $1"; exit 1; }
}

check_aws_credentials() {
  aws sts get-caller-identity --region "${AWS_REGION}" >/dev/null 2>&1 || {
    err "AWS credentials not configured for region ${AWS_REGION}."
    exit 1
  }
  log "AWS account: $(aws sts get-caller-identity --query Account --output text)  region: ${AWS_REGION}"
}

get_stack_output() {
  aws cloudformation describe-stacks \
    --stack-name "${STACK_NAME}" \
    --region "${AWS_REGION}" \
    --query "Stacks[0].Outputs[?OutputKey=='${1}'].OutputValue | [0]" \
    --output text 2>/dev/null || true
}

print_next_steps() {
  local role_arn=$1
  log ""
  log "Local deploy role is ready:"
  log "  ${role_arn}"
  log ""
  log "1. Ask an AWS admin to attach this policy to your IAM user"
  log "   (edit account/env in the file if needed):"
  log "     ${ASSUME_POLICY_DOC}"
  log ""
  log "2. Run local release (auto-assumes role when export exists):"
  log "     export MINRV_DEPLOY_ROLE_ARN=${role_arn}"
  log "     ./infrastructure/scripts/local-dev-release.sh"
  log ""
  log "   Or rely on CloudFormation export minrv-${ENVIRONMENT}-LocalDeployRoleArn"
}

main() {
  require_cmd aws

  if [[ ! "${ENVIRONMENT}" =~ ^(dev|staging|production)$ ]]; then
    err "Environment must be dev, staging, or production (got: ${ENVIRONMENT})"
    exit 1
  fi

  [[ -f "${TEMPLATE_PATH}" ]] || { err "Template not found: ${TEMPLATE_PATH}"; exit 1; }
  [[ -f "${PARAMETERS_FILE}" ]] || { err "Parameters not found: ${PARAMETERS_FILE}"; exit 1; }

  log "MinRV local deploy role bootstrap — environment: ${ENVIRONMENT}"
  check_aws_credentials

  log "Creating/updating stack '${STACK_NAME}'..."
  aws cloudformation deploy \
    --region "${AWS_REGION}" \
    --stack-name "${STACK_NAME}" \
    --template-file "${TEMPLATE_PATH}" \
    --parameter-overrides "file://${PARAMETERS_FILE}" \
    --capabilities CAPABILITY_NAMED_IAM \
    --no-fail-on-empty-changeset

  local role_arn
  role_arn="$(get_stack_output LocalDeployRoleArn)"
  if [[ -z "${role_arn}" || "${role_arn}" == "None" ]]; then
    err "Stack deployed but LocalDeployRoleArn output is missing."
    exit 1
  fi

  aws iam get-role --role-name "${EXPECTED_ROLE_NAME}" >/dev/null 2>&1 || {
    err "Role '${EXPECTED_ROLE_NAME}' not found in IAM after deploy."
    exit 1
  }

  print_next_steps "${role_arn}"
  log "Bootstrap finished successfully."
}

main "$@"
