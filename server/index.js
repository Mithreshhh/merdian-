import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
import crypto from 'crypto';

dotenv.config();

const app = express();
const port = Number(process.env.PORT || 4000);
const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
const googleClientId = process.env.GOOGLE_CLIENT_ID || '';
const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET || '';
const googleRedirectUri = process.env.GOOGLE_REDIRECT_URI || `http://localhost:${port}/auth/google/callback`;

const SESSION_COOKIE_NAME = 'meridian_session';
const STATE_COOKIE_NAME = 'meridian_oauth_state';
const SESSION_MAX_AGE_MS = 1000 * 60 * 60 * 24 * 7;

const sessionStore = new Map();

app.use(express.json());
app.use(cookieParser());
app.use(cors({ origin: frontendUrl, credentials: true }));

function createSessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: false,
    maxAge: SESSION_MAX_AGE_MS,
  };
}

function getAuthenticatedSession(req) {
  const sessionId = req.cookies[SESSION_COOKIE_NAME];
  if (!sessionId) return null;
  const session = sessionStore.get(sessionId);
  if (!session) return null;

  return {
    id: sessionId,
    ...session,
  };
}

app.get('/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/auth/google/start', (req, res) => {
  if (!googleClientId || !googleClientSecret) {
    res.status(500).json({ error: 'Google OAuth is not configured on the server.' });
    return;
  }

  const state = crypto.randomBytes(16).toString('hex');
  res.cookie(STATE_COOKIE_NAME, state, { ...createSessionCookieOptions(), maxAge: 1000 * 60 * 10 });

  const params = new URLSearchParams({
    client_id: googleClientId,
    redirect_uri: googleRedirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    access_type: 'online',
    prompt: 'select_account',
  });

  res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
});

app.get('/auth/google/callback', async (req, res) => {
  try {
    const { code, state } = req.query;
    const expectedState = req.cookies[STATE_COOKIE_NAME];
    if (!code || !state || !expectedState || state !== expectedState) {
      res.redirect(`${frontendUrl}/register?tab=login`);
      return;
    }

    const tokenParams = new URLSearchParams({
      code: String(code),
      client_id: googleClientId,
      client_secret: googleClientSecret,
      redirect_uri: googleRedirectUri,
      grant_type: 'authorization_code',
    });

    const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: tokenParams.toString(),
    });

    if (!tokenResponse.ok) {
      res.redirect(`${frontendUrl}/register?tab=login`);
      return;
    }

    const tokenData = await tokenResponse.json();
    const userInfoResponse = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });

    if (!userInfoResponse.ok) {
      res.redirect(`${frontendUrl}/register?tab=login`);
      return;
    }

    const user = await userInfoResponse.json();
    const sessionId = crypto.randomBytes(24).toString('hex');

    sessionStore.set(sessionId, {
      createdAt: new Date().toISOString(),
      provider: 'google',
      user: {
        id: user.sub,
        email: user.email,
        name: user.name,
        picture: user.picture,
      },
    });

    res.clearCookie(STATE_COOKIE_NAME);
    res.cookie(SESSION_COOKIE_NAME, sessionId, createSessionCookieOptions());
    res.redirect(`${frontendUrl}/profile`);
  } catch (_error) {
    res.redirect(`${frontendUrl}/register?tab=login`);
  }
});

app.get('/auth/session', (req, res) => {
  const session = getAuthenticatedSession(req);
  if (!session) {
    res.status(401).json({ authenticated: false });
    return;
  }

  res.json({
    authenticated: true,
    session: {
      provider: session.provider,
      user: session.user,
    },
  });
});

app.post('/auth/logout', (req, res) => {
  const sessionId = req.cookies[SESSION_COOKIE_NAME];
  if (sessionId) {
    sessionStore.delete(sessionId);
  }

  res.clearCookie(SESSION_COOKIE_NAME);
  res.json({ ok: true });
});

app.listen(port, () => {
  console.log(`Auth server listening on http://localhost:${port}`);
});