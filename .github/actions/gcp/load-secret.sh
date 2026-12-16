#!/usr/bin/env bash
# Načte secret KEY=VALUE ze Secret Manageru do prostředí jobu; hodnoty maskuje v logu.
set -euo pipefail
gcloud secrets versions access latest --secret="$1" --project="$GCP_PROJECT" | while IFS= read -r line; do
  [[ "$line" =~ ^[A-Z][A-Z0-9_]*= ]] || continue
  v="${line#*=}"; echo "::add-mask::$v"; echo "$line" >> "$GITHUB_ENV"
done
