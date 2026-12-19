import { Server } from '@hocuspocus/server';
import * as Y from 'yjs';
import { store } from './db.js';

function extractPlainPreview(document) {
  const fileMeta = document.getMap('fileMeta');
  if (fileMeta.size === 0) {
    return document.getText('codemirror').toString();
  }

  const files = [];
  fileMeta.forEach((val, id) => {
    if (val && typeof val === 'object') {
      files.push({ id, name: val.name || id, order: typeof val.order === 'number' ? val.order : 999 });
    }
  });
  files.sort((a, b) => a.order - b.order);

  if (files.length <= 1) {
    const firstKey = files[0]?.id === 'main' || !files[0] ? 'codemirror' : `file:${files[0].id}`;
    return document.getText(firstKey).toString();
  }

  return files
    .map((f) => {
      const key = f.id === 'main' ? 'codemirror' : `file:${f.id}`;
      return `// === ${f.name} ===\n${document.getText(key).toString()}`;
    })
    .join('\n\n');
}
import { isTeacherAuthorizedForSession } from './auth.js';

export function createHocuspocusServer({ onPlainTextChange }) {
  // Throttle live plain-text preview broadcasts to teacher grid (1s per document)
  const pendingPreviewTimers = new Map();

  const hocuspocus = Server.configure({
    debounce: 1000,
    maxDebounce: 4000,
    quiet: true,

    async onAuthenticate(data) {
      const { documentName, token, connection, connectionConfig, context } = data;
      const connCfg = connection || connectionConfig;
      const sepIndex = documentName.indexOf(':');
      if (sepIndex <= 0) {
        throw { reason: 'Invalid document name' };
      }

      const sessionId = documentName.slice(0, sepIndex);
      const ownerId = documentName.slice(sepIndex + 1);

      const session = await store.getSession(sessionId);
      if (!session) {
        throw { reason: 'Session not found' };
      }

      if (!token) {
        throw { reason: 'Authentication token required' };
      }

      // 1. Teacher access: read + write to any student's document in this session
      if (isTeacherAuthorizedForSession(token, session)) {
        if (connCfg) connCfg.readOnly = session.status === 'ended';
        context.role = 'teacher';
        context.sessionId = sessionId;
        context.ownerId = ownerId;
        context.isPeerView = false;
        return { role: 'teacher', sessionId, ownerId, isPeerView: false };
      }

      // 2. Student access
      const student = await store.getParticipantByToken(sessionId, token);
      if (!student) {
        throw { reason: 'Invalid participant token' };
      }

      const isSelf = student.id === ownerId;

      if (isSelf) {
        if (connCfg) connCfg.readOnly = session.status !== 'active';
        context.role = 'student';
        context.participantId = student.id;
        context.sessionId = sessionId;
        context.ownerId = ownerId;
        context.isPeerView = false;
        return {
          role: 'student',
          participantId: student.id,
          sessionId,
          ownerId,
          isPeerView: false,
        };
      }

      // 3. Peer view check (student trying to view another student's document)
      if (!session.allow_peer_view) {
        throw { reason: 'Peer view is currently disabled by the teacher' };
      }

      // Strictly read-only at the Yjs protocol level
      if (connCfg) connCfg.readOnly = true;
      context.role = 'student';
      context.participantId = student.id;
      context.sessionId = sessionId;
      context.ownerId = ownerId;
      context.isPeerView = true;

      return {
        role: 'student',
        participantId: student.id,
        sessionId,
        ownerId,
        isPeerView: true,
      };
    },

    async onLoadDocument({ document, documentName }) {
      const sepIndex = documentName.indexOf(':');
      const sessionId = documentName.slice(0, sepIndex);
      const ownerId = documentName.slice(sepIndex + 1);

      const existing = await store.getDocument(documentName);
      if (existing?.ydoc_state) {
        Y.applyUpdate(document, existing.ydoc_state);
        return document;
      }

      // Initialize new student document with session starter code
      const session = await store.getSession(sessionId);
      const yText = document.getText('codemirror');
      if (session?.starter_code && yText.length === 0) {
        yText.insert(0, session.starter_code);
      }

      const encoded = Y.encodeStateAsUpdate(document);
      await store.saveDocumentState({
        docKey: documentName,
        sessionId,
        ownerId,
        ydocState: encoded,
        plainText: yText.toString(),
      });

      return document;
    },

    async onChange({ document, documentName }) {
      if (!onPlainTextChange) return;
      const sepIndex = documentName.indexOf(':');
      const sessionId = documentName.slice(0, sepIndex);
      const ownerId = documentName.slice(sepIndex + 1);

      if (pendingPreviewTimers.has(documentName)) return;

      const timer = setTimeout(() => {
        pendingPreviewTimers.delete(documentName);
        const plainText = extractPlainPreview(document);
        onPlainTextChange(sessionId, ownerId, plainText);
      }, 600);
      pendingPreviewTimers.set(documentName, timer);
    },

    async onStoreDocument({ document, documentName }) {
      const sepIndex = documentName.indexOf(':');
      const sessionId = documentName.slice(0, sepIndex);
      const ownerId = documentName.slice(sepIndex + 1);

      const ydocState = Y.encodeStateAsUpdate(document);
      const plainText = extractPlainPreview(document);

      await store.saveDocumentState({
        docKey: documentName,
        sessionId,
        ownerId,
        ydocState,
        plainText,
      });
    },
  });

  function revokePeerConnections(sessionId) {
    for (const [docName, doc] of hocuspocus.documents.entries()) {
      if (!docName.startsWith(`${sessionId}:`)) continue;
      for (const conn of doc.getConnections()) {
        if (conn.context?.isPeerView) {
          conn.close({ code: 4003, reason: 'Peer view disabled by teacher' });
        }
      }
    }
  }

  function updateSessionReadOnly(sessionId, locked, includeTeacher = false) {
    for (const [docName, doc] of hocuspocus.documents.entries()) {
      if (!docName.startsWith(`${sessionId}:`)) continue;
      for (const conn of doc.getConnections()) {
        if (includeTeacher || (conn.context?.role === 'student' && !conn.context?.isPeerView)) {
          conn.readOnly = locked;
        }
      }
    }
  }

  return { hocuspocus, revokePeerConnections, updateSessionReadOnly };
}
