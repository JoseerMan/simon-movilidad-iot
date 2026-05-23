#!/bin/sh
# run_migrations.sh — Ejecuta las migraciones de Alembic dentro del contenedor backend.
# Uso: docker compose exec backend sh run_migrations.sh

set -e

echo "Ejecutando migraciones de Alembic..."
alembic upgrade head
echo "Migraciones aplicadas exitosamente."
