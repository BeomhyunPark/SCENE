"""Usage: python3 -I setup.py (local server on :8080, Docker container scene-pg).

Seeds a local retreat for the 차량 (DEC-113) captures: event via API, the 이동 수단 question and 40 applications via
SQL, three groups published via API, two vehicles with people via the ride API, and one participant session.
Writes seed.json with the event id and the participant cookie. With --no-rides, makes no vehicle (the "차량 없음"
event of DEC-113 §15) and writes seed-none.json.
"""
import hashlib, json, subprocess, sys, urllib.request, uuid

NO_RIDES = "--no-rides" in sys.argv

API = "http://localhost:8080"
SPACE = "00000000-0000-4000-8000-000000000010"
OWNER = "00000000-0000-4000-8000-000000000001"
CSRF = "dev-csrf"


def call(method, path, body=None, cookie=None):
    req = urllib.request.Request(API + path, method=method, data=None if body is None else json.dumps(body).encode())
    req.add_header("Content-Type", "application/json")
    req.add_header("X-XSRF-TOKEN", CSRF)
    req.add_header("Cookie", f"XSRF-TOKEN={CSRF}" + (f"; SCENE_SESSION={cookie}" if cookie else ""))
    with urllib.request.urlopen(req) as res:
        session = None
        for k, v in res.headers.items():
            if k.lower() == "set-cookie" and v.startswith("SCENE_SESSION="):
                session = v.split(";")[0].split("=", 1)[1]
        text = res.read().decode()
        return (json.loads(text) if text else None), session


def sql(text):
    subprocess.run(["docker", "exec", "-i", "scene-pg", "psql", "-q", "-v", "ON_ERROR_STOP=1", "-U", "scene", "-d", "scene"], input=text.encode(), check=True)


def one(text):
    return subprocess.run(["docker", "exec", "scene-pg", "psql", "-At", "-U", "scene", "-d", "scene", "-c", text], capture_output=True, text=True, check=True).stdout.strip()


def q(v):
    return "NULL" if v is None else "'" + str(v).replace("'", "''") + "'"


_, cookie = call("POST", "/api/v1/operator/auth/login", {"userId": OWNER})
event, _ = call("POST", f"/api/v1/operator/spaces/{SPACE}/events", {"name": "2027 청년부 겨울수련회"}, cookie)
event_id = event["eventId"]
form_id = one(f"SELECT id FROM forms WHERE event_id = '{event_id}' LIMIT 1") or str(uuid.uuid4())
lines = [
    "BEGIN;",
    f"UPDATE events SET lifecycle_status = 'ACTIVE', start_date = DATE '2027-01-22', end_date = DATE '2027-01-24', place = '양평 수양관' WHERE id = '{event_id}';",
]
if not one(f"SELECT id FROM forms WHERE id = '{form_id}'"):
    lines.append(f"INSERT INTO forms (id, space_id, event_id) VALUES ('{form_id}', '{SPACE}', '{event_id}');")
transport_field = str(uuid.uuid4())
options = [
    {"optionId": "opt_group", "label": "단체 이동 차량", "hidden": False},
    {"optionId": "opt_car", "label": "자차 (직접 운전)", "hidden": False},
    {"optionId": "opt_public", "label": "대중교통", "hidden": False},
]
lines.append(f"""INSERT INTO fields (id, space_id, event_id, form_id, kind, label, position, answer_type, required, config, preset_key, preset_state)
  SELECT '{transport_field}', '{SPACE}', '{event_id}', '{form_id}', 'CUSTOM', '수련회장에 어떻게 가세요?', coalesce(max(position), -1) + 1, 'SINGLE_CHOICE', true,
    {q(json.dumps({"options": options, "allowOther": False}))}::jsonb, 'TRANSPORT_IN', '{{"active": true}}'::jsonb FROM fields WHERE form_id = '{form_id}';""")
sql("\n".join(lines) + "\nCOMMIT;")
cohort_field = one(f"SELECT id FROM fields WHERE form_id = '{form_id}' AND system_key = 'COHORT' LIMIT 1")
if not cohort_field:
    cohort_field = str(uuid.uuid4())
    sql(f"""INSERT INTO fields (id, space_id, event_id, form_id, kind, system_key, label, position, required, answer_type, config)
      SELECT '{cohort_field}', '{SPACE}', '{event_id}', '{form_id}', 'SYSTEM', 'COHORT', '또래', coalesce(max(position), -1) + 1, true,
        'SHORT_TEXT', '{{"maxLength": 20, "format": null}}'::jsonb FROM fields WHERE form_id = '{form_id}';""")

name_field = one(f"SELECT id FROM fields WHERE form_id = '{form_id}' AND system_key = 'NAME' LIMIT 1")
if not name_field:
    name_field = str(uuid.uuid4())
    sql(f"""INSERT INTO fields (id, space_id, event_id, form_id, kind, system_key, label, position, required, answer_type, config)
      SELECT '{name_field}', '{SPACE}', '{event_id}', '{form_id}', 'SYSTEM', 'NAME', '이름', coalesce(max(position), -1) + 1, true,
        'SHORT_TEXT', '{{"maxLength": 50, "format": null}}'::jsonb FROM fields WHERE form_id = '{form_id}';""")

family = list("김이박최정강조윤장임한오서신권")
given = ["하늘", "서준", "민지", "지우", "예린", "도윤", "수아", "하람", "시우", "가은", "주원", "유나", "건우", "채원", "은호", "다인"]
rows = ["BEGIN;"]
people = []
for i in range(40):
    pid, aid = str(uuid.uuid4()), str(uuid.uuid4())
    name = family[i % len(family)] + given[(i * 7 + i // len(family)) % len(given)]
    phone = f"0109{i:07d}"
    way = "opt_car" if i % 8 == 7 else "opt_public" if i % 8 == 6 else "opt_group"
    rows.append(f"""INSERT INTO participants (id, space_id, event_id, name, phone, phone_hash, phone_last4, created_at, updated_at)
      VALUES ('{pid}', '{SPACE}', '{event_id}', {q(name)}, '{phone}', '{"h" * 64}', '{phone[-4:]}', now(), now());""")
    rows.append(f"""INSERT INTO applications (id, space_id, event_id, form_id, status, submitted_at, participant_id)
      VALUES ('{aid}', '{SPACE}', '{event_id}', '{form_id}', 'SUBMITTED', now(), '{pid}');""")
    for fid, value in ((name_field, {"text": name}), (cohort_field, {"text": f"{90 + i % 8:02d}"}), (transport_field, {"optionId": way})):
        rows.append(f"""INSERT INTO answers (id, space_id, event_id, application_id, field_id, value)
          VALUES ('{uuid.uuid4()}', '{SPACE}', '{event_id}', '{aid}', '{fid}', {q(json.dumps(value))}::jsonb);""")
    people.append({"id": pid, "name": name, "way": way})
sql("\n".join(rows) + "\nCOMMIT;")

base = f"/api/v1/operator/events/{event_id}"
groups = []
for g in range(3):
    created, _ = call("POST", f"{base}/groups", {"name": f"{g + 1}조"}, cookie)
    groups.append(created["group"]["groupId"])
changes = [{"participantId": p["id"], "fromGroupId": None, "toGroupId": groups[i % 3]} for i, p in enumerate(people)]
call("POST", f"{base}/group-assignments", {"changes": changes}, cookie)
board, _ = call("GET", f"{base}/group-board", None, cookie)
call("POST", f"{base}/groups/publish", {"expectedBoardVersion": board["boardVersion"], "confirmUnassigned": True}, cookie)

riders = [p for p in people if p["way"] == "opt_group"]
if NO_RIDES:
    token = uuid.uuid4().hex + "0" * 32
    sql(f"""INSERT INTO participant_sessions (id, space_id, event_id, participant_id, token_hash, created_at)
      VALUES ('{uuid.uuid4()}', '{SPACE}', '{event_id}', '{riders[0]["id"]}', '{hashlib.sha256(token.encode()).hexdigest()}', now());""")
    json.dump({"eventId": event_id, "participantCookie": token, "participant": riders[0]["name"]}, open("seed-none.json", "w"), ensure_ascii=False)
    print(json.dumps({"eventId": event_id, "rides": 0}, ensure_ascii=False))
    sys.exit(0)

r1, _ = call("POST", f"{base}/rides", {"name": "1호차", "meetingPoint": "교회 앞 주차장", "departureDay": 1, "departureTime": "07:30", "capacity": 15, "driverNote": "기사 김○○ · 인솔 박하람"}, cookie)
r2, _ = call("POST", f"{base}/rides", {"name": "2호차", "meetingPoint": "강남역 11번 출구", "departureDay": 1, "departureTime": "08:00", "capacity": 15}, cookie)
riders = [p for p in people if p["way"] == "opt_group"]
first = [{"participantId": p["id"], "fromRideId": None, "toRideId": r1["ride"]["rideId"]} for p in riders[:16]]
second = [{"participantId": p["id"], "fromRideId": None, "toRideId": r2["ride"]["rideId"]} for p in riders[16:26]]
call("POST", f"{base}/ride-assignments", {"changes": first + second}, cookie)

token = uuid.uuid4().hex + "0" * 32
me = riders[0]
sql(f"""INSERT INTO participant_sessions (id, space_id, event_id, participant_id, token_hash, created_at)
  VALUES ('{uuid.uuid4()}', '{SPACE}', '{event_id}', '{me["id"]}', '{hashlib.sha256(token.encode()).hexdigest()}', now());""")
json.dump({"eventId": event_id, "participantCookie": token, "participant": me["name"]}, open("seed.json", "w"), ensure_ascii=False)
print(json.dumps({"eventId": event_id, "riders": len(riders), "participant": me["name"]}, ensure_ascii=False))
