#!/bin/sh
# Throwaway local Postgres mirroring the platform schema, for safe end-to-end tests.
set -e
docker rm -f awx-migrate-db >/dev/null 2>&1 || true
docker run -d --name awx-migrate-db -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=awx_migrate -p 55432:5432 postgres:16-alpine >/dev/null
until docker exec awx-migrate-db pg_isready -U postgres >/dev/null 2>&1; do sleep 1; done
sleep 2
DATABASE_URL=postgresql://postgres:postgres@localhost:55432/awx_migrate npx prisma db push --accept-data-loss
docker exec awx-migrate-db psql -U postgres -d awx_migrate -c "INSERT INTO \"Company\" (name) VALUES ('Test Shop');" -c "INSERT INTO \"Column\" (title,type,\"order\",company_id) VALUES ('New Leads','sales',0,1),('In Progress','shop',1,1);"
