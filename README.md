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

