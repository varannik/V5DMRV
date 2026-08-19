#!/usr/bin/env bash
set -euo pipefail

# Bootstrap GitHub OIDC + CloudFormation deploy role for MinRV v2.
# Idempotent: if a healthy stack already exists, validates and exits without changes.
#
# Usage:
#   ./infrastructure/scripts/bootstrap-oidc.sh              # dev (default)
#   ./infrastructure/scripts/bootstrap-oidc.sh staging
#   AWS_PROFILE=my-dev ./infrastructure/scripts/bootstrap-oidc.sh dev

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"

ENVIRONMENT="${1:-dev}"
AWS_REGION="${AWS_REGION:-eu-west-1}"
SYSTEM_NAME="${SYSTEM_NAME:-minrv}"
STACK_NAME="${SYSTEM_NAME}-${ENVIRONMENT}-oidc"
TEMPLATE_PATH="${REPO_ROOT}/infrastructure/templates/identity/github-oidc-deploy-role.yml"
PARAMETERS_FILE="${REPO_ROOT}/infrastructure/parameters/${ENVIRONMENT}/oidc.json"
EXPECTED_ROLE_NAME="${SYSTEM_NAME}-${ENVIRONMENT}-github-actions-cfn"
GITHUB_OIDC_URL="token.actions.githubusercontent.com"
SECRET_NAME="AWS_ROLE_ARN_$(echo "${ENVIRONMENT}" | tr '[:lower:]' '[:upper:]')"
ADMIN_POLICY_DOC="${REPO_ROOT}/infrastructure/docs/iam-bootstrap-admin-policy.json"
CREATE_OIDC_SCRIPT="${SCRIPT_DIR}/create-github-oidc-provider.sh"

log() { printf '%s\n' "$*"; }
err() { printf 'ERROR: %s\n' "$*" >&2; }

require_cmd() {
  if ! command -v "$1" >/dev/null 2>&1; then
    err "Required command not found: $1"
    exit 1
  fi
}

check_aws_credentials() {
  if ! aws sts get-caller-identity --region "${AWS_REGION}" >/dev/null 2>&1; then
    err "AWS credentials not configured or invalid for region ${AWS_REGION}."
    err "Set AWS_PROFILE or AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY, then retry."
    exit 1
  fi
  local account_id
  account_id="$(aws sts get-caller-identity --query Account --output text)"
  log "AWS account: ${account_id}  region: ${AWS_REGION}"
}

stack_status() {
  aws cloudformation describe-stacks \
    --stack-name "${STACK_NAME}" \
    --region "${AWS_REGION}" \
    --query 'Stacks[0].StackStatus' \
    --output text 2>/dev/null || echo 'NOT_FOUND'
}

get_stack_output() {
  local key=$1
  aws cloudformation describe-stacks \
    --stack-name "${STACK_NAME}" \
    --region "${AWS_REGION}" \
    --query "Stacks[0].Outputs[?OutputKey=='${key}'].OutputValue | [0]" \
    --output text 2>/dev/null || true
}

oidc_provider_arn_for_github() {
  local arn
  arn="$(aws iam list-open-id-connect-providers \
    --query "OpenIDConnectProviderList[?contains(Arn, '${GITHUB_OIDC_URL}')].Arn | [0]" \
    --output text 2>/dev/null || true)"
  if [[ "${arn}" == "None" || -z "${arn}" ]]; then
    echo ""
  else
    echo "${arn}"
  fi
}

can_create_oidc_provider() {
  local identity decision
  identity="$(aws sts get-caller-identity --query Arn --output text)"
  decision="$(aws iam simulate-principal-policy \
    --policy-source-arn "${identity}" \
    --action-names iam:CreateOpenIDConnectProvider \
    --resource-arns "*" \
    --query 'EvaluationResults[0].EvalDecision' \
    --output text 2>/dev/null || echo "implicitDeny")"
  [[ "${decision}" == "allowed" ]]
}

print_permission_help() {
  err ""
  err "Your IAM user cannot create the GitHub OIDC provider (iam:CreateOpenIDConnectProvider)."
  err ""
  err "Ask an AWS account admin to do ONE of the following:"
  err ""
  err "  1) Run (one time per account):"
  err "       ./infrastructure/scripts/create-github-oidc-provider.sh"
  err ""
  err "  2) Attach policy from:"
  err "       infrastructure/docs/iam-bootstrap-admin-policy.json"
  err "     then re-run this bootstrap script."
  err ""
  err "After the OIDC provider exists, re-run:"
  err "       ./infrastructure/scripts/bootstrap-dev-oidc.sh"
}

print_failed_stack_help() {
  local status=$1
  err ""
  err "Stack '${STACK_NAME}' is in state: ${status}"
  err "Delete the failed stack, then re-run bootstrap:"
  err "  aws cloudformation delete-stack --stack-name ${STACK_NAME} --region ${AWS_REGION}"
  err "  aws cloudformation wait stack-delete-complete --stack-name ${STACK_NAME} --region ${AWS_REGION}"
  err ""
  if [[ "${status}" == *"FAILED"* || "${status}" == "ROLLBACK_COMPLETE" ]]; then
    err "If the failure was AccessDenied on OIDC provider, have an admin create the provider first"
    err "(see create-github-oidc-provider.sh), then run bootstrap again."
  fi
}

print_github_secret_instructions() {
  local role_arn=$1
  log ""
  log "Add or update this GitHub repository secret:"
  log "  Name:  ${SECRET_NAME}"
  log "  Value: ${role_arn}"
  log ""
  log "GitHub: Settings → Secrets and variables → Actions"
}

validate_existing_bootstrap() {
  local status role_arn oidc_arn

  status="$(stack_status)"
  if [[ "${status}" == "NOT_FOUND" ]]; then
    return 1
  fi

  log "CloudFormation stack '${STACK_NAME}' exists (status: ${status})."

  case "${status}" in
    CREATE_COMPLETE|UPDATE_COMPLETE)
      ;;
    CREATE_IN_PROGRESS|UPDATE_IN_PROGRESS|UPDATE_COMPLETE_CLEANUP_IN_PROGRESS)
      log "Stack is still updating. Waiting for completion..."
      aws cloudformation wait stack-create-complete \
        --stack-name "${STACK_NAME}" --region "${AWS_REGION}" 2>/dev/null \
        || aws cloudformation wait stack-update-complete \
          --stack-name "${STACK_NAME}" --region "${AWS_REGION}"
      status="$(stack_status)"
      ;;
    REVIEW_IN_PROGRESS)
      err "Stack has a pending change set. Execute or delete it before re-running bootstrap."
      exit 1
      ;;
    ROLLBACK_COMPLETE|CREATE_FAILED|UPDATE_ROLLBACK_COMPLETE|DELETE_FAILED|ROLLBACK_FAILED)
      print_failed_stack_help "${status}"
      exit 1
      ;;
    *)
      err "Unexpected stack status: ${status}"
      exit 1
      ;;
  esac

  role_arn="$(get_stack_output GitHubActionsDeployRoleArn)"
  if [[ -z "${role_arn}" || "${role_arn}" == "None" ]]; then
    err "Stack is complete but missing output GitHubActionsDeployRoleArn."
    exit 1
  fi

  if ! aws iam get-role --role-name "${EXPECTED_ROLE_NAME}" >/dev/null 2>&1; then
    err "Deploy role '${EXPECTED_ROLE_NAME}' not found in IAM."
    exit 1
  fi

  oidc_arn="$(oidc_provider_arn_for_github)"
  if [[ -z "${oidc_arn}" ]]; then
    err "GitHub OIDC provider (${GITHUB_OIDC_URL}) not found in this account."
    exit 1
  fi

  log "Bootstrap validation OK."
  log "  OIDC provider: ${oidc_arn}"
  log "  Deploy role:   ${role_arn}"
  print_github_secret_instructions "${role_arn}"
  return 0
}

build_parameter_overrides() {
  local existing_oidc=$1
  local create_oidc=$2
  local overrides=()

  require_cmd python3
  while IFS= read -r line; do
    overrides+=("${line}")
  done < <(python3 - "${PARAMETERS_FILE}" "${create_oidc}" "${existing_oidc}" <<'PY'
import json
import sys

path, create_oidc, existing_arn = sys.argv[1], sys.argv[2], sys.argv[3]
with open(path) as f:
    params = {p["ParameterKey"]: p["ParameterValue"] for p in json.load(f)}

params["CreateOidcProvider"] = create_oidc
params["ExistingOidcProviderArn"] = existing_arn if create_oidc == "false" else ""

for key, value in params.items():
    print(f"{key}={value}")
PY
)

  printf '%s\n' "${overrides[@]}"
}

deploy_bootstrap_stack() {
  local existing_oidc create_oidc
  local -a param_overrides

  if [[ ! -f "${TEMPLATE_PATH}" ]]; then
    err "Template not found: ${TEMPLATE_PATH}"
    exit 1
  fi
  if [[ ! -f "${PARAMETERS_FILE}" ]]; then
    err "Parameters not found: ${PARAMETERS_FILE}"
    exit 1
  fi

  existing_oidc="$(oidc_provider_arn_for_github)"
  if [[ -n "${existing_oidc}" ]]; then
    log "Using existing GitHub OIDC provider:"
    log "  ${existing_oidc}"
    create_oidc="false"
  elif can_create_oidc_provider; then
    log "No GitHub OIDC provider found. Stack will create one."
    create_oidc="true"
    existing_oidc=""
  else
    print_permission_help
    exit 1
  fi

  param_overrides=()
  while IFS= read -r line; do
    [[ -n "${line}" ]] && param_overrides+=("${line}")
  done < <(build_parameter_overrides "${existing_oidc}" "${create_oidc}")

  log "Creating/updating bootstrap stack '${STACK_NAME}'..."
  if ! aws cloudformation deploy \
    --region "${AWS_REGION}" \
    --stack-name "${STACK_NAME}" \
    --template-file "${TEMPLATE_PATH}" \
    --parameter-overrides "${param_overrides[@]}" \
    --capabilities CAPABILITY_NAMED_IAM \
    --no-fail-on-empty-changeset; then
    err "CloudFormation deploy failed."
    status="$(stack_status)"
    if [[ "${status}" != "NOT_FOUND" ]]; then
      print_failed_stack_help "${status}"
    fi
    exit 1
  fi
}

main() {
  require_cmd aws

  if [[ ! "${ENVIRONMENT}" =~ ^(dev|staging|production)$ ]]; then
    err "Environment must be dev, staging, or production (got: ${ENVIRONMENT})"
    exit 1
  fi

  log "MinRV v2 OIDC bootstrap — environment: ${ENVIRONMENT}"
  check_aws_credentials

  local status
  status="$(stack_status)"
  if [[ "${status}" == "ROLLBACK_COMPLETE" || "${status}" == "CREATE_FAILED" || "${status}" == "UPDATE_ROLLBACK_COMPLETE" ]]; then
    print_failed_stack_help "${status}"
    exit 1
  fi

  if [[ "${status}" == "NOT_FOUND" ]]; then
    log "No bootstrap stack found. Creating..."
  else
    log "Syncing bootstrap stack with latest template (deploy role policy updates)..."
  fi

  deploy_bootstrap_stack

  validate_existing_bootstrap
  log "Bootstrap deploy finished successfully."
}

main "$@"
