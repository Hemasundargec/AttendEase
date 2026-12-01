#!/usr/bin/env bash
# Daily MongoDB backup. Needs the MongoDB Database Tools (mongodump) and MONGODB_URI in the environment.
#   MONGODB_URI="mongodb+srv://..." ./scripts/backup.sh [folder]
# Never commit the URI or the backup files. Keeps the newest 14 backups.
set -euo pipefail
: "${MONGODB_URI:?Set MONGODB_URI first}"
dir="${1:-./backups}"; mkdir -p "$dir"
file="$dir/attendease-$(date -u +%Y%m%dT%H%M%SZ).archive.gz"
mongodump --uri="$MONGODB_URI" --archive="$file" --gzip
[ -s "$file" ] || { echo "Backup is empty, something went wrong" >&2; rm -f "$file"; exit 1; }
echo "Backup written: $file ($(du -h "$file" | cut -f1))"
ls -1t "$dir"/attendease-*.archive.gz | tail -n +15 | xargs -r rm --
