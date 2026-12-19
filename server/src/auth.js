import crypto from 'node:crypto';

let ephemeralAuthSecret = null;

function getAuthSecret() {
  const configured =
    process.env.AUTH_SECRET?.trim() || process.env.TEACHER_PASSCODE?.trim();
  if (configured) return configured;
  if (!ephemeralAuthSecret) {
    ephemeralAuthSecret = crypto.randomBytes(32).toString('hex');
  }
  return ephemeralAuthSecret;
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, stored) {
  if (typeof password !== 'string' || typeof stored !== 'string') return false;
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function signTeacherAuthToken(teacher) {
  const payload = {
    id: teacher.id,
    email: teacher.email,
    name: teacher.name,
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000, // 7 days
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getAuthSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyTeacherAuthToken(token) {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const dot = token.indexOf('.');
  const encoded = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getAuthSecret())
    .update(encoded)
    .digest('base64url');

  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!payload?.id || !payload?.exp || Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

export function isTeacherAuthorizedForSession(token, session) {
  if (!token || !session) return false;
  if (token === session.teacher_token) return true;
  const teacher = verifyTeacherAuthToken(token);
  return Boolean(teacher && session.teacher_id && teacher.id === session.teacher_id);
}
