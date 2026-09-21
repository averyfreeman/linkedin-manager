# Automation and CLI Contract

## Stable execution model

The CLI is designed for shell scripts and cron:

- use `--json` for one JSON document on stdout;
- use stderr for failures and diagnostics;
- treat exit code `0` as an observed success or a completed dry-run;
- treat exit code `2` as invalid input or a rejected safety gate;
- treat exit code `3` as an unavailable or ambiguous browser session;
- treat exit code `4` as a LinkedIn/UI verification failure;
- treat exit code `5` as an operation journal failure.

The `--pacing` option controls browser cadence. `standard` is the default; `cautious` adds longer bounded delays; `off` is intended for explicit local testing; `manual` is for an interactive operator and is not silently downgraded for cron. Pacing does not bypass challenges or platform safeguards.

The default for a mutation is a dry-run. Add `--yes` only in a script whose input, account, tab, output path, and desired mutation have already been checked. A dry-run is not a successful publication; its result includes `status: "planned"`.

## Cron example

```cron
SHELL=/bin/zsh
PATH=/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin
LINKEDIN_DEBUG_PORT=9222

# The browser profile must already be open and authenticated.
15 9 * * 1-5 cd /absolute/path/to/linkedin-chatgpt-adjunct && \
  node dist/cli.js post publish --file content/weekday.md --yes --json \
  >> /absolute/path/to/linkedin-adjunct-cron.jsonl 2>> /absolute/path/to/linkedin-adjunct-cron.err
```

For scheduled mutations, prefer conservative pacing and a stable idempotency key:

```cron
15 9 * * 1-5 cd /absolute/path/to/linkedin-chatgpt-adjunct && \
  LINKEDIN_PACING_PROFILE=cautious node dist/cli.js post publish \
  --file content/weekday.md --yes --json --idempotency-key weekday-$(date +\%F) \
  >> /absolute/path/to/linkedin-adjunct-cron.jsonl 2>> /absolute/path/to/linkedin-adjunct-cron.err
```

Do not put credentials or cookies in cron. The browser session is the authentication boundary.

## Idempotent retries

For a wrapper that retries after a timeout, pass a stable `--idempotency-key` when available and inspect the operation journal before retrying. A browser timeout can occur after LinkedIn accepted a change but before the client observed verification; blindly retrying can duplicate a post.

## Shell helpers

```sh
set -euo pipefail

result="$(node dist/cli.js profile diff --file examples/profile-patch.md --json)"
printf '%s\n' "$result" | jq -e '.changes | length == 1'
node dist/cli.js profile apply --file examples/profile-patch.md --field headline --yes --json
```
