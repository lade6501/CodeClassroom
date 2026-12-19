import 'dotenv/config';
import http from 'node:http';
import crypto from 'node:crypto';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { store } from './db.js';
import {
  hashPassword,
  verifyPassword,
  signTeacherAuthToken,
  verifyTeacherAuthToken,
  isTeacherAuthorizedForSession,
} from './auth.js';
import { createHocuspocusServer } from './hocuspocus.js';
import { createControlHub } from './control.js';
import { executeCode } from './execute.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
// Load root .env if present
import dotenv from 'dotenv';
dotenv.config({ path: resolve(__dirname, '../../.env') });

const DEFAULT_STARTER_CODE = {
  c: `#include <stdio.h>

int main() {
    printf("Hello, Classroom!\\n");
    return 0;
}
`,
  cpp: `#include <iostream>
using namespace std;

int main() {
    cout << "Hello, Classroom!" << endl;
    return 0;
}
`,
  python: `def greet(name):
    print(f"Hello, {name}!")

greet("Classroom")
`,
  js: `function greet(name) {
  console.log(\`Hello, \${name}!\`);
}

greet("Classroom");
`,
  web: `<!DOCTYPE html>
<html>
<head>
  <style>
    body { font-family: system-ui; padding: 2rem; background: #0f172a; color: #f8fafc; }
    button { padding: 0.6rem 1.2rem; border-radius: 8px; border: none; background: #38bdf8; cursor: pointer; font-weight: 600; }
  </style>
</head>
<body>
  <h1>Hello, Classroom!</h1>
  <button onclick="document.querySelector('h1').textContent = 'Clicked!'">Click me</button>
</body>
</html>
`,
};

function generateRoomId() {
  return crypto.randomBytes(4).toString('hex');
}

function generateSecret() {
  return crypto.randomBytes(18).toString('hex');
}

function resolveTeacherPasscode() {
  const configured = process.env.TEACHER_PASSCODE?.trim();
  if (configured) {
    return { code: configured, generated: false };
  }
  return { code: crypto.randomBytes(3).toString('hex').toUpperCase(), generated: true };
}

function verifyPasscode(input, expected) {
  if (typeof input !== 'string' || typeof expected !== 'string') return false;
  const a = Buffer.from(input, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function main() {
  await store.init();
  const teacherPasscode = resolveTeacherPasscode();

  const app = express();
  app.set('trust proxy', 1);
  app.use(cors());
  app.use(express.json({ limit: '256kb' }));

  let controlHub = null;

  const { hocuspocus, revokePeerConnections, updateSessionReadOnly } = createHocuspocusServer({
    onPlainTextChange: (sessionId, ownerId, plainText) => {
      controlHub?.broadcastPlainTextUpdate(sessionId, ownerId, plainText);
    },
  });

  controlHub = createControlHub({
    revokePeerConnections,
    updateSessionReadOnly,
  });

  // --- REST API ---

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, storage: store.useMemory ? 'memory' : 'mongodb' });
  });

  function getBearerTeacher(req) {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    return verifyTeacherAuthToken(token);
  }

  // --- Teacher Auth & Past Sessions ---

  app.post('/api/teacher/register', async (req, res) => {
    try {
      const passcode = String(req.body?.passcode || '').trim();
      if (!verifyPasscode(passcode, teacherPasscode.code)) {
        return res.status(403).json({ error: 'Invalid teacher passcode.' });
      }

      const name = String(req.body?.name || '').trim().slice(0, 60);
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');

      if (!name || !email || !email.includes('@')) {
        return res.status(400).json({ error: 'Please enter a valid name and email.' });
      }
      if (password.length < 6) {
        return res.status(400).json({ error: 'Password must be at least 6 characters.' });
      }

      const existing = await store.getTeacherByEmail(email);
      if (existing) {
        return res.status(409).json({ error: 'An account with this email already exists.' });
      }

      const teacher = await store.createTeacher({
        id: crypto.randomUUID(),
        email,
        name,
        passwordHash: hashPassword(password),
      });

      const token = signTeacherAuthToken(teacher);
      res.status(201).json({
        token,
        teacher: { id: teacher.id, email: teacher.email, name: teacher.name },
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/teacher/login', async (req, res) => {
    try {
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');

      const teacher = await store.getTeacherByEmail(email);
      if (!teacher || !verifyPassword(password, teacher.password_hash)) {
        return res.status(401).json({ error: 'Invalid email or password.' });
      }

      const token = signTeacherAuthToken(teacher);
      res.json({
        token,
        teacher: { id: teacher.id, email: teacher.email, name: teacher.name },
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/teacher/me', async (req, res) => {
    const claims = getBearerTeacher(req);
    if (!claims) {
      return res.status(401).json({ error: 'Not signed in' });
    }
    const teacher = await store.getTeacherById(claims.id);
    if (!teacher) {
      return res.status(401).json({ error: 'Teacher account not found' });
    }
    res.json({ teacher: { id: teacher.id, email: teacher.email, name: teacher.name } });
  });

  app.get('/api/teacher/sessions', async (req, res) => {
    try {
      const claims = getBearerTeacher(req);
      if (!claims) {
        return res.status(401).json({ error: 'Please sign in as a teacher' });
      }
      const sessions = await store.getTeacherSessions(claims.id);
      res.json({ sessions });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // Create a new classroom session (authenticated teacher OR valid teacher passcode)
  app.post('/api/sessions', async (req, res) => {
    try {
      const claims = getBearerTeacher(req);
      if (!claims) {
        const provided = String(req.body?.passcode || '').trim();
        if (!verifyPasscode(provided, teacherPasscode.code)) {
          return res.status(401).json({ error: 'Please sign in as a teacher first.' });
        }
      }

      const title = String(req.body?.title || 'Untitled Coding Lab').trim().slice(0, 80);
      const language = ['c', 'cpp', 'python', 'js', 'web'].includes(req.body?.language)
        ? req.body.language
        : 'c';
      const starterCode =
        typeof req.body?.starterCode === 'string' && req.body.starterCode.length > 0
          ? req.body.starterCode
          : DEFAULT_STARTER_CODE[language];

      const session = await store.createSession({
        id: generateRoomId(),
        title,
        language,
        teacher_id: claims?.id ?? null,
        teacher_token: generateSecret(),
        starter_code: starterCode,
        allow_peer_view: false,
        status: 'active',
      });

      res.status(201).json({
        sessionId: session.id,
        teacherToken: session.teacher_token,
        title: session.title,
        language: session.language,
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.delete('/api/sessions/:id', async (req, res) => {
    try {
      const claims = getBearerTeacher(req);
      if (!claims) return res.status(401).json({ error: 'Unauthorized' });

      const session = await store.getSession(req.params.id);
      if (!session) return res.status(404).json({ error: 'Session not found' });
      if (session.teacher_id !== claims.id) {
        return res.status(403).json({ error: 'Forbidden' });
      }

      await store.deleteSession(session.id);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // Public session info (never leaks teacher_token)
  app.get('/api/sessions/:id', async (req, res) => {
    const session = await store.getSession(req.params.id);
    if (!session) {
      return res.status(404).json({ error: 'Classroom session not found' });
    }
    res.json({
      id: session.id,
      title: session.title,
      language: session.language,
      allowPeerView: session.allow_peer_view,
      status: session.status,
    });
  });

  // Student joins via link + displayName + persistent clientToken
  app.post('/api/sessions/:id/join', async (req, res) => {
    try {
      const session = await store.getSession(req.params.id);
      if (!session) {
        return res.status(404).json({ error: 'Classroom session not found' });
      }

      const displayName = String(req.body?.displayName || '').trim().slice(0, 40);
      if (!displayName) {
        return res.status(400).json({ error: 'Please enter your name' });
      }

      const clientToken =
        typeof req.body?.clientToken === 'string' && req.body.clientToken.length >= 12
          ? req.body.clientToken
          : generateSecret();

      const existing = await store.getParticipantByToken(session.id, clientToken);
      if (session.status === 'ended' && !existing) {
        return res.status(410).json({ error: 'This classroom session has ended.' });
      }

      const student = await store.upsertStudent({
        id: crypto.randomUUID(),
        sessionId: session.id,
        displayName,
        clientToken,
      });

      // Notify teacher & classmates if a new student joined
      controlHub.broadcastToSession(session.id, {
        type: 'PARTICIPANT_JOINED',
        student: {
          id: student.id,
          displayName: student.display_name,
          isOnline: student.is_online,
          preview: session.starter_code,
        },
      });

      res.json({
        participantId: student.id,
        displayName: student.display_name,
        clientToken: student.client_token,
        session: {
          id: session.id,
          title: session.title,
          language: session.language,
          allowPeerView: session.allow_peer_view,
          status: session.status,
        },
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // Proxied C / C++ execution (queued for OnlineCompiler.io 4-concurrency limit)
  app.post('/api/execute', async (req, res) => {
    try {
      const { sessionId, token, language, code, input } = req.body || {};
      const session = await store.getSession(sessionId);
      if (!session) {
        return res.status(404).json({ error: 'Session not found' });
      }
      if (session.status === 'ended') {
        return res.status(403).json({ error: 'This session has ended.' });
      }

      let clientKey = null;
      if (isTeacherAuthorizedForSession(token, session)) {
        clientKey = `teacher:${sessionId}`;
      } else {
        if (session.status !== 'active') {
          return res.status(403).json({ error: 'Execution is disabled while the session is locked.' });
        }
        const student = await store.getParticipantByToken(sessionId, token);
        if (!student) {
          return res.status(403).json({ error: 'Unauthorized' });
        }
        clientKey = `student:${student.id}`;
      }

      const result = await executeCode({
        language: language || session.language,
        code,
        input,
        clientKey,
      });
      res.json(result);
    } catch (err) {
      res.status(err.statusCode || 400).json({ error: err.message });
    }
  });

  // Serve built frontend in production if client/dist exists
  const clientDist = resolve(__dirname, '../../client/dist');
  if (existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        return res.status(404).json({ error: 'API route not found' });
      }
      res.sendFile(join(clientDist, 'index.html'));
    });
  }

  const httpServer = http.createServer(app);

  const { WebSocketServer } = await import('ws');
  const hocuspocusWss = new WebSocketServer({ noServer: true });
  hocuspocusWss.on('connection', (ws, request) => {
    hocuspocus.handleConnection(ws, request);
  });

  // Route WebSocket upgrades between Control Plane (/ws/control) and Yjs Hocuspocus (/ws/doc)
  httpServer.on('upgrade', (request, socket, head) => {
    const pathname = new URL(request.url, 'http://localhost').pathname;

    if (pathname === '/ws/control') {
      controlHub.controlWss.handleUpgrade(request, socket, head, (ws) => {
        controlHub.controlWss.emit('connection', ws, request);
      });
      return;
    }

    if (pathname === '/ws/doc' || pathname.startsWith('/ws/doc/')) {
      hocuspocusWss.handleUpgrade(request, socket, head, (ws) => {
        hocuspocusWss.emit('connection', ws, request);
      });
      return;
    }

    socket.destroy();
  });

  const port = Number(process.env.PORT) || 4000;
  httpServer.listen(port, () => {
    console.log(`[server] CodeClassroom listening on http://localhost:${port}`);
    if (teacherPasscode.generated) {
      console.log(
        `[auth] Temporary Teacher Passcode: ${teacherPasscode.code} (set TEACHER_PASSCODE in .env to customize)`
      );
    } else {
      console.log('[auth] Using TEACHER_PASSCODE from .env');
    }
  });

  // Flush pending Yjs updates and close DB cleanly when Render redeploys/stops
  const shutdown = async () => {
    try {
      await hocuspocus.destroy();
      await store.close();
    } finally {
      httpServer.close(() => process.exit(0));
      setTimeout(() => process.exit(0), 3000).unref();
    }
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((err) => {
  console.error('[server] Fatal startup error:', err);
  process.exit(1);
});
