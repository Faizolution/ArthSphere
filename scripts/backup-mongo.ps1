# ArthSphere Automated MongoDB Backup & Retention Script (Windows PowerShell)
param(
  [string]$MongoUri = $(if ($env:MONGO_URL) { $env:MONGO_URL } else { "mongodb://127.0.0.1:27017/arthsphere" }),
  [string]$BackupDir = ".\backups\mongo",
  [int]$RetentionDays = 14
)

$ErrorActionPreference = "Stop"

if (-not (Get-Command mongodump -ErrorAction SilentlyContinue)) {
  Write-Error "mongodump is not installed or not on PATH."
  exit 1
}

New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null
$timestamp = (Get-Date).ToUniversalTime().ToString("yyyyMMdd_HHmmssZ")
$archivePath = Join-Path $BackupDir "arthsphere_$timestamp.archive.gz"

Write-Output "[$((Get-Date).ToUniversalTime().ToString('s'))Z] Starting MongoDB backup to $archivePath..."
& mongodump "--uri=$MongoUri" "--archive=$archivePath" "--gzip"
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$hash = Get-FileHash -Path $archivePath -Algorithm SHA256
"$($hash.Hash.ToLower())  $(Split-Path $archivePath -Leaf)" | Set-Content "$archivePath.sha256"

$cutoff = (Get-Date).AddDays(-$RetentionDays)
Get-ChildItem -Path $BackupDir -File | Where-Object {
  $_.Name -like "arthsphere_*" -and $_.LastWriteTime -lt $cutoff
} | Remove-Item -Force

Write-Output "[$((Get-Date).ToUniversalTime().ToString('s'))Z] Backup complete: $archivePath"
