#!/usr/bin/env bash
# =============================================================================
# Audit and clean up minrv-{env}-storage stack remnants
# =============================================================================
#
# Root cause (why SecurityLogBucket hits S3 409):
#
#   The storage stack (log-archive.yml) creates two buckets with FIXED names:
#
#     1. minrv-{env}-{account}-security-logs-access   (access-log sink)
#     2. minrv-{env}-{account}-security-logs          (Object Lock + logging → #1)
#
#   CloudFormation creates #1 first, then #2 with LoggingConfiguration pointing
#   at #1. The error you see is NOT "bucket already exists" — it is S3 HTTP 409
#   "conflicting conditional operation is currently in progress", which means:
#
#     • A bucket with that name was deleted recently and S3 has not finished
#       releasing the name globally (often 1–5+ minutes).
#     • OR an orphan bucket / half-created bucket from a prior ROLLBACK still
#       exists while CloudFormation tries to create the same name again.
#     • OR S3 is still processing an operation on security-logs-access when CFN
#       immediately tries to attach LoggingConfiguration on security-logs.
#
#   Repeated deploy/delete cycles without fully clearing both buckets (in the
#   correct order: main bucket BEFORE access sink) leave remnants that cause
#   this race on every recreate attempt.
#
# Usage:
#   ./infrastructure/scripts/cleanup-storage-stack.sh              # audit only
#   ./infrastructure/scripts/cleanup-storage-stack.sh --execute    # delete orphans + stack
#   ./infrastructure/scripts/cleanup-storage-stack.sh dev --execute --wait
#
# Options:
#   --execute   Perform deletions (default is audit/report only)
#   --wait      After cleanup, poll until both bucket names are released (recommended)
#   --env ENV   Environment (default: dev)
#
# =============================================================================

set -euo pipefail

ENVIRONMENT="${TARGET_ENV:-dev}"
AWS_REGION="${AWS_REGION:-eu-west-1}"
SYSTEM_NAME="${SYSTEM_NAME:-minrv}"
EXECUTE=false
WAIT_AFTER=false

log()  { printf '%s\n' "$*"; }
warn() { printf 'WARN: %s\n' "$*" >&2; }
err()  { printf 'ERROR: %s\n' "$*" >&2; }

usage() {
  sed -n '2,40p' "$0" | sed 's/^# \?//'
  exit 0
}

parse_args() {
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --execute) EXECUTE=true; shift ;;
      --wait)    WAIT_AFTER=true; shift ;;
      --env)     ENVIRONMENT="$2"; shift 2 ;;
      dev|staging|production) ENVIRONMENT="$1"; shift ;;
      -h|--help) usage ;;
      *) err "Unknown option: $1"; usage ;;
    esac
  done
}

require_cmd() {
  command -v "$1" >/dev/null 2>&1 || { err "Required: $1"; exit 1; }
}

stack_status() {
  aws cloudformation describe-stacks \
    --stack-name "${STACK_NAME}" \
    --region "${AWS_REGION}" \
    --query 'Stacks[0].StackStatus' \
    --output text 2>/dev/null || echo "NOT_FOUND"
}

bucket_exists() {
  aws s3api head-bucket --bucket "$1" --region "${AWS_REGION}" >/dev/null 2>&1
}

count_object_versions() {
  local bucket=$1
  aws s3api list-object-versions \
    --bucket "${bucket}" \
    --region "${AWS_REGION}" \
    --output json 2>/dev/null \
    | jq '((.Versions // []) | length) + ((.DeleteMarkers // []) | length)' 2>/dev/null || echo "?"
}

report_bucket() {
  local label=$1 bucket=$2
  log ""
  log "── ${label}: ${bucket}"
  if bucket_exists "${bucket}"; then
    log "  Status:     EXISTS (orphan or from partial stack create)"
    log "  Versions:   $(count_object_versions "${bucket}") object version(s)/marker(s)"
    if aws s3api get-bucket-object-lock-configuration \
         --bucket "${bucket}" --region "${AWS_REGION}" >/dev/null 2>&1; then
      log "  ObjectLock: ENABLED"
      aws s3api get-bucket-object-lock-configuration \
        --bucket "${bucket}" --region "${AWS_REGION}" \
        --output json 2>/dev/null | sed 's/^/    /' || true
    else
      log "  ObjectLock: not configured"
    fi
    if aws s3api get-bucket-logging \
         --bucket "${bucket}" --region "${AWS_REGION}" \
         --query 'LoggingEnabled.TargetBucket' --output text 2>/dev/null \
         | grep -qv 'None'; then
      log "  Logging→:   $(aws s3api get-bucket-logging --bucket "${bucket}" --region "${AWS_REGION}" --query 'LoggingEnabled.TargetBucket' --output text 2>/dev/null)"
    fi
    return 0
  else
    log "  Status:     not found (name available or never created)"
    return 1
  fi
}

report_stack() {
  local status reason
  status="$(stack_status)"
  log ""
  log "── CloudFormation stack: ${STACK_NAME}"
  log "  Status: ${status}"
  if [[ "${status}" != "NOT_FOUND" ]]; then
    aws cloudformation describe-stack-events \
      --stack-name "${STACK_NAME}" \
      --region "${AWS_REGION}" \
      --max-items 8 \
      --query 'StackEvents[?contains(ResourceStatus, `FAILED`)].[Timestamp,LogicalResourceId,ResourceStatusReason]' \
      --output table 2>/dev/null || true
    reason="$(aws cloudformation describe-stack-events \
      --stack-name "${STACK_NAME}" \
      --region "${AWS_REGION}" \
      --query 'StackEvents[?LogicalResourceId==`SecurityLogBucket` && contains(ResourceStatus, `FAILED`)].ResourceStatusReason | [0]' \
      --output text 2>/dev/null || true)"
    if [[ -n "${reason}" && "${reason}" != "None" ]]; then
      log "  SecurityLogBucket last failure:"
      log "    ${reason}"
    fi
  fi
}

report_export() {
  local export_name="${SYSTEM_NAME}-${ENVIRONMENT}-SecurityLogBucketName"
  local val
  val="$(aws cloudformation list-exports \
    --region "${AWS_REGION}" \
    --query "Exports[?Name=='${export_name}'].Value | [0]" \
    --output text 2>/dev/null || true)"
  log ""
  log "── CloudFormation export: ${export_name}"
  if [[ -n "${val}" && "${val}" != "None" ]]; then
    log "  Value: ${val} (stale if stack is NOT_FOUND or ROLLBACK_COMPLETE)"
  else
    log "  Value: (not exported)"
  fi
}

empty_bucket() {
  local bucket=$1
  local all total i
  all="$(aws s3api list-object-versions \
    --bucket "${bucket}" --region "${AWS_REGION}" --output json 2>/dev/null \
    | jq -c '[((.Versions // []) + (.DeleteMarkers // []))[] | {Key, VersionId}]' 2>/dev/null || echo '[]')"
  total="$(printf '%s' "${all}" | jq 'length' 2>/dev/null || echo 0)"
  [[ "${total}" -eq 0 ]] && return 0
  log "  Emptying ${total} version(s) from ${bucket}..."
  i=0
  while [[ "${i}" -lt "${total}" ]]; do
    local chunk
    chunk="$(printf '%s' "${all}" | jq -c --argjson i "${i}" '{Objects: .[$i:($i+1000)], Quiet: true}')"
    aws s3api delete-objects \
      --bucket "${bucket}" --region "${AWS_REGION}" \
      --delete "${chunk}" >/dev/null 2>&1 || true
    i=$((i + 1000))
  done
}

delete_bucket() {
  local bucket=$1
  if ! bucket_exists "${bucket}"; then
    log "  Skip delete (not found): ${bucket}"
    return 0
  fi
  log "  Deleting ${bucket}..."
  empty_bucket "${bucket}"
  if aws s3api delete-bucket --bucket "${bucket}" --region "${AWS_REGION}" 2>/dev/null; then
    log "  ✓ Deleted ${bucket}"
  else
    warn "  Could not delete ${bucket} (Object Lock retention, policy, or in-use)"
    return 1
  fi
}

delete_stack_if_present() {
  local status
  status="$(stack_status)"
  [[ "${status}" == "NOT_FOUND" ]] && return 0
  log "Deleting stack ${STACK_NAME} (status=${status})..."
  aws cloudformation delete-stack --stack-name "${STACK_NAME}" --region "${AWS_REGION}"
  log "Waiting for stack delete..."
  aws cloudformation wait stack-delete-complete \
    --stack-name "${STACK_NAME}" --region "${AWS_REGION}"
  log "✓ Stack deleted"
}

wait_for_name_release() {
  local bucket=$1
  local max=${2:-60}
  local i
  for i in $(seq 1 "${max}"); do
    if ! bucket_exists "${bucket}"; then
      return 0
    fi
    sleep 5
  done
  return 1
}

wait_both_released() {
  log ""
  log "Waiting for S3 to release bucket names (up to 5 min each)..."
  local ok=0
  wait_for_name_release "${BUCKET_MAIN}" 60 && log "  ✓ ${BUCKET_MAIN} name released" || { warn "  ${BUCKET_MAIN} still resolvable"; ok=1; }
  wait_for_name_release "${BUCKET_ACCESS}" 60 && log "  ✓ ${BUCKET_ACCESS} name released" || { warn "  ${BUCKET_ACCESS} still resolvable"; ok=1; }
  if [[ ${ok} -eq 0 ]]; then
    log "✓ Both names released — safe to redeploy after a 60s pause"
    sleep 60
  else
    warn "Names not fully released — wait 2–3 minutes before redeploying"
    return 1
  fi
}

main() {
  parse_args "$@"
  require_cmd aws
  require_cmd jq

  STACK_NAME="${SYSTEM_NAME}-${ENVIRONMENT}-storage"
  ACCOUNT="$(aws sts get-caller-identity --query Account --output text)"
  BUCKET_ACCESS="${SYSTEM_NAME}-${ENVIRONMENT}-${ACCOUNT}-security-logs-access"
  BUCKET_MAIN="${SYSTEM_NAME}-${ENVIRONMENT}-${ACCOUNT}-security-logs"

  log "MinRV storage stack remnant audit"
  log "  Environment: ${ENVIRONMENT}"
  log "  Region:      ${AWS_REGION}"
  log "  Account:     ${ACCOUNT}"
  log "  Mode:        $(if ${EXECUTE}; then echo EXECUTE; else echo AUDIT ONLY; fi)"

  report_stack
  report_export
  local main_exists=1 access_exists=1
  report_bucket "SecurityLogBucket (main, Object Lock)" "${BUCKET_MAIN}" || main_exists=0
  report_bucket "SecurityLogAccessBucket (access-log sink)" "${BUCKET_ACCESS}" || access_exists=0

  log ""
  if [[ ${main_exists} -eq 0 && ${access_exists} -eq 0 && "$(stack_status)" == "NOT_FOUND" ]]; then
    log "✓ No remnants found — storage stack should create cleanly"
    log "  If 409 persists, wait 2–3 min (S3 global name propagation) and retry deploy"
    exit 0
  fi

  log "── Diagnosis"
  if [[ ${main_exists} -eq 1 || ${access_exists} -eq 1 ]]; then
    log "  • Orphan S3 bucket(s) exist outside a healthy CloudFormation stack."
    log "  • Delete order MUST be: ${BUCKET_MAIN} FIRST, then ${BUCKET_ACCESS}."
    log "  • After delete, wait before redeploy (S3 409 = name not yet released)."
  fi
  if [[ "$(stack_status)" != "NOT_FOUND" && "$(stack_status)" != "CREATE_COMPLETE" && "$(stack_status)" != "UPDATE_COMPLETE" ]]; then
    log "  • Stack is in failed/transitional state: $(stack_status) — delete before recreate."
  fi

  if [[ "${EXECUTE}" != true ]]; then
    log ""
    log "Audit complete. To clean up and prepare for redeploy:"
    log "  ./infrastructure/scripts/cleanup-storage-stack.sh ${ENVIRONMENT} --execute --wait"
    exit 0
  fi

  log ""
  log "── Cleanup (execute)"
  delete_stack_if_present

  # Dependency-safe order: main bucket (has logging → access) before access sink
  delete_bucket "${BUCKET_MAIN}" || true
  sleep 10
  delete_bucket "${BUCKET_ACCESS}" || true

  if [[ "${WAIT_AFTER}" == true ]]; then
    wait_both_released || true
  else
    log ""
    log "Tip: pass --wait to poll until S3 releases both names before redeploying"
  fi

  log ""
  log "Cleanup done. Redeploy with:"
  log "  ./infrastructure/scripts/local-dev-release.sh --force-infra --purge-data-buckets"
}

main "$@"
