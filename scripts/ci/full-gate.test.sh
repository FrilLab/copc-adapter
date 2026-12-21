#!/usr/bin/env bash
set -euo pipefail
root=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export PATH="$tmp:$PATH"
export GITHUB_EVENT_NAME=schedule GITHUB_REF=refs/heads/main GITHUB_SHA=abc123 GITHUB_RUN_ID=9 GITHUB_REPOSITORY=owner/repo
export GITHUB_OUTPUT="$tmp/output" GITHUB_STEP_SUMMARY="$tmp/summary"

cat > "$tmp/gh" <<'MOCK'
#!/usr/bin/env bash
set -eu
[[ "$*" == *"head_sha=$GITHUB_SHA"* || "$*" == *"/jobs?"* ]] || exit 2
case "${2:-}" in
  --paginate) ;;
  *) exit 2 ;;
esac
case "$3" in
  */workflows/ci-full.yml/runs\?*)
    [[ "$*" == *"branch=main"* && "$*" == *"status=completed"* ]] || exit 2
    [[ "${CASE}" != api-error ]] || exit 1
    case "$CASE" in
      first) ;;
      unchanged|failed-gate|job-error) printf '9\n8\n' ;;
      older) printf '9\n8\n7\n' ;;
      *) exit 2 ;;
    esac
    ;;
  */runs/9/jobs\?*) exit 2 ;; # the current run must never be inspected
  */runs/8/jobs\?*)
    case "$CASE" in
      unchanged) echo success ;;
      failed-gate|older) echo failure ;;
      job-error) exit 1 ;;
      *) exit 2 ;;
    esac
    ;;
  */runs/7/jobs\?*) echo success ;;
  *) exit 2 ;;
esac
MOCK
chmod +x "$tmp/gh"

check() {
  export CASE="$1"
  : > "$GITHUB_OUTPUT"; : > "$GITHUB_STEP_SUMMARY"
  bash "$root/scripts/ci/full-gate.sh"
  grep -Fxq "run_validation=$2" "$GITHUB_OUTPUT"
}
check first true
check unchanged false
check failed-gate true
check older false
export GITHUB_EVENT_NAME=workflow_dispatch
check api-error true
export GITHUB_EVENT_NAME=schedule
for CASE in api-error job-error; do
  export CASE
  : > "$GITHUB_OUTPUT"
  if bash "$root/scripts/ci/full-gate.sh"; then
    echo "Expected failure for $CASE" >&2; exit 1
  fi
  [[ ! -s "$GITHUB_OUTPUT" ]]
done
export GITHUB_REF=refs/heads/feature
: > "$GITHUB_OUTPUT"
if bash "$root/scripts/ci/full-gate.sh"; then
  echo 'Expected non-main schedule rejection' >&2; exit 1
fi
[[ ! -s "$GITHUB_OUTPUT" ]]
echo 'Full CI gate tests passed.'
