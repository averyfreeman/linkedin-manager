#!/usr/bin/env sh
set -eu

project_dir="${LINKEDIN_MANAGER_DIR:?Set LINKEDIN_MANAGER_DIR to the repository path}"
output_dir="${1:-.linkedin-manager/reviews}"

cd "$project_dir"
mkdir -p "$output_dir"
node dist/cli.js profile inspect --format markdown --output "$output_dir/profile-$(date -u +%Y%m%dT%H%M%SZ).md" --json

