#!/bin/bash
# restore.sh — Restaura banco e imagens a partir de um backup
#
# Uso:   bash scripts/restore.sh backup_20240101_120000
# AVISO: sobrescreve o banco atual. Faça backup antes.

set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKUP_DIR="$PROJECT_ROOT/backups"

if [ -z "${1:-}" ]; then
  echo "Uso: bash scripts/restore.sh PREFIXO_DO_BACKUP"
  echo ""
  echo "Backups disponíveis:"
  ls "$BACKUP_DIR"/*_db.dump 2>/dev/null | sed 's/_db\.dump$//' | xargs -I{} basename {} || echo "  Nenhum backup encontrado."
  exit 1
fi

[ -f "$PROJECT_ROOT/.env" ] && { set -a; source "$PROJECT_ROOT/.env"; set +a; }

PREFIX="$1"
DB_FILE="$BACKUP_DIR/${PREFIX}_db.dump"
STORAGE_FILE="$BACKUP_DIR/${PREFIX}_storage.tar.gz"

[ -f "$DB_FILE" ] || { echo "ERRO: $DB_FILE não encontrado."; exit 1; }
[ -z "${DATABASE_URL:-}" ] && { echo "ERRO: DATABASE_URL não definida."; exit 1; }

echo "=== Restauração: $PREFIX ==="
echo "ATENÇÃO: isso sobrescreve o banco atual."
read -r -p "Confirmar? (s/N): " C
[[ "$C" == "s" || "$C" == "S" ]] || { echo "Cancelado."; exit 0; }

echo "1. Restaurando banco..."
pg_restore --dbname="$DATABASE_URL" --clean --if-exists --no-password --no-owner "$DB_FILE"
echo "   OK."

if [ -f "$STORAGE_FILE" ]; then
  echo "2. Restaurando imagens..."
  STORAGE="${STORAGE_DIR:-$PROJECT_ROOT/storage}"
  mkdir -p "$STORAGE"
  tar -xzf "$STORAGE_FILE" -C "$STORAGE"
  echo "   OK."
fi

echo "=== Restauração concluída. Reinicie o servidor. ==="
