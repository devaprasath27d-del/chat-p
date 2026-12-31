import base64
import binascii
from collections import defaultdict
from datetime import datetime, timezone
from io import BytesIO
import os
import re
import secrets
import threading
import time

from flask import Flask, jsonify, request, send_file
from flask_cors import CORS
from flask_jwt_extended import JWTManager, create_access_token, decode_token, get_jwt_identity, jwt_required
from flask_socketio import SocketIO, emit, join_room, leave_room
from werkzeug.utils import secure_filename
import hashlib, hmac, json, os, urllib.request
from flask import request, session, jsonify, abort
import db, gate, diff_parser
from flask_jwt_extended import verify_jwt_in_request

db.init_review_schema()


from db import (
    create_friend_request,
    create_group_room,
    create_user,
    delete_user,
    delete_message,
    fetch_messages,
    fetch_message_reference,
    fetch_attachment,
    fetch_message_attachments,
    get_conversations,
    get_direct_conversation,
    get_direct_participants,
    get_friend_requests,
    get_received_friend_request_history,
    get_pinned_message,
    get_user_profile,
    get_usernames,
    init_db,
    list_users,
    mark_delivered,
    mark_read,
    mark_user_delivered,
    message_exists_in_room,
    pin_message,
    respond_to_friend_request,
    save_message,
    toggle_reaction,
    touch_user,
    unpin_message,
    update_user_profile,
    verify_user,
)


app = Flask(__name__)
app.config["SECRET_KEY"] = os.environ.get("SECRET_KEY") or os.environ.get("SECRET") or secrets.token_hex(32)
app.config["JWT_SECRET_KEY"] = os.environ.get("JWT_SECRET_KEY") or os.environ.get("JWT_SECRET") or app.config["SECRET_KEY"]
allowed_origins = [origin.strip() for origin in os.environ.get("CORS_ALLOWED_ORIGINS", "*").split(",") if origin.strip()]
CORS(app, origins=allowed_origins)
jwt = JWTManager(app)


@jwt.token_in_blocklist_loader
def token_belongs_to_deleted_account(_jwt_header, jwt_payload):
    username = jwt_payload.get("sub")
    return not isinstance(username, str) or username not in get_usernames((username,))


socketio = SocketIO(
    app,
    cors_allowed_origins=allowed_origins,
    async_mode="threading",
    max_http_buffer_size=12 * 1024 * 1024,
)


DEFAULT_ROOMS = ("general", "random")
connected_users = {}
user_sids = defaultdict(set)
room_members = defaultdict(dict)
socket_rooms = defaultdict(set)
typing_activity = {}
typing_lock = threading.Lock()

init_db()


def _now():
    return datetime.now(timezone.utc).isoformat()


def _socket_username():
    return connected_users.get(request.sid)


def _room_allowed(username, room):
    if not room or len(room) > 255:
        return False
    if room.startswith("dm_"):
        return username in get_direct_participants(room)
    return True


def _publish_room_presence(room):
    members = sorted(set(room_members.get(room, {}).values()), key=str.casefold)
    socketio.emit("room_presence", {"room": room, "users": members}, to=room)


def _publish_user_presence(username, is_online, last_seen=None):
    socketio.emit(
        "user_presence",
        {"username": username, "online": is_online, "last_seen": last_seen},
    )


def _publish_statuses(room, statuses):
    if statuses:
        socketio.emit(
            "message_status",
            {"room": room, "statuses": [{"message_id": key, "status": value} for key, value in statuses.items()]},
            to=room,
        )


def _broadcast_conversation_activity(room, sender, message_id, text):
    participants = get_direct_participants(room)
    if participants:
        recipients = participants
    else:
        recipients = set(user_sids)
    payload = {
        "room": room,
        "sender": sender,
        "message_id": message_id,
        "preview": text[:120],
        "timestamp": datetime.now().strftime("%I:%M %p"),
    }
    for username in recipients:
        if user_sids.get(username):
            socketio.emit("conversation_activity", payload, to=f"user:{username}")


def _emit_typing_stopped(sid, room, username):
    socketio.emit(
        "user_stopped_typing",
        {"room": room, "username": username},
        to=room,
        skip_sid=sid,
    )


def _decode_attachments(items):
    if not isinstance(items, list) or len(items) > 5:
        raise ValueError("Attach up to five files per message")
    allowed_types = {
        "image/jpeg", "image/png", "image/gif", "image/webp",
        "audio/webm", "audio/ogg", "audio/mp4", "audio/wav", "audio/mpeg",
        "application/pdf",
    }
    attachments = []
    total_size = 0
    for item in items:
        if not isinstance(item, dict):
            raise ValueError("Invalid attachment")
        filename = item.get("filename")
        mime_type = item.get("mime_type")
        encoded = item.get("data")
        if not all(isinstance(value, str) for value in (filename, mime_type, encoded)):
            raise ValueError("Invalid attachment metadata")
        mime_type = mime_type.split(";", 1)[0].lower().strip()
        if mime_type not in allowed_types:
            raise ValueError("This file type is not supported")
        try:
            content = base64.b64decode(encoded, validate=True)
        except (ValueError, binascii.Error) as error:
            raise ValueError("Invalid attachment data") from error
        if not content or len(content) > 4 * 1024 * 1024:
            raise ValueError("Each attachment must be between 1 byte and 4 MB")
        total_size += len(content)
        if total_size > 8 * 1024 * 1024:
            raise ValueError("Attachments must total 8 MB or less")
        attachments.append({
            "filename": secure_filename(filename)[:255] or "attachment",
            "mime_type": mime_type,
            "data": content,
        })
    return attachments


@app.route("/api/register", methods=["POST"])
def register():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "A JSON object is required"}), 400
    username, password = data.get("username", ""), data.get("password", "")
    if not isinstance(username, str) or not isinstance(password, str):
        return jsonify({"error": "Username and password must be text"}), 400
    username, password = username.strip(), password.strip()
    if not username or len(username) > 100 or not password or len(password) > 256:
        return jsonify({"error": "Use a username (1-100 characters) and password (1-256 characters)"}), 400
    if create_user(username, password):
        return jsonify({"message": "Account created successfully"}), 201
    return jsonify({"error": "Username already taken"}), 409


@app.route("/api/login", methods=["POST"])
def login():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "A JSON object is required"}), 400
    username, password = data.get("username", ""), data.get("password", "")
    if not isinstance(username, str) or not isinstance(password, str):
        return jsonify({"error": "Username and password must be text"}), 400
    username, password = username.strip(), password.strip()
    if not verify_user(username, password):
        return jsonify({"error": "Invalid username or password"}), 401
    token = create_access_token(identity=username)
    return jsonify({"token": token, "username": username}), 200


@app.get("/api/users")
@jwt_required()
def users():
    current_user = get_jwt_identity()
    search = request.args.get("search", "")[:100]
    online = {username for username, sids in user_sids.items() if sids}
    results = list_users(current_user, search)
    for user in results:
        user["online"] = user["username"] in online
    return jsonify(results)


@app.get("/api/profile")
@jwt_required()
def profile():
    user = get_user_profile(get_jwt_identity())
    if not user:
        return jsonify({"error": "Profile not found"}), 404
    return jsonify(user)


@app.get("/api/users/<username>/profile")
@jwt_required()
def user_profile(username):
    user = get_user_profile(username)
    if not user:
        return jsonify({"error": "Profile not found"}), 404
    return jsonify(user)


@app.delete("/api/profile")
@jwt_required()
def delete_profile():
    username = get_jwt_identity()
    if not delete_user(username):
        return jsonify({"error": "Profile not found"}), 404
    for sid in tuple(user_sids.get(username, ())):
        socketio.server.disconnect(sid)
    return jsonify({"message": "Account deleted"})


@app.put("/api/profile")
@jwt_required()
def update_profile():
    data = request.get_json(silent=True)
    data = data if isinstance(data, dict) else request.form
    bio = data.get("bio")
    username = data.get("username", get_jwt_identity())
    if not isinstance(bio, str) or not isinstance(username, str):
        return jsonify({"error": "A username and bio are required"}), 400
    bio = bio.strip()
    if len(bio) > 500:
        return jsonify({"error": "Bio must be 500 characters or fewer"}), 400
    username = username.strip()
    if not username or len(username) > 100:
        return jsonify({"error": "Username must be 1-100 characters"}), 400

    update_result = update_user_profile(get_jwt_identity(), username, bio)
    if update_result == "taken":
        return jsonify({"error": "Username already taken"}), 409
    if update_result == "conflict":
        return jsonify({"error": "Username conflicts with existing account history"}), 409
    if not update_result:
        return jsonify({"error": "Profile not found"}), 404
    updated_profile = get_user_profile(username)
    if not updated_profile:
        return jsonify({"error": "Profile not found"}), 404
    return jsonify({
        "profile": updated_profile,
        "token": create_access_token(identity=username),
    })


@app.get("/api/conversations")
@jwt_required()
def conversations():
    current_user = get_jwt_identity()
    online = {username for username, sids in user_sids.items() if sids}
    results = get_conversations(current_user, DEFAULT_ROOMS)
    for conversation in results:
        contact = conversation.get("username")
        conversation["online"] = bool(contact and contact in online)
    return jsonify(results)


@app.get("/api/friend-requests")
@jwt_required()
def friend_requests():
    return jsonify(get_friend_requests(get_jwt_identity()))


@app.get("/api/friend-requests/history")
@jwt_required()
def received_friend_request_history():
    return jsonify(get_received_friend_request_history(get_jwt_identity()))


@app.post("/api/friend-requests/<username>")
@jwt_required()
def send_friend_request(username):
    requester = get_jwt_identity()
    result = create_friend_request(requester, username)
    if result["status"] == "not_found":
        return jsonify({"error": "That user could not be found"}), 404
    if result["status"] == "pending":
        socketio.emit("friend_requests_updated", to=f"user:{username}")
        return jsonify(result), 201
    return jsonify(result), 200


@app.post("/api/friend-requests/<int:request_id>/<action>")
@jwt_required()
def respond_friend_request(request_id, action):
    if action not in {"accept", "decline"}:
        return jsonify({"error": "Choose accept or decline"}), 400
    username = get_jwt_identity()
    result = respond_to_friend_request(request_id, username, action == "accept")
    if not result:
        return jsonify({"error": "Friend request is no longer available"}), 404
    socketio.emit("friend_requests_updated", to=f"user:{username}")
    socketio.emit("friend_requests_updated", to=f"user:{result['username']}")
    return jsonify(result)


@app.post("/api/direct-messages/<username>")
@jwt_required()
def open_direct_message(username):
    current_user = get_jwt_identity()
    conversation = get_direct_conversation(current_user, username)
    if not conversation:
        return jsonify({"error": "A friend request must be accepted before messaging"}), 403
    return jsonify(conversation), 200


@app.post("/api/group-rooms")
@jwt_required()
def create_group():
    data = request.get_json(silent=True)
    room = data.get("room") if isinstance(data, dict) else None
    if not isinstance(room, str):
        return jsonify({"error": "A room name is required"}), 400
    room = room.strip().lower()
    if not re.fullmatch(r"[a-z0-9][a-z0-9_-]{0,49}", room) or room.startswith("dm_"):
        return jsonify({"error": "Use 1-50 letters, numbers, dashes, or underscores"}), 400
    if not create_group_room(room, get_jwt_identity()):
        return jsonify({"error": "That room already exists"}), 409
    return jsonify({"room": room, "kind": "group", "name": room}), 201


@app.get("/api/messages/<room>")
@jwt_required()
def get_messages(room):
    current_user = get_jwt_identity()
    if not _room_allowed(current_user, room):
        return jsonify({"error": "You do not have access to this conversation"}), 403
    return jsonify(fetch_messages(room, current_user))


@app.get("/api/pinned/<room>")
@jwt_required()
def get_room_pin(room):
    current_user = get_jwt_identity()
    if not _room_allowed(current_user, room):
        return jsonify({"error": "You do not have access to this conversation"}), 403
    return jsonify(get_pinned_message(room))


@app.get("/api/attachments/<int:attachment_id>")
@jwt_required()
def get_attachment(attachment_id):
    current_user = get_jwt_identity()
    attachment = fetch_attachment(attachment_id)
    if not attachment or not _room_allowed(current_user, attachment["room"]):
        return jsonify({"error": "Attachment not found"}), 404
    response = send_file(
        BytesIO(attachment["data"]),
        mimetype=attachment["mime_type"],
        download_name=attachment["filename"],
        as_attachment=attachment["mime_type"] == "application/pdf",
        max_age=3600,
    )
    response.headers["X-Content-Type-Options"] = "nosniff"
    return response


@socketio.on("connect")
def on_connect(auth=None):
    token = auth.get("token") if isinstance(auth, dict) else None
    if not isinstance(token, str):
        return False
    try:
        claims = decode_token(token)
        username = claims.get("sub")
        if not isinstance(username, str) or username not in get_usernames((username,)):
            return False
    except Exception:
        return False

    connected_users[request.sid] = username
    user_sids[username].add(request.sid)
    join_room(f"user:{username}")
    touch_user(username, None)
    _publish_user_presence(username, True)
    for room, statuses in mark_user_delivered(username).items():
        _publish_statuses(room, statuses)
    return True


@socketio.on("join")
def on_join(data):
    username = _socket_username()
    room = data.get("room") if isinstance(data, dict) else None
    if not username or not isinstance(room, str):
        return {"error": "Not authorized"}
    room = room.strip()
    if not _room_allowed(username, room):
        return {"error": "Not authorized for this conversation"}

    join_room(room)
    room_members[room][request.sid] = username
    socket_rooms[request.sid].add(room)
    _publish_room_presence(room)
    _publish_statuses(room, mark_delivered(room, username))
    return {"ok": True}


@socketio.on("leave")
def on_leave(data):
    username = _socket_username()
    room = data.get("room") if isinstance(data, dict) else None
    if not username or not isinstance(room, str):
        return
    room = room.strip()
    if room_members.get(room, {}).get(request.sid) != username:
        return
    leave_room(room)
    room_members[room].pop(request.sid, None)
    socket_rooms[request.sid].discard(room)
    with typing_lock:
        typing_activity.pop((request.sid, room), None)
    _emit_typing_stopped(request.sid, room, username)
    _publish_room_presence(room)


@socketio.on("typing")
def on_typing(data):
    username = _socket_username()
    room = data.get("room") if isinstance(data, dict) else None
    if not username or not isinstance(room, str) or room_members.get(room, {}).get(request.sid) != username:
        return
    sid = request.sid
    key = (sid, room)
    with typing_lock:
        should_start_expiry = key not in typing_activity
        typing_activity[key] = time.monotonic()
    emit("user_typing", {"room": room, "username": username}, to=room, include_self=False)

    if should_start_expiry:
        def clear_when_idle():
            while True:
                socketio.sleep(2)
                with typing_lock:
                    last_activity = typing_activity.get(key)
                    if last_activity is None:
                        return
                    remaining = 2 - (time.monotonic() - last_activity)
                    if remaining <= 0:
                        typing_activity.pop(key, None)
                        break
                socketio.sleep(remaining)
            _emit_typing_stopped(sid, room, username)

        socketio.start_background_task(clear_when_idle)


@socketio.on("stop_typing")
def on_stop_typing(data):
    username = _socket_username()
    room = data.get("room") if isinstance(data, dict) else None
    if not username or not isinstance(room, str) or room_members.get(room, {}).get(request.sid) != username:
        return
    with typing_lock:
        typing_activity.pop((request.sid, room), None)
    emit("user_stopped_typing", {"room": room, "username": username}, to=room, include_self=False)


@socketio.on("call_signal")
def on_call_signal(data):
    username = _socket_username()
    if not username or not isinstance(data, dict):
        return {"error": "Not authorized"}
    room, target, signal = data.get("room"), data.get("target"), data.get("signal")
    if (
        not isinstance(room, str)
        or not room.startswith("dm_")
        or not _room_allowed(username, room)
        or not isinstance(target, str)
        or target not in get_direct_participants(room)
        or target == username
        or not isinstance(signal, dict)
        or signal.get("type") not in {"offer", "answer", "candidate", "end"}
    ):
        return {"error": "Invalid call signal"}
    socketio.emit("call_signal", {"room": room, "from": username, "signal": signal}, to=f"user:{target}")
    return {"ok": True}


@socketio.on("send_message")
def on_send_message(data):
    username = _socket_username()
    if not username or not isinstance(data, dict):
        return {"error": "Not authorized"}
    room, text = data.get("room"), data.get("text", "")
    reply_to_id = data.get("reply_to_id")
    if not isinstance(room, str) or not isinstance(text, str):
        return {"error": "Room and message are required"}
    room, text = room.strip(), text.strip()
    if not _room_allowed(username, room):
        return {"error": "A friend request must be accepted before messaging"}
    try:
        attachments = _decode_attachments(data.get("attachments", []))
    except ValueError as attachment_error:
        return {"error": str(attachment_error)}
    if room_members.get(room, {}).get(request.sid) != username:
        return {"error": "Join the conversation before sending messages"}
    if (not text and not attachments) or len(text) > 4000:
        return {"error": "Messages must be between 1 and 4000 characters"}
   
    if reply_to_id is not None and (
        isinstance(reply_to_id, bool)
        or not isinstance(reply_to_id, int)
        or not message_exists_in_room(reply_to_id, room)
    ):
        return {"error": "The message you are replying to is unavailable"}
    reply = fetch_message_reference(reply_to_id, room) if reply_to_id is not None else None

    timestamp = _now()
    recipients = get_direct_participants(room)
    if not recipients:
        recipients = set(user_sids)
    try:
        message_id = save_message(room, username, text, timestamp, reply_to_id, recipients, attachments)
    except Exception:
        app.logger.exception("Could not save chat message")
        return {"error": "Message could not be saved. Please try again"}

    delivery_statuses = {}
    for recipient in recipients.intersection(user_sids):
        delivery_statuses.update(mark_delivered(room, recipient))

    message = {
        "message_id": message_id,
        "room": room,
        "sender": username,
        "text": text,
        "timestamp": timestamp,
        "status": delivery_statuses.get(message_id, "sent"),
        "reply_to_id": reply_to_id,
        "reply_sender": reply["sender"] if reply else None,
        "reply_text": reply["text"] if reply else None,
        "reactions": [],
        "attachments": fetch_message_attachments(message_id),
    }
    emit("receive_message", message, to=room)
    _publish_statuses(room, delivery_statuses)
    _broadcast_conversation_activity(room, username, message_id, text or "Sent an attachment")
    return {"message_id": message_id}


@socketio.on("mark_read")
def on_mark_read(data):
    username = _socket_username()
    room = data.get("room") if isinstance(data, dict) else None
    message_id = data.get("message_id") if isinstance(data, dict) else None
    if (
        not username
        or not isinstance(room, str)
        or not isinstance(message_id, int)
        or isinstance(message_id, bool)
        or not _room_allowed(username, room)
    ):
        return
    _publish_statuses(room, mark_read(username, room, message_id))
    socketio.emit("conversation_read", {"room": room, "username": username, "message_id": message_id}, to=room)


@socketio.on("react_message")
def on_react_message(data):
    username = _socket_username()
    if not username or not isinstance(data, dict):
        return {"error": "Not authorized"}
    room, emoji, message_id = data.get("room"), data.get("emoji"), data.get("message_id")
    if (
        not isinstance(room, str)
        or not isinstance(emoji, str)
        or not 1 <= len(emoji) <= 16
        or not isinstance(message_id, int)
        or isinstance(message_id, bool)
        or room_members.get(room, {}).get(request.sid) != username
        or not message_exists_in_room(message_id, room)
    ):
        return {"error": "Invalid reaction"}
    reaction = toggle_reaction(message_id, username, emoji)
    if reaction:
        emit("reaction_updated", reaction, to=room)
    return {"ok": bool(reaction)}


@socketio.on("pin_message")
def on_pin_message(data):
    username = _socket_username()
    if not username or not isinstance(data, dict):
        return {"error": "Not authorized"}
    room, message_id = data.get("room"), data.get("message_id")
    if (
        not isinstance(room, str)
        or not isinstance(message_id, int)
        or isinstance(message_id, bool)
        or room_members.get(room, {}).get(request.sid) != username
    ):
        return {"error": "Invalid pin request"}
    pinned = pin_message(room, message_id, username)
    if not pinned:
        return {"error": "Message not found"}
    emit("pinned_message", {"room": room, "pinned_message": pinned}, to=room)
    return {"ok": True}


@socketio.on("unpin_message")
def on_unpin_message(data):
    username = _socket_username()
    room = data.get("room") if isinstance(data, dict) else None
    if not username or not isinstance(room, str) or room_members.get(room, {}).get(request.sid) != username:
        return {"error": "Invalid unpin request"}
    unpin_message(room)
    emit("pinned_message", {"room": room, "pinned_message": None}, to=room)
    return {"ok": True}


@socketio.on("delete_message")
def on_delete_message(data):
    username = _socket_username()
    if not username or not isinstance(data, dict):
        return {"error": "Not authorized"}
    room, message_id = data.get("room"), data.get("message_id")
    if (
        not isinstance(room, str)
        or not isinstance(message_id, int)
        or room_members.get(room, {}).get(request.sid) != username
    ):
        return {"error": "Invalid delete request"}
    if delete_message(message_id, username, room):
        emit("message_deleted", {"message_id": message_id, "room": room}, to=room)
        pinned = get_pinned_message(room)
        if pinned and pinned["message_id"] == message_id:
            unpin_message(room)
            emit("pinned_message", {"room": room, "pinned_message": None}, to=room)
        _broadcast_conversation_activity(room, username, 0, "Message removed")
        return {"ok": True}
    return {"error": "Message not found"}





@socketio.on("disconnect")
def on_disconnect(reason=None):
    sid = request.sid
    username = connected_users.pop(sid, None)
    if not username:
        return
    for room in socket_rooms.pop(sid, set()):
        room_members[room].pop(sid, None)
        _publish_room_presence(room)
    with typing_lock:
        typing_rooms = [room for (typing_sid, room) in typing_activity if typing_sid == sid]
        for room in typing_rooms:
            typing_activity.pop((sid, room), None)
    for room in typing_rooms:
        _emit_typing_stopped(sid, room, username)

    user_sids[username].discard(sid)
    if not user_sids[username]:
        user_sids.pop(username, None)
        last_seen = _now()
        touch_user(username, last_seen)
        _publish_user_presence(username, False, last_seen)
        
        


def uid():
    verify_jwt_in_request()
    return get_jwt_identity()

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


if __name__ == "__main__":
    socketio.run(
        app,
        host=os.environ.get("HOST", "0.0.0.0"),
        port=int(os.environ.get("PORT", 5000)),
        debug=os.environ.get("FLASK_DEBUG", "0") == "1",
        allow_unsafe_werkzeug=True,
    )
