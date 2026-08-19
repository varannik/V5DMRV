#!/usr/bin/env bash
# deploy-no-op: touch infrastructure/scripts/** to trigger cloudformation-infrastructure on push to v2
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=refresh-aws-oidc-creds.sh
source "${SCRIPT_DIR}/refresh-aws-oidc-creds.sh"

wait_cfn_stack() {
  local stack_name=$1
  local timeout_seconds=${2:-7200}
  local start now last_refresh status rc

  start=$(date +%s)
  last_refresh=${start}

  while true; do
    now=$(date +%s)
    if (( now - start > timeout_seconds )); then
      echo "Timed out waiting for stack ${stack_name}." >&2
      exit 1
    fi

    if (( now - last_refresh >= 2700 )); then
      refresh_aws_oidc_creds || true
      last_refresh=$(date +%s)
    fi

    set +e
    status=$(aws cloudformation describe-stacks \
      --stack-name "${stack_name}" \
      --query 'Stacks[0].StackStatus' \
      --output text 2>&1)
    rc=$?
    set -e

    if [[ ${rc} -ne 0 ]]; then
      if [[ "${status}" == *ExpiredToken* ]]; then
        refresh_aws_oidc_creds || true
        last_refresh=$(date +%s)
        sleep 5
        continue
      fi
      echo "describe-stacks failed for ${stack_name}: ${status}" >&2
      exit 1
    fi

    case "${status}" in
      CREATE_COMPLETE|UPDATE_COMPLETE)
        echo "${status}"
        return 0
        ;;
      CREATE_FAILED|UPDATE_FAILED|DELETE_FAILED|ROLLBACK_FAILED)
        echo "Stack ${stack_name} failed with status ${status}." >&2
        exit 1
        ;;
      ROLLBACK_COMPLETE|UPDATE_ROLLBACK_COMPLETE|UPDATE_ROLLBACK_FAILED|DELETE_COMPLETE)
        echo "Stack ${stack_name} ended in terminal status ${status}." >&2
        exit 1
        ;;
      *)
        sleep 30
        ;;
    esac
  done
}

# Usage:
#   deploy.sh <environment> changeset <stack_name> <template_path> <parameters_file> [capabilities]
#   deploy.sh <environment> execute   <stack_name> <template_path> <parameters_file> [capabilities]

ENVIRONMENT=${1:?environment required}
MODE=${2:?mode required (changeset|execute)}
STACK_NAME=${3:?stack_name required}
TEMPLATE_PATH=${4:?template_path required}
PARAMETERS_FILE=${5:?parameters_file required}
CAPABILITIES=${6:-}

if [[ ! -f "${TEMPLATE_PATH}" ]]; then
  echo "Template not found: ${TEMPLATE_PATH}" >&2
  exit 1
fi

if [[ ! -f "${PARAMETERS_FILE}" ]]; then
  echo "Parameters file not found: ${PARAMETERS_FILE}" >&2
  exit 1
fi

SHORT_SHA=${GITHUB_SHA:-local}
SHORT_SHA=${SHORT_SHA:0:8}
CHANGE_SET_NAME="cs-${STACK_NAME}-${SHORT_SHA}"

echo "[${ENVIRONMENT}] mode=${MODE} stack=${STACK_NAME} changeset=${CHANGE_SET_NAME}"
refresh_aws_oidc_creds || true

if [[ "${MODE}" == "changeset" ]]; then
  # Re-runs with same commit should be idempotent.
  aws cloudformation delete-change-set \
    --stack-name "${STACK_NAME}" \
    --change-set-name "${CHANGE_SET_NAME}" >/dev/null 2>&1 || true

  ARGS=(
    --stack-name "${STACK_NAME}"
    --template-body "file://${TEMPLATE_PATH}"
    --change-set-name "${CHANGE_SET_NAME}"
    --change-set-type UPDATE
    --parameters "file://${PARAMETERS_FILE}"
  )

  if [[ -n "${CAPABILITIES}" ]]; then
    # shellcheck disable=SC2206
    CAP_ARRAY=(${CAPABILITIES})
    ARGS+=(--capabilities "${CAP_ARRAY[@]}")
  fi

  set +e
  CREATE_OUTPUT=$(aws cloudformation create-change-set "${ARGS[@]}" 2>&1)
  CREATE_RC=$?
  set -e

  if [[ ${CREATE_RC} -ne 0 ]]; then
    if [[ "${CREATE_OUTPUT}" == *"does not exist"* ]]; then
      echo "Stack does not exist. Creating CREATE change set."
      ARGS=(
        --stack-name "${STACK_NAME}"
        --template-body "file://${TEMPLATE_PATH}"
        --change-set-name "${CHANGE_SET_NAME}"
        --change-set-type CREATE
        --parameters "file://${PARAMETERS_FILE}"
      )
      if [[ -n "${CAPABILITIES}" ]]; then
        # shellcheck disable=SC2206
        CAP_ARRAY=(${CAPABILITIES})
        ARGS+=(--capabilities "${CAP_ARRAY[@]}")
      fi
      aws cloudformation create-change-set "${ARGS[@]}"
    else
      echo "Failed to create change set: ${CREATE_OUTPUT}" >&2
      exit 1
    fi
  fi

  set +e
  aws cloudformation wait change-set-create-complete     --stack-name "${STACK_NAME}"     --change-set-name "${CHANGE_SET_NAME}"
  WAIT_RC=$?
  set -e

  if [[ ${WAIT_RC} -ne 0 ]]; then
    STATUS=$(aws cloudformation describe-change-set       --stack-name "${STACK_NAME}"       --change-set-name "${CHANGE_SET_NAME}"       --query 'Status' --output text)

    REASON=$(aws cloudformation describe-change-set       --stack-name "${STACK_NAME}"       --change-set-name "${CHANGE_SET_NAME}"       --query 'StatusReason' --output text)

    if [[ "${STATUS}" == "FAILED" && "${REASON}" == *"didn't contain changes"* ]]; then
      echo "No changes for ${STACK_NAME}."
      exit 0
    fi

    echo "Change set creation failed. status=${STATUS} reason=${REASON}" >&2
    exit 1
  fi

  aws cloudformation describe-change-set     --stack-name "${STACK_NAME}"     --change-set-name "${CHANGE_SET_NAME}"     --query '{ChangeSetName:ChangeSetName,Status:Status,ExecutionStatus:ExecutionStatus,Changes:length(Changes)}'

elif [[ "${MODE}" == "execute" ]]; then
  set +e
  STATUS=$(aws cloudformation describe-change-set     --stack-name "${STACK_NAME}"     --change-set-name "${CHANGE_SET_NAME}"     --query 'Status' --output text 2>/dev/null)
  RC=$?
  set -e

  if [[ ${RC} -ne 0 ]]; then
    echo "No change set found for ${STACK_NAME}; cannot execute." >&2
    exit 1
  fi

  if [[ "${STATUS}" == "FAILED" ]]; then
    REASON=$(aws cloudformation describe-change-set       --stack-name "${STACK_NAME}"       --change-set-name "${CHANGE_SET_NAME}"       --query 'StatusReason' --output text)

    if [[ "${REASON}" == *"didn't contain changes"* ]]; then
      echo "No-op change set for ${STACK_NAME}; skipping execute."
      exit 0
    fi

    echo "Cannot execute failed change set: ${REASON}" >&2
    exit 1
  fi

  refresh_aws_oidc_creds || true
  aws cloudformation execute-change-set     --stack-name "${STACK_NAME}"     --change-set-name "${CHANGE_SET_NAME}"

  wait_cfn_stack "${STACK_NAME}"
else
  echo "Unsupported mode: ${MODE}" >&2
  exit 1
fi
