#!/usr/bin/env bash
# =============================================================================
# Audit and clean up minrv-{env}-cloudfront stack remnants
# =============================================================================
#
# Root cause (ForwardAllViewerOriginRequestPolicy CREATE_FAILED / 409):
#
#   CloudFront CachePolicy and OriginRequestPolicy are ACCOUNT-GLOBAL named
#   resources. This stack creates:
#
#     • minrv-{env}-{region}-next-app              (CachePolicy)
#     • minrv-{env}-{region}-forward-all-viewer    (OriginRequestPolicy)
#
#   When the CloudFormation stack is deleted or rolls back, these policies often
#   SURVIVE as orphans (not tied to the stack anymore). The next create fails with:
#
#     "Another origin request policy with the same name already exists"
#
#   Same pattern applies to CachePolicy (NextAppCachePolicy).
#
# Usage:
#   ./infrastructure/scripts/cleanup-cloudfront-stack.sh              # audit
#   ./infrastructure/scripts/cleanup-cloudfront-stack.sh --execute      # cleanup
#   ./infrastructure/scripts/cleanup-cloudfront-stack.sh dev --execute
#
# Options:
#   --execute              Delete orphans + failed stack (default: audit only)
#   --distribution-id ID   Force-delete a known orphan distribution (also MINRV_CF_DISTRIBUTION_ID)
#   --env ENV              Environment (default: dev)
#
# Credentials:
#   Uses MINRV_DEPLOY_ROLE_ARN (cloudfront:*) — same as local-dev-release.sh.
#   Your IAM user alone cannot list/delete CloudFront policies.
#
#   export MINRV_DEPLOY_ROLE_ARN=arn:aws:iam::625239230739:role/minrv-dev-local-deploy
#   ./infrastructure/scripts/cleanup-cloudfront-stack.sh dev --execute
#
# =============================================================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

ENVIRONMENT="${TARGET_ENV:-dev}"
AWS_REGION="${AWS_REGION:-eu-west-1}"
SYSTEM_NAME="${SYSTEM_NAME:-minrv}"
EXECUTE=false
CFN_ACCESS_DENIED=false
# Optional: force-delete a known orphan distribution (e.g. E18971YM4U69AM)
FORCE_DISTRIBUTION_ID="${MINRV_CF_DISTRIBUTION_ID:-}"
CF_TEMP_LOG_BUCKET=""

log()  { printf '%s\n' "$*"; }
warn() { printf 'WARN: %s\n' "$*" >&2; }
err()  { printf 'ERROR: %s\n' "$*" >&2; }
die()  { err "$*"; exit 1; }

resolve_deploy_role_arn() {
  if [[ -n "${MINRV_DEPLOY_ROLE_ARN:-}" ]]; then
    echo "${MINRV_DEPLOY_ROLE_ARN}"
    return 0
  fi
  aws cloudformation list-exports \
    --region "${AWS_REGION}" \
    --query "Exports[?Name=='minrv-${ENVIRONMENT}-LocalDeployRoleArn'].Value | [0]" \
    --output text 2>/dev/null || true
}

assume_deploy_role() {
  [[ -n "${MINRV_SKIP_ASSUME_ROLE:-}" ]] && return 0

  local role_arn caller session_name creds
  role_arn="$(resolve_deploy_role_arn)"
  if [[ -z "${role_arn}" || "${role_arn}" == "None" ]]; then
    warn "MINRV_DEPLOY_ROLE_ARN not set — CloudFront list/delete may fail on IAM user credentials"
    log "  export MINRV_DEPLOY_ROLE_ARN=arn:aws:iam::ACCOUNT:role/minrv-${ENVIRONMENT}-local-deploy"
    return 0
  fi

  caller="$(aws sts get-caller-identity --query Arn --output text 2>/dev/null || true)"
  if [[ "${caller}" == *":role/${role_arn##*/}"* ]]; then
    log "Using deploy role credentials"
    return 0
  fi

  session_name="minrv-cf-cleanup-$(whoami 2>/dev/null || echo user)-$(date +%s)"
  log "Assuming deploy role for CloudFront access: ${role_arn}"
  creds="$(aws sts assume-role \
    --role-arn "${role_arn}" \
    --role-session-name "${session_name}" \
    --duration-seconds 3600 \
    --output json)" \
    || die "Failed to assume ${role_arn}. Attach infrastructure/docs/local-deploy-assume-role-policy.json to your IAM user."

  export AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_SESSION_TOKEN
  AWS_ACCESS_KEY_ID="$(printf '%s' "${creds}" | jq -r '.Credentials.AccessKeyId')"
  AWS_SECRET_ACCESS_KEY="$(printf '%s' "${creds}" | jq -r '.Credentials.SecretAccessKey')"
  AWS_SESSION_TOKEN="$(printf '%s' "${creds}" | jq -r '.Credentials.SessionToken')"
  log "Assumed: $(aws sts get-caller-identity --query Arn --output text)"
}

usage() {
  sed -n '2,32p' "$0" | sed 's/^# \?//'
  exit 0
}

parse_args() {
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --execute) EXECUTE=true; shift ;;
      --distribution-id) FORCE_DISTRIBUTION_ID="$2"; shift 2 ;;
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
  aws s3api head-bucket --bucket "$1" >/dev/null 2>&1
}

find_policy_by_name() {
  # $1 = cache | origin-request
  # $2 = policy name
  # stdout: policy id, or __ACCESS_DENIED__, or empty
  local kind=$1 name=$2
  local output rc
  set +e
  case "${kind}" in
    cache)
      output="$(aws cloudfront list-cache-policies --type custom --output json 2>&1)"
      ;;
    origin-request)
      output="$(aws cloudfront list-origin-request-policies --type custom --output json 2>&1)"
      ;;
    *)
      return 1
      ;;
  esac
  rc=$?
  set -e

  if [[ ${rc} -ne 0 ]]; then
    if [[ "${output}" == *AccessDenied* ]]; then
      CFN_ACCESS_DENIED=true
      echo "__ACCESS_DENIED__"
      return 2
    fi
    warn "CloudFront list API failed: ${output}"
    return 1
  fi

  printf '%s' "${output}" | jq -r --arg n "${name}" '
    if .CachePolicyList then
      .CachePolicyList.Items[]?
      | select(.CachePolicy.CachePolicyConfig.Name == $n)
      | .CachePolicy.Id
    elif .OriginRequestPolicyList then
      .OriginRequestPolicyList.Items[]?
      | select(.OriginRequestPolicy.OriginRequestPolicyConfig.Name == $n)
      | .OriginRequestPolicy.Id
    else empty end' | head -1
}

report_policy() {
  local label=$1 kind=$2 name=$3
  local id
  id="$(find_policy_by_name "${kind}" "${name}" 2>/dev/null || true)"
  log ""
  log "── ${label}: ${name}"
  if [[ "${id}" == "__ACCESS_DENIED__" ]]; then
    log "  Status:  UNKNOWN (AccessDenied on IAM user — use MINRV_DEPLOY_ROLE_ARN)"
    return 2
  fi
  if [[ -n "${id}" ]]; then
    log "  Status:  EXISTS (orphan — blocks stack recreate)"
    log "  Id:      ${id}"
    return 0
  fi
  log "  Status:  not found in account"
  return 1
}

find_distributions_using_policies() {
  # stdout: one distribution Id per line (never fails — callers use set -e)
  local cache_id=${1:-} origin_id=${2:-}
  local raw
  set +e
  raw="$(aws cloudfront list-distributions --output json 2>/dev/null)"
  local rc=$?
  set -e
  [[ ${rc} -ne 0 || -z "${raw}" ]] && return 0

  printf '%s' "${raw}" | jq -r --arg cid "${cache_id}" --arg oid "${origin_id}" '
      .DistributionList.Items[]? | . as $dist |
      ([$dist.DefaultCacheBehavior] + ($dist.CacheBehaviors.Items // []))[] |
      select(
        ($cid != "" and .CachePolicyId == $cid) or
        ($oid != "" and .OriginRequestPolicyId == $oid)
      ) | $dist.Id' 2>/dev/null | sort -u || true
  return 0
}

report_distributions_using_policies() {
  local cache_id origin_id dist
  cache_id="$(find_policy_by_name cache "${CACHE_POLICY_NAME}" 2>/dev/null || true)"
  origin_id="$(find_policy_by_name origin-request "${ORIGIN_POLICY_NAME}" 2>/dev/null || true)"
  [[ "${cache_id}" == "__ACCESS_DENIED__" || "${origin_id}" == "__ACCESS_DENIED__" ]] && return 0
  [[ -z "${cache_id}" && -z "${origin_id}" ]] && return 0

  log ""
  log "── CloudFront distributions using MinRV policies"
  local found=0
  while IFS= read -r dist || [[ -n "${dist:-}" ]]; do
    [[ -z "${dist}" ]] && continue
    found=1
    local domain status
    domain="$(aws cloudfront get-distribution --id "${dist}" --query 'Distribution.DomainName' --output text 2>/dev/null || echo "?")"
    status="$(aws cloudfront get-distribution --id "${dist}" --query 'Distribution.Status' --output text 2>/dev/null || echo "?")"
    log "  ${dist}  ${domain}  (${status}) — blocks policy delete until removed"
  done < <(find_distributions_using_policies "${cache_id}" "${origin_id}"; true)
  [[ ${found} -eq 0 ]] && log "  (none found by policy id — check export or list-distributions manually)"
}

delete_cache_policy() {
  local name=$1
  local id etag rc
  id="$(find_policy_by_name cache "${name}" 2>/dev/null || true)"
  [[ -z "${id}" || "${id}" == "__ACCESS_DENIED__" ]] && return 0
  etag="$(aws cloudfront get-cache-policy --id "${id}" --query 'ETag' --output text)"
  log "  Deleting CachePolicy ${name} (${id})..."
  set +e
  aws cloudfront delete-cache-policy --id "${id}" --if-match "${etag}" 2>&1
  rc=$?
  set -e
  if [[ ${rc} -eq 0 ]]; then
    log "  ✓ Deleted CachePolicy ${name}"
    return 0
  fi
  warn "  Failed to delete CachePolicy ${name} (still in use? delete distribution first)"
  return 1
}

delete_origin_request_policy() {
  local name=$1
  local id etag rc
  id="$(find_policy_by_name origin-request "${name}" 2>/dev/null || true)"
  [[ -z "${id}" || "${id}" == "__ACCESS_DENIED__" ]] && return 0
  etag="$(aws cloudfront get-origin-request-policy --id "${id}" --query 'ETag' --output text)"
  log "  Deleting OriginRequestPolicy ${name} (${id})..."
  set +e
  aws cloudfront delete-origin-request-policy --id "${id}" --if-match "${etag}" 2>&1
  rc=$?
  set -e
  if [[ ${rc} -eq 0 ]]; then
    log "  ✓ Deleted OriginRequestPolicy ${name}"
    return 0
  fi
  warn "  Failed to delete OriginRequestPolicy ${name} (still in use? delete distribution first)"
  return 1
}

print_manual_delete_commands() {
  log ""
  log "── Manual cleanup (run with credentials that have cloudfront:*)"
  log ""
  cat <<EOF
export AWS_REGION=eu-west-1
export MINRV_DEPLOY_ROLE_ARN=arn:aws:iam::${ACCOUNT}:role/minrv-${ENVIRONMENT}-local-deploy
./infrastructure/scripts/cleanup-cloudfront-stack.sh ${ENVIRONMENT} --execute

# Or paste after assuming the deploy role:

# 1. Find orphan distribution(s) still using the policies — DELETE THESE FIRST
aws cloudfront list-distributions --output json | jq -r '
  .DistributionList.Items[] | [.Id, .DomainName, .Comment] | @tsv'

# For each distribution id DIST_ID (disable then delete):
# ETAG=\$(aws cloudfront get-distribution-config --id DIST_ID --query ETag --output text)
# aws cloudfront get-distribution-config --id DIST_ID --output json \\
#   | jq '.DistributionConfig.Enabled = false | .DistributionConfig' > /tmp/dist.json
# aws cloudfront update-distribution --id DIST_ID --if-match "\$ETAG" --distribution-config file:///tmp/dist.json
# # Wait until Status=Deployed and Enabled=false (5–20 min), then:
# ETAG=\$(aws cloudfront get-distribution-config --id DIST_ID --query ETag --output text)
# aws cloudfront delete-distribution --id DIST_ID --if-match "\$ETAG"

# 2. Delete failed stack
aws cloudformation delete-stack --stack-name ${STACK_NAME} --region eu-west-1
aws cloudformation wait stack-delete-complete --stack-name ${STACK_NAME} --region eu-west-1

# 3. Delete orphan OriginRequestPolicy (${ORIGIN_POLICY_NAME})
ORIGIN_ID=\$(aws cloudfront list-origin-request-policies --type custom --output json \\
  | jq -r '.OriginRequestPolicyList.Items[] | select(.OriginRequestPolicy.OriginRequestPolicyConfig.Name=="${ORIGIN_POLICY_NAME}") | .OriginRequestPolicy.Id')
ORIGIN_ETAG=\$(aws cloudfront get-origin-request-policy --id "\$ORIGIN_ID" --query ETag --output text)
aws cloudfront delete-origin-request-policy --id "\$ORIGIN_ID" --if-match "\$ORIGIN_ETAG"

# 4. Delete orphan CachePolicy (${CACHE_POLICY_NAME})
CACHE_ID=\$(aws cloudfront list-cache-policies --type custom --output json \\
  | jq -r '.CachePolicyList.Items[] | select(.CachePolicy.CachePolicyConfig.Name=="${CACHE_POLICY_NAME}") | .CachePolicy.Id')
CACHE_ETAG=\$(aws cloudfront get-cache-policy --id "\$CACHE_ID" --query ETag --output text)
aws cloudfront delete-cache-policy --id "\$CACHE_ID" --if-match "\$CACHE_ETAG"
EOF
}

# CloudFront rejects updates when Logging.Bucket points at a deleted S3 bucket (common after
# partial stack teardown). Must set Logging.Enabled=false (cannot del(.Logging) — IllegalUpdate).
distribution_jq_disable_logging_only='.DistributionConfig
  | if (.Logging // null) != null then
      .Logging = {
        Enabled: false,
        IncludeCookies: (.Logging.IncludeCookies // false)
      }
    else .
    end'

distribution_jq_disable_distribution='.DistributionConfig | .Enabled = false'

distribution_jq_disable_logging_and_distribution='.DistributionConfig
  | if (.Logging // null) != null then
      .Logging = {
        Enabled: false,
        IncludeCookies: (.Logging.IncludeCookies // false)
      }
    else .
    end
  | .Enabled = false'

write_distribution_config_with_jq() {
  local dist_id=$1 out_file=$2 jq_expr=$3
  aws cloudfront get-distribution-config --id "${dist_id}" --output json \
    | jq "${jq_expr}" > "${out_file}"
}

write_distribution_disable_config() {
  local dist_id=$1 out_file=$2
  write_distribution_config_with_jq "${dist_id}" "${out_file}" \
    "${distribution_jq_disable_logging_and_distribution}"
}

write_distribution_clear_stale_logging() {
  local dist_id=$1 out_file=$2
  write_distribution_config_with_jq "${dist_id}" "${out_file}" \
    "${distribution_jq_disable_logging_only}"
}

ensure_cf_log_bucket() {
  local bucket_name=$1
  [[ -z "${bucket_name}" ]] && return 1
  bucket_exists "${bucket_name}" && return 0

  log "  Recreating missing log bucket ${bucket_name} (CloudFront requires it for config updates)..."
  if [[ "${AWS_REGION}" == "us-east-1" ]]; then
    aws s3api create-bucket --bucket "${bucket_name}" --region "${AWS_REGION}"
  else
    aws s3api create-bucket --bucket "${bucket_name}" \
      --region "${AWS_REGION}" \
      --create-bucket-configuration "LocationConstraint=${AWS_REGION}"
  fi
  aws s3api put-bucket-ownership-controls --bucket "${bucket_name}" \
    --ownership-controls 'Rules=[{ObjectOwnership=BucketOwnerPreferred}]' 2>/dev/null || true
  aws s3api put-bucket-acl --bucket "${bucket_name}" \
    --grant-write 'URI=http://acs.amazonaws.com/groups/s3/LogDelivery' \
    --grant-read-acp 'URI=http://acs.amazonaws.com/groups/s3/LogDelivery' 2>/dev/null || true
  CF_TEMP_LOG_BUCKET="${bucket_name}"
  return 0
}

cf_log_bucket_name() {
  # CloudFront Logging.Bucket is e.g. my-bucket.s3.amazonaws.com
  local domain=$1
  [[ -z "${domain}" || "${domain}" == "None" ]] && return 0
  printf '%s' "${domain}" | sed -E 's/\.s3(\.[a-z0-9-]+)?\.amazonaws\.com$//'
}

update_distribution_config() {
  local dist_id=$1 etag=$2 config_file=$3
  local update_out rc
  set +e
  update_out="$(aws cloudfront update-distribution \
    --id "${dist_id}" \
    --if-match "${etag}" \
    --distribution-config "file://${config_file}" 2>&1)"
  rc=$?
  set -e
  if [[ ${rc} -ne 0 ]]; then
    printf '%s' "${update_out}"
    return 1
  fi
  return 0
}

disable_distribution_for_delete() {
  local dist_id=$1 etag=$2 config_file=$3 stale_logging=$4 log_bucket_name=$5
  local update_out status wait_loops

  if [[ "${stale_logging}" == true ]]; then
    ensure_cf_log_bucket "${log_bucket_name}" || true
  fi

  write_distribution_disable_config "${dist_id}" "${config_file}"
  update_out="$(update_distribution_config "${dist_id}" "${etag}" "${config_file}" || true)"
  if [[ -n "${update_out}" && "${stale_logging}" == true ]]; then
    warn "  Two-step update: disable logging first, then distribution..."
    write_distribution_clear_stale_logging "${dist_id}" "${config_file}"
    update_out="$(update_distribution_config "${dist_id}" "${etag}" "${config_file}" || true)"
    if [[ -z "${update_out}" ]]; then
      wait_loops=0
      while [[ ${wait_loops} -lt 60 ]]; do
        status="$(aws cloudfront get-distribution --id "${dist_id}" --query 'Distribution.Status' --output text)"
        [[ "${status}" == "Deployed" ]] && break
        log "  logging deploy wait: status=${status} (${wait_loops}/60)"
        sleep 30
        wait_loops=$((wait_loops + 1))
      done
      etag="$(aws cloudfront get-distribution-config --id "${dist_id}" --query 'ETag' --output text)"
      write_distribution_config_with_jq "${dist_id}" "${config_file}" "${distribution_jq_disable_distribution}"
      update_out="$(update_distribution_config "${dist_id}" "${etag}" "${config_file}" || true)"
    fi
  fi

  if [[ -n "${update_out}" ]]; then
    printf '%s\n' "${update_out}" >&2
    return 1
  fi
  aws cloudfront get-distribution-config --id "${dist_id}" --query 'ETag' --output text
  return 0
}

delete_orphan_distribution() {
  local dist_id=$1
  [[ -z "${dist_id}" || "${dist_id}" == "None" ]] && return 0

  local etag enabled tmp rc status domain update_out new_etag
  tmp="$(mktemp)"
  export AWS_PAGER=""

  domain="$(aws cloudfront get-distribution --id "${dist_id}" --query 'Distribution.DomainName' --output text 2>/dev/null || echo "${dist_id}")"
  log ""
  log "▸ Distribution ${dist_id} (${domain})"

  # Wait until not InProgress (e.g. prior disable still deploying)
  local wait_loops=0
  while [[ ${wait_loops} -lt 60 ]]; do
    status="$(aws cloudfront get-distribution --id "${dist_id}" --query 'Distribution.Status' --output text 2>/dev/null || echo Unknown)"
    [[ "${status}" != "InProgress" ]] && break
    log "  Status InProgress — waiting 30s before changes (${wait_loops}/60)..."
    sleep 30
    wait_loops=$((wait_loops + 1))
  done

  etag="$(aws cloudfront get-distribution-config --id "${dist_id}" --query 'ETag' --output text)"
  enabled="$(aws cloudfront get-distribution-config --id "${dist_id}" --query 'DistributionConfig.Enabled' --output text)"

  local stale_logging=false log_domain log_bucket_name
  log_domain="$(aws cloudfront get-distribution-config --id "${dist_id}" \
    --query 'DistributionConfig.Logging.Bucket' --output text 2>/dev/null || true)"
  log_bucket_name="$(cf_log_bucket_name "${log_domain}")"
  if [[ -n "${log_bucket_name}" ]] && ! bucket_exists "${log_bucket_name}"; then
    stale_logging=true
    log "  Stale logging target (${log_domain}) — will disable logging (bucket missing)"
  elif [[ -n "${LOG_BUCKET:-}" ]] && ! bucket_exists "${LOG_BUCKET}"; then
    stale_logging=true
    log_bucket_name="${LOG_BUCKET}"
    log "  Log bucket ${LOG_BUCKET} missing — will disable logging before delete"
  fi

  if [[ "${enabled}" == "True" ]]; then
    log "  Disabling distribution (required before delete)..."
    set +e
    new_etag="$(disable_distribution_for_delete "${dist_id}" "${etag}" "${tmp}" "${stale_logging}" "${log_bucket_name}" 2>&1)"
    rc=$?
    set -e
    if [[ ${rc} -ne 0 ]]; then
      warn "  update-distribution (disable) failed:"
      printf '%s\n' "${new_etag}" >&2
      rm -f "${tmp}"
      return 1
    fi
    etag="${new_etag}"
    log "  Disable submitted — waiting for CloudFront deploy (typically 5–20 min)..."
    wait_loops=0
    while [[ ${wait_loops} -lt 60 ]]; do
      status="$(aws cloudfront get-distribution --id "${dist_id}" --query 'Distribution.Status' --output text)"
      enabled="$(aws cloudfront get-distribution-config --id "${dist_id}" --query 'DistributionConfig.Enabled' --output text)"
      log "  deploy wait: status=${status} enabled=${enabled} (${wait_loops}/60 checks, 30s apart)"
      if [[ "${status}" == "Deployed" && "${enabled}" == "False" ]]; then
        break
      fi
      sleep 30
      wait_loops=$((wait_loops + 1))
    done
    if [[ "${enabled}" != "False" ]]; then
      warn "  Distribution still enabled after wait — cannot delete yet"
      rm -f "${tmp}"
      return 1
    fi
    etag="$(aws cloudfront get-distribution-config --id "${dist_id}" --query 'ETag' --output text)"
  else
    log "  Already disabled — proceeding to delete"
    if [[ "${stale_logging}" == true ]]; then
      log "  Disabling stale logging config before delete..."
      write_distribution_clear_stale_logging "${dist_id}" "${tmp}"
      update_out="$(update_distribution_config "${dist_id}" "${etag}" "${tmp}" || true)"
      if [[ -n "${update_out}" && "${update_out}" == *"S3 bucket"* ]]; then
        ensure_cf_log_bucket "${log_bucket_name}" || true
        update_out="$(update_distribution_config "${dist_id}" "${etag}" "${tmp}" || true)"
      fi
      if [[ -n "${update_out}" ]]; then
        warn "  update-distribution (clear logging) failed:"
        printf '%s\n' "${update_out}" >&2
        rm -f "${tmp}"
        return 1
      fi
      log "  Waiting for logging config change to deploy..."
      wait_loops=0
      while [[ ${wait_loops} -lt 60 ]]; do
        status="$(aws cloudfront get-distribution --id "${dist_id}" --query 'Distribution.Status' --output text)"
        log "  deploy wait: status=${status} (${wait_loops}/60 checks, 30s apart)"
        [[ "${status}" == "Deployed" ]] && break
        sleep 30
        wait_loops=$((wait_loops + 1))
      done
      etag="$(aws cloudfront get-distribution-config --id "${dist_id}" --query 'ETag' --output text)"
    fi
  fi

  log "  Deleting distribution..."
  set +e
  local delete_out
  delete_out="$(aws cloudfront delete-distribution --id "${dist_id}" --if-match "${etag}" 2>&1)"
  rc=$?
  set -e
  rm -f "${tmp}"

  if [[ ${rc} -eq 0 ]]; then
    log "  ✓ Deleted distribution ${dist_id}"
    return 0
  fi
  warn "  delete-distribution failed:"
  printf '%s\n' "${delete_out}" >&2
  return 1
}

delete_distributions_blocking_policies() {
  local cache_id origin_id dist
  cache_id="$(find_policy_by_name cache "${CACHE_POLICY_NAME}" 2>/dev/null || true)"
  origin_id="$(find_policy_by_name origin-request "${ORIGIN_POLICY_NAME}" 2>/dev/null || true)"
  [[ "${cache_id}" == "__ACCESS_DENIED__" ]] && cache_id=""
  [[ "${origin_id}" == "__ACCESS_DENIED__" ]] && origin_id=""

  log ""
  log "▸ Step: delete CloudFront distribution(s) blocking policy removal"
  log "  (This step often takes 5–20 minutes — progress lines print every 30s)"

  # Collect distribution ids: policy search + optional explicit id
  local -a dist_ids=()
  if [[ -n "${FORCE_DISTRIBUTION_ID}" ]]; then
    log "  Force distribution id: ${FORCE_DISTRIBUTION_ID}"
    dist_ids+=("${FORCE_DISTRIBUTION_ID}")
  fi
  while IFS= read -r dist || [[ -n "${dist:-}" ]]; do
    [[ -z "${dist}" ]] && continue
    dist_ids+=("${dist}")
  done < <(find_distributions_using_policies "${cache_id}" "${origin_id}"; true)

  # De-dupe
  local unique_ids
  unique_ids="$(printf '%s\n' "${dist_ids[@]:-}" | awk 'NF && !seen[$0]++')"

  if [[ -z "${unique_ids}" ]]; then
    warn "  No distribution ids found — pass --distribution-id E18971YM4U69AM if audit showed one"
    return 1
  fi

  local deleted=0 failed=0
  while IFS= read -r dist; do
    [[ -z "${dist}" ]] && continue
    if delete_orphan_distribution "${dist}"; then
      deleted=$((deleted + 1))
    else
      failed=$((failed + 1))
    fi
  done <<< "${unique_ids}"

  if [[ ${failed} -gt 0 ]]; then
    warn "  ${failed} distribution(s) could not be deleted"
    return 1
  fi
  log "  ✓ Removed ${deleted} distribution(s)"
  return 0
}

empty_and_delete_bucket() {
  local bucket=$1
  bucket_exists "${bucket}" || return 0
  log "  Deleting S3 bucket ${bucket}..."
  aws s3 rm "s3://${bucket}" --recursive >/dev/null 2>&1 || true
  aws s3api delete-bucket --bucket "${bucket}" --region "${AWS_REGION}" 2>/dev/null \
    && log "  ✓ Deleted ${bucket}" \
    || warn "  Could not delete ${bucket}"
}

run_execute_cleanup() {
  log ""
  log "══════════════════════════════════════════════════════════════"
  log "  CLEANUP — distribution disable/deploy wait is often 5–20 min"
  log "  Progress lines print every 30s — do not interrupt"
  log "══════════════════════════════════════════════════════════════"

  if ! delete_distributions_blocking_policies; then
    die "Distribution delete failed. Retry with: $0 ${ENVIRONMENT} --execute --distribution-id E18971YM4U69AM"
  fi

  if [[ -n "${CF_TEMP_LOG_BUCKET}" ]]; then
    empty_and_delete_bucket "${CF_TEMP_LOG_BUCKET}"
    CF_TEMP_LOG_BUCKET=""
  fi

  delete_stack_if_present

  delete_origin_request_policy "${ORIGIN_POLICY_NAME}" || true
  delete_cache_policy "${CACHE_POLICY_NAME}" || true
  empty_and_delete_bucket "${LOG_BUCKET}"

  local remaining
  remaining="$(find_policy_by_name cache "${CACHE_POLICY_NAME}" 2>/dev/null || true)"
  if [[ -n "${remaining}" && "${remaining}" != "__ACCESS_DENIED__" ]]; then
    warn "CachePolicy ${CACHE_POLICY_NAME} still exists (${remaining})"
    print_manual_delete_commands
    exit 1
  fi
  remaining="$(find_policy_by_name origin-request "${ORIGIN_POLICY_NAME}" 2>/dev/null || true)"
  if [[ -n "${remaining}" && "${remaining}" != "__ACCESS_DENIED__" ]]; then
    warn "OriginRequestPolicy ${ORIGIN_POLICY_NAME} still exists (${remaining})"
    print_manual_delete_commands
    exit 1
  fi

  log ""
  log "✓ Cleanup done. Redeploy with:"
  log "  ./infrastructure/scripts/local-dev-release.sh --force-infra"
}

delete_stack_if_present() {
  local status
  status="$(stack_status)"
  [[ "${status}" == "NOT_FOUND" ]] && return 0

  if [[ "${status}" == "ROLLBACK_IN_PROGRESS" ]]; then
    log "Stack ${STACK_NAME} is rolling back — waiting..."
    set +e
    aws cloudformation wait stack-rollback-complete \
      --stack-name "${STACK_NAME}" --region "${AWS_REGION}" 2>/dev/null \
      || aws cloudformation wait stack-delete-complete \
        --stack-name "${STACK_NAME}" --region "${AWS_REGION}" 2>/dev/null
    set -e
    status="$(stack_status)"
  fi

  [[ "${status}" == "NOT_FOUND" ]] && return 0

  log "Deleting stack ${STACK_NAME} (status=${status})..."
  aws cloudformation delete-stack --stack-name "${STACK_NAME}" --region "${AWS_REGION}"
  set +e
  aws cloudformation wait stack-delete-complete \
    --stack-name "${STACK_NAME}" --region "${AWS_REGION}"
  local rc=$?
  set -e
  if [[ ${rc} -eq 0 ]]; then
    log "✓ Stack deleted"
  else
    warn "Stack delete wait timed out or failed (continuing with distribution/policy cleanup)"
  fi
}

main() {
  parse_args "$@"
  require_cmd aws
  require_cmd jq

  export AWS_REGION AWS_DEFAULT_REGION="${AWS_REGION}"
  assume_deploy_role

  STACK_NAME="${SYSTEM_NAME}-${ENVIRONMENT}-cloudfront"
  ACCOUNT="$(aws sts get-caller-identity --query Account --output text)"
  CACHE_POLICY_NAME="${SYSTEM_NAME}-${ENVIRONMENT}-${AWS_REGION}-next-app"
  ORIGIN_POLICY_NAME="${SYSTEM_NAME}-${ENVIRONMENT}-${AWS_REGION}-forward-all-viewer"
  LOG_BUCKET="${SYSTEM_NAME}-${ENVIRONMENT}-${AWS_REGION}-${ACCOUNT}-cloudfront-access"

  log "MinRV CloudFront stack cleanup"
  log "  Environment: ${ENVIRONMENT}"
  log "  Region:      ${AWS_REGION} (CloudFront + stack)"
  log "  Account:     ${ACCOUNT}"
  log "  Identity:    $(aws sts get-caller-identity --query Arn --output text)"
  log "  Mode:        $(if ${EXECUTE}; then echo EXECUTE; else echo AUDIT ONLY; fi)"

  # Execute cleanup first — audit used to run before cleanup and could exit silently
  # (set -e + pipefail on find_distributions process substitution) before any delete.
  if [[ "${EXECUTE}" == true ]]; then
    run_execute_cleanup
    log ""
    log "── Post-cleanup verification"
  fi

  log ""
  log "── CloudFormation stack: ${STACK_NAME}"
  log "  Status: $(stack_status)"
  if [[ "$(stack_status)" != "NOT_FOUND" ]]; then
    aws cloudformation describe-stack-events \
      --stack-name "${STACK_NAME}" \
      --region "${AWS_REGION}" \
      --max-items 6 \
      --query 'StackEvents[?contains(ResourceStatus, `FAILED`)].[LogicalResourceId,ResourceStatusReason]' \
      --output table 2>/dev/null || true
  fi

  local export_dist export_url
  export_dist="$(aws cloudformation list-exports --region "${AWS_REGION}" \
    --query "Exports[?Name=='${SYSTEM_NAME}-${ENVIRONMENT}-CloudFrontDistributionId'].Value | [0]" \
    --output text 2>/dev/null || true)"
  export_url="$(aws cloudformation list-exports --region "${AWS_REGION}" \
    --query "Exports[?Name=='${SYSTEM_NAME}-${ENVIRONMENT}-AppBaseUrl'].Value | [0]" \
    --output text 2>/dev/null || true)"
  log ""
  log "── Exports"
  log "  CloudFrontDistributionId: ${export_dist:-(none)}"
  log "  AppBaseUrl:               ${export_url:-(none)}"

  local cache_orphan=0 origin_orphan=0 bucket_orphan=0 cache_report=0 origin_report=0
  set +e
  report_policy "NextAppCachePolicy" cache "${CACHE_POLICY_NAME}"; cache_report=$?
  report_policy "ForwardAllViewerOriginRequestPolicy" origin-request "${ORIGIN_POLICY_NAME}"; origin_report=$?
  set -e
  case ${cache_report} in 0) cache_orphan=1 ;; 2) cache_orphan=2 ;; esac
  case ${origin_report} in 0) origin_orphan=1 ;; 2) origin_orphan=2 ;; esac

  log ""
  log "── CloudFrontLogBucket: ${LOG_BUCKET}"
  if bucket_exists "${LOG_BUCKET}"; then
    log "  Status: EXISTS (orphan)"
    bucket_orphan=1
  else
    log "  Status: not found"
  fi

  report_distributions_using_policies

  log ""
  if [[ ${cache_orphan} -eq 0 && ${origin_orphan} -eq 0 && ${bucket_orphan} -eq 0 && "$(stack_status)" == "NOT_FOUND" ]]; then
    log "✓ No remnants found — cloudfront stack should create cleanly"
    exit 0
  fi

  log "── Diagnosis"
  if [[ ${origin_orphan} -eq 1 || ${cache_orphan} -eq 1 ]]; then
    log "  • Orphan CloudFront policies confirmed — delete before redeploy."
  elif [[ ${origin_orphan} -eq 2 || ${cache_orphan} -eq 2 ]]; then
    log "  • Stack events show 409 AlreadyExists — orphans almost certainly exist."
    log "  • Re-run with deploy role (see MINRV_DEPLOY_ROLE_ARN above)."
  fi
  if [[ "$(stack_status)" != "NOT_FOUND" ]]; then
    log "  • Stack is $(stack_status) — delete before recreate."
  fi
  log "  • Delete order: distribution(s) using policies → stack → policies → S3 log bucket."

  if [[ "${EXECUTE}" != true ]]; then
    log ""
    log "To clean up (requires deploy role):"
    log "  export MINRV_DEPLOY_ROLE_ARN=arn:aws:iam::${ACCOUNT}:role/minrv-${ENVIRONMENT}-local-deploy"
    log "  ./infrastructure/scripts/cleanup-cloudfront-stack.sh ${ENVIRONMENT} --execute"
    print_manual_delete_commands
    exit 0
  fi

  # Execute path already ran cleanup above; exit unless verification still shows remnants
  if [[ ${cache_orphan} -eq 0 && ${origin_orphan} -eq 0 && ${bucket_orphan} -eq 0 && "$(stack_status)" == "NOT_FOUND" ]]; then
    exit 0
  fi
  warn "Some remnants may remain — see audit above"
  exit 1
}

main "$@"
