Reishi

A lightweight, full-stack web application designed for [briefly describe core purpose, e.g., real-time collaboration / task tracking / analytics].

Features

• User Authentication: Secure account registration and login flow.
• Interactive Dashboard: Clean, responsive interface built for fast navigation.
• REST API & Real-Time Updates: Seamless data syncing between the client and server.

Tech Stack

• Frontend: React, Vite
• Backend: Python, Flask
• Database: MySQL

Getting Started

Quick start (Linux x86_64)

Run one command from the repo root:

```bash
./dev.sh
```

On the first run, it downloads a private MariaDB server into `.local/`, creates the database, installs the Python packages, writes `backend/.env` with local settings, and starts the backend on port 5000 and the frontend on port 3000. Open http://localhost:3000. Press Ctrl+C to stop the backend and frontend. The first run needs internet access. To start only the database later, run `./dev.sh` again; it reuses the data in `.local/`.

Manual setup (any system with your own MySQL server)

1. Configure MySQL

Start your MySQL server, then create the application database in MySQL Workbench:

```sql
CREATE DATABASE chat_app CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

Copy `backend/.env.example` to `backend/.env` and set `DB_HOST`, `DB_PORT`, `DB_USER`, and `DB_PASSWORD` to the values used by your MySQL Workbench connection. For a local server, the host and port are commonly `127.0.0.1` and `3306`. Keep `backend/.env` private. The backend creates its tables when it starts.

MySQL Workbench is the database client. The app connects to the MySQL Server configured in Workbench; both will see the same `chat_app` schema when using the same server and credentials.

2. Start the Backend

bash
cd backend
pip install -r requirements.txt
python app.py
Use code with caution.

3. Start the Frontend

bash
cd frontend
npm install
npm run dev
Use code with caution.

Desktop app (Windows, macOS, Linux)

The `frontend/src-tauri` folder wraps the same React app as a native desktop window with Tauri 2. The window loads the app, and the app talks to the Flask backend. By default a desktop build uses `http://127.0.0.1:5000` as the backend address. Set `VITE_API_URL` to use another backend address. The backend allows cross-origin requests by default. To limit them, set `CORS_ALLOWED_ORIGINS` in `backend/.env` (for example `tauri://localhost,http://tauri.localhost`).

Build on your computer (needs Rust, Node.js, and the Tauri system packages for your OS):

```bash
cd frontend
npm install
npm run tauri build
```

The installers are in `frontend/src-tauri/target/release/bundle/`.

Build for all systems on GitHub:

1. Open the Actions tab on GitHub and run the "Desktop builds" workflow. It builds a Linux `.deb` and `.AppImage`, a macOS universal `.dmg`, and a Windows `.exe` installer. Download them from the workflow run artifacts.
2. To publish a draft release with all installers, push a version tag, for example `git tag v0.1.0 && git push origin v0.1.0`.

Desktop build credentials (GitHub repository settings > Secrets and variables > Actions):

- `VITE_API_URL` (variable or secret): backend base URL for the desktop app, for example `https://chat.example.com`.
- `APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY`, `APPLE_ID`, `APPLE_PASSWORD`, `APPLE_TEAM_ID` (secrets): optional. Sign and notarize the macOS app.
- `TAURI_SIGNING_PRIVATE_KEY`, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` (secrets): optional. Sign Tauri updates.

The workflow builds unsigned installers when you do not add signing secrets. On macOS, users must right-click the app and choose Open the first time.

