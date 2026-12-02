#!/bin/sh
# Row counts of every non-empty table in the local test DB (for dry-run / rollback verification).
docker exec awx-migrate-db psql -U postgres -d awx_migrate -At -c "
SELECT table_name || '=' || (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I', table_name), false, true, '')))[1]::text
FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' ORDER BY 1" | grep -v '=0$'
