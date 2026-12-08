#!/bin/bash
# backup.sh — Backup completo da loja virtual (banco + imagens)
#
# Uso:   bash scripts/backup.sh
# Saída: ./backups/backup_AAAAMMDD_HHMMSS_db.dump
#        ./backups/backup_AAAAMMDD_HHMMSS_storage.tar.gz

set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

[ -f "$PROJECT_ROOT/.env" ] && { set -a; source "$PROJECT_ROOT/.env"; set +a; }

BACKUP_DIR="$PROJECT_ROOT/backups"
TS=$(date +"%Y%m%d_%H%M%S")
PREFIX="backup_${TS}"

mkdir -p "$BACKUP_DIR"

echo "=== Backup — $TS ==="

# Banco de dados
if [ -z "${DATABASE_URL:-}" ]; then echo "ERRO: DATABASE_URL não definida."; exit 1; fi
pg_dump "$DATABASE_URL" --format=custom --no-password --file="$BACKUP_DIR/${PREFIX}_db.dump"
echo "  Banco: ${PREFIX}_db.dump"

# Arquivos de imagem
STORAGE="${STORAGE_DIR:-$PROJECT_ROOT/storage}"
if [ -d "$STORAGE" ]; then
  tar -czf "$BACKUP_DIR/${PREFIX}_storage.tar.gz" -C "$STORAGE" .
  echo "  Storage: ${PREFIX}_storage.tar.gz"
else
  echo "  Aviso: diretório de storage não encontrado ($STORAGE)"
fi

echo "=== Concluído. Arquivos em: $BACKUP_DIR ==="
