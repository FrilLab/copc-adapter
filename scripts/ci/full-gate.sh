#!/usr/bin/env bash
# Scheduled runs only launch expensive jobs for a main SHA not previously attempted.
# Manual runs deliberately bypass deduplication (e.g. to retry a failed validation).
set -euo pipefail

: "${GITHUB_EVENT_NAME:?}" "${GITHUB_SHA:?}" "${GITHUB_RUN_ID:?}" "${GITHUB_REPOSITORY:?}" "${GITHUB_OUTPUT:?}" "${GITHUB_STEP_SUMMARY:?}"

decision() {
  printf 'run_validation=%s\n' "$1" >> "$GITHUB_OUTPUT"
  printf 'Full CI: %s\n' "$2" | tee -a "$GITHUB_STEP_SUMMARY"
}

if [[ "$GITHUB_EVENT_NAME" == workflow_dispatch ]]; then
  decision true "manual validation for $GITHUB_SHA"
  exit 0
fi
if [[ "$GITHUB_EVENT_NAME" != schedule || "${GITHUB_REF:-}" != refs/heads/main ]]; then
  echo 'Unsupported Full CI event or ref' >&2
  exit 1
fi

# Filter by the exact SHA, not commit dates (which can predate the merge).
# The current run is excluded, including retries of its previous attempts.
# Fail closed on API errors; never launch the expensive suite blindly.
runs=$(gh api --paginate "repos/$GITHUB_REPOSITORY/actions/workflows/ci-full.yml/runs?branch=main&head_sha=$GITHUB_SHA&status=completed&per_page=100" \
  --jq '.workflow_runs[] | select(.event == "schedule" or .event == "workflow_dispatch") | .id')
while IFS= read -r run; do
  [[ -n "$run" && "$run" != "$GITHUB_RUN_ID" ]] || continue
  gate=$(gh api --paginate "repos/$GITHUB_REPOSITORY/actions/runs/$run/jobs?filter=latest&per_page=100" \
    --jq '.jobs[] | select(.name == "Full CI change gate") | .conclusion')
  if [[ "$gate" == success ]]; then
    decision false "unchanged main SHA $GITHUB_SHA; previous gate completed in run $run. No full tests queued. Use manual dispatch to retry if needed."
    exit 0
  fi
done <<< "$runs"

decision true "new main SHA $GITHUB_SHA has no completed Full CI gate"
