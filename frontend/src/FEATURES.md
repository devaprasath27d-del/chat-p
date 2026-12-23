# Chat‑P Feature Overview (Human‑Readable)

This document gives a quick, human‑friendly summary of the capabilities that exist in the code base today. No “plugin” abstractions are included – only the concrete functionality that ships with the repository.

## 1️⃣ Front‑end (React + Vite)

| Category | Feature | What you actually get |
|----------|---------|-----------------------|
| **Authentication** | **Login / Register** | `POST /api/login` and `POST /api/register` issue a JWT that is stored in `localStorage`. The app checks the token on page load and restores the session automatically. |
| | **Profile management** | View & edit username and bio (max 500 chars). Delete‑account endpoint wipes the user record, clears sockets, and logs the client out. |
| | **Session persistence** | Theme (`light` / `dark`) and the auth token are saved in `localStorage` and re‑hydrated on every reload, so the user stays logged in across restarts. |
| **Navigation** | **Sidebar / Navigation‑Rail** | Collapsible drawer on desktop, hidden on mobile. A “mobile‑view switch” toggles between `sidebar` and `chat` layouts. |
| | **Header** | Back arrow, hamburger menu, conversation avatar that shows an online dot, and two call‑action buttons (voice / video) that launch the call overlay. |
| | **Mobile menu** | Slide‑out drawer (hamburger → panel) that can open **Friend‑Requests**, **Groups**, or the **Profile** page. |
| **Conversation browser** | **Conversations list** | Returns direct & group chats, each line shows name, kind, online status of the other participant, last‑seen timestamp, and unread count (badge). |
| | **Friend‑requests page** | List of incoming requests with **Accept** / **Decline** buttons; a search field lets you find users to request. |
| | **Groups page** | Create a new group room (validates slug format), displays existing groups, and lets you click to enter the chat. |
| **Command palette** (⌘ + K) | **Search** | Typed query is sent to `/api/users?search=…` (people) and matches conversations/messages locally. Results appear as cards: chat, person, or message excerpt. |
| | **Keyboard shortcuts** | `Ctrl/Cmd + K` opens the palette; `Esc` closes it. Arrow‑up/down moves selection, `Enter` jumps to the chosen conversation/message. |
| **Chat window** | **Message rendering** | Bubbles with avatar, timestamp, and optional date divider when the day changes. Pinned messages appear at the top with a pin icon. |
| | **Rich interactions per bubble** | • **Copy** – copies message text to clipboard.<br>• **Delete** – soft‑delete (removes from UI, unpins if it was the pinned message).<br>• **React** – toggle any of the 30 built‑in emojis; count broadcasts to all participants.<br>• **Reply** – inserts a quoted “reply banner” and sets a `replyTarget` so the composer knows what you’re responding to.<br>• **Pin / Unpin** – one message per room can be pinned; the UI updates instantly. |
| | **Attachments** | Images (jpeg, png, gif, webp), PDFs, and audio/video (webm, ogg, mp4, wav, mpeg). Max 5 per message, each ≤ 4 MB, total ≤ 8 MB. Previews are generated on‑the‑fly and displayed inline. |
| | **Voice notes** | Record up to 60 s via the browser’s `MediaRecorder`. The audio chunk is sent as an attachment; a tiny waveform preview shows inside the composer, and a play button lets the recipient listen before sending. |
| | **Emoji picker** | Fixed set of 30 emojis (😀 😂 🥹 😍 👍 ❤️ 🙏 🎉 ✨ 🔥 … ). Clicking one inserts it at the cursor position in the textarea. |
| | **Suggested replies / quick actions** | When the composer is empty the UI shows contextual chips (e.g., “Say hello 👋”, “How’s your day?”). Clicking a chip fills the draft and sends it automatically. |
| | **Typing indicator** | Real‑time “… is typing…” banner per conversation, driven by socket events `user_typing` / `user_stopped_typing`. |
| | **Read receipts** | When the chat scrolls near the bottom the client emits `mark_read`; the server records the read state and broadcasts `conversation_read` so other participants see a “seen” tick. |
| | **Message status** | Delivered / seen icons per message (sent by the backend via `message_status` events). |
| | **Reactions** | Any message can have multiple emoji reactions; the UI shows a small stack under the bubble and the total count updates in real time. |
| | **Pin / unpin message** | One message per room can be pinned; it stays at the top with a pin symbol and is persisted on the server. |
| | **Delete message** | Author‑only soft‑delete; the message disappears from the UI and, if it was the pinned message, the pin is automatically cleared. |
| | **Search within conversation** | The command‑palette can jump to a specific message ID (`/api/messages/<room>` can be filtered), or you can use the browser’s find‑in‑page (Ctrl‑F) to locate text. |
| **Call overlay** | **Voice / video calls** | Uses `getUserMedia` + `RTCPeerConnection` with a STUN server (`stun:stun.l.google.com:19302`). UI shows local video (muted) and remote video, plus **Answer** / **Decline** buttons. |
| | **Call actions from conversation list** | Header of a direct‑message conversation contains 🎤 (voice) and ▣ (video) buttons that call `startCall('audio'|'video')`. |
| **Presence & status** | **Online/offline** | Socket events `user_presence` / `room_presence` keep a list of who’s in the current room and who’s globally online. |
| | **Last‑seen** | Shown under the conversation avatar and on the profile page (e.g., “last seen 2 h ago”). |
| **Settings / Theme** | **Theme toggle** | Light / dark stored as `reishi-theme` in `localStorage`. Switching updates CSS variables instantly. |
| | **Profile page** | Edit username / bio, delete account, logout button. |
| | **Settings page** | Theme switch, logout, delete account, and a placeholder for a future “theme‑marketplace”. |
| **Miscellaneous UI** | **Conversation drawer** | Slide‑in panel (accessible from the header) that displays the full conversation history, online participants, and extra info (e.g., group description). |
| | **Toast notifications** | Small banner messages for errors, successful copies, or system alerts; each has a close (×) button. |
| | **Responsive layouts** | CSS media queries make the sidebar collapse on narrow screens, the header adjusts its button layout, and the chat window fills the available height on mobile, tablet, and desktop. |

## 2️⃣ Back‑end (Flask + SQLite + SocketIO)

| Category | Feature | Implementation notes |
|----------|---------|----------------------|
| **Authentication** | **JWT‑based login / register** | `POST /api/login` validates username/password, creates an access token with `flask‑jwt‑extended`. `POST /api/register` hashes the password and inserts a new user row. A token‑in‑blocklist check prevents login for deleted accounts. |
| | **User CRUD** | Create user, delete user (also disconnects all their SocketIO SIDs), update profile (username or bio). Username uniqueness is enforced; updates return conflict/‑taken errors. |
| **Conversation model** | **Direct messages** | Requires an accepted friend request before a direct conversation can be opened (`/api/direct-messages/<username>`). |
| | **Group rooms** | Named with a slug pattern `^[a-z0-9][a-z0-9_-]{0,49}$`; must be lowercase, 1‑50 chars, no `dm_` prefix. Created via `POST /api/group-rooms`. |
| **Message handling** | **Send / fetch messages** | `GET /api/messages/<room>` returns paginated messages for the authenticated user (respects `_room_allowed`). `POST /api/messages` (via SocketIO `send_message`) validates text length (≤ 4000 chars) and attachment limits (max 5, each ≤ 4 MB, total ≤ 8 MB). Attachments are base64‑encoded and stored in SQLite; the API `/api/attachments/<id>` streams the binary blob. |
| | **Message types** | Text, image, audio, PDF, and any other MIME that passes the server‑side whitelist (`image/jpeg`, `image/png`, `image/gif`, `image/webp`, `audio/webm`, `audio/ogg`, `audio/mp4`, `audio/wav`, `audio/mpeg`, `application/pdf`). |
| **Reactions** | **Emoji reactions** | Server tracks `reaction` table (message_id + username + emoji). `toggle_reaction` flips a user’s emoji on/off; the updated count is broadcast via `reaction_updated` to the whole room. |
| **Pin / unpin** | **One pinned message per room** | `pin_message` / `unpin_message` SQL ops; the pinned payload is emitted as `pinned_message` event to all participants. |
| **Message deletion** | **Soft delete** | `delete_message` removes the row (or marks it deleted) and emits `message_deleted`. If the deleted message was the pinned one, the server automatically unpins it and broadcasts `pinned_message: null`. |
| **Read receipts** | **`mark_read` event** | Client sends `{room, message_id}`; server records the user’s read cursor and publishes `conversation_read` to the room, so other users see a “read” indicator. |
| **Typing indicators** | **Per‑user per‑room typing state** | Server stores `(sid, room) → username` in `typing_activity`. `user_typing` and `user_stopped_typing` events are emitted, scoped to the room but not to the sender’s own SID (via `skip_sid`). |
| **Friend requests** | **Send, accept, decline** | `create_friend_request` inserts a row; on accept/decline the server emits `friend_requests_updated` to both the requester and the target user, triggering UI refreshes. |
| **Presence** | **Online / offline** | On connect the username is stored in `connected_users[sid]` and `user_sids[username].add(sid)`. On disconnect the entry is removed, `touch_user` updates `last_seen`, and `user_presence` is broadcast with `online: false`. |
| **Room presence** | **List of members in a room** | `room_members[room][sid] = username`; `_publish_room_presence` emits `room_presence` with a sorted usernames list to that room. |
| **Broadcast activities** | **`conversation_activity` payload** | Contains `room`, `sender`, `message_id`, a 120‑char preview of the text (or “Sent an attachment”), and a formatted timestamp (`%I:%M %p`). Sent after every new message or attachment. |
| **Message status** | **Delivered / seen ticks** | Server maintains per‑message delivery/read statuses; `message_status` event pushes an array `{message_id, status}` to the room. |
| **Attachment serving** | **`/api/attachments/<id>`** | Uses Flask’s `send_file` with `BytesIO` of the stored blob, proper `mimetype`, `download_name`, and `X-Content-Type-Options: nosniff`. PDFs are served as attachments; other types inline. |
| **API endpoints (summary)** | (all require JWT unless noted) | <ul><li>POST /api/register</li><li>POST /api/login</li><li>GET /api/users?search=…</li><li>GET /api/profile</li><li>PUT /api/profile (username/bio)</li><li>DELETE /api/profile</li><li>GET /api/conversations</li><li>GET /api/friend-requests</li><li>GET /api/friend-requests/history</li><li>POST /api/friend-requests/<username></li><li>POST /api/friend-requests/<int:id>/<action></li><li>POST /api/direct-messages/<username></li><li>POST /api/group-rooms</li><li>GET /api/messages/<room></li><li>GET /api/pinned/<room></li><li>GET /api/attachments/<int:id></li></ul> |
| **WebSocket events (core)** | `connect` – verify JWT token, store username.<br>`disconnect` – clean up user/room memberships, update last‑seen.<br>`send_message` – persist message + attachments, broadcast `conversation_activity`, `message_status`, and optional `reaction_updated`/`pinned_message`.<br>`mark_read` – record read cursor, emit `conversation_read`.<br>`react_message` – toggle reaction, emit `reaction_updated`.<br>`pin_message` / `unpin_message` – persist pin, emit `pinned_message`.<br>`delete_message` – soft‑delete, possibly unpinned, emit `message_deleted`.<br>`call_signal` – forward offer/answer/candidate for WebRTC calls.<br>`user_typing` / `user_stopped_typing` – typing banner.<br>`friend_requests_updated` – refresh friend‑request UI.<br>`room_presence` / `user_presence` – online/offline lists.<br>`message_status` – delivered/seen ticks.<br>`conversation_read` – read receipts. |
| **Security / rate‑limiting** | JWT token revocation for deleted accounts, CORS whitelist from env vars, token‑auth guard on every mutable route. No per‑route rate‑limiter is built‑in, but the Flask‑Talisman / gunicorn config can sit in front. |
| **Database** | SQLite via `db.py` – tables: `users`, `conversations`, `messages`, `attachments`, `friend_requests`, `pins`, `reactions`. All queries use parameterized statements; migrations are handled by simple `CREATE TABLE IF NOT EXISTS` on first start. |
| **Background housekeeping** | `touch_user(username, last_seen)` called on disconnect to update the `last_seen` column; a periodic (or event‑driven) sweep can prune stale sockets. |

---

*Feel free to copy‑paste any section into your docs, README, or internal knowledge base. The style is intentionally plain‑English so it reads like a human overview rather than raw source code.* 
