#!/usr/bin/env bash
set -euo pipefail

# ArthSphere Automated MongoDB Backup & Retention Script
# Usage: MONGO_URL="mongodb://127.0.0.1:27017/arthsphere" ./scripts/backup-mongo.sh

MONGO_URI="${MONGO_URL:-mongodb://127.0.0.1:27017/arthsphere}"
BACKUP_DIR="${BACKUP_DIR:-./backups/mongo}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
TIMESTAMP="$(date -u +%Y%m%d_%H%M%SZ)"
ARCHIVE_PATH="${BACKUP_DIR}/arthsphere_${TIMESTAMP}.archive.gz"

if ! command -v mongodump >/dev/null 2>&1; then
  echo "ERROR: mongodump is not installed or not on PATH." >&2
  exit 1
fi

mkdir -p "${BACKUP_DIR}"

echo "[$(date -u +%FT%TZ)] Starting MongoDB backup to ${ARCHIVE_PATH}..."
mongodump --uri="${MONGO_URI}" --archive="${ARCHIVE_PATH}" --gzip

if command -v sha256sum >/dev/null 2>&1; then
  sha256sum "${ARCHIVE_PATH}" > "${ARCHIVE_PATH}.sha256"
fi

echo "[$(date -u +%FT%TZ)] Pruning backups older than ${RETENTION_DAYS} days..."
find "${BACKUP_DIR}" -type f \( -name "arthsphere_*.archive.gz" -o -name "arthsphere_*.sha256" \) -mtime +"${RETENTION_DAYS}" -delete

echo "[$(date -u +%FT%TZ)] Backup complete: ${ARCHIVE_PATH}"
