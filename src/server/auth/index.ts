export {
  SESSION_COOKIE,
  SESSION_VERSION,
  DEFAULT_SESSION_TTL_HOURS,
  resolveSessionSecret,
  resolveSessionTtlSeconds,
  signSessionToken,
  verifySessionToken,
  setSessionCookie,
  clearSessionCookie,
  readSessionToken,
  type SessionPayload,
  type SessionUserInput,
} from './session';

export { hashPassword, verifyPassword, resolveBcryptCost } from './password';

export { getCurrentUser, requireAuth, requireRole, type AuthUser } from './currentUser';

export {
  login,
  logout,
  normalizeUsername,
  GENERIC_LOGIN_ERROR,
  type LoginInput,
  type LoginResult,
} from './authenticate';
