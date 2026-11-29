#!/usr/bin/env bash
# fanout-lab.sh -- a hands-on lab for the schedule fan-out (stream -> producer -> SQS -> worker).
#
# Two terminals:
#   T1 (leave running):   pnpm run sst:dev            <- Live Lambda; its output shows every invocation
#   T2 (watch):           scripts/fanout-lab.sh watch  <- dashboard: queues, DLQs, alarms, request rows
#   T3 (drive):           scripts/fanout-lab.sh <command>
#
# Prereqs: `aws sso login --profile shuttle-connect`, and an sst dev stage running.
# Stage ids come from .sst/outputs.json (written by `sst dev`/`sst deploy`); POOL, CLIENT and
# API_HOST env vars override it. Queue and table names are looked up in AWS.
# Test users: test@example.com (host), player@example.com, player2@example.com -- password is
# TEST_PASSWORD in bruno/.env.
#
# Commands (run `scripts/fanout-lab.sh help` for the list). State (including cached login tokens)
# lives in the git-ignored .fanout-lab/ -- delete it any time.

set -uo pipefail
export AWS_PROFILE="${AWS_PROFILE:-shuttle-connect}" AWS_REGION="${AWS_REGION:-ap-southeast-1}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
STATE="$ROOT/.fanout-lab"; mkdir -p "$STATE"
STAGE="${STAGE:-}"                       # auto-detected below if empty
OUTPUTS="$ROOT/.sst/outputs.json"
output() { python3 -c "import json,sys;print(json.load(open(sys.argv[1])).get(sys.argv[2],''))" "$OUTPUTS" "$1" 2>/dev/null; }
POOL="${POOL:-$(output userPoolId)}"
CLIENT="${CLIENT:-$(output userPoolClientId)}"
API_HOST="${API_HOST:-$(output api)}"
API="$API_HOST/api/v1"
PW="$(grep '^TEST_PASSWORD' "$ROOT/bruno/.env" 2>/dev/null | cut -d= -f2-)"

bold() { printf '\033[1m%s\033[0m\n' "$*"; }
dim()  { printf '\033[2m%s\033[0m\n' "$*"; }
die()  { echo "error: $*" >&2; exit 1; }

[ -n "$POOL" ] && [ -n "$CLIENT" ] && [ -n "$API_HOST" ] ||
  die "no stage ids: run 'pnpm run sst:dev' once (writes .sst/outputs.json), or set POOL, CLIENT and API_HOST"

# ---- discover this stage's resources (names carry the stage) -------------------------------------
discover() {
  [ -f "$STATE/res" ] && { . "$STATE/res"; return; }
  TABLE=$(aws dynamodb list-tables --query 'TableNames[?contains(@,`shuttleconnectTable`)]|[0]' --output text)
  [ "$TABLE" = "None" ] && die "no table found; is the stage deployed? (pnpm run sst:dev)"
  STAGE=$(echo "$TABLE" | sed -E 's/^infra-(.*)-shuttleconnectTable-.*/\1/')
  local urls; urls=$(aws sqs list-queues --queue-name-prefix "infra-$STAGE-" --query 'QueueUrls' --output text | tr '\t' '\n')
  QM=$(echo "$urls" | grep 'requestcopysyncQueue-');        QD=$(echo "$urls" | grep 'requestcopysyncdlqQueue-')
  QP=$(echo "$urls" | grep 'sessionschedulechangeddlq');     QS=$(echo "$urls" | grep 'requeststatuschangeddlq')
  printf 'TABLE=%s\nSTAGE=%s\nQM=%s\nQD=%s\nQP=%s\nQS=%s\n' "$TABLE" "$STAGE" "$QM" "$QD" "$QP" "$QS" > "$STATE/res"
  . "$STATE/res"
}

login() { aws cognito-idp initiate-auth --auth-flow USER_PASSWORD_AUTH --client-id "$CLIENT" \
  --auth-parameters "USERNAME=$1,PASSWORD=$PW" --query 'AuthenticationResult.IdToken' --output text; }
# token NAME -> cached for 50 minutes (ID tokens last 1h)
token() {
  local f="$STATE/tok_$1"
  if [ ! -f "$f" ] || [ -n "$(find "$f" -mmin +50 2>/dev/null)" ]; then login "$1@example.com" > "$f"; fi
  cat "$f"
}
who_email() { case "$1" in host) echo test;; p1) echo player;; p2) echo player2;; *) die "who = host|p1|p2";; esac; }
tok() { token "$(who_email "$1")"; }
api() { # api METHOD PATH WHO [JSON]
  local a=(-s -X "$1" "$API$2" -H "Authorization: Bearer $(tok "$3")")
  [ -n "${4:-}" ] && a+=(-H 'content-type: application/json' -d "$4")
  curl "${a[@]}"
}
iso_in() { python3 -c "import datetime,sys;print((datetime.datetime.utcnow()+datetime.timedelta(hours=float(sys.argv[1]))).strftime('%Y-%m-%dT%H:%M:%S.000Z'))" "$1"; }
jget() { python3 -c "import sys,json;d=json.load(sys.stdin);print(eval('d'+sys.argv[1]))" "$1"; }
ids() { [ -f "$STATE/ids" ] || die "run '$0 setup' first"; . "$STATE/ids"; }

# ---- views ---------------------------------------------------------------------------------------
depth() { # depth LABEL URL -> visible/in-flight
  local v; v=$(aws sqs get-queue-attributes --queue-url "$2" \
    --attribute-names ApproximateNumberOfMessages ApproximateNumberOfMessagesNotVisible \
    --query 'Attributes.[ApproximateNumberOfMessages,ApproximateNumberOfMessagesNotVisible]' --output text | tr '\t' ' ')
  printf '  %-28s visible/in-flight: %s\n' "$1" "${v// //}"
}
rows() {
  ids; discover
  for pair in "p1:$U1" "p2:$U2"; do
    local who=${pair%%:*} u=${pair#*:}
    aws dynamodb get-item --table-name "$TABLE" \
      --key "{\"PK\":{\"S\":\"SESSION#$SID\"},\"SK\":{\"S\":\"REQUEST#USER#$u\"}}" --output json 2>/dev/null |
      python3 -c "
import sys,json,datetime
i=json.load(sys.stdin).get('Item')
if not i: print('  $who  (no row)'); sys.exit()
t=datetime.datetime.fromtimestamp(int(i['session_start_time']['N'])/1000, datetime.timezone.utc).strftime('%a %d %b %H:%M UTC')
print('  %-3s %-9s %-20s starts %s'%('$who',i['status']['S'],i['court_name']['S'],t))"
  done
}
session_time() { ids; api GET "/sessions/$SID" host | python3 -c "import sys,json;d=json.load(sys.stdin)['data'];print('  session says: starts',d['startTime'],'| court',d['court']['name'])"; }
notifs() { # notifs WHO -> SESSION_RESCHEDULED notifications for the lab session
  local sid=""; [ -f "$STATE/ids" ] && sid=$(. "$STATE/ids"; echo "$SID")
  api GET /users/me/notifications "$1" | SID="$sid" python3 -c "
import sys,json,os
d=json.load(sys.stdin)['data']['items']
r=[n for n in d if n['type']=='SESSION_RESCHEDULED' and (not os.environ['SID'] or n['sessionId']==os.environ['SID'])]
print('  $1: %d SESSION_RESCHEDULED (of %d notifications)'%(len(r),len(d)))
for n in r[:6]: print('     ',n['createdAt'],'->',n['sessionStartTime'],n['courtName'],'  id',n['id'][:8])"
}
alarms() { aws cloudwatch describe-alarms --query 'MetricAlarms[?contains(AlarmName,`dlq-not-empty`)||contains(AlarmName,`stuck`)].[AlarmName,StateValue]' --output text |
  awk '{ n=$1; sub(/-[0-9a-f]{7}$/,"",n); printf "  %-42s %s\n", n, $2 }'; }

cmd_watch() {
  discover; ids 2>/dev/null || true
  while true; do
    clear
    bold "fanout lab  (stage $STAGE)   $(date +%T)   Ctrl-C to quit"
    bold "queues"; depth "request-copy-sync (main)" "$QM"; depth "request-copy-sync-dlq" "$QD"
    depth "session-schedule-changed-dlq" "$QP"; depth "request-status-changed-dlq" "$QS"
    bold "alarms (5-min periods: they lag the queues by up to ~10 min)"; alarms
    if [ -f "$STATE/ids" ]; then bold "request rows (what the worker writes)"; rows; fi
    sleep "${1:-3}"
  done
}

# ---- actions -------------------------------------------------------------------------------------
# The first call after (re)starting `sst dev` fails once while Live Lambda builds the handler.
cmd_warmup() {
  bold "warming up the API (first call after an sst dev restart returns 500)"
  for i in 1 2 3 4 5 6; do
    code=$(curl -s -o /dev/null -w '%{http_code}' "$API/sessions/00000000-0000-0000-0000-000000000000")
    [ "$code" != 500 ] && [ "$code" != 502 ] && [ "$code" != 503 ] && [ "$code" != 504 ] && { dim "  ok ($code)"; return; }
    dim "  attempt $i -> $code, retrying"; sleep 5
  done; die "API still failing; is 'pnpm run sst:dev' running and finished deploying?"
}
cmd_setup() {
  cmd_warmup; discover; bold "1/4 creating session as host (starts in 24h, so it's outside the 6h lock)"
  # Any seeded District 10 court will do; set COURT=<id> to choose one.
  local court="${COURT:-$(curl -s "$API/courts?city=HCM&area=HCM_DISTRICT_10" | jget "['data'][0]['id']" 2>/dev/null)}"
  [ -n "$court" ] || die "no court found in District 10: run 'pnpm run seed:courts', or set COURT=<id>"
  local r; r=$(api POST /sessions host "{\"courtId\":\"$court\",\"startTime\":\"$(iso_in 24)\",\"endTime\":\"$(iso_in 26)\",\"slotsRemaining\":8,\"slotsTotal\":8,\"priceMale\":60000,\"priceFemale\":40000,\"shuttleType\":\"YONEX_AS30\",\"minSkillLevel\":1,\"description\":\"fanout lab\"}")
  SID=$(echo "$r" | jget "['data']['id']") || die "create failed: $r"
  bold "2/4 player 1 and player 2 request to join"
  U1=$(api POST /requests p1 "{\"sessionId\":\"$SID\"}" | jget "['data']['user']['id']")
  U2=$(api POST /requests p2 "{\"sessionId\":\"$SID\"}" | jget "['data']['user']['id']")
  bold "3/4 host approves player 1 (player 2 stays PENDING -- both get notified on a reschedule)"
  api PATCH "/sessions/$SID/requests/$U1" host '{"status":"APPROVED"}' >/dev/null
  printf 'SID=%s\nU1=%s\nU2=%s\nCOURT=%s\n' "$SID" "$U1" "$U2" "$court" > "$STATE/ids"
  bold "4/4 done"; rows
}
# Reuse a session you already have (setup is limited to 10 new sessions per host per day).
# It needs 2 join requests; the first two found are used as p1/p2.
cmd_use() { [ -n "${1:-}" ] || die "usage: $0 use <sessionId>"; discover
  local r; r=$(api GET "/sessions/$1/requests" host)
  local u; u=$(echo "$r" | python3 -c "import sys,json;print(' '.join(x['user']['id'] for x in json.load(sys.stdin)['data'])[:200])") || die "cannot list requests: $r"
  set -- "$1" $u; [ -n "${3:-}" ] || die "session needs at least 2 requests"
  printf 'SID=%s\nU1=%s\nU2=%s\nCOURT=\n' "$1" "$2" "$3" > "$STATE/ids"; bold "using session $1"; rows; }
cmd_status() { discover; ids; bold "queues"; depth main "$QM"; depth dlq "$QD"; depth producer-dlq "$QP"; bold "alarms"; alarms; bold "rows"; rows; session_time; }
cmd_reschedule() { # reschedule [hours-from-now=30]
  ids; local h="${1:-30}"; bold "host moves the session to now+${h}h (PATCH /sessions/:id)"
  dim "  1) the API writes the session META item  2) the stream fires  3) producer enqueues 1 msg per requester"
  dim "  4) worker copies the session's CURRENT time onto each request row, then notifies"
  api PATCH "/sessions/$SID" host "{\"startTime\":\"$(iso_in "$h")\",\"endTime\":\"$(iso_in "$(python3 -c "print($h+2)")")\"}" | head -c 140; echo
}
cmd_court() { ids; discover
  local c2; [ -f "$STATE/court2" ] || api POST /courts host '{"name":"Lab Court B","address":"2 Lab St","city":"HCM","district":"HCM_DISTRICT_10","latitude":10.77,"longitude":106.66}' | jget "['data']['id']" > "$STATE/court2"
  bold "host moves the session to another court"; api PATCH "/sessions/$SID" host "{\"courtId\":\"$(cat "$STATE/court2")\"}" | head -c 100; echo; }
cmd_locked() { ids; bold "reschedule to 2h from now: must be refused (6h lock), nothing reaches the queue"
  api PATCH "/sessions/$SID" host "{\"startTime\":\"$(iso_in 2)\",\"endTime\":\"$(iso_in 4)\"}"; echo; }
cmd_slots() { ids; bold "slot-only change: the stream fires but hasScheduleChanged() drops it -- no queue traffic"
  api PATCH "/sessions/$SID" host "{\"slotsTotal\":${1:-9}}" | head -c 100; echo; }
cmd_notifs() { notifs p1; notifs p2; }
cmd_poison() { discover; bold "send a MALFORMED message straight to the worker queue (no code edits needed)"
  dim "  JSON.parse throws -> handler reports it in batchItemFailures -> SQS makes it visible again after the"
  dim "  visibility timeout -> after 5 receives it moves to the DLQ. Watch D in the dashboard."
  aws sqs send-message --queue-url "$QM" --message-body 'this is not json' --query MessageId --output text; }
cmd_peek() { discover; local q="${1:-dlq}"; case "$q" in dlq) q=$QD;; producer) q=$QP;; main) q=$QM;; esac
  bold "peek (visibility-timeout 0 so nothing is hidden; note ApproximateReceiveCount)"
  aws sqs receive-message --queue-url "$q" --max-number-of-messages 10 --attribute-names All --visibility-timeout 0 \
    --query 'Messages[].[Attributes.ApproximateReceiveCount,Body]' --output text | cut -c1-300; }
cmd_redrive() { discover; bold "start a DLQ redrive: DLQ -> main queue"
  # --destination-arn is explicit on purpose: without it SQS sends each message back to the queue it
  # failed out of, which it can only know for messages SQS itself moved into the DLQ. A message sent
  # straight into the DLQ (the `stale` command, a manual fix-up) fails with CouldNotDetermineMessageSource.
  local src dst; src=$(aws sqs get-queue-attributes --queue-url "$QD" --attribute-names QueueArn --query Attributes.QueueArn --output text)
  dst=$(aws sqs get-queue-attributes --queue-url "$QM" --attribute-names QueueArn --query Attributes.QueueArn --output text)
  aws sqs start-message-move-task --source-arn "$src" --destination-arn "$dst" --query TaskHandle --output text | cut -c1-30
  dim "  a redrive runs in the background and can 'complete' having moved 0 -- check the DLQ depth afterwards"; }
cmd_purge() { discover; local q="${1:-dlq}"; case "$q" in dlq) q=$QD;; producer) q=$QP;; esac; aws sqs purge-queue --queue-url "$q" && bold "purged"; }
cmd_replay() { ids; discover; bold "replay a duplicate of the last DLQ/in-flight message body: should change NOTHING (idempotent)"
  local body; body=$(aws sqs receive-message --queue-url "$QD" --visibility-timeout 0 --query 'Messages[0].Body' --output text)
  [ -z "$body" -o "$body" = None ] && body="{\"sessionId\":\"$SID\",\"userId\":\"$U1\",\"eventId\":\"lab-replay\",\"occurredAt\":\"$(iso_in 0)\"}"
  aws sqs send-message --queue-url "$QM" --message-body "$body" --query MessageId --output text; }
# Puts a hand-made message for p2 straight into the DLQ, as if an earlier reschedule's message had
# failed and been left there. `stale` stamps it one version BEHIND the session (superseded: a redrive
# must sync but send NO notice); `stale fresh` stamps the session's current version (a redrive must
# notify). Needs one reschedule first, so the session has a schedule_version.
cmd_stale() { ids; discover
  local v; v=$(aws dynamodb get-item --table-name "$TABLE" \
    --key "{\"PK\":{\"S\":\"SESSION#$SID\"},\"SK\":{\"S\":\"META\"}}" \
    --projection-expression schedule_version --query 'Item.schedule_version.N' --output text)
  { [ -z "$v" ] || [ "$v" = None ]; } && die "session has no schedule_version yet: run '$0 reschedule' first"
  local mv eid kind; if [ "${1:-}" = fresh ]; then mv=$v; kind="CURRENT (v$v) -> redrive should notify"
  else mv=$((v - 1)); kind="STALE (v$mv < v$v) -> redrive should sync but send no notice"; fi
  eid="lab-stale-$(date +%s)"
  bold "session is at schedule_version $v; sending a $kind message to the DLQ"
  aws sqs send-message --queue-url "$QD" --query MessageId --output text --message-body \
    "{\"sessionId\":\"$SID\",\"userId\":\"$U2\",\"eventId\":\"$eid\",\"occurredAt\":\"$(iso_in 0)\",\"scheduleVersion\":$mv}"
  dim "  next: '$0 notifs' (note p2's count), '$0 redrive', then '$0 notifs' again."
  dim "  sst dev output should show 'Skipping stale notice' for the stale one."; }
cmd_resync() { ids; bold "repair directly (no queue): resync-session ${1:-}  (pass --notify only if nobody was told)"
  (cd "$ROOT" && npx sst shell -- pnpm --filter server resync-session "$SID" ${1:-} 2>&1 | grep -E "Synced|rror"); }
cmd_pause() { discover; local uuid; uuid=$(aws lambda list-event-source-mappings --query 'EventSourceMappings[?contains(EventSourceArn,`requestcopysyncQueue`)].UUID|[0]' --output text)
  aws lambda update-event-source-mapping --uuid "$uuid" --no-enabled --query State --output text
  dim "  worker paused: messages pile up, 'stuck' alarm fires after 5+ min. Resume with: $0 resume"; }
cmd_resume() { discover; local uuid; uuid=$(aws lambda list-event-source-mappings --query 'EventSourceMappings[?contains(EventSourceArn,`requestcopysyncQueue`)].UUID|[0]' --output text)
  aws lambda update-event-source-mapping --uuid "$uuid" --enabled --query State --output text; }
cmd_reset() { rm -rf "$STATE"; bold "state cleared (the AWS test session is left in place)"; }

cmd_help() { sed -n '2,13p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; cat <<EOF

commands:
  warmup               retry until the API answers (setup does this for you)
  use <sessionId>      reuse an existing session instead of creating one (rate limit!)
  setup                create session + 2 requesters (p1 APPROVED, p2 PENDING)
  watch [secs]         live dashboard (run in its own terminal)
  status               one-shot dashboard + what the session itself says
  reschedule [hours]   move the session (default now+30h)      court   move it to another court
  slots [n]            slot-only edit (no fan-out)              locked  attempt a move inside 6h (refused)
  notifs               SESSION_RESCHEDULED notifications for p1 and p2
  poison               send a malformed message to the worker queue (retries -> DLQ, no code edit)
  peek [dlq|producer|main]   read messages without consuming them
  redrive              DLQ -> main queue          purge [dlq|producer]   empty a DLQ
  replay               re-send a message body already processed (idempotency check)
  stale [fresh]        put an old-version (or current-version) message for p2 in the DLQ, then redrive
  resync [--notify]    repair by script, bypassing the queue
  pause / resume       disable / enable the worker's SQS trigger (stuck-queue alarm)
  reset                forget the lab session
EOF
}

c="${1:-help}"; shift || true
case "$c" in
  setup|use|warmup|watch|status|reschedule|court|locked|slots|notifs|poison|peek|redrive|purge|replay|stale|resync|pause|resume|reset|help) "cmd_$c" "$@";;
  *) cmd_help; exit 1;;
esac
