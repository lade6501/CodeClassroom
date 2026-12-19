# CodeClassroom

Realtime classroom coding platform built for 20–30 students:
- **Shareable Invite Link** (`/join/:sessionId`) with zero-friction name entry and persistent `clientToken` reconnection.
- **Passcode-Protected Teacher Portal** (`/create` & `/teacher/:sessionId`) with a Student Roster sidebar, live collaborative editing, editor locking, student spotlighting, and an **End Session** archive button.
- **Toggleable Peer View**: Students only see their own workspace by default; flipping **Peer View: ON** unlocks read-only peer viewing in real time, and flipping it **OFF** immediately revokes active peer Yjs WebSocket connections on the server.
- **Execution Stack**:
  - **C / C++**: Backend queued proxy (`p-queue` concurrency = 4) to [OnlineCompiler.io](https://onlinecompiler.io/free-code-execution-api) (or local `gcc`/`g++` in dev when `ALLOW_LOCAL_COMPILER=true`).
  - **Python**: In-browser WebAssembly via **Pyodide** inside a Web Worker.
  - **JavaScript**: Isolated browser **Web Worker** with 5s timeout guard.
  - **HTML/CSS/JS**: Sandboxed `<iframe srcDoc>`.

## Local Development

1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Optional configuration in `.env`:
   - `TEACHER_PASSCODE`: Passcode required on `/create` (if omitted, a temporary 6-char passcode is printed in the server terminal at startup).
   - `MONGODB_URI`: MongoDB Atlas or local MongoDB connection string (falls back to in-memory storage if left blank).
   - `ONLINECOMPILER_API_KEY`: API key from OnlineCompiler.io for C/C++ execution (or set `ALLOW_LOCAL_COMPILER=true` for local `gcc`/`g++` testing).
3. Install dependencies and start dev servers:
   ```bash
   npm run render-build
   npm run dev
   ```
4. Open `http://localhost:5173`.

## Single-Service Deployment on Render

This repository includes a [render.yaml](render.yaml) Blueprint that builds React (`client/dist`) and serves everything from the single Node.js server:

1. Push the folder to GitHub/GitLab.
2. In Render, click **New + → Blueprint** (or **New Web Service**) and connect your repo.
3. Render automatically picks up:
   - **Build Command:** `npm run render-build`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/health`
4. Set these Environment Variables in Render:
   - `MONGODB_URI`: Your MongoDB Atlas connection string (recommended so sessions survive Render free-tier sleep/restarts).
   - `TEACHER_PASSCODE`: Secret passcode you'll enter on `/create`.
   - `ONLINECOMPILER_API_KEY`: Your OnlineCompiler.io key for C/C++.
   - `ALLOW_LOCAL_COMPILER`: `false`
