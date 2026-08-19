#!/usr/bin/env bash
# =============================================================================
# MinRV local dev release — replaces GitHub Actions when CI/CD rate limits hit
# =============================================================================
#
# Combines:
#   • cloudformation-infrastructure.yml  (infra templates/scripts → change sets)
#   • dev-app-release.yml                (images → ECS → compute → CloudFront)
#
# Usage:
#   ./infrastructure/scripts/local-dev-release.sh [options]
#
# Prerequisites:
#   • AWS CLI v2 — IAM user that can sts:AssumeRole into minrv-{env}-local-deploy
#   • Bootstrap once (admin): ./infrastructure/scripts/bootstrap-local-deploy-role.sh dev
#   • Attach to your IAM user: infrastructure/docs/local-deploy-assume-role-policy.json
#   • Docker running
#   • jq
#   • Optional: cfn-lint (template validation)
#
# Examples:
#   export MINRV_DEPLOY_ROLE_ARN=arn:aws:iam::625239230739:role/minrv-dev-local-deploy
#   ./infrastructure/scripts/local-dev-release.sh
#   ./infrastructure/scripts/local-dev-release.sh --env dev --tag abc1234
#   ./infrastructure/scripts/local-dev-release.sh --infra-only --force-infra
#   ./infrastructure/scripts/local-dev-release.sh --app-only --allow-existing-tag
#   ./infrastructure/scripts/local-dev-release.sh --dry-run
#
# Environment variables:
#   AWS_REGION              (default: eu-west-1)
#   AWS_PROFILE             (optional)
#   MINRV_DEPLOY_ROLE_ARN   (optional; auto-resolved from CFN export if unset)
#   MINRV_SKIP_ASSUME_ROLE  (set to 1 to use current credentials without assuming role)
#   NEXT_PUBLIC_API_URL     (default: /api/)
#   DOCKER_PLATFORM         (default: linux/amd64 — required for ECS Fargate on Mac/ARM)
#
# Local-first: each run builds/pushes images and deploys with a new tag (no remote git compare).
# =============================================================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"

# ── Defaults ──────────────────────────────────────────────────────────────────
TARGET_ENV="${TARGET_ENV:-dev}"
AWS_REGION="${AWS_REGION:-eu-west-1}"
SYSTEM_NAME="${SYSTEM_NAME:-minrv}"
NEXT_PUBLIC_API_URL="${NEXT_PUBLIC_API_URL:-/api/}"
DOCKER_PLATFORM="${DOCKER_PLATFORM:-linux/amd64}"
COMPONENT="both"
IMAGE_TAG=""
COMPUTE_BACKEND_TAG=""
COMPUTE_FRONTEND_TAG=""
DRY_RUN=false
FORCE_INFRA=false
SKIP_INFRA=false
SKIP_APP=false
ALLOW_EXISTING_TAG=false
VALIDATE_TEMPLATES=true
# Force-purge data-bearing buckets (app-data, object-locked security-logs) when
# they block a fresh create. Off by default to avoid destroying real content.
MINRV_PURGE_DATA_BUCKETS="${MINRV_PURGE_DATA_BUCKETS:-0}"

# ── Colors (disabled when not a TTY) ──────────────────────────────────────────
if [[ -t 1 ]]; then
  C_RESET='\033[0m'
  C_BOLD='\033[1m'
  C_DIM='\033[2m'
  C_CYAN='\033[36m'
  C_GREEN='\033[32m'
  C_YELLOW='\033[33m'
  C_RED='\033[31m'
  C_MAGENTA='\033[35m'
else
  C_RESET= C_BOLD= C_DIM= C_CYAN= C_GREEN= C_YELLOW= C_RED= C_MAGENTA=
fi

# ── Logging ───────────────────────────────────────────────────────────────────
log_phase() {
  echo ""
  echo -e "${C_BOLD}${C_MAGENTA}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${C_RESET}"
  echo -e "${C_BOLD}${C_MAGENTA}  $*${C_RESET}"
  echo -e "${C_BOLD}${C_MAGENTA}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${C_RESET}"
  echo ""
}

log_step()  { echo -e "${C_CYAN}▸${C_RESET} $*"; }
log_ok()    { echo -e "${C_GREEN}✓${C_RESET} $*"; }
log_warn()  { echo -e "${C_YELLOW}⚠${C_RESET} $*" >&2; }
log_err()   { echo -e "${C_RED}✗${C_RESET} $*" >&2; }
log_info()  { echo -e "${C_DIM}  $*${C_RESET}"; }

die() { log_err "$*"; exit 1; }

usage() {
  sed -n '2,30p' "$0" | sed 's/^# \?//'
  echo ""
  echo "Options:"
  echo "  --env ENV                 Target environment (default: dev)"
  echo "  --tag TAG                 Image tag (default: timestamp + optional local git SHA)"
  echo "  --component COMPONENT     backend | frontend | both (default: both)"
  echo "  --force-infra             Run CloudFormation infrastructure phase"
  echo "  --skip-infra              Skip CloudFormation infrastructure phase (default)"
  echo "  --skip-app                Skip image build / ECS / CloudFront / compute sync"
  echo "  --infra-only              Same as --skip-app"
  echo "  --app-only                Same as --skip-infra (default behaviour)"
  echo "  --allow-existing-tag      Allow reusing an existing ECR tag (skip immutable check)"
  echo "  --purge-data-buckets      Also force-empty/delete data buckets (app-data, security-logs) if they block create"
  echo "  --no-build                Skip docker build/push; verify images exist in ECR"
  echo "  --no-validate             Skip cfn-lint template validation"
  echo "  --dry-run                 Print planned actions without executing"
  echo "  -h, --help                Show this help"
  exit 0
}

NO_BUILD=false

parse_args() {
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --env)              TARGET_ENV="$2"; shift 2 ;;
      --tag)              IMAGE_TAG="$2"; shift 2 ;;
      --component)        COMPONENT="$2"; shift 2 ;;
      --force-infra)      FORCE_INFRA=true; shift ;;
      --skip-infra)       SKIP_INFRA=true; shift ;;
      --skip-app)         SKIP_APP=true; shift ;;
      --infra-only)       SKIP_APP=true; shift ;;
      --app-only)         SKIP_INFRA=true; shift ;;
      --compare-ref)
        log_warn "Option --compare-ref is deprecated (local release always builds and deploys app images)"
        shift 2
        ;;
      --include-worktree|--force-app|--skip-app-if-unchanged)
        log_warn "Option $1 is deprecated (local release always builds and deploys app images)"
        shift
        ;;
      --allow-existing-tag) ALLOW_EXISTING_TAG=true; shift ;;
      --purge-data-buckets) MINRV_PURGE_DATA_BUCKETS=1; shift ;;
      --no-build)         NO_BUILD=true; shift ;;
      --no-validate)      VALIDATE_TEMPLATES=false; shift ;;
      --dry-run)          DRY_RUN=true; shift ;;
      -h|--help)          usage ;;
      *) die "Unknown option: $1 (use --help)" ;;
    esac
  done

  case "${COMPONENT}" in
    backend|frontend|both) ;;
    *) die "Invalid --component: ${COMPONENT} (use backend, frontend, or both)" ;;
  esac

  case "${TARGET_ENV}" in
    dev|staging|production) ;;
    *) die "Invalid --env: ${TARGET_ENV}" ;;
  esac
}

default_image_tag() {
  local suffix=""
  if git -C "${REPO_ROOT}" rev-parse --short=7 HEAD >/dev/null 2>&1; then
    suffix="-$(git -C "${REPO_ROOT}" rev-parse --short=7 HEAD)"
  fi
  date +%Y%m%d-%H%M%S"${suffix}"
}

# ── Stack manifest (from environments/{env}/stacks.yaml, skip bootstrap OIDC) ─
load_stack_manifest() {
  local env=$1
  local manifest="${REPO_ROOT}/infrastructure/environments/${env}/stacks.yaml"

  [[ -f "${manifest}" ]] || die "Stack manifest not found: ${manifest}"

  python3 - "${manifest}" <<'PY'
import re, sys

path = sys.argv[1]
text = open(path, encoding="utf-8").read()

# Parse stack_order entries (name, template, parameters_file, capabilities)
pattern = re.compile(
    r"- name:\s*(\S+)\s*\n"
    r"\s*template:\s*(\S+)\s*\n"
    r"\s*parameters_file:\s*(\S+)\s*\n"
    r"\s*capabilities:\s*\[(.*?)\]",
    re.MULTILINE,
)

for m in pattern.finditer(text):
    name, template, params, caps_raw = m.groups()
    if "oidc" in name.lower():
        continue  # bootstrap-only — same as cloudformation-infrastructure.yml
    caps = " ".join(c.strip().strip("'\"") for c in caps_raw.split(",") if c.strip())
    print(f"{name}|{template}|{params}|{caps}")
PY
}

# ── AWS role assumption (local deploy uses IAM user → deploy role, not GitHub OIDC) ─
resolve_deploy_role_arn() {
  if [[ -n "${MINRV_DEPLOY_ROLE_ARN:-}" ]]; then
    echo "${MINRV_DEPLOY_ROLE_ARN}"
    return 0
  fi

  aws cloudformation list-exports \
    --region "${AWS_REGION}" \
    --query "Exports[?Name=='minrv-${TARGET_ENV}-LocalDeployRoleArn'].Value | [0]" \
    --output text 2>/dev/null || true
}

assume_deploy_role() {
  if [[ "${DRY_RUN}" == true || -n "${MINRV_SKIP_ASSUME_ROLE:-}" ]]; then
    return 0
  fi

  local role_arn
  role_arn="$(resolve_deploy_role_arn)"
  if [[ -z "${role_arn}" || "${role_arn}" == "None" ]]; then
    log_warn "No local deploy role found (set MINRV_DEPLOY_ROLE_ARN or bootstrap the role)."
    print_local_deploy_setup_help
    verify_ecr_push_permission || die "ECR push not allowed with current IAM credentials."
    return 0
  fi

  local caller session_name creds
  caller="$(aws sts get-caller-identity --query Arn --output text)"
  if [[ "${caller}" == *":role/${role_arn##*/}"* || "${caller}" == *":role/minrv-${TARGET_ENV}-local-deploy"* ]]; then
    log_ok "Already using deploy role credentials"
    return 0
  fi

  session_name="minrv-local-$(whoami 2>/dev/null || echo user)-$(date +%s)"
  log_step "Assuming local deploy role..."
  log_info "${role_arn}"

  creds="$(aws sts assume-role \
    --role-arn "${role_arn}" \
    --role-session-name "${session_name}" \
    --duration-seconds 3600 \
    --output json)" || die "Failed to assume ${role_arn}. Ask admin to attach infrastructure/docs/local-deploy-assume-role-policy.json to your IAM user."

  export AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_SESSION_TOKEN
  AWS_ACCESS_KEY_ID="$(printf '%s' "${creds}" | jq -r '.Credentials.AccessKeyId')"
  AWS_SECRET_ACCESS_KEY="$(printf '%s' "${creds}" | jq -r '.Credentials.SecretAccessKey')"
  AWS_SESSION_TOKEN="$(printf '%s' "${creds}" | jq -r '.Credentials.SessionToken')"

  caller="$(aws sts get-caller-identity --query Arn --output text)"
  log_ok "Assumed role: ${caller}"
}

verify_ecr_push_permission() {
  local account repo_arn identity decision
  account="$(aws sts get-caller-identity --query Account --output text)"
  repo_arn="arn:aws:ecr:${AWS_REGION}:${account}:repository/minrv-${TARGET_ENV}-backend"
  identity="$(aws sts get-caller-identity --query Arn --output text)"

  decision="$(aws iam simulate-principal-policy \
    --policy-source-arn "${identity}" \
    --action-names ecr:InitiateLayerUpload \
    --resource-arns "${repo_arn}" \
    --query 'EvaluationResults[0].EvalDecision' \
    --output text 2>/dev/null || echo "implicitDeny")"

  [[ "${decision}" == "allowed" ]]
}

print_local_deploy_setup_help() {
  log_info "Setup (one-time, admin):"
  log_info "  ./infrastructure/scripts/bootstrap-local-deploy-role.sh ${TARGET_ENV}"
  log_info "Attach to IAM user: infrastructure/docs/local-deploy-assume-role-policy.json"
  log_info "Then: export MINRV_DEPLOY_ROLE_ARN=arn:aws:iam::ACCOUNT:role/minrv-${TARGET_ENV}-local-deploy"
}

# ── Preflight ─────────────────────────────────────────────────────────────────
preflight() {
  log_phase "Phase 0 · Preflight"

  local missing=()
  for cmd in aws docker jq python3; do
    command -v "${cmd}" >/dev/null 2>&1 || missing+=("${cmd}")
  done
  [[ ${#missing[@]} -eq 0 ]] || die "Missing required tools: ${missing[*]}"

  cd "${REPO_ROOT}"

  export AWS_REGION
  export AWS_DEFAULT_REGION="${AWS_REGION}"

  log_step "Verifying AWS credentials..."
  local account caller
  if account="$(aws sts get-caller-identity --query Account --output text 2>/dev/null)"; then
    caller="$(aws sts get-caller-identity --query Arn --output text)"
    log_ok "AWS identity: ${caller}"
  elif [[ "${DRY_RUN}" == true ]]; then
    log_warn "AWS credentials not configured — continuing dry-run with placeholder ECR registry"
    ECR_REGISTRY="000000000000.dkr.ecr.${AWS_REGION}.amazonaws.com"
  else
    die "AWS credentials not configured. Set AWS_PROFILE or AWS_ACCESS_KEY_ID."
  fi

  assume_deploy_role

  if [[ -z "${ECR_REGISTRY:-}" ]]; then
    account="$(aws sts get-caller-identity --query Account --output text 2>/dev/null || echo "")"
    if [[ -n "${account}" ]]; then
      caller="$(aws sts get-caller-identity --query Arn --output text)"
      log_ok "Deploy identity: ${caller}"
    fi
  fi

  if [[ "${DRY_RUN}" == true ]]; then
    log_warn "DRY RUN — no mutating actions will be executed"
  fi

  if [[ -z "${IMAGE_TAG}" ]]; then
    IMAGE_TAG="$(default_image_tag)"
  fi
  export GITHUB_SHA="${IMAGE_TAG}"
  log_ok "Image tag: ${IMAGE_TAG}"

  log_info "Environment: ${TARGET_ENV} · Region: ${AWS_REGION}"
}

# ── Infrastructure phase ──────────────────────────────────────────────────────
validate_templates() {
  if [[ "${VALIDATE_TEMPLATES}" != true ]]; then
    log_info "Skipping template validation (--no-validate)"
    return 0
  fi
  if ! command -v cfn-lint >/dev/null 2>&1; then
    log_warn "cfn-lint not installed — skipping template validation (pip install cfn-lint)"
    return 0
  fi
  log_step "Linting CloudFormation templates..."
  if [[ "${DRY_RUN}" == true ]]; then
    log_info "[dry-run] cfn-lint infrastructure/templates/**/*.yml"
    return 0
  fi
  cfn-lint "${REPO_ROOT}/infrastructure/templates"/**/*.yml
  log_ok "Template lint passed"
}

stack_exists() {
  local stack=$1
  aws cloudformation describe-stacks \
    --stack-name "${stack}" \
    --region "${AWS_REGION}" \
    --query 'Stacks[0].StackStatus' \
    --output text >/dev/null 2>&1
}

stack_status() {
  local stack=$1
  aws cloudformation describe-stacks \
    --stack-name "${stack}" \
    --region "${AWS_REGION}" \
    --query 'Stacks[0].StackStatus' \
    --output text 2>/dev/null || echo "NOT_FOUND"
}

cfn_export_value() {
  aws cloudformation list-exports \
    --region "${AWS_REGION}" \
    --query "Exports[?Name=='${1}'].Value | [0]" \
    --output text 2>/dev/null || true
}

delete_failed_stack_if_needed() {
  local stack=$1
  local status
  status="$(stack_status "${stack}")"

  case "${status}" in
    ROLLBACK_COMPLETE|REVIEW_IN_PROGRESS|CREATE_FAILED|ROLLBACK_FAILED)
      log_warn "Stack ${stack} is ${status} — deleting before redeploy..."
      if [[ "${DRY_RUN}" == true ]]; then
        log_info "[dry-run] aws cloudformation delete-stack --stack-name ${stack}"
        return 0
      fi
      aws cloudformation delete-stack --stack-name "${stack}" --region "${AWS_REGION}"
      aws cloudformation wait stack-delete-complete --stack-name "${stack}" --region "${AWS_REGION}"
      log_ok "Deleted ${stack}"
      ;;
    NOT_FOUND) ;;
    *) ;;
  esac
}

# ── Retained secrets remediation ──────────────────────────────────────────────
# Some secrets in the security stack use DeletionPolicy/UpdateReplacePolicy:
# Retain (e.g. the Isometric integration secret). When the security stack is
# torn down those secrets SURVIVE, so a later fresh create fails with:
#   "The operation failed because the secret minrv/<env>/isometric already exists"
# A plain delete does not help either — Secrets Manager keeps a recovery window
# that reserves the name. We must force-delete (no recovery) to free the name.
#
# Suffixes below are the part after "${SYSTEM_NAME}/${TARGET_ENV}/".
RETAINED_SECRET_SUFFIXES=("isometric")

secret_exists() {
  aws secretsmanager describe-secret \
    --secret-id "$1" \
    --region "${AWS_REGION}" >/dev/null 2>&1
}

purge_secret() {
  local name=$1
  if [[ "${DRY_RUN}" == true ]]; then
    log_info "[dry-run] secretsmanager delete-secret --force-delete-without-recovery ${name}"
    return 0
  fi

  log_warn "Force-deleting pre-existing secret ${name} (no recovery window)..."
  # If it is already scheduled for deletion, restore first so the force-delete
  # below frees the name immediately instead of erroring.
  aws secretsmanager restore-secret \
    --secret-id "${name}" --region "${AWS_REGION}" >/dev/null 2>&1 || true
  aws secretsmanager delete-secret \
    --secret-id "${name}" \
    --force-delete-without-recovery \
    --region "${AWS_REGION}" >/dev/null 2>&1 || true

  local i
  for i in $(seq 1 30); do
    secret_exists "${name}" || { log_ok "Secret ${name} removed"; return 0; }
    sleep 2
  done
  log_warn "Secret ${name} still resolvable after purge — security stack create may still fail"
}

# Purge retained secrets ONLY when the security stack needs (re)creation.
# A healthy security stack OWNS these secrets, so we must never delete them there.
remediate_retained_secrets() {
  local sec_stack="${SYSTEM_NAME}-${TARGET_ENV}-security"
  local status
  status="$(stack_status "${sec_stack}")"

  case "${status}" in
    CREATE_COMPLETE|UPDATE_COMPLETE|UPDATE_ROLLBACK_COMPLETE)
      log_info "Security stack ${sec_stack} is ${status} — leaving managed secrets intact"
      return 0
      ;;
  esac

  log_step "Checking for orphaned retained secrets (security stack: ${status})..."
  local suffix name
  for suffix in "${RETAINED_SECRET_SUFFIXES[@]}"; do
    name="${SYSTEM_NAME}/${TARGET_ENV}/${suffix}"
    if secret_exists "${name}"; then
      log_warn "Secret ${name} exists but security stack is '${status}' — orphaned/blocking create"
      purge_secret "${name}"
    else
      log_info "Secret ${name} not present — nothing to remediate"
    fi
  done
}

# ── Orphaned S3 bucket remediation ────────────────────────────────────────────
# Every bucket in these templates has a deterministic BucketName, so a bucket
# that survives a stack teardown (or a half-failed create) blocks the next
# create with "<name> already exists". Versioned buckets must be fully emptied
# (all object versions + delete markers) before they can be deleted.
#
# Data buckets hold real content and are NOT auto-purged unless the operator
# opts in with --purge-data-buckets / MINRV_PURGE_DATA_BUCKETS=1.

bucket_exists() {
  # 0 only when the bucket exists AND is owned by this account (200).
  aws s3api head-bucket --bucket "$1" --region "${AWS_REGION}" >/dev/null 2>&1
}

empty_bucket() {
  local bucket=$1
  local all total i chunk

  # s3api auto-paginates, so this returns every version + delete marker.
  all="$(aws s3api list-object-versions \
    --bucket "${bucket}" --region "${AWS_REGION}" --output json 2>/dev/null \
    | jq -c '[((.Versions // []) + (.DeleteMarkers // []))[] | {Key, VersionId}]' 2>/dev/null || echo '[]')"

  total="$(printf '%s' "${all}" | jq 'length' 2>/dev/null || echo 0)"
  [[ "${total}" -eq 0 ]] && return 0

  log_info "Deleting ${total} object version(s)/marker(s) from ${bucket}..."
  i=0
  while [[ "${i}" -lt "${total}" ]]; do
    # delete-objects accepts at most 1000 keys per call.
    chunk="$(printf '%s' "${all}" | jq -c --argjson i "${i}" '{Objects: .[$i:($i+1000)], Quiet: true}')"
    aws s3api delete-objects \
      --bucket "${bucket}" --region "${AWS_REGION}" \
      --delete "${chunk}" >/dev/null 2>&1 || true
    i=$((i + 1000))
  done
}

purge_bucket() {
  local bucket=$1
  local settle_seconds="${2:-15}"
  if [[ "${DRY_RUN}" == true ]]; then
    log_info "[dry-run] empty + delete s3://${bucket}"
    return 0
  fi

  log_warn "Emptying and deleting bucket ${bucket}..."
  empty_bucket "${bucket}"

  if aws s3api delete-bucket --bucket "${bucket}" --region "${AWS_REGION}" >/dev/null 2>&1; then
    log_ok "Deleted bucket ${bucket}"
    # S3 reserves the name briefly after delete. Wait for release + settle so the
    # subsequent CloudFormation create does not hit a 409 "conflicting
    # conditional operation is currently in progress" race.
    local i
    for i in $(seq 1 36); do
      bucket_exists "${bucket}" || break
      sleep 5
    done
    sleep "${settle_seconds}"
  else
    log_warn "Could not delete ${bucket} (object lock, remaining versions, or in use) — create may still fail"
  fi
}

# Purge all buckets for one stack in dependency-safe order: delete buckets that
# reference an access-log sink BEFORE deleting the sink bucket.
purge_stack_buckets_ordered() {
  local stack_suffix=$1
  local account
  account="$(aws sts get-caller-identity --query Account --output text 2>/dev/null || echo '')"
  [[ -z "${account}" ]] && return 0

  local sys="${SYSTEM_NAME}" env="${TARGET_ENV}" region="${AWS_REGION}"
  local full_stack="${sys}-${env}-${stack_suffix}"
  local status
  status="$(stack_status "${full_stack}")"

  case "${status}" in
    CREATE_COMPLETE|UPDATE_COMPLETE|UPDATE_ROLLBACK_COMPLETE) return 0 ;;
  esac

  # Format per entry: bucket-name|is_data(0|1)
  local entries=()
  case "${stack_suffix}" in
    storage)
      entries=(
        "${sys}-${env}-${account}-security-logs|1"
        "${sys}-${env}-${account}-security-logs-access|0"
      )
      ;;
    shared)
      entries=(
        "${sys}-${env}-${account}-cfn-artifacts|0"
        "${sys}-${env}-${account}-cfn-artifacts-access|0"
      )
      ;;
    app-data)
      entries=(
        "${sys}-${env}-${region}-${account}-app-data|1"
        "${sys}-${env}-${region}-${account}-app-data-access|0"
      )
      ;;
    alb)
      entries=("${sys}-${env}-${region}-${account}-alb-access-logs|0")
      ;;
    cloudfront)
      entries=("${sys}-${env}-${region}-${account}-cloudfront-access|0")
      ;;
    compliance)
      entries=(
        "${sys}-${env}-${account}-config|0"
        "${sys}-${env}-${account}-config-access|0"
      )
      ;;
    *) return 0 ;;
  esac

  local entry bucket is_data purged=0
  for entry in "${entries[@]}"; do
    IFS='|' read -r bucket is_data <<< "${entry}"
    bucket_exists "${bucket}" || continue

    if [[ "${is_data}" == "1" && "${MINRV_PURGE_DATA_BUCKETS}" != "1" ]]; then
      log_warn "Bucket ${bucket} blocks ${full_stack} (${status}) but holds DATA — not deleting"
      log_info "Re-run with --purge-data-buckets (or MINRV_PURGE_DATA_BUCKETS=1) to force"
      continue
    fi

    log_warn "Bucket ${bucket} orphaned/blocking ${full_stack} (${status}) — purging"
    purge_bucket "${bucket}" 15
    purged=$((purged + 1))
    # Brief pause between paired buckets so S3 finishes the prior delete.
    sleep 10
  done

  if [[ ${purged} -gt 0 && "${stack_suffix}" == "storage" ]]; then
    log_info "Waiting for S3 to release storage bucket names (avoid 409 race)..."
    sleep 45
  fi
}

# Purge orphaned buckets ONLY when their owning stack needs (re)creation.
# A healthy stack owns its buckets, so we never touch them there.
remediate_blocking_buckets() {
  log_step "Checking for orphaned buckets that block stack (re)creation..."
  local suffix
  for suffix in shared storage app-data alb cloudfront compliance; do
    purge_stack_buckets_ordered "${suffix}"
  done
}

# Return names of data buckets blocking a stack when purge was not opted in.
data_bucket_blockers_for_stack() {
  local stack_suffix=$1
  local account
  account="$(aws sts get-caller-identity --query Account --output text 2>/dev/null || echo '')"
  [[ -z "${account}" || "${MINRV_PURGE_DATA_BUCKETS}" == "1" ]] && return 0

  local sys="${SYSTEM_NAME}" env="${TARGET_ENV}" region="${AWS_REGION}"
  local full_stack="${sys}-${env}-${stack_suffix}"
  local status
  status="$(stack_status "${full_stack}")"

  case "${status}" in
    CREATE_COMPLETE|UPDATE_COMPLETE|UPDATE_ROLLBACK_COMPLETE) return 0 ;;
  esac

  local rows=(
    "storage|${sys}-${env}-${account}-security-logs|1"
    "app-data|${sys}-${env}-${region}-${account}-app-data|1"
  )
  local row suffix bucket is_data blockers=""
  for row in "${rows[@]}"; do
    IFS='|' read -r suffix bucket is_data <<< "${row}"
    [[ "${suffix}" != "${stack_suffix}" ]] && continue
    bucket_exists "${bucket}" || continue
    blockers="${blockers} ${bucket}"
  done

  if [[ -n "${blockers// /}" ]]; then
    printf '%s' "${blockers# }"
  fi
}

# ── Orphaned ECR repository remediation ───────────────────────────────────────
# ECR repos use deterministic RepositoryName values. Orphan repos left after a
# stack teardown trigger CloudFormation EarlyValidation ResourceExistenceCheck.

ecr_repo_exists() {
  aws ecr describe-repositories \
    --repository-names "$1" \
    --region "${AWS_REGION}" >/dev/null 2>&1
}

purge_ecr_repo() {
  local repo=$1
  if [[ "${DRY_RUN}" == true ]]; then
    log_info "[dry-run] ecr delete-repository --force ${repo}"
    return 0
  fi

  log_warn "Deleting orphaned ECR repository ${repo}..."
  if aws ecr delete-repository \
    --repository-name "${repo}" \
    --force \
    --region "${AWS_REGION}" >/dev/null 2>&1; then
    log_ok "Deleted ECR repository ${repo}"
  else
    log_warn "Could not delete ECR repository ${repo} — ecr stack create may still fail"
  fi
}

remediate_blocking_ecr_repos() {
  local ecr_stack="${SYSTEM_NAME}-${TARGET_ENV}-ecr"
  local status
  status="$(stack_status "${ecr_stack}")"

  case "${status}" in
    CREATE_COMPLETE|UPDATE_COMPLETE|UPDATE_ROLLBACK_COMPLETE) return 0 ;;
  esac

  log_step "Checking for orphaned ECR repositories (ecr stack: ${status})..."
  local repo
  for repo in "${SYSTEM_NAME}-${TARGET_ENV}-backend" "${SYSTEM_NAME}-${TARGET_ENV}-frontend"; do
    if ecr_repo_exists "${repo}"; then
      log_warn "ECR repo ${repo} orphaned/blocking ${ecr_stack} — deleting"
      purge_ecr_repo "${repo}"
    fi
  done
}

deploy_cfn_stack() {
  local stack=$1
  local template=$2
  local params=$3
  local capabilities=$4

  if [[ "${DRY_RUN}" == true ]]; then
    log_info "[dry-run] deploy.sh changeset + execute ${stack}"
    return 0
  fi

  bash "${SCRIPT_DIR}/deploy.sh" "${TARGET_ENV}" changeset \
    "${stack}" "${template}" "${params}" "${capabilities}"
  bash "${SCRIPT_DIR}/deploy.sh" "${TARGET_ENV}" execute \
    "${stack}" "${template}" "${params}" "${capabilities}"
}

ensure_cloudfront_stack() {
  local export_name="minrv-${TARGET_ENV}-AppBaseUrl"
  local stack="minrv-${TARGET_ENV}-cloudfront"
  local template="${REPO_ROOT}/infrastructure/templates/edge/cloudfront.yml"
  local params="${REPO_ROOT}/infrastructure/parameters/${TARGET_ENV}/cloudfront.json"

  if [[ -n "$(cfn_export_value "${export_name}")" && "$(cfn_export_value "${export_name}")" != "None" ]]; then
    log_ok "CloudFront exports present (${export_name})"
    return 0
  fi

  log_step "CloudFront stack missing required exports — deploying ${stack}..."
  delete_failed_stack_if_needed "${stack}"
  deploy_cfn_stack "${stack}" "${template}" "${params}" ""
  log_ok "CloudFront stack ready"
}

ensure_app_data_stack() {
  local export_name="minrv-${TARGET_ENV}-AppDataBucketName"
  local stack="minrv-${TARGET_ENV}-app-data"
  local template="${REPO_ROOT}/infrastructure/templates/storage/app-data.yml"
  local params="${REPO_ROOT}/infrastructure/parameters/${TARGET_ENV}/app-data.json"

  if [[ -n "$(cfn_export_value "${export_name}")" && "$(cfn_export_value "${export_name}")" != "None" ]]; then
    log_ok "App data exports present (${export_name})"
    return 0
  fi

  log_step "App data stack missing required exports — deploying ${stack}..."
  delete_failed_stack_if_needed "${stack}"
  deploy_cfn_stack "${stack}" "${template}" "${params}" ""
  log_ok "App data stack ready"
}

ensure_alb_stack() {
  local export_name="minrv-${TARGET_ENV}-FrontendTargetGroupArn"
  local stack="minrv-${TARGET_ENV}-alb"
  local template="${REPO_ROOT}/infrastructure/templates/edge/alb.yml"
  local params="${REPO_ROOT}/infrastructure/parameters/${TARGET_ENV}/alb.json"

  if [[ -n "$(cfn_export_value "${export_name}")" && "$(cfn_export_value "${export_name}")" != "None" ]]; then
    log_ok "ALB exports present (${export_name})"
    return 0
  fi

  log_step "ALB stack missing required exports — deploying ${stack} first..."
  delete_failed_stack_if_needed "${stack}"
  deploy_cfn_stack "${stack}" "${template}" "${params}" ""
  log_ok "ALB stack ready"
}

verify_compute_json_tags_in_ecr() {
  local params_file="${REPO_ROOT}/infrastructure/parameters/${TARGET_ENV}/compute.json"
  [[ -f "${params_file}" ]] || die "Compute parameters not found: ${params_file}"
  [[ "${DRY_RUN}" == true ]] && return 0

  local backend_tag frontend_tag name tag
  backend_tag="$(jq -r '.[] | select(.ParameterKey=="BackendImageTag") | .ParameterValue' "${params_file}")"
  frontend_tag="$(jq -r '.[] | select(.ParameterKey=="FrontendImageTag") | .ParameterValue' "${params_file}")"

  log_step "Verifying compute.json image tags exist in ECR..."
  for name in "minrv-${TARGET_ENV}-backend" "minrv-${TARGET_ENV}-frontend"; do
    if [[ "${name}" == *backend* ]]; then tag="${backend_tag}"; else tag="${frontend_tag}"; fi
    if ! aws ecr describe-images --repository-name "${name}" \
         --image-ids "imageTag=${tag}" --region "${AWS_REGION}" >/dev/null 2>&1; then
      die "ECR tag missing: ${name}:${tag} — build/push images before deploying compute. \
(After --force-infra, compute deploys in Phase 2 only, once images exist in ECR.)"
    fi
    log_ok "Found ${name}:${tag}"
  done
}

ensure_compute_stack() {
  local stack="minrv-${TARGET_ENV}-compute"
  local template="${REPO_ROOT}/infrastructure/templates/compute/ecs-fargate-platform.yml"
  local params="${REPO_ROOT}/infrastructure/parameters/${TARGET_ENV}/compute.json"
  local status

  status="$(stack_status "${stack}")"
  if [[ "${status}" == "CREATE_COMPLETE" || "${status}" == "UPDATE_COMPLETE" ]]; then
    log_ok "Compute stack is ${status}"
    return 0
  fi

  log_step "Compute stack not ready (${status}) — creating/updating ${stack}..."
  delete_failed_stack_if_needed "${stack}"
  verify_compute_json_tags_in_ecr
  deploy_cfn_stack "${stack}" "${template}" "${params}" "CAPABILITY_NAMED_IAM"
  log_ok "Compute stack ready"
}

ensure_platform_stacks() {
  log_step "Checking platform prerequisites (app-data → ALB → CloudFront)..."
  ensure_app_data_stack
  ensure_alb_stack
  ensure_cloudfront_stack
}

stack_is_complete() {
  local status
  status="$(stack_status "$1")"
  [[ "${status}" == "CREATE_COMPLETE" || "${status}" == "UPDATE_COMPLETE" ]]
}

stack_last_failure_reason() {
  aws cloudformation describe-stack-events \
    --stack-name "$1" \
    --region "${AWS_REGION}" \
    --query 'StackEvents[?contains(ResourceStatus, `FAILED`)].ResourceStatusReason | [0]' \
    --output text 2>/dev/null || true
}

is_s3_conflict_failure() {
  local reason=$1
  [[ "${reason}" == *"409"* || "${reason}" == *"conflicting conditional operation"* ]]
}

# Deploy one stack end-to-end: clean → changeset → execute → verify.
# Per-stack (not batch plan-then-apply) so stacks do not sit in
# REVIEW_IN_PROGRESS while other stacks are still being planned.
deploy_stack_with_retry() {
  local stack=$1 template=$2 params=$3 capabilities=$4
  local attempt max=3 delay=30 rc status stack_suffix blockers fail_reason

  stack_suffix="${stack#${SYSTEM_NAME}-${TARGET_ENV}-}"
  if [[ "${stack_suffix}" == "storage" ]]; then
    max=5
    delay=45
  fi

  blockers="$(data_bucket_blockers_for_stack "${stack_suffix}")"
  if [[ -n "${blockers}" ]]; then
    log_err "${stack} blocked by data bucket(s): ${blockers}"
    log_info "For a full dev recreate, re-run with: --purge-data-buckets"
    log_info "Or delete manually: aws s3 rb s3://BUCKET --force"
    return 1
  fi

  for attempt in $(seq 1 "${max}"); do
    delete_failed_stack_if_needed "${stack}"
    if [[ "${stack_suffix}" == "storage" ]]; then
      purge_stack_buckets_ordered "storage"
    else
      remediate_blocking_buckets
    fi
    remediate_blocking_ecr_repos

    if [[ "${DRY_RUN}" == true ]]; then
      log_info "[dry-run] deploy ${stack} (changeset + execute)"
      return 0
    fi

    log_step "${stack}: creating change set (attempt ${attempt}/${max})..."
    local cs_output=""
    set +e
    cs_output="$(bash "${SCRIPT_DIR}/deploy.sh" "${TARGET_ENV}" changeset \
      "${stack}" "${template}" "${params}" "${capabilities}" 2>&1)"
    rc=$?
    set -e
    printf '%s\n' "${cs_output}"
    if [[ ${rc} -ne 0 ]]; then
      log_warn "${stack}: change set creation failed (rc=${rc})"
      if [[ "${cs_output}" == *ResourceExistenceCheck* ]]; then
        log_info "EarlyValidation ResourceExistenceCheck — remediating orphaned resources and retrying..."
        remediate_blocking_ecr_repos
        remediate_blocking_buckets
      fi
      if [[ "${stack_suffix}" == "storage" ]] && is_s3_conflict_failure "${cs_output}"; then
        log_warn "S3 409 race during change set — re-purging storage buckets..."
        purge_stack_buckets_ordered "storage"
        delay=60
      fi
      if [[ ${attempt} -lt ${max} ]]; then
        sleep "${delay}"
        delay=$((delay * 2))
        continue
      fi
      break
    fi

    log_step "${stack}: executing change set..."
    set +e
    bash "${SCRIPT_DIR}/deploy.sh" "${TARGET_ENV}" execute \
      "${stack}" "${template}" "${params}" "${capabilities}"
    rc=$?
    set -e

    status="$(stack_status "${stack}")"
    if [[ ${rc} -eq 0 ]] && stack_is_complete "${stack}"; then
      log_ok "${stack} ready (${status})"
      return 0
    fi

    log_warn "${stack}: not ready after execute (status=${status}, rc=${rc})"
    fail_reason="$(stack_last_failure_reason "${stack}")"
    if [[ -n "${fail_reason}" && "${fail_reason}" != "None" ]]; then
      log_info "Last failure: ${fail_reason}"
    fi
    if [[ "${stack_suffix}" == "storage" ]] && is_s3_conflict_failure "${fail_reason}"; then
      log_warn "S3 409 race on storage stack — re-purging buckets and waiting before retry..."
      delete_failed_stack_if_needed "${stack}"
      purge_stack_buckets_ordered "storage"
      delay=60
    fi
    if [[ ${attempt} -lt ${max} ]]; then
      log_info "Retrying ${stack} in ${delay}s..."
      sleep "${delay}"
      delay=$((delay + 30))
    fi
  done

  status="$(stack_status "${stack}")"
  log_err "${stack} failed — final status: ${status} (after ${max} attempt(s))"
  fail_reason="$(stack_last_failure_reason "${stack}")"
  if is_s3_conflict_failure "${fail_reason}"; then
    log_info "S3 name propagation race. Wait 2–3 minutes, then re-run:"
    log_info "  ./infrastructure/scripts/local-dev-release.sh --force-infra --purge-data-buckets"
  fi
  if [[ "${status}" == "REVIEW_IN_PROGRESS" ]]; then
    log_info "Stack is stuck awaiting change set execution. Re-run with --force-infra or delete manually:"
    log_info "  aws cloudformation delete-stack --stack-name ${stack} --region ${AWS_REGION}"
  fi
  return 1
}

run_infra_phase() {
  log_phase "Phase 1 · Infrastructure (CloudFormation change sets)"

  if [[ "${FORCE_INFRA}" != true ]]; then
    log_ok "Skipping infrastructure phase (pass --force-infra to run CloudFormation)"
    return 0
  fi

  log_step "Running infrastructure deploy (--force-infra)"

  validate_templates

  local stacks
  stacks="$(load_stack_manifest "${TARGET_ENV}")"
  [[ -n "${stacks}" ]] || die "No stacks found in manifest for env=${TARGET_ENV}"

  # Free retained secrets (e.g. minrv/<env>/isometric) that survive a stack
  # teardown and block a fresh security-stack create.
  remediate_retained_secrets

  # Free orphaned S3 buckets (e.g. *-alb-access-logs) that survive a stack
  # teardown and block a fresh create with "already exists".
  remediate_blocking_buckets

  # Free orphaned ECR repos that trigger EarlyValidation ResourceExistenceCheck.
  remediate_blocking_ecr_repos

  local deployed=0

  # Deploy each stack atomically (changeset → execute → verify) in manifest order.
  log_step "Deploying stacks one at a time..."
  while IFS='|' read -r stack template params capabilities; do
    [[ -z "${stack}" ]] && continue

    if [[ "${stack}" == *"-compute" ]]; then
      log_info "Skipping ${stack} in infra phase — images are built in Phase 2; compute deploys after ECR push"
      continue
    fi

    local rel_template="${template}"
    local rel_params="${params}"
    [[ "${template}" != /* ]] && rel_template="${REPO_ROOT}/${template}"
    [[ "${params}" != /* ]] && rel_params="${REPO_ROOT}/${params}"

    echo ""
    log_step "Stack: ${stack}"

    if deploy_stack_with_retry "${stack}" "${rel_template}" "${rel_params}" "${capabilities}"; then
      deployed=$((deployed + 1))
    else
      die "Stack ${stack} failed — fix the issue above and re-run with --force-infra"
    fi
  done <<< "${stacks}"

  echo ""
  log_ok "Infrastructure deploy complete (${deployed} stack(s))"
}

# ── Application phase ─────────────────────────────────────────────────────────
ecr_login() {
  log_step "Logging in to Amazon ECR..."
  if [[ "${DRY_RUN}" == true ]]; then
    log_info "[dry-run] aws ecr get-login-password | docker login"
    ECR_REGISTRY="${ECR_REGISTRY:-$(aws sts get-caller-identity --query Account --output text).dkr.ecr.${AWS_REGION}.amazonaws.com}"
    return 0
  fi
  local registry
  registry="$(aws sts get-caller-identity --query Account --output text).dkr.ecr.${AWS_REGION}.amazonaws.com"
  ECR_REGISTRY="${registry}"
  ensure_ecr_no_proxy
  aws ecr get-login-password --region "${AWS_REGION}" | \
    docker login --username AWS --password-stdin "${registry}"
  log_ok "ECR registry: ${ECR_REGISTRY}"
}

resolve_image_uris() {
  BACKEND_IMAGE="${ECR_REGISTRY}/minrv-${TARGET_ENV}-backend:${IMAGE_TAG}"
  FRONTEND_IMAGE="${ECR_REGISTRY}/minrv-${TARGET_ENV}-frontend:${IMAGE_TAG}"
}

check_ecr_tag_available() {
  [[ "${ALLOW_EXISTING_TAG}" == true || "${DRY_RUN}" == true ]] && return 0

  log_step "Checking ECR tag immutability (${IMAGE_TAG})..."
  for repo in "minrv-${TARGET_ENV}-backend" "minrv-${TARGET_ENV}-frontend"; do
    if [[ "${COMPONENT}" == "backend" && "${repo}" == *frontend* ]]; then continue; fi
    if [[ "${COMPONENT}" == "frontend" && "${repo}" == *backend* ]]; then continue; fi

    if aws ecr describe-images --repository-name "${repo}" \
         --image-ids "imageTag=${IMAGE_TAG}" --region "${AWS_REGION}" >/dev/null 2>&1; then
      die "Tag '${IMAGE_TAG}' already exists in ${repo}. Run again for a new timestamp tag, pass --tag, or use --allow-existing-tag / --no-build"
    fi
  done
  log_ok "Tag ${IMAGE_TAG} is available in ECR"
}

verify_ecr_images_exist() {
  [[ "${DRY_RUN}" == true ]] && return 0
  log_step "Verifying images exist in ECR..."
  for repo_component in backend frontend; do
    [[ "${COMPONENT}" != "both" && "${COMPONENT}" != "${repo_component}" ]] && continue
    local repo="minrv-${TARGET_ENV}-${repo_component}"
    aws ecr describe-images --repository-name "${repo}" \
      --image-ids "imageTag=${IMAGE_TAG}" --region "${AWS_REGION}" >/dev/null 2>&1 || \
      die "Tag '${IMAGE_TAG}' not found in ${repo}. Remove --no-build or build first."
  done
  log_ok "Images verified in ECR"
}

# Bypass HTTP proxy for ECR (Docker Desktop proxy often drops large layer uploads).
ensure_ecr_no_proxy() {
  local ecr_host="${ECR_REGISTRY%%/*}"
  ecr_host="${ecr_host#https://}"
  ecr_host="${ecr_host#http://}"

  local add=".dkr.ecr.${AWS_REGION}.amazonaws.com,${ecr_host}"
  case ":${NO_PROXY:-}:${no_proxy:-}:" in
    *":${ecr_host}:"*) ;;
    *)
      export NO_PROXY="${NO_PROXY:+$NO_PROXY,}${add}"
      export no_proxy="${no_proxy:+$no_proxy,}${add}"
      log_info "NO_PROXY extended for ECR: ${add}"
      ;;
  esac
}

docker_push_with_retry() {
  local image=$1
  local attempt max=5 delay=15

  ensure_ecr_no_proxy

  for attempt in $(seq 1 "${max}"); do
    log_step "Pushing ${image} (attempt ${attempt}/${max})..."
    if docker push "${image}"; then
      return 0
    fi
    if [[ ${attempt} -lt ${max} ]]; then
      log_warn "Push failed (proxy/network). Retrying in ${delay}s..."
      log_info "Tip: Docker Desktop → Settings → Proxies — disable or add *.dkr.ecr.*.amazonaws.com to bypass."
      sleep "${delay}"
      delay=$((delay * 2))
      if [[ ${delay} -gt 120 ]]; then delay=120; fi
    fi
  done
  die "docker push failed after ${max} attempts: ${image}"
}

build_and_push_images() {
  resolve_image_uris

  if [[ "${NO_BUILD}" == true ]]; then
    verify_ecr_images_exist
    return 0
  fi

  check_ecr_tag_available

  log_info "Docker platform: ${DOCKER_PLATFORM} (ECS Fargate requires linux/amd64)"

  if [[ "${COMPONENT}" != "frontend" ]]; then
    log_step "Building backend image..."
    if [[ "${DRY_RUN}" == true ]]; then
      log_info "[dry-run] docker build --platform ${DOCKER_PLATFORM} -t ${BACKEND_IMAGE} Backend"
    else
      docker build --platform "${DOCKER_PLATFORM}" -t "${BACKEND_IMAGE}" "${REPO_ROOT}/Backend"
      docker_push_with_retry "${BACKEND_IMAGE}"
      log_ok "Backend image pushed"
    fi
  fi

  if [[ "${COMPONENT}" != "backend" ]]; then
    log_step "Building frontend image..."
    if [[ "${DRY_RUN}" == true ]]; then
      log_info "[dry-run] docker build --platform ${DOCKER_PLATFORM} --build-arg NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL} -t ${FRONTEND_IMAGE} Frontend"
    else
      docker build \
        --platform "${DOCKER_PLATFORM}" \
        --build-arg "NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL}" \
        -t "${FRONTEND_IMAGE}" \
        "${REPO_ROOT}/Frontend"
      docker_push_with_retry "${FRONTEND_IMAGE}"
      log_ok "Frontend image pushed"
    fi
  fi
}

deploy_ecs_services() {
  resolve_image_uris
  local ecs_script="${REPO_ROOT}/.github/scripts/ecs-deploy-service.sh"
  if [[ ! -f "${ecs_script}" ]]; then
    log_warn "ECS deploy script not found (${ecs_script}) — skipping direct ECS update; CloudFormation task definition will roll out"
    return 0
  fi

  export ECS_DEPLOY_QUIET=1

  if [[ "${DRY_RUN}" != true ]]; then
    case "${COMPONENT}" in
      both)     log_step "ECS: waiting for backend and frontend to stabilize..." ;;
      backend)  log_step "ECS: waiting for backend to stabilize..." ;;
      frontend) log_step "ECS: waiting for frontend to stabilize..." ;;
    esac
  fi

  if [[ "${COMPONENT}" != "frontend" ]]; then
    if [[ "${DRY_RUN}" == true ]]; then
      log_info "[dry-run] ecs-deploy-service.sh ${TARGET_ENV} backend ${BACKEND_IMAGE}"
    else
      bash "${ecs_script}" "${TARGET_ENV}" backend "${BACKEND_IMAGE}"
      log_ok "ECS backend: ready"
    fi
  fi

  if [[ "${COMPONENT}" != "backend" ]]; then
    if [[ "${DRY_RUN}" == true ]]; then
      log_info "[dry-run] ecs-deploy-service.sh ${TARGET_ENV} frontend ${FRONTEND_IMAGE}"
    else
      bash "${ecs_script}" "${TARGET_ENV}" frontend "${FRONTEND_IMAGE}"
      log_ok "ECS frontend: ready"
    fi
  fi
}

invalidate_cloudfront() {
  log_step "Invalidating CloudFront cache..."
  local dist_id
  dist_id="$(aws cloudformation list-exports \
    --region "${AWS_REGION}" \
    --query "Exports[?Name=='minrv-${TARGET_ENV}-CloudFrontDistributionId'].Value" \
    --output text 2>/dev/null || true)"

  if [[ -z "${dist_id}" || "${dist_id}" == "None" ]]; then
    log_warn "CloudFront distribution export not found — skipping invalidation"
    return 0
  fi

  if [[ "${DRY_RUN}" == true ]]; then
    log_info "[dry-run] cloudfront create-invalidation ${dist_id} /*"
    return 0
  fi

  local invalidation_id
  invalidation_id="$(aws cloudfront create-invalidation \
    --distribution-id "${dist_id}" \
    --paths "/*" \
    --query 'Invalidation.Id' \
    --output text)"
  log_info "Invalidation started: ${invalidation_id}"
  aws cloudfront wait invalidation-completed \
    --distribution-id "${dist_id}" \
    --id "${invalidation_id}"
  log_ok "CloudFront invalidation complete"
}

sync_compute_parameters() {
  local params_file="${REPO_ROOT}/infrastructure/parameters/${TARGET_ENV}/compute.json"
  [[ -f "${params_file}" ]] || die "Compute parameters not found: ${params_file}"

  log_step "Syncing compute stack image tags → ${IMAGE_TAG}..."
  if [[ "${DRY_RUN}" == true ]]; then
    log_info "[dry-run] jq update compute.json (${COMPONENT}) → ${IMAGE_TAG}"
    return 0
  fi

  case "${COMPONENT}" in
    backend)
      jq --arg TAG "${IMAGE_TAG}" \
        'map(if .ParameterKey == "BackendImageTag" then .ParameterValue = $TAG else . end)' \
        "${params_file}" > "${params_file}.tmp"
      ;;
    frontend)
      jq --arg TAG "${IMAGE_TAG}" \
        'map(if .ParameterKey == "FrontendImageTag" then .ParameterValue = $TAG else . end)' \
        "${params_file}" > "${params_file}.tmp"
      ;;
    both)
      jq --arg TAG "${IMAGE_TAG}" \
        'map(if .ParameterKey == "BackendImageTag" or .ParameterKey == "FrontendImageTag"
         then .ParameterValue = $TAG else . end)' \
        "${params_file}" > "${params_file}.tmp"
      ;;
  esac
  mv "${params_file}.tmp" "${params_file}"
  log_ok "compute.json synced (${COMPONENT} → ${IMAGE_TAG})"
}

read_compute_json_tags() {
  local params_file="${REPO_ROOT}/infrastructure/parameters/${TARGET_ENV}/compute.json"
  COMPUTE_BACKEND_TAG="$(jq -r '.[] | select(.ParameterKey=="BackendImageTag") | .ParameterValue' "${params_file}")"
  COMPUTE_FRONTEND_TAG="$(jq -r '.[] | select(.ParameterKey=="FrontendImageTag") | .ParameterValue' "${params_file}")"
}

fetch_compute_stack_tags() {
  local stack="minrv-${TARGET_ENV}-compute"
  local params_json

  if [[ "${DRY_RUN}" == true ]]; then
    read_compute_json_tags
    return 0
  fi

  if ! stack_exists "${stack}"; then
    read_compute_json_tags
    return 0
  fi

  params_json="$(aws cloudformation describe-stacks \
    --stack-name "${stack}" \
    --region "${AWS_REGION}" \
    --query 'Stacks[0].Parameters' \
    --output json 2>/dev/null || echo "[]")"

  COMPUTE_BACKEND_TAG="$(printf '%s' "${params_json}" | jq -r '.[] | select(.ParameterKey=="BackendImageTag") | .ParameterValue // empty')"
  COMPUTE_FRONTEND_TAG="$(printf '%s' "${params_json}" | jq -r '.[] | select(.ParameterKey=="FrontendImageTag") | .ParameterValue // empty')"

  if [[ -z "${COMPUTE_BACKEND_TAG}" || -z "${COMPUTE_FRONTEND_TAG}" ]]; then
    read_compute_json_tags
  fi
}

verify_compute_stack_tags() {
  fetch_compute_stack_tags

  if [[ "${DRY_RUN}" == true ]]; then
    log_info "[dry-run] compute stack tags: backend=${COMPUTE_BACKEND_TAG} frontend=${COMPUTE_FRONTEND_TAG}"
    return 0
  fi

  local ok=true

  if [[ "${COMPONENT}" != "frontend" && "${COMPUTE_BACKEND_TAG}" != "${IMAGE_TAG}" ]]; then
    log_warn "Compute stack BackendImageTag is ${COMPUTE_BACKEND_TAG} (expected ${IMAGE_TAG})"
    ok=false
  fi
  if [[ "${COMPONENT}" != "backend" && "${COMPUTE_FRONTEND_TAG}" != "${IMAGE_TAG}" ]]; then
    log_warn "Compute stack FrontendImageTag is ${COMPUTE_FRONTEND_TAG} (expected ${IMAGE_TAG})"
    ok=false
  fi

  if [[ "${ok}" == true ]]; then
    log_ok "Compute stack image tags match deploy tag (${IMAGE_TAG})"
  else
    log_warn "Compute stack tags may be out of sync — check minrv-${TARGET_ENV}-compute in CloudFormation"
  fi
}

update_compute_stack() {
  local stack="minrv-${TARGET_ENV}-compute"
  local template="${REPO_ROOT}/infrastructure/templates/compute/ecs-fargate-platform.yml"
  local params="${REPO_ROOT}/infrastructure/parameters/${TARGET_ENV}/compute.json"

  delete_failed_stack_if_needed "${stack}"
  verify_compute_json_tags_in_ecr

  log_step "Updating compute CloudFormation stack (${stack})..."
  if [[ "${DRY_RUN}" == true ]]; then
    log_info "[dry-run] deploy.sh changeset + execute ${stack}"
    return 0
  fi

  bash "${SCRIPT_DIR}/deploy.sh" "${TARGET_ENV}" changeset \
    "${stack}" "${template}" "${params}" "CAPABILITY_NAMED_IAM"
  bash "${SCRIPT_DIR}/deploy.sh" "${TARGET_ENV}" execute \
    "${stack}" "${template}" "${params}" "CAPABILITY_NAMED_IAM"
  log_ok "Compute stack synced"
}

run_app_phase() {
  log_phase "Phase 2 · Application release (images → compute → ECS → CloudFront)"

  log_step "Building and deploying from local workspace (tag: ${IMAGE_TAG})"

  ensure_platform_stacks
  ecr_login
  build_and_push_images
  sync_compute_parameters
  verify_ecr_images_exist
  ensure_compute_stack
  update_compute_stack
  deploy_ecs_services
  verify_compute_stack_tags
  invalidate_cloudfront
}

print_summary() {
  log_phase "Deploy summary"

  local app_url
  app_url="$(aws cloudformation list-exports \
    --region "${AWS_REGION}" \
    --query "Exports[?Name=='minrv-${TARGET_ENV}-AppBaseUrl'].Value" \
    --output text 2>/dev/null || echo "(not found)")"

  resolve_image_uris 2>/dev/null || true
  fetch_compute_stack_tags 2>/dev/null || true

  echo -e "${C_BOLD}Environment${C_RESET}     ${TARGET_ENV}"
  echo -e "${C_BOLD}Region${C_RESET}          ${AWS_REGION}"
  echo -e "${C_BOLD}Deploy tag${C_RESET}      ${IMAGE_TAG}"
  if [[ -n "${BACKEND_IMAGE:-}" ]]; then
    echo -e "${C_BOLD}Backend image${C_RESET}   ${BACKEND_IMAGE}"
    echo -e "${C_BOLD}Frontend image${C_RESET}  ${FRONTEND_IMAGE}"
  fi
  if [[ -n "${COMPUTE_BACKEND_TAG}" || -n "${COMPUTE_FRONTEND_TAG}" ]]; then
    echo -e "${C_BOLD}Compute stack${C_RESET}   minrv-${TARGET_ENV}-compute"
    echo -e "  BackendImageTag   ${COMPUTE_BACKEND_TAG:-(unknown)}"
    echo -e "  FrontendImageTag  ${COMPUTE_FRONTEND_TAG:-(unknown)}"
  fi
  echo -e "${C_BOLD}Review URL${C_RESET}      ${app_url}"
  echo ""
  echo "Hard-refresh the CloudFront URL (Cmd+Shift+R) after deploy."
}

# ── Main ──────────────────────────────────────────────────────────────────────
main() {
  parse_args "$@"
  preflight

  echo ""
  echo -e "${C_BOLD}MinRV local release${C_RESET} · ${TARGET_ENV} · tag ${IMAGE_TAG}"
  echo -e "${C_DIM}Repo: ${REPO_ROOT}${C_RESET}"

  if [[ "${SKIP_INFRA}" != true ]]; then
    run_infra_phase
  else
    log_info "Skipping infrastructure phase (--skip-infra / --app-only)"
  fi

  if [[ "${SKIP_APP}" != true ]]; then
    run_app_phase
  else
    log_info "Skipping application phase (--skip-app / --infra-only)"
  fi

  print_summary
  log_ok "Local release complete"
}

main "$@"
