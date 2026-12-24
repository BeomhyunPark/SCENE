#!/usr/bin/env bash
# After a restore: what was deleted after the backup and is back in the restored database
# (docs/devops/home-server.md §4). Reads only; deletes nothing.
#
#   ./restore-check.sh <live db> <restored db>     e.g. ./restore-check.sh scene scene_restore
#
# Run from deploy/home (where docker compose finds postgres). The deletion ledger is read from the
# live database: event_privacy_cleanups and the audit_logs deletions. Every row printed must be
# deleted again in the restored database before the service is opened. No rows: nothing to redo.
set -euo pipefail
[[ $# -eq 2 ]] || { echo "usage: $0 <live db> <restored db>" >&2; exit 2; }
live="$1"
restored="$2"
cd "$(dirname "$0")"
PSQL="${PSQL:-docker compose exec -T postgres psql -U scene -v ON_ERROR_STOP=1}"

ledger=$($PSQL -d "$live" -At -F $'\t' -c "
  SELECT 'EVENT_CLEANUP', event_id::text, executed_at FROM event_privacy_cleanups
  UNION ALL
  SELECT action,
         CASE action
           WHEN 'ACCOUNT_DELETED' THEN detail->>'userId'
           WHEN 'PARTICIPANT_DELETED' THEN detail->>'participantId'
           WHEN 'SPACE_DELETED' THEN space_id::text
           ELSE event_id::text
         END,
         occurred_at
  FROM audit_logs
  WHERE action IN ('ACCOUNT_DELETED', 'PARTICIPANT_DELETED', 'SPACE_DELETED',
                   'EVENT_TRASHED', 'EVENT_PURGED')")

{
  echo "CREATE TEMP TABLE ledger (kind text, target uuid, at timestamptz);"
  echo "COPY ledger FROM STDIN;"
  [[ -n "$ledger" ]] && printf '%s\n' "$ledger"
  printf '%s\n' '\.'
  cat <<'SQL'
SELECT l.kind, l.target, l.at AS deleted_at,
       CASE WHEN l.kind = 'EVENT_CLEANUP'
            THEN (SELECT count(*) FROM participants p WHERE p.event_id = l.target) || ' participants'
            ELSE 'back' END AS restored
FROM ledger l
WHERE CASE l.kind
  WHEN 'EVENT_CLEANUP' THEN EXISTS (SELECT 1 FROM participants p
                                    WHERE p.event_id = l.target AND p.created_at <= l.at)
  WHEN 'PARTICIPANT_DELETED' THEN EXISTS (SELECT 1 FROM participants p WHERE p.id = l.target)
  -- A deleted account keeps its users row under this name (AccountDeletion.DELETED_NAME).
  WHEN 'ACCOUNT_DELETED' THEN EXISTS (SELECT 1 FROM users u
                                      WHERE u.id = l.target AND u.display_name <> '삭제된 계정')
  WHEN 'SPACE_DELETED' THEN EXISTS (SELECT 1 FROM spaces s WHERE s.id = l.target)
  WHEN 'EVENT_TRASHED' THEN EXISTS (SELECT 1 FROM events e
                                    WHERE e.id = l.target AND e.deleted_at IS NULL)
  WHEN 'EVENT_PURGED' THEN EXISTS (SELECT 1 FROM events e WHERE e.id = l.target)
END
ORDER BY l.at;
SQL
} | $PSQL -d "$restored" -q
