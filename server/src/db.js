import { MongoClient, Binary } from 'mongodb';

/**
 * Persistence layer supporting MongoDB (primary) with automatic in-memory fallback
 * when MONGODB_URI is not configured yet.
 */
class DataStore {
  constructor() {
    this.client = null;
    this.db = null;
    this.useMemory = false;

    // In-memory fallback stores
    this.memSessions = new Map();
    this.memParticipants = new Map(); // id -> participant
    this.memDocuments = new Map(); // doc_key -> document
  }

  async init() {
    const uri = process.env.MONGODB_URI?.trim();
    const dbName = process.env.MONGODB_DB_NAME?.trim() || 'code_classroom';

    if (!uri) {
      this.useMemory = true;
      console.warn(
        '[db] MONGODB_URI is empty — running with IN-MEMORY storage (data resets on server restart). Set MONGODB_URI in .env to persist to MongoDB.'
      );
      return;
    }

    this.client = new MongoClient(uri);
    await this.client.connect();
    this.db = this.client.db(dbName);

    // Ensure indexes
    await Promise.all([
      this.db.collection('sessions').createIndex({ id: 1 }, { unique: true }),
      this.db
        .collection('participants')
        .createIndex({ session_id: 1, client_token: 1 }, { unique: true }),
      this.db.collection('participants').createIndex({ id: 1 }, { unique: true }),
      this.db.collection('documents').createIndex({ doc_key: 1 }, { unique: true }),
      this.db.collection('documents').createIndex({ session_id: 1 }),
    ]);

    console.log(`[db] Connected to MongoDB (${dbName})`);
  }

  // --- Sessions ---

  async createSession(session) {
    const doc = {
      id: session.id,
      title: session.title,
      language: session.language,
      teacher_token: session.teacher_token,
      starter_code: session.starter_code ?? '',
      allow_peer_view: Boolean(session.allow_peer_view),
      status: session.status ?? 'active', // 'active' | 'locked' | 'ended'
      spotlight_student_id: null,
      questions: [],
      active_question_id: null,
      created_at: new Date(),
    };

    if (this.useMemory) {
      this.memSessions.set(doc.id, doc);
      return doc;
    }

    await this.db.collection('sessions').insertOne({ ...doc });
    return doc;
  }

  async getSession(sessionId) {
    if (this.useMemory) {
      return this.memSessions.get(sessionId) ?? null;
    }
    return this.db.collection('sessions').findOne({ id: sessionId }, { projection: { _id: 0 } });
  }

  async updateSession(sessionId, patch) {
    if (this.useMemory) {
      const existing = this.memSessions.get(sessionId);
      if (!existing) return null;
      const updated = { ...existing, ...patch };
      this.memSessions.set(sessionId, updated);
      return updated;
    }

    const res = await this.db.collection('sessions').findOneAndUpdate(
      { id: sessionId },
      { $set: patch },
      { returnDocument: 'after', projection: { _id: 0 } }
    );
    return res ?? null;
  }

  // --- Participants ---

  async upsertStudent({ id, sessionId, displayName, clientToken }) {
    if (this.useMemory) {
      for (const p of this.memParticipants.values()) {
        if (p.session_id === sessionId && p.client_token === clientToken) {
          p.display_name = displayName;
          p.last_seen_at = new Date();
          return p;
        }
      }
      const created = {
        id,
        session_id: sessionId,
        display_name: displayName,
        role: 'student',
        client_token: clientToken,
        is_online: false,
        last_seen_at: new Date(),
      };
      this.memParticipants.set(created.id, created);
      return created;
    }

    const existing = await this.db
      .collection('participants')
      .findOne({ session_id: sessionId, client_token: clientToken }, { projection: { _id: 0 } });

    if (existing) {
      await this.db.collection('participants').updateOne(
        { id: existing.id },
        { $set: { display_name: displayName, last_seen_at: new Date() } }
      );
      return { ...existing, display_name: displayName };
    }

    const created = {
      id,
      session_id: sessionId,
      display_name: displayName,
      role: 'student',
      client_token: clientToken,
      is_online: false,
      last_seen_at: new Date(),
    };
    await this.db.collection('participants').insertOne({ ...created });
    return created;
  }

  async getParticipantByToken(sessionId, clientToken) {
    if (this.useMemory) {
      for (const p of this.memParticipants.values()) {
        if (p.session_id === sessionId && p.client_token === clientToken) {
          return p;
        }
      }
      return null;
    }
    return this.db
      .collection('participants')
      .findOne({ session_id: sessionId, client_token: clientToken }, { projection: { _id: 0 } });
  }

  async getParticipantById(participantId) {
    if (this.useMemory) {
      return this.memParticipants.get(participantId) ?? null;
    }
    return this.db
      .collection('participants')
      .findOne({ id: participantId }, { projection: { _id: 0 } });
  }

  async getSessionStudents(sessionId) {
    if (this.useMemory) {
      return Array.from(this.memParticipants.values())
        .filter((p) => p.session_id === sessionId && p.role === 'student')
        .sort((a, b) => a.display_name.localeCompare(b.display_name));
    }
    return this.db
      .collection('participants')
      .find({ session_id: sessionId, role: 'student' }, { projection: { _id: 0, client_token: 0 } })
      .sort({ display_name: 1 })
      .toArray();
  }

  async setParticipantOnline(participantId, isOnline) {
    if (!participantId) return;
    const now = new Date();
    if (this.useMemory) {
      const p = this.memParticipants.get(participantId);
      if (p) {
        p.is_online = isOnline;
        p.last_seen_at = now;
      }
      return;
    }
    await this.db
      .collection('participants')
      .updateOne({ id: participantId }, { $set: { is_online: isOnline, last_seen_at: now } });
  }

  // --- Documents (Yjs binary state + debounced plain text) ---

  async getDocument(docKey) {
    if (this.useMemory) {
      return this.memDocuments.get(docKey) ?? null;
    }
    const doc = await this.db
      .collection('documents')
      .findOne({ doc_key: docKey }, { projection: { _id: 0 } });
    if (!doc) return null;

    // Normalize MongoDB Binary to Uint8Array
    let ydocState = null;
    if (doc.ydoc_state instanceof Binary) {
      ydocState = new Uint8Array(doc.ydoc_state.buffer);
    } else if (doc.ydoc_state) {
      ydocState = new Uint8Array(doc.ydoc_state);
    }
    return { ...doc, ydoc_state: ydocState };
  }

  async saveDocumentState({ docKey, sessionId, ownerId, ydocState, plainText }) {
    const now = new Date();
    if (this.useMemory) {
      this.memDocuments.set(docKey, {
        doc_key: docKey,
        session_id: sessionId,
        owner_id: ownerId,
        ydoc_state: ydocState ? new Uint8Array(ydocState) : null,
        plain_text: plainText ?? '',
        updated_at: now,
      });
      return;
    }

    await this.db.collection('documents').updateOne(
      { doc_key: docKey },
      {
        $set: {
          session_id: sessionId,
          owner_id: ownerId,
          ydoc_state: ydocState ? new Binary(Buffer.from(ydocState)) : null,
          plain_text: plainText ?? '',
          updated_at: now,
        },
      },
      { upsert: true }
    );
  }

  async getSessionDocuments(sessionId) {
    if (this.useMemory) {
      return Array.from(this.memDocuments.values())
        .filter((d) => d.session_id === sessionId)
        .map(({ doc_key, owner_id, plain_text, updated_at }) => ({
          doc_key,
          owner_id,
          plain_text,
          updated_at,
        }));
    }
    return this.db
      .collection('documents')
      .find(
        { session_id: sessionId },
        { projection: { _id: 0, doc_key: 1, owner_id: 1, plain_text: 1, updated_at: 1 } }
      )
      .toArray();
  }

  async close() {
    if (this.client) {
      await this.client.close();
      this.client = null;
    }
  }
}

export const store = new DataStore();
