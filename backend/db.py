import os
import mysql.connector
from pathlib import Path
from datetime import datetime, timezone 
from dotenv import load_dotenv
from werkzeug.security import check_password_hash, generate_password_hash
from pathlib import Path
from dotenv import load_dotenv
from contextlib import contextmanager


load_dotenv(Path(__file__).resolve().parent / ".env", override=True)

DB_HOST = os.environ.get("DB_HOST", "127.0.0.1").strip()
DB_NAME = os.environ.get("DB_NAME", "bob").strip()

def uses_mysql():
    return True

def _connect_mysql():
    if not DB_HOST:
        raise RuntimeError("Set DB_HOST to your MySQL server address")

    config = {
        "host": DB_HOST,
        "port": int(os.environ.get("DB_PORT", 3306)),
        "user": os.environ.get("DB_USER", "root").strip(),
        "password": os.environ.get("DB_PASSWORD", "1234"),
        "database": DB_NAME,
        "charset": "utf8mb4",
        "collation": "utf8mb4_unicode_ci",
        "connection_timeout": 10,
    }
    ssl_ca = os.environ.get("DB_SSL_CA", "").strip()
    if ssl_ca:
        config["ssl_ca"] = ssl_ca
        config["ssl_verify_cert"] = True
        config["ssl_verify_identity"] = True

    return mysql.connector.connect(**config)


def get_db_connection():
    return _connect_mysql()


def _cursor(connection):
    return connection.cursor(dictionary=True)


def _execute(cursor, query, params=()):
    cursor.execute(query.replace("?", "%s"), params)


def _row_dict(row):
    return dict(row) if row is not None else None


def _columns(connection, table):
    cursor = _cursor(connection)
    cursor.execute(f"SHOW COLUMNS FROM `{table}`")
    columns = {row["Field"] for row in cursor.fetchall()}
    cursor.close()
    return columns


def _indexes(connection, table):
    cursor = _cursor(connection)
    cursor.execute(f"SHOW INDEX FROM `{table}`")
    indexes = {row["Key_name"] for row in cursor.fetchall()}
    cursor.close()
    return indexes
def init_db():
    connection = get_db_connection()
    cursor = _cursor(connection)
    if uses_mysql():
        statements = [
            """CREATE TABLE IF NOT EXISTS users (
                id BIGINT AUTO_INCREMENT PRIMARY KEY,
                username VARCHAR(255) NOT NULL UNIQUE,
                password_hash VARCHAR(255) NOT NULL,
                last_seen VARCHAR(50) NULL,
                bio TEXT NULL
            )""",
            """CREATE TABLE IF NOT EXISTS messages (
                id BIGINT AUTO_INCREMENT PRIMARY KEY,
                room VARCHAR(255) NOT NULL,
                sender VARCHAR(255) NOT NULL,
                text TEXT NOT NULL,
                timestamp VARCHAR(50) NOT NULL,
                status VARCHAR(16) NOT NULL DEFAULT 'sent',
                reply_to_id BIGINT NULL
            )""",
            """CREATE TABLE IF NOT EXISTS direct_conversations (
                id BIGINT AUTO_INCREMENT PRIMARY KEY,
                user_a VARCHAR(255) NOT NULL,
                user_b VARCHAR(255) NOT NULL,
                room VARCHAR(255) NOT NULL UNIQUE,
                created_at VARCHAR(50) NOT NULL,
                UNIQUE KEY unique_direct_pair (user_a, user_b)
            )""",
            """CREATE TABLE IF NOT EXISTS friend_requests (
                id BIGINT AUTO_INCREMENT PRIMARY KEY,
                requester VARCHAR(255) NOT NULL,
                recipient VARCHAR(255) NOT NULL,
                status VARCHAR(16) NOT NULL DEFAULT 'pending',
                created_at VARCHAR(50) NOT NULL,
                UNIQUE KEY unique_friend_request (requester, recipient)
            )""",
            """CREATE TABLE IF NOT EXISTS group_rooms (
                room VARCHAR(255) PRIMARY KEY,
                created_by VARCHAR(255) NOT NULL,
                created_at VARCHAR(50) NOT NULL
            )""",
            """CREATE TABLE IF NOT EXISTS conversation_reads (
                username VARCHAR(255) NOT NULL,
                room VARCHAR(255) NOT NULL,
                last_read_message_id BIGINT NOT NULL DEFAULT 0,
                PRIMARY KEY (username, room)
            )""",
            """CREATE TABLE IF NOT EXISTS message_receipts (
                message_id BIGINT NOT NULL,
                recipient VARCHAR(255) NOT NULL,
                status VARCHAR(16) NOT NULL DEFAULT 'sent',
                delivered_at VARCHAR(50) NULL,
                read_at VARCHAR(50) NULL,
                PRIMARY KEY (message_id, recipient)
            )""",
            """CREATE TABLE IF NOT EXISTS message_reactions (
                message_id BIGINT NOT NULL,
                username VARCHAR(255) NOT NULL,
                emoji VARCHAR(32) NOT NULL,
                created_at VARCHAR(50) NOT NULL,
                UNIQUE KEY unique_message_reaction (message_id, username, emoji)
            )""",
            """CREATE TABLE IF NOT EXISTS message_attachments (
                id BIGINT AUTO_INCREMENT PRIMARY KEY,
                room VARCHAR(255) NOT NULL,
                message_id BIGINT NOT NULL,
                uploaded_by VARCHAR(255) NOT NULL,
                filename VARCHAR(255) NOT NULL,
                mime_type VARCHAR(127) NOT NULL,
                data LONGBLOB NOT NULL,
                created_at VARCHAR(50) NOT NULL
            )""",
            """CREATE TABLE IF NOT EXISTS pinned_messages (
                room VARCHAR(255) PRIMARY KEY,
                message_id BIGINT NOT NULL,
                pinned_by VARCHAR(255) NOT NULL,
                pinned_at VARCHAR(50) NOT NULL
            )""",
        ]
    else:
        statements = [
            """CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                last_seen TEXT,
                bio TEXT
            )""",
            """CREATE TABLE IF NOT EXISTS messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                room TEXT NOT NULL,
                sender TEXT NOT NULL,
                text TEXT NOT NULL,
                timestamp TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'sent',
                reply_to_id INTEGER
            )""",
            """CREATE TABLE IF NOT EXISTS direct_conversations (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_a TEXT NOT NULL,
                user_b TEXT NOT NULL,
                room TEXT NOT NULL UNIQUE,
                created_at TEXT NOT NULL,
                UNIQUE(user_a, user_b)
            )""",
            """CREATE TABLE IF NOT EXISTS friend_requests (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                requester TEXT NOT NULL,
                recipient TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'pending',
                created_at TEXT NOT NULL,
                UNIQUE(requester, recipient)
            )""",
            """CREATE TABLE IF NOT EXISTS group_rooms (
                room TEXT PRIMARY KEY,
                created_by TEXT NOT NULL,
                created_at TEXT NOT NULL
            )""",
            """CREATE TABLE IF NOT EXISTS conversation_reads (
                username TEXT NOT NULL,
                room TEXT NOT NULL,
                last_read_message_id INTEGER NOT NULL DEFAULT 0,
                PRIMARY KEY (username, room)
            )""",
            """CREATE TABLE IF NOT EXISTS message_receipts (
                message_id INTEGER NOT NULL,
                recipient TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'sent',
                delivered_at TEXT,
                read_at TEXT,
                PRIMARY KEY (message_id, recipient)
            )""",
            """CREATE TABLE IF NOT EXISTS message_reactions (
                message_id INTEGER NOT NULL,
                username TEXT NOT NULL,
                emoji TEXT NOT NULL,
                created_at TEXT NOT NULL,
                UNIQUE(message_id, username, emoji)
            )""",
            """CREATE TABLE IF NOT EXISTS message_attachments (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                room TEXT NOT NULL,
                message_id INTEGER NOT NULL,
                uploaded_by TEXT NOT NULL,
                filename TEXT NOT NULL,
                mime_type TEXT NOT NULL,
                data BLOB NOT NULL,
                created_at TEXT NOT NULL
            )""",
            """CREATE TABLE IF NOT EXISTS pinned_messages (
                room TEXT PRIMARY KEY,
                message_id INTEGER NOT NULL,
                pinned_by TEXT NOT NULL,
                pinned_at TEXT NOT NULL
            )""",
        ]

    for statement in statements:
        cursor.execute(statement)
    cursor.close()
    connection.commit()

    migrations = {
        "users": {
            "last_seen": "VARCHAR(50) NULL" if uses_mysql() else "TEXT",
            "bio": "TEXT NULL" if uses_mysql() else "TEXT",
        },
        "messages": {
            "status": "VARCHAR(16) NOT NULL DEFAULT 'sent'" if uses_mysql() else "TEXT NOT NULL DEFAULT 'sent'",
            "reply_to_id": "BIGINT NULL" if uses_mysql() else "INTEGER",
        },
    }
    cursor = _cursor(connection)
    for table, columns in migrations.items():
        existing = _columns(connection, table)
        for column, definition in columns.items():
            if column not in existing:
                cursor.execute(f"ALTER TABLE `{table}` ADD COLUMN `{column}` {definition}")
    indexes = (
        ("idx_messages_room_id", "messages", "room, id"),
        ("idx_direct_conversations_user_b", "direct_conversations", "user_b, user_a"),
        ("idx_friend_requests_recipient_status", "friend_requests", "recipient, status"),
        ("idx_conversation_reads_room_user", "conversation_reads", "room, username"),
        ("idx_message_receipts_recipient_status", "message_receipts", "recipient, status"),
        ("idx_message_reactions_message", "message_reactions", "message_id"),
        ("idx_message_attachments_message", "message_attachments", "message_id"),
    )
    for name, table, columns in indexes:
        if name not in _indexes(connection, table):
            cursor.execute(f"CREATE INDEX `{name}` ON `{table}` ({columns})")
    _execute(
        cursor,
        "UPDATE users SET last_seen = ? WHERE last_seen IS NULL",
        (datetime.now(timezone.utc).isoformat(),),
    )
    cursor.close()
    connection.commit()
    connection.close()


def create_user(username, password):
    connection = get_db_connection()
    cursor = _cursor(connection)
    try:
        _execute(
            cursor,
            "INSERT INTO users (username, password_hash, last_seen) VALUES (?, ?, ?)",
            (username, generate_password_hash(password), datetime.now(timezone.utc).isoformat()),
        )
        connection.commit()
        return True
    except Exception as error:
        connection.rollback()
        if isinstance(error, mysql.connector.IntegrityError):
            return False

        raise
    finally:
        cursor.close()
        connection.close()


def verify_user(username, password):
    connection = get_db_connection()
    cursor = _cursor(connection)
    _execute(cursor, "SELECT password_hash FROM users WHERE username = ?", (username,))
    user = cursor.fetchone()
    cursor.close()
    connection.close()
    return bool(user and check_password_hash(user["password_hash"], password))


def get_user_profile(username):
    connection = get_db_connection()
    cursor = _cursor(connection)
    _execute(cursor, "SELECT username, last_seen, bio FROM users WHERE username = ?", (username,))
    user = cursor.fetchone()
    cursor.close()
    connection.close()
    return _row_dict(user) if user else None


def delete_user(username):
    connection = get_db_connection()
    cursor = _cursor(connection)
    try:
        _execute(cursor, "SELECT 1 FROM users WHERE username = ?", (username,))
        if cursor.fetchone() is None:
            return False

        message_ids = (
            "(SELECT id FROM messages WHERE sender = ? "
            "OR room IN (SELECT room FROM direct_conversations WHERE user_a = ? OR user_b = ?))"
        )
        message_params = (username, username, username)
        for table in ("message_attachments", "message_reactions", "message_receipts"):
            _execute(
                cursor,
                f"DELETE FROM {table} WHERE message_id IN {message_ids}",
                message_params,
            )
        _execute(
            cursor,
            f"DELETE FROM pinned_messages WHERE pinned_by = ? OR message_id IN {message_ids}",
            (username, *message_params),
        )
        _execute(
            cursor,
            "DELETE FROM message_reactions WHERE username = ?",
            (username,),
        )
        _execute(
            cursor,
            "DELETE FROM message_receipts WHERE recipient = ?",
            (username,),
        )
        _execute(
            cursor,
            "DELETE FROM message_attachments WHERE uploaded_by = ?",
            (username,),
        )
        _execute(
            cursor,
            "DELETE FROM messages WHERE sender = ? OR room IN "
            "(SELECT room FROM direct_conversations WHERE user_a = ? OR user_b = ?)",
            (username, username, username),
        )
        _execute(
            cursor,
            "DELETE FROM direct_conversations WHERE user_a = ? OR user_b = ?",
            (username, username),
        )
        _execute(
            cursor,
            "DELETE FROM friend_requests WHERE requester = ? OR recipient = ?",
            (username, username),
        )
        _execute(cursor, "DELETE FROM group_rooms WHERE created_by = ?", (username,))
        _execute(cursor, "DELETE FROM conversation_reads WHERE username = ?", (username,))
        _execute(cursor, "DELETE FROM users WHERE username = ?", (username,))
        connection.commit()
        return cursor.rowcount > 0
    except Exception:
        connection.rollback()
        raise
    finally:
        cursor.close()
        connection.close()

def update_user_profile(username, new_username, bio):
    connection = get_db_connection()
    cursor = _cursor(connection)
    try:
        _execute(cursor, "SELECT 1 FROM users WHERE username = ?", (username,))
        if cursor.fetchone() is None:
            return False
        if new_username != username:
            _execute(cursor, "SELECT 1 FROM users WHERE username = ?", (new_username,))
            if cursor.fetchone() is not None:
                return "taken"

        _execute(
            cursor,
            "UPDATE users SET username = ?, bio = ? WHERE username = ?",
            (new_username, bio, username),
        )
        if new_username != username:
            _execute(
                cursor,
                "SELECT user_a, user_b FROM direct_conversations WHERE user_a = ? OR user_b = ?",
                (username, username),
            )
            direct_pairs = cursor.fetchall()
            for pair in direct_pairs:
                user_a = new_username if pair["user_a"] == username else pair["user_a"]
                user_b = new_username if pair["user_b"] == username else pair["user_b"]
                user_a, user_b = sorted((user_a, user_b), key=str.casefold)
                _execute(
                    cursor,
                    "UPDATE direct_conversations SET user_a = ?, user_b = ? WHERE user_a = ? AND user_b = ?",
                    (user_a, user_b, pair["user_a"], pair["user_b"]),
                )

            _execute(
                cursor,
                "UPDATE friend_requests SET requester = ? WHERE requester = ?",
                (new_username, username),
            )
            _execute(
                cursor,
                "UPDATE friend_requests SET recipient = ? WHERE recipient = ?",
                (new_username, username),
            )

            for table, column in (
                ("messages", "sender"),
                ("message_attachments", "uploaded_by"),
                ("group_rooms", "created_by"),
                ("conversation_reads", "username"),
                ("message_receipts", "recipient"),
                ("message_reactions", "username"),
                ("pinned_messages", "pinned_by"),
            ):
                _execute(
                    cursor,
                    f"UPDATE {table} SET {column} = ? WHERE {column} = ?",
                    (new_username, username),
                )




                
        connection.commit()
        return True
    except Exception as error:
        connection.rollback()
        if mysql is not None and isinstance(error, mysql.IntegrityError):
            return "conflict"
        raise
    finally:
        cursor.close()
        connection.close()


def list_users(username, search=""):
    connection = get_db_connection()
    cursor = _cursor(connection)
    pattern = f"%{search.strip()}%"
    _execute(
        cursor,
        "SELECT username, last_seen FROM users WHERE username <> ? AND username LIKE ? ORDER BY username LIMIT 50",
        (username, pattern),
    )
    users = [_row_dict(row) for row in cursor.fetchall()]
    cursor.close()
    connection.close()
    return users


def touch_user(username, last_seen=None):
    connection = get_db_connection()
    cursor = _cursor(connection)
    _execute(cursor, "UPDATE users SET last_seen = ? WHERE username = ?", (last_seen, username))
    connection.commit()
    cursor.close()
    connection.close()


def get_usernames(usernames):
    if not usernames:
        return set()
    connection = get_db_connection()
    cursor = _cursor(connection)
    placeholders = ",".join("?" for _ in usernames)
    _execute(cursor, f"SELECT username FROM users WHERE username IN ({placeholders})", tuple(usernames))
    result = {row["username"] for row in cursor.fetchall()}
    cursor.close()
    connection.close()
    return result


def direct_room_id(username_a, username_b):
    first, second = sorted((username_a, username_b), key=str.casefold)
    return f"dm_{first}_{second}"


def get_direct_conversation(username_a, username_b):
    if username_a == username_b:
        return None
    first, second = sorted((username_a, username_b), key=str.casefold)
    connection = get_db_connection()
    cursor = _cursor(connection)
    _execute(
        cursor,
        "SELECT room FROM direct_conversations WHERE user_a = ? AND user_b = ?",
        (first, second),
    )
    row = cursor.fetchone()
    cursor.close()
    connection.close()
    return {"room": row["room"], "username": second if first == username_a else first} if row else None


def get_direct_participants(room):
    connection = get_db_connection()
    cursor = _cursor(connection)
    _execute(cursor, "SELECT user_a, user_b FROM direct_conversations WHERE room = ?", (room,))
    row = cursor.fetchone()
    cursor.close()
    connection.close()
    return {row["user_a"], row["user_b"]} if row else set()


def get_friend_requests(username):
    connection = get_db_connection()
    cursor = _cursor(connection)
    _execute(
        cursor,
        "SELECT id, requester, recipient, created_at FROM friend_requests "
        "WHERE status = 'pending' AND (requester = ? OR recipient = ?) "
        "ORDER BY created_at DESC, id DESC",
        (username, username),
    )
    requests = [_row_dict(row) for row in cursor.fetchall()]
    cursor.close()
    connection.close()
    return requests


def get_received_friend_request_history(username):
    connection = get_db_connection()
    cursor = _cursor(connection)
    _execute(
        cursor,
        "SELECT id, requester, recipient, status, created_at FROM friend_requests "
        "WHERE recipient = ? ORDER BY created_at DESC, id DESC",
        (username,),
    )
    requests = [_row_dict(row) for row in cursor.fetchall()]
    cursor.close()
    connection.close()
    return requests


def create_friend_request(requester, recipient):
    if requester == recipient or get_usernames((requester, recipient)) != {requester, recipient}:
        return {"status": "not_found"}

    existing_conversation = get_direct_conversation(requester, recipient)
    if existing_conversation:
        return {"status": "friends", **existing_conversation}

    connection = get_db_connection()
    cursor = _cursor(connection)
    _execute(
        cursor,
        "SELECT id FROM friend_requests WHERE requester = ? AND recipient = ? AND status = 'pending'",
        (recipient, requester),
    )
    incoming = cursor.fetchone()
    if incoming:
        cursor.close()
        connection.close()
        return {"status": "incoming", "request_id": incoming["id"]}

    now = datetime.now(timezone.utc).isoformat()
    _execute(
        cursor,
        "INSERT INTO friend_requests (requester, recipient, status, created_at) VALUES (?, ?, 'pending', ?) "
        "ON CONFLICT(requester, recipient) DO UPDATE SET status = 'pending', created_at = excluded.created_at"
        if not uses_mysql() else
        "INSERT INTO friend_requests (requester, recipient, status, created_at) VALUES (?, ?, 'pending', ?) "
        "ON DUPLICATE KEY UPDATE status = 'pending', created_at = VALUES(created_at)",
        (requester, recipient, now),
    )
    _execute(
        cursor,
        "SELECT id FROM friend_requests WHERE requester = ? AND recipient = ?",
        (requester, recipient),
    )
    request_id = cursor.fetchone()["id"]
    connection.commit()
    cursor.close()
    connection.close()
    return {"status": "pending", "request_id": request_id}


def respond_to_friend_request(request_id, recipient, accept):
    connection = get_db_connection()
    cursor = _cursor(connection)
    _execute(
        cursor,
        "SELECT requester FROM friend_requests WHERE id = ? AND recipient = ? AND status = 'pending'",
        (request_id, recipient),
    )
    request_row = cursor.fetchone()
    if not request_row:
        cursor.close()
        connection.close()
        return None

    requester = request_row["requester"]
    _execute(
        cursor,
        "UPDATE friend_requests SET status = ? WHERE id = ? AND recipient = ? AND status = 'pending'",
        ("accepted" if accept else "declined", request_id, recipient),
    )
    if cursor.rowcount != 1:
        connection.rollback()
        cursor.close()
        connection.close()
        return None

    result = {"status": "accepted" if accept else "declined", "username": requester}
    if accept:
        _execute(
            cursor,
            "UPDATE friend_requests SET status = 'accepted' "
            "WHERE status = 'pending' AND ((requester = ? AND recipient = ?) "
            "OR (requester = ? AND recipient = ?))",
            (requester, recipient, recipient, requester),
        )
        first, second = sorted((requester, recipient), key=str.casefold)
        room = direct_room_id(first, second)
        now = datetime.now(timezone.utc).isoformat()
        _execute(
            cursor,
            "INSERT INTO direct_conversations (user_a, user_b, room, created_at) VALUES (?, ?, ?, ?) "
            "ON CONFLICT(user_a, user_b) DO NOTHING" if not uses_mysql() else
            "INSERT IGNORE INTO direct_conversations (user_a, user_b, room, created_at) VALUES (?, ?, ?, ?)",
            (first, second, room, now),
        )
        result["room"] = room

    connection.commit()
    cursor.close()
    connection.close()
    return result


def create_group_room(room, created_by):
    connection = get_db_connection()
    cursor = _cursor(connection)
    try:
        _execute(cursor, "SELECT 1 FROM group_rooms WHERE room = ?", (room,))
        if cursor.fetchone():
            return False
        _execute(
            cursor,
            "INSERT INTO group_rooms (room, created_by, created_at) VALUES (?, ?, ?)",
            (room, created_by, datetime.now(timezone.utc).isoformat()),
        )
        connection.commit()
        return True
    except Exception as error:
        connection.rollback()
        if mysql is not None and isinstance(error, mysql.IntegrityError):
            return False
        raise
    finally:
        cursor.close()
        connection.close()


def message_exists_in_room(message_id, room):
    connection = get_db_connection()
    cursor = _cursor(connection)
    _execute(cursor, "SELECT 1 FROM messages WHERE id = ? AND room = ?", (message_id, room))
    found = cursor.fetchone() is not None
    cursor.close()
    connection.close()
    return found


def fetch_message_reference(message_id, room):
    connection = get_db_connection()
    cursor = _cursor(connection)
    _execute(
        cursor,
        "SELECT id AS message_id, sender, text FROM messages WHERE id = ? AND room = ?",
        (message_id, room),
    )
    message = _row_dict(cursor.fetchone())
    cursor.close()
    connection.close()
    return message


def get_pinned_message(room):
    connection = get_db_connection()
    cursor = _cursor(connection)
    _execute(
        cursor,
        "SELECT p.room, p.message_id, p.pinned_by, p.pinned_at, m.sender, m.text "
        "FROM pinned_messages p JOIN messages m ON m.id = p.message_id "
        "WHERE p.room = ? AND m.room = ?",
        (room, room),
    )
    pinned = _row_dict(cursor.fetchone())
    cursor.close()
    connection.close()
    return pinned


def pin_message(room, message_id, pinned_by):
    if not message_exists_in_room(message_id, room):
        return None
    connection = get_db_connection()
    cursor = _cursor(connection)
    pinned_at = datetime.now(timezone.utc).isoformat()
    if uses_mysql():
        _execute(
            cursor,
            "INSERT INTO pinned_messages (room, message_id, pinned_by, pinned_at) VALUES (?, ?, ?, ?) "
            "ON DUPLICATE KEY UPDATE message_id = VALUES(message_id), pinned_by = VALUES(pinned_by), pinned_at = VALUES(pinned_at)",
            (room, message_id, pinned_by, pinned_at),
        )
    else:
        _execute(
            cursor,
            "INSERT INTO pinned_messages (room, message_id, pinned_by, pinned_at) VALUES (?, ?, ?, ?) "
            "ON CONFLICT(room) DO UPDATE SET message_id = excluded.message_id, pinned_by = excluded.pinned_by, pinned_at = excluded.pinned_at",
            (room, message_id, pinned_by, pinned_at),
        )
    connection.commit()
    cursor.close()
    connection.close()
    return get_pinned_message(room)


def unpin_message(room):
    connection = get_db_connection()
    cursor = _cursor(connection)
    _execute(cursor, "DELETE FROM pinned_messages WHERE room = ?", (room,))
    removed = cursor.rowcount > 0
    connection.commit()
    cursor.close()
    connection.close()
    return removed


def save_message(room, sender, text, timestamp, reply_to_id=None, recipients=(), attachments=()):
    connection = get_db_connection()
    cursor = _cursor(connection)
    try:
        _execute(
            cursor,
            "INSERT INTO messages (room, sender, text, timestamp, status, reply_to_id) "
            "VALUES (?, ?, ?, ?, 'sent', ?)",
            (room, sender, text, timestamp, reply_to_id),
        )
        message_id = cursor.lastrowid
        for recipient in set(recipients) - {sender}:
            _execute(
                cursor,
                "INSERT INTO message_receipts (message_id, recipient, status) VALUES (?, ?, 'sent')",
                (message_id, recipient),
            )
        for attachment in attachments:
            _execute(
                cursor,
                "INSERT INTO message_attachments (room, message_id, uploaded_by, filename, mime_type, data, created_at) "
                "VALUES (?, ?, ?, ?, ?, ?, ?)",
                (
                    room,
                    message_id,
                    sender,
                    attachment["filename"],
                    attachment["mime_type"],
                    attachment["data"],
                    datetime.now(timezone.utc).isoformat(),
                ),
            )
        connection.commit()
        return message_id
    except Exception:
        connection.rollback()
        raise
    finally:
        cursor.close()
        connection.close()


def fetch_messages(room, username):
    connection = get_db_connection()
    cursor = _cursor(connection)
    _execute(
        cursor,
        "SELECT m.id AS message_id, m.room, m.sender, m.text, m.timestamp, m.status, "
        "m.reply_to_id, q.sender AS reply_sender, q.text AS reply_text "
        "FROM messages m LEFT JOIN messages q ON q.id = m.reply_to_id "
        "WHERE m.room = ? ORDER BY m.id DESC LIMIT 500",
        (room,),
    )
    messages = [_row_dict(row) for row in cursor.fetchall()][::-1]
    if messages:
        ids = [message["message_id"] for message in messages]
        placeholders = ",".join("?" for _ in ids)
        _execute(
            cursor,
            "SELECT message_id, username, emoji FROM message_reactions WHERE message_id IN (" + placeholders + ") ORDER BY created_at",
            tuple(ids),
        )
        reaction_rows = cursor.fetchall()
        reactions_by_message = {}
        for row in reaction_rows:
            reaction = reactions_by_message.setdefault(row["message_id"], {})
            users = reaction.setdefault(row["emoji"], [])
            users.append(row["username"])
        for message in messages:
            message["reactions"] = [
                {"emoji": emoji, "count": len(users), "reacted": username in users}
                for emoji, users in reactions_by_message.get(message["message_id"], {}).items()
            ]
        _execute(
            cursor,
            "SELECT id AS attachment_id, message_id, filename, mime_type, "
            + ("OCTET_LENGTH(data)" if uses_mysql() else "LENGTH(data)")
            + " AS size FROM message_attachments WHERE message_id IN (" + placeholders + ") ORDER BY id",
            tuple(ids),
        )
        attachments_by_message = {}
        for row in cursor.fetchall():
            attachment = _row_dict(row)
            attachment["url"] = f"/api/attachments/{attachment['attachment_id']}"
            attachments_by_message.setdefault(attachment["message_id"], []).append(attachment)
        for message in messages:
            message["attachments"] = attachments_by_message.get(message["message_id"], [])
    cursor.close()
    connection.close()
    return messages


def fetch_attachment(attachment_id):
    connection = get_db_connection()
    cursor = _cursor(connection)
    _execute(
        cursor,
        "SELECT room, filename, mime_type, data FROM message_attachments WHERE id = ?",
        (attachment_id,),
    )
    attachment = _row_dict(cursor.fetchone())
    cursor.close()
    connection.close()
    return attachment


def fetch_message_attachments(message_id):
    connection = get_db_connection()
    cursor = _cursor(connection)
    _execute(
        cursor,
        "SELECT id AS attachment_id, filename, mime_type, "
        + ("OCTET_LENGTH(data)" if uses_mysql() else "LENGTH(data)")
        + " AS size FROM message_attachments WHERE message_id = ? ORDER BY id",
        (message_id,),
    )
    attachments = [_row_dict(row) for row in cursor.fetchall()]
    for attachment in attachments:
        attachment["url"] = f"/api/attachments/{attachment['attachment_id']}"
    cursor.close()
    connection.close()
    return attachments


def _refresh_message_status(cursor, message_id):
    _execute(
        cursor,
        "SELECT MAX(CASE status WHEN 'read' THEN 2 WHEN 'delivered' THEN 1 ELSE 0 END) AS level "
        "FROM message_receipts WHERE message_id = ?",
        (message_id,),
    )
    row = cursor.fetchone()
    level = row["level"] if row and row["level"] is not None else 0
    status = "read" if level >= 2 else "delivered" if level == 1 else "sent"
    _execute(cursor, "UPDATE messages SET status = ? WHERE id = ?", (status, message_id))
    return status


def mark_delivered(room, recipient):
    connection = get_db_connection()
    cursor = _cursor(connection)
    insert_mode = "INSERT IGNORE" if uses_mysql() else "INSERT OR IGNORE"
    _execute(
        cursor,
        f"{insert_mode} INTO message_receipts (message_id, recipient, status) "
        "SELECT m.id, ?, 'sent' FROM messages m "
        "WHERE m.room = ? AND m.sender <> ? AND m.id IN "
        "(SELECT recent.id FROM (SELECT id FROM messages WHERE room = ? "
        "ORDER BY id DESC LIMIT 500) AS recent)",
        (recipient, room, recipient, room),
    )
    _execute(
        cursor,
        "SELECT r.message_id FROM message_receipts r JOIN messages m ON m.id = r.message_id "
        "WHERE m.room = ? AND r.recipient = ? AND r.status = 'sent'",
        (room, recipient),
    )
    ids = [row["message_id"] for row in cursor.fetchall()]
    now = datetime.now(timezone.utc).isoformat()
    _execute(
        cursor,
        "UPDATE message_receipts SET status = 'delivered', delivered_at = ? "
        "WHERE recipient = ? AND status = 'sent' AND message_id IN "
        "(SELECT id FROM messages WHERE room = ?)",
        (now, recipient, room),
    )
    statuses = {message_id: _refresh_message_status(cursor, message_id) for message_id in ids}
    connection.commit()
    cursor.close()
    connection.close()
    return statuses


def mark_user_delivered(recipient):
    connection = get_db_connection()
    cursor = _cursor(connection)
    _execute(
        cursor,
        "SELECT r.message_id, m.room FROM message_receipts r "
        "JOIN messages m ON m.id = r.message_id "
        "WHERE r.recipient = ? AND r.status = 'sent'",
        (recipient,),
    )
    pending = [_row_dict(row) for row in cursor.fetchall()]
    now = datetime.now(timezone.utc).isoformat()
    _execute(
        cursor,
        "UPDATE message_receipts SET status = 'delivered', delivered_at = ? "
        "WHERE recipient = ? AND status = 'sent'",
        (now, recipient),
    )
    statuses = {}
    for item in pending:
        statuses.setdefault(item["room"], {})[item["message_id"]] = _refresh_message_status(cursor, item["message_id"])
    connection.commit()
    cursor.close()
    connection.close()
    return statuses


def mark_read(username, room, up_to_message_id):
    connection = get_db_connection()
    cursor = _cursor(connection)
    _execute(
        cursor,
        "SELECT id FROM messages WHERE room = ? AND id <= ? AND sender <> ? ORDER BY id",
        (room, up_to_message_id, username),
    )
    ids = [row["id"] for row in cursor.fetchall()]
    now = datetime.now(timezone.utc).isoformat()
    _execute(
        cursor,
        "UPDATE message_receipts SET status = 'read', read_at = ? "
        "WHERE recipient = ? AND message_id IN "
        "(SELECT id FROM messages WHERE room = ? AND id <= ?) AND status <> 'read'",
        (now, username, room, up_to_message_id),
    )
    for message_id in ids:
        _refresh_message_status(cursor, message_id)
    if uses_mysql():
        _execute(
            cursor,
            "INSERT INTO conversation_reads (username, room, last_read_message_id) VALUES (?, ?, ?) "
            "ON DUPLICATE KEY UPDATE last_read_message_id = GREATEST(last_read_message_id, VALUES(last_read_message_id))",
            (username, room, up_to_message_id),
        )
    else:
        _execute(
            cursor,
            "INSERT INTO conversation_reads (username, room, last_read_message_id) VALUES (?, ?, ?) "
            "ON CONFLICT(username, room) DO UPDATE SET last_read_message_id = MAX(last_read_message_id, excluded.last_read_message_id)",
            (username, room, up_to_message_id),
        )
    connection.commit()
    cursor.close()
    connection.close()
    return {message_id: "read" for message_id in ids}


def toggle_reaction(message_id, username, emoji):
    connection = get_db_connection()
    cursor = _cursor(connection)
    _execute(cursor, "SELECT room FROM messages WHERE id = ?", (message_id,))
    message = cursor.fetchone()
    if not message:
        cursor.close()
        connection.close()
        return None
    room = message["room"]
    _execute(
        cursor,
        "SELECT 1 FROM message_reactions WHERE message_id = ? AND username = ? AND emoji = ?",
        (message_id, username, emoji),
    )
    if cursor.fetchone():
        _execute(
            cursor,
            "DELETE FROM message_reactions WHERE message_id = ? AND username = ? AND emoji = ?",
            (message_id, username, emoji),
        )
    else:
        _execute(
            cursor,
            "INSERT INTO message_reactions (message_id, username, emoji, created_at) VALUES (?, ?, ?, ?)",
            (message_id, username, emoji, datetime.now(timezone.utc).isoformat()),
        )
    connection.commit()
    _execute(cursor, "SELECT username FROM message_reactions WHERE message_id = ? AND emoji = ?", (message_id, emoji))
    users = [row["username"] for row in cursor.fetchall()]
    cursor.close()
    connection.close()
    return {
        "room": room,
        "message_id": message_id,
        "emoji": emoji,
        "count": len(users),
        "reacted": username in users,
        "users": users,
    }


def delete_message(message_id, sender, room=None):
    connection = get_db_connection()
    cursor = _cursor(connection)
    try:
        query = "SELECT id FROM messages WHERE id = ? AND sender = ?"
        params = (message_id, sender)
        if room is not None:
            query += " AND room = ?"
            params += (room,)
        _execute(cursor, query, params)
        if cursor.fetchone() is None:
            connection.rollback()
            return False
        _execute(cursor, "DELETE FROM message_reactions WHERE message_id = ?", (message_id,))
        _execute(cursor, "DELETE FROM message_receipts WHERE message_id = ?", (message_id,))
        _execute(cursor, "DELETE FROM message_attachments WHERE message_id = ?", (message_id,))
        _execute(cursor, "DELETE FROM messages WHERE id = ?", (message_id,))
        deleted = cursor.rowcount > 0
        connection.commit()
        return deleted
    finally:
        cursor.close()
        connection.close()


def get_conversations(username, default_rooms):
    connection = get_db_connection()
    cursor = _cursor(connection)
    _execute(
        cursor,
        "SELECT room, id AS message_id, sender, text AS last_message, timestamp "
        "FROM messages WHERE id IN (SELECT MAX(id) FROM messages GROUP BY room)",
    )
    activity = {row["room"]: _row_dict(row) for row in cursor.fetchall()}
    _execute(
        cursor,
        "SELECT d.room, d.user_a, d.user_b, "
        "CASE WHEN d.user_a = ? THEN ub.last_seen ELSE ua.last_seen END AS last_seen "
        "FROM direct_conversations d "
        "LEFT JOIN users ua ON ua.username = d.user_a "
        "LEFT JOIN users ub ON ub.username = d.user_b "
        "WHERE d.user_a = ? OR d.user_b = ?",
        (username, username, username),
    )
    direct_rows = [_row_dict(row) for row in cursor.fetchall()]
    _execute(
        cursor,
        "SELECT m.room, COUNT(*) AS unread_count FROM messages m "
        "LEFT JOIN conversation_reads r ON r.room = m.room AND r.username = ? "
        "WHERE m.sender <> ? AND m.id > COALESCE(r.last_read_message_id, 0) GROUP BY m.room",
        (username, username),
    )
    unread = {row["room"]: int(row["unread_count"]) for row in cursor.fetchall()}
    _execute(cursor, "SELECT room FROM messages GROUP BY room")
    group_rooms = {row["room"] for row in cursor.fetchall() if not row["room"].startswith("dm_")}
    _execute(cursor, "SELECT room FROM group_rooms")
    group_rooms.update(row["room"] for row in cursor.fetchall())
    group_rooms.update(default_rooms)

    conversations = []
    for room in group_rooms:
        last = activity.get(room, {})
        conversations.append({
            "room": room,
            "kind": "group",
            "name": room,
            "last_message": last.get("last_message") or ("Sent an attachment" if last.get("message_id") else ""),
            "last_sender": last.get("sender", ""),
            "timestamp": last.get("timestamp", ""),
            "last_message_id": last.get("message_id", 0),
            "unread_count": unread.get(room, 0),
        })

    for row in direct_rows:
        room = row["room"]
        contact = row["user_b"] if row["user_a"] == username else row["user_a"]
        last = activity.get(room, {})
        conversations.append({
            "room": room,
            "kind": "direct",
            "name": contact,
            "username": contact,
            "last_message": last.get("last_message") or ("Sent an attachment" if last.get("message_id") else ""),
            "last_sender": last.get("sender", ""),
            "timestamp": last.get("timestamp", ""),
            "last_message_id": last.get("message_id", 0),
            "unread_count": unread.get(room, 0),
            "last_seen": row["last_seen"],
        })

    conversations.sort(key=lambda item: (-item["last_message_id"], item["name"].casefold()))
    cursor.close()
    connection.close()
    return conversations

@contextmanager
def tx():
    conn = get_db_connection()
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
