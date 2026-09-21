#!/usr/bin/env sh
set -eu

project_dir="${LINKEDIN_ADJUNCT_DIR:?Set LINKEDIN_ADJUNCT_DIR to the repository path}"
post_file="${1:?Usage: cron-publish.sh path/to/post.md}"

cd "$project_dir"
exec node dist/cli.js post publish \
  --file "$post_file" \
  --yes \
  --json \
  --idempotency-key "cron-$(date -u +%Y-%m-%dT%H:%M:%SZ)-$(basename "$post_file")"

