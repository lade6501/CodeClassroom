import { WebSocketServer } from 'ws';
import { store } from './db.js';

/**
 * Plane A: Control WebSocket (/ws/control)
 * Handles room metadata, live peer-view toggle broadcasts, session locking,
 * participant presence, and throttled code previews for the teacher grid.
 */
export function createControlHub({ revokePeerConnections, updateSessionReadOnly }) {
  const wss = new WebSocketServer({ noServer: true });
  // sessionId -> Set<{ ws, role, participantId }>
  const rooms = new Map();

  function getRoom(sessionId) {
    if (!rooms.has(sessionId)) {
      rooms.set(sessionId, new Set());
    }
    return rooms.get(sessionId);
  }

  function sendJson(ws, payload) {
    if (ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  function broadcastToSession(sessionId, payload, filterFn = null) {
    const room = rooms.get(sessionId);
    if (!room) return;
    const message = JSON.stringify(payload);
    for (const client of room) {
      if (filterFn && !filterFn(client)) continue;
      if (client.ws.readyState === client.ws.OPEN) {
        client.ws.send(message);
      }
    }
  }

  async function buildSessionState(sessionId, includePreviews) {
    const session = await store.getSession(sessionId);
    if (!session) return null;

    const students = await store.getSessionStudents(sessionId);
    const docs = includePreviews ? await store.getSessionDocuments(sessionId) : [];
    const previewMap = new Map(docs.map((d) => [d.owner_id, d.plain_text]));

    return {
      type: 'SESSION_STATE',
      session: {
        id: session.id,
        title: session.title,
        language: session.language,
        allowPeerView: session.allow_peer_view,
        status: session.status,
        spotlightStudentId: session.spotlight_student_id ?? null,
        starterCode: session.starter_code,
      },
      students: students.map((s) => ({
        id: s.id,
        displayName: s.display_name,
        isOnline: s.is_online,
        ...(includePreviews ? { preview: previewMap.get(s.id) ?? session.starter_code } : {}),
      })),
    };
  }

  wss.on('connection', async (ws, req) => {
    const url = new URL(req.url, 'http://localhost');
    const sessionId = url.searchParams.get('sessionId');
    const token = url.searchParams.get('token');

    if (!sessionId || !token) {
      ws.close(4001, 'Missing sessionId or token');
      return;
    }

    const session = await store.getSession(sessionId);
    if (!session) {
      ws.close(4004, 'Session not found');
      return;
    }

    let role = null;
    let participant = null;

    if (token === session.teacher_token) {
      role = 'teacher';
    } else {
      participant = await store.getParticipantByToken(sessionId, token);
      if (!participant) {
        ws.close(4003, 'Invalid token');
        return;
      }
      role = 'student';
      await store.setParticipantOnline(participant.id, true);
    }

    const clientEntry = {
      ws,
      role,
      participantId: participant?.id ?? null,
      displayName: participant?.display_name ?? 'Teacher',
    };

    const room = getRoom(sessionId);
    room.add(clientEntry);

    // Send full initial state to this client
    const initialState = await buildSessionState(sessionId, role === 'teacher');
    sendJson(ws, initialState);

    // Notify room if a student came online
    if (role === 'student') {
      broadcastToSession(sessionId, {
        type: 'PARTICIPANT_STATUS',
        student: {
          id: participant.id,
          displayName: participant.display_name,
          isOnline: true,
        },
      });
    }

    ws.on('message', async (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }

      if (role !== 'teacher') {
        return;
      }

      if (msg.type === 'TOGGLE_PEER_VIEW') {
        const sessionNow = await store.getSession(sessionId);
        if (sessionNow?.status === 'ended') return;

        const allowPeerView = Boolean(msg.allowPeerView);
        await store.updateSession(sessionId, { allow_peer_view: allowPeerView });

        broadcastToSession(sessionId, {
          type: 'PEER_VIEW_UPDATED',
          allowPeerView,
        });

        // Immediately revoke active peer Yjs sockets when turned off
        if (!allowPeerView) {
          revokePeerConnections(sessionId);
        }
      } else if (msg.type === 'SET_STATUS') {
        const status =
          msg.status === 'ended'
            ? 'ended'
            : msg.status === 'locked'
            ? 'locked'
            : 'active';

        const patch = status === 'ended' ? { status, allow_peer_view: false } : { status };
        await store.updateSession(sessionId, patch);

        broadcastToSession(sessionId, {
          type: 'SESSION_STATUS_UPDATED',
          status,
        });

        if (status === 'ended') {
          broadcastToSession(sessionId, {
            type: 'PEER_VIEW_UPDATED',
            allowPeerView: false,
          });
          revokePeerConnections(sessionId);
          updateSessionReadOnly(sessionId, true, true);
        } else {
          updateSessionReadOnly(sessionId, status !== 'active', false);
        }
      } else if (msg.type === 'SPOTLIGHT_STUDENT') {
        const spotlightStudentId = msg.studentId || null;
        await store.updateSession(sessionId, { spotlight_student_id: spotlightStudentId });

        broadcastToSession(sessionId, {
          type: 'SPOTLIGHT_UPDATED',
          spotlightStudentId,
        });
      }
    });

    ws.on('close', async () => {
      room.delete(clientEntry);
      if (role === 'student' && participant) {
        // Check if student still has another open tab in same room
        const stillConnected = Array.from(room).some(
          (c) => c.participantId === participant.id
        );
        if (!stillConnected) {
          await store.setParticipantOnline(participant.id, false);
          broadcastToSession(sessionId, {
            type: 'PARTICIPANT_STATUS',
            student: {
              id: participant.id,
              displayName: participant.display_name,
              isOnline: false,
            },
          });
        }
      }
    });
  });

  function broadcastPlainTextUpdate(sessionId, ownerId, plainText) {
    broadcastToSession(
      sessionId,
      {
        type: 'DOC_PREVIEW_UPDATED',
        ownerId,
        plainText,
      },
      (client) => client.role === 'teacher'
    );
  }

  return { controlWss: wss, broadcastPlainTextUpdate, broadcastToSession };
}
