import crypto from 'node:crypto';
import { WebSocketServer } from 'ws';
import { store } from './db.js';
import { isTeacherAuthorizedForSession } from './auth.js';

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

  function formatQuestionsForClient(session, role, participantId) {
    const raw = Array.isArray(session.questions) ? session.questions : [];
    return raw.map((q) => {
      if (q.type !== 'mcq') {
        if (role === 'teacher') {
          return {
            id: q.id,
            type: 'code',
            title: q.title,
            prompt: q.prompt,
            sampleInput: q.sampleInput || '',
            expectedOutput: q.expectedOutput || '',
            starterCode: q.starterCode || '',
            solutionCode: q.solutionCode || '',
            revealed: Boolean(q.revealed),
          };
        }
        return {
          id: q.id,
          type: 'code',
          title: q.title,
          prompt: q.prompt,
          sampleInput: q.sampleInput || '',
          expectedOutput: q.expectedOutput || '',
          starterCode: q.starterCode || '',
          revealed: Boolean(q.revealed),
          ...(q.revealed ? { solutionCode: q.solutionCode || '' } : {}),
        };
      }

      const answers = q.answers || {};
      const counts = [0, 0, 0, 0];
      for (const idx of Object.values(answers)) {
        if (Number.isInteger(idx) && idx >= 0 && idx < 4) {
          counts[idx] += 1;
        }
      }

      if (role === 'teacher') {
        return {
          id: q.id,
          type: 'mcq',
          title: q.title,
          codeSnippet: q.codeSnippet || '',
          options: q.options || [],
          correctIndex: q.correctIndex,
          explanation: q.explanation || '',
          revealed: Boolean(q.revealed),
          optionCounts: counts,
          totalResponses: Object.keys(answers).length,
        };
      }

      const myAnswer = participantId && participantId in answers ? answers[participantId] : null;
      return {
        id: q.id,
        type: 'mcq',
        title: q.title,
        codeSnippet: q.codeSnippet || '',
        options: q.options || [],
        revealed: Boolean(q.revealed),
        myAnswer,
        ...(q.revealed
          ? {
              correctIndex: q.correctIndex,
              explanation: q.explanation || '',
              optionCounts: counts,
              totalResponses: Object.keys(answers).length,
            }
          : {}),
      };
    });
  }

  function broadcastQuestions(session) {
    const room = rooms.get(session.id);
    if (!room) return;
    for (const client of room) {
      sendJson(client.ws, {
        type: 'QUESTIONS_UPDATED',
        activeQuestionId: session.active_question_id ?? null,
        questions: formatQuestionsForClient(session, client.role, client.participantId),
      });
    }
  }

  async function buildSessionState(sessionId, role, participantId) {
    const session = await store.getSession(sessionId);
    if (!session) return null;

    const includePreviews = role === 'teacher';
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
        activeQuestionId: session.active_question_id ?? null,
      },
      questions: formatQuestionsForClient(session, role, participantId),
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

    if (isTeacherAuthorizedForSession(token, session)) {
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
    const initialState = await buildSessionState(sessionId, role, participant?.id ?? null);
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

      if (role === 'student') {
        if (msg.type === 'SUBMIT_MCQ_ANSWER') {
          const sessionNow = await store.getSession(sessionId);
          if (!sessionNow || sessionNow.status === 'ended') return;

          const optionIndex = Number(msg.optionIndex);
          if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex > 3) return;

          const questions = Array.isArray(sessionNow.questions) ? [...sessionNow.questions] : [];
          const targetIdx = questions.findIndex(
            (q) => q.id === msg.questionId && q.type === 'mcq'
          );
          if (targetIdx === -1 || questions[targetIdx].revealed) return;

          const updatedQ = {
            ...questions[targetIdx],
            answers: { ...(questions[targetIdx].answers || {}), [participant.id]: optionIndex },
          };
          questions[targetIdx] = updatedQ;

          const updatedSession = await store.updateSession(sessionId, { questions });
          if (updatedSession) broadcastQuestions(updatedSession);
        }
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
      } else if (msg.type === 'ADD_QUESTION') {
        const sessionNow = await store.getSession(sessionId);
        if (!sessionNow || sessionNow.status === 'ended') return;

        const qInput = msg.question || {};
        const type = qInput.type === 'mcq' ? 'mcq' : 'code';
        const title = String(qInput.title || '').trim().slice(0, 140);
        if (!title) return;

        const newQuestion =
          type === 'mcq'
            ? {
                id: crypto.randomUUID(),
                type: 'mcq',
                title,
                codeSnippet: String(qInput.codeSnippet || '').slice(0, 4000),
                options: Array.isArray(qInput.options)
                  ? qInput.options.slice(0, 4).map((o) => String(o || '').trim().slice(0, 200))
                  : ['', '', '', ''],
                correctIndex: Math.min(3, Math.max(0, Number(qInput.correctIndex) || 0)),
                explanation: String(qInput.explanation || '').trim().slice(0, 500),
                revealed: false,
                answers: {},
                createdAt: new Date(),
              }
            : {
                id: crypto.randomUUID(),
                type: 'code',
                title,
                prompt: String(qInput.prompt || '').trim().slice(0, 3000),
                sampleInput: String(qInput.sampleInput || '').slice(0, 1000),
                expectedOutput: String(qInput.expectedOutput || '').slice(0, 1000),
                starterCode: String(qInput.starterCode || '').slice(0, 8000),
                solutionCode: String(qInput.solutionCode || '').slice(0, 8000),
                revealed: false,
                createdAt: new Date(),
              };

        const questions = [...(Array.isArray(sessionNow.questions) ? sessionNow.questions : []), newQuestion];
        const updatedSession = await store.updateSession(sessionId, {
          questions,
          active_question_id: newQuestion.id,
        });
        if (updatedSession) broadcastQuestions(updatedSession);
      } else if (msg.type === 'DELETE_QUESTION') {
        const sessionNow = await store.getSession(sessionId);
        if (!sessionNow) return;
        const questions = (sessionNow.questions || []).filter((q) => q.id !== msg.questionId);
        const activeId =
          sessionNow.active_question_id === msg.questionId
            ? questions[questions.length - 1]?.id ?? null
            : sessionNow.active_question_id;

        const updatedSession = await store.updateSession(sessionId, {
          questions,
          active_question_id: activeId,
        });
        if (updatedSession) broadcastQuestions(updatedSession);
      } else if (msg.type === 'SET_ACTIVE_QUESTION') {
        const sessionNow = await store.getSession(sessionId);
        if (!sessionNow) return;
        const exists = (sessionNow.questions || []).some((q) => q.id === msg.questionId);
        const updatedSession = await store.updateSession(sessionId, {
          active_question_id: exists ? msg.questionId : null,
        });
        if (updatedSession) broadcastQuestions(updatedSession);
      } else if (msg.type === 'REVEAL_MCQ_ANSWER' || msg.type === 'REVEAL_ANSWER') {
        const sessionNow = await store.getSession(sessionId);
        if (!sessionNow) return;
        const questions = (sessionNow.questions || []).map((q) =>
          q.id === msg.questionId
            ? { ...q, revealed: Boolean(msg.revealed) }
            : q
        );
        const updatedSession = await store.updateSession(sessionId, { questions });
        if (updatedSession) broadcastQuestions(updatedSession);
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
