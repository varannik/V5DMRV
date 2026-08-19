#!/usr/bin/env bash
set -euo pipefail

# Convenience wrapper: bootstrap dev account OIDC stack (eu-west-1).
exec "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/bootstrap-oidc.sh" dev "$@"
