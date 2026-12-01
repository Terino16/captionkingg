#!/usr/bin/env bash
# Runs a Remotion Lambda CLI command with the Remotion AWS keys from .env.local.
# Usage: bash scripts/lambda.sh <subcommand and args>, e.g. quotas
set -euo pipefail
cd "$(dirname "$0")/.."
set -a
. ./.env.local
set +a
export AWS_ACCESS_KEY_ID="$REMOTION_AWS_ACCESS_KEY_ID"
export AWS_SECRET_ACCESS_KEY="$REMOTION_AWS_SECRET_ACCESS_KEY"
exec npx remotion lambda "$@" --region=ap-south-1
