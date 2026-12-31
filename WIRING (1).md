# REISHI wiring

These are additive blocks, written without seeing your files. Assumed:
`mysql-connector-python`; `db.get_connection()`; `app` and `socketio` in app.py;
`session["user_id"]` set by auth; `room:join` joins `room:<id>`; `socket`, `roomId`,
`users`, `currentUser` in App.jsx. Skip any route you already have (but keep the row lock).

Env: `GITHUB_WEBHOOK_SECRET`, `GITHUB_TOKEN`.

## backend/db.py (append)

```python
from contextlib import contextmanager

@contextmanager
def tx():
    conn = get_connection()
    try:
        conn.start_transaction()
        cur = conn.cursor(dictionary=True)
        yield cur
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()

SCHEMA = [
 """CREATE TABLE IF NOT EXISTS review_rooms (id INT AUTO_INCREMENT PRIMARY KEY,
    kind VARCHAR(16), repo_full_name VARCHAR(200), external_number INT, title VARCHAR(500),
    head_sha CHAR(40), status VARCHAR(32) DEFAULT 'needs_review',
    priority VARCHAR(16) DEFAULT 'normal', assignee_id INT NULL, driver_id INT NULL,
    UNIQUE KEY (kind, repo_full_name, external_number))""",
 """CREATE TABLE IF NOT EXISTS diff_files (id INT AUTO_INCREMENT PRIMARY KEY, room_id INT,
    commit_sha CHAR(40), file_path VARCHAR(700), change_type CHAR(1), patch_text LONGTEXT,
    additions INT, deletions INT, KEY (room_id))""",
 """CREATE TABLE IF NOT EXISTS review_threads (id INT AUTO_INCREMENT PRIMARY KEY, room_id INT,
    file_path VARCHAR(700), side VARCHAR(5), line_number INT, line_content_hash CHAR(40),
    is_blocker BOOLEAN DEFAULT 0, status VARCHAR(16) DEFAULT 'open',
    created_by INT, resolved_by INT NULL, KEY (room_id))""",
 "ALTER TABLE messages ADD COLUMN room_id INT NULL",
 "ALTER TABLE messages ADD COLUMN thread_id INT NULL",
]

def init_review_schema():
    with tx() as cur:
        for sql in SCHEMA:
            try:
                cur.execute(sql)
            except Exception as e:
                if getattr(e, "errno", None) != 1060:  # column already exists
                    raise

def lock_room(cur, room_id):
    cur.execute("SELECT * FROM review_rooms WHERE id=%s FOR UPDATE", (room_id,))
    return cur.fetchone()

def rows(cur, table, room_id):  # table is always a literal from our code
    cur.execute(f"SELECT * FROM {table} WHERE room_id=%s ORDER BY id", (room_id,))
    return cur.fetchall()
```

## backend/app.py (add above `socketio.run`)

```python
import hashlib, hmac, json, os, urllib.request
from flask import request, session, jsonify, abort
import db, gate, diff_parser

db.init_review_schema()

def uid():
    return session.get("user_id") or abort(401)

def publish(room_id, event, data):
    socketio.emit(event, data, to=f"room:{room_id}")

def fetch_pr_files(repo, number):  # webhooks carry no patches
    out = []
    for page in range(1, 31):
        req = urllib.request.Request(
            f"https://api.github.com/repos/{repo}/pulls/{number}/files?per_page=100&page={page}",
            headers={"Authorization": f"Bearer {os.environ['GITHUB_TOKEN']}",
                     "Accept": "application/vnd.github+json"})
        with urllib.request.urlopen(req, timeout=15) as res:
            batch = json.load(res)
        out += batch
        if len(batch) < 100:
            break
    return out

@app.post("/api/webhooks/github")
def github_webhook():
    secret = os.environ.get("GITHUB_WEBHOOK_SECRET", "").encode()
    expected = "sha256=" + hmac.new(secret, request.get_data(), hashlib.sha256).hexdigest()
    given = request.headers.get("X-Hub-Signature-256", "")
    if not secret or not hmac.compare_digest(expected.encode(), given.encode()):
        abort(401)
    body = request.get_json(silent=True) or {}
    action = body.get("action")
    if (request.headers.get("X-GitHub-Event") != "pull_request"
            or action not in ("opened", "synchronize", "reopened", "closed")):
        return "", 204
    pr, repo = body["pull_request"], body["repository"]["full_name"]
    number, sha = pr["number"], pr["head"]["sha"]
    files = fetch_pr_files(repo, number)
    with db.tx() as cur:
        cur.execute("""INSERT INTO review_rooms (kind,repo_full_name,external_number,title,head_sha)
            VALUES ('pr',%s,%s,%s,%s) ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id)""",
            (repo, number, pr["title"], sha))
        room = db.lock_room(cur, cur.lastrowid)
        status = room["status"]
        if action == "closed":
            status = "closed"
        elif action == "reopened" or room["head_sha"] != sha:
            status = "needs_review"
        cur.execute("UPDATE review_rooms SET title=%s, head_sha=%s, status=%s WHERE id=%s",
                    (pr["title"], sha, status, room["id"]))
        cur.execute("DELETE FROM diff_files WHERE room_id=%s", (room["id"],))
        parsed = []
        for f in files:
            patch = f.get("patch", "")
            change = {"added": "A", "removed": "D"}.get(f["status"], "M")
            cur.execute("""INSERT INTO diff_files (room_id,commit_sha,file_path,change_type,
                patch_text,additions,deletions) VALUES (%s,%s,%s,%s,%s,%s,%s)""",
                (room["id"], sha, f["filename"], change, patch, f["additions"], f["deletions"]))
            parsed.append({"file_path": f["filename"],
                           "hunks": diff_parser.parse_unified_patch(patch)})
        changed = diff_parser.reconcile_threads_on_commit(
            db.rows(cur, "review_threads", room["id"]), parsed)
        for t in changed:
            cur.execute("UPDATE review_threads SET status=%s, line_number=%s WHERE id=%s",
                        (t["status"], t["line_number"], t["id"]))
        result = gate.evaluate_merge_gate(db.rows(cur, "review_threads", room["id"]))
    for t in changed:
        publish(room["id"], "thread:updated", t)
    publish(room["id"], "diff:updated", {"room_id": room["id"], "head_sha": sha})
    publish(room["id"], "gate:updated", result)
    return jsonify(ok=True)

@app.get("/api/rooms/<int:room_id>/review")
def get_review(room_id):
    uid()
    with db.tx() as cur:
        cur.execute("SELECT * FROM review_rooms WHERE id=%s", (room_id,))
        room = cur.fetchone() or abort(404)
        files = db.rows(cur, "diff_files", room_id)
        threads = db.rows(cur, "review_threads", room_id)
    for f in files:
        f["hunks"] = diff_parser.parse_unified_patch(f["patch_text"])
    return jsonify(room=room, files=files, threads=threads,
                   gate=gate.evaluate_merge_gate(threads))

@app.patch("/api/rooms/<int:room_id>")
def triage(room_id):
    uid()
    body = request.get_json()
    patch = {k: body[k] for k in ("status", "priority", "assignee_id") if k in body}
    if not patch or patch.get("priority", "normal") not in ("low", "normal", "high", "urgent"):
        abort(400)
    with db.tx() as cur:
        room = db.lock_room(cur, room_id) or abort(404)
        if "status" in patch:
            ok, error, result = gate.validate_room_transition(
                room["status"], patch["status"], db.rows(cur, "review_threads", room_id))
            if not ok:
                return jsonify(error=error, gate=result), 409
        for key, value in patch.items():  # keys come from the whitelist above
            cur.execute(f"UPDATE review_rooms SET {key}=%s WHERE id=%s", (value, room_id))
    publish(room_id, "diff:updated", {"room_id": room_id})  # clients reload
    return jsonify(ok=True)

@app.post("/api/rooms/<int:room_id>/threads")
def create_thread(room_id):
    user, b = uid(), request.get_json()
    with db.tx() as cur:
        room = db.lock_room(cur, room_id) or abort(404)  # serializes with approve
        cur.execute("""INSERT INTO review_threads (room_id,file_path,side,line_number,
            line_content_hash,is_blocker,created_by) VALUES (%s,%s,%s,%s,%s,%s,%s)""",
            (room_id, b["file_path"], b["side"], b["line_number"],
             b["line_content_hash"], bool(b.get("is_blocker")), user))
        thread_id = cur.lastrowid
        if b.get("is_blocker") and room["status"] == "approved":
            cur.execute("UPDATE review_rooms SET status='needs_review' WHERE id=%s", (room_id,))
        result = gate.evaluate_merge_gate(db.rows(cur, "review_threads", room_id))
    publish(room_id, "thread:created", {"id": thread_id, "room_id": room_id})
    publish(room_id, "gate:updated", result)
    return jsonify(id=thread_id), 201

@app.post("/api/rooms/<int:room_id>/threads/<int:thread_id>/resolve")
def resolve_thread(room_id, thread_id):
    user = uid()
    with db.tx() as cur:
        db.lock_room(cur, room_id) or abort(404)
        cur.execute("""UPDATE review_threads SET status='resolved', resolved_by=%s
                       WHERE id=%s AND room_id=%s""", (user, thread_id, room_id))
        result = gate.evaluate_merge_gate(db.rows(cur, "review_threads", room_id))
    publish(room_id, "thread:updated", {"id": thread_id, "status": "resolved"})
    publish(room_id, "gate:updated", result)
    return jsonify(ok=True)

@socketio.on("workspace:control")
def workspace_control(data):
    user, room_id, action = uid(), int(data["room_id"]), data.get("action")
    with db.tx() as cur:
        room = db.lock_room(cur, room_id)
        if not room or not gate.can_control_workspace(room, user, action):
            return {"error": "Not allowed"}
        driver = None if action == "release" else user
        cur.execute("UPDATE review_rooms SET driver_id=%s WHERE id=%s", (driver, room_id))
    publish(room_id, "workspace:driver_changed", {"driver_id": driver})

@socketio.on("workspace:spotlight")
def workspace_spotlight(data):
    user, room_id = uid(), int(data["room_id"])
    with db.tx() as cur:
        cur.execute("SELECT driver_id FROM review_rooms WHERE id=%s", (room_id,))
        room = cur.fetchone()
    if room and room["driver_id"] == user:
        publish(room_id, "workspace:spotlighted",
                {k: data.get(k) for k in ("file_path", "side", "line")})
```

## frontend/src/App.jsx

```jsx
import { useCallback, useEffect, useState } from "react";
import TriageBar from "./TriageBar";
import FileTree from "./FileTree";
import DiffViewer from "./DiffViewer";

// inside App()
const [review, setReview] = useState(null);
const [activePath, setActivePath] = useState(null);
const [spot, setSpot] = useState(null);
const [follow, setFollow] = useState(false);

const api = useCallback(async (path, method = "GET", body) => {
  const res = await fetch(`/api/rooms/${roomId}${path}`, {
    method, credentials: "include",
    headers: body && { "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) alert(data.error || `Request failed (${res.status})`);
  return res.ok ? data : null;
}, [roomId]);

const load = useCallback(async () => {
  const data = await api("/review");
  if (data) setReview(data);
}, [api]);

useEffect(() => {
  setReview(null); setSpot(null); setActivePath(null);
  const join = () => { socket.emit("room:join", { room_id: roomId }); load(); };
  const onDriver = ({ driver_id }) => {
    setSpot(null);
    setReview((r) => r && { ...r, room: { ...r.room, driver_id } });
  };
  const handlers = {
    connect: join, "diff:updated": load, "thread:created": load, "thread:updated": load,
    "gate:updated": (gate) => setReview((r) => r && { ...r, gate }),
    "workspace:driver_changed": onDriver, "workspace:spotlighted": setSpot,
  };
  Object.entries(handlers).forEach(([e, h]) => socket.on(e, h));
  join();
  return () => {
    socket.emit("room:leave", { room_id: roomId });
    Object.entries(handlers).forEach(([e, h]) => socket.off(e, h));
  };
}, [roomId, load]);

const isDriver = review?.room.driver_id === currentUser?.id;
useEffect(() => {
  if (follow && !isDriver && spot) setActivePath(spot.file_path);
}, [follow, isDriver, spot]);

const file = review?.files.find((f) => f.file_path === activePath) || review?.files[0];

// render
{review && (
  <>
    <TriageBar room={review.room} users={users} gate={review.gate} currentUser={currentUser}
      onUpdateTriage={(patch) => api("", "PATCH", patch)}
      onControlAction={(action) => socket.emit("workspace:control", { room_id: roomId, action })}
      followDriver={follow} onToggleFollow={() => setFollow((v) => !v)} />
    <FileTree files={review.files} threads={review.threads} activeFilePath={file?.file_path}
      driverFilePath={spot?.file_path} onSelectFile={setActivePath} />
    <DiffViewer file={file} hunks={file?.hunks} threads={review.threads} isDriver={isDriver}
      highlightedLine={follow && !isDriver && spot?.file_path === file?.file_path ? spot : null}
      onStartThread={(t) => api("/threads", "POST",
        { ...t, is_blocker: confirm("Mark as blocker? (Cancel = normal thread)") })}
      onSelectThread={(t) => t.status !== "resolved" && confirm("Resolve this thread?")
        && api(`/threads/${t.id}/resolve`, "POST")}
      onSpotlightLine={(s) => socket.emit("workspace:spotlight", { room_id: roomId, ...s })} />
  </>
)}
```
