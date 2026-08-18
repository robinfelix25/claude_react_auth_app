# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

A full-stack reference authentication system: Express + MongoDB/Mongoose API in `server/`, React 18 + Vite SPA in `client/`. Two independent Node projects (separate `package.json`/`node_modules`), no shared root package.json or monorepo tooling.

## Commands

Backend (`server/`):
```bash
cd server
cp .env.example .env   # requires MONGO_URI + JWT_ACCESS_SECRET/JWT_REFRESH_SECRET before it will boot
npm install
npm run dev             # nodemon, http://localhost:5000
npm start                # plain node
```

Frontend (`client/`):
```bash
cd client
cp .env.example .env    # VITE_API_URL, defaults to http://localhost:5000/api
npm install
npm run dev              # vite dev server, http://localhost:5173
npm run build
npm run preview
```

There is no lint or test setup in either package — don't assume `npm test`/`npm run lint` exist.

Both are ES modules (`"type": "module"`) — use `import`/`export`, not `require`.

## Architecture

### Auth/token model (the core design to understand before touching auth code)

- **Access token**: short-lived JWT (15m, `JWT_ACCESS_SECRET`), returned in the JSON body on login/refresh, held in memory on the client only (never persisted to storage) and attached as `Authorization: Bearer`. See `client/src/api/axios.js`.
- **Refresh token**: longer-lived JWT (7d, `JWT_REFRESH_SECRET`), set as an `httpOnly`/`sameSite=strict` cookie scoped to `/api/auth`. A SHA-256 hash of each issued refresh token is stored in `User.refreshTokens[]` so sessions are individually revocable; every `/refresh-token` call rotates it (old hash removed, new one stored) via `issueTokenPair` in `server/src/controllers/authController.js`.
- **Email verification / password reset**: same pattern — a random 256-bit token is emailed raw, only its SHA-256 hash + expiry is persisted (`utils/tokens.js#createRandomToken`/`hashToken`). Never store or compare raw tokens against the DB.
- Password changes (reset-password) wipe `refreshTokens[]`, invalidating all existing sessions.
- Failed logins increment `failedLoginAttempts`; 5 failures locks the account for 15 minutes (`lockUntil`). Both fields are `select: false` — must explicitly `.select('+failedLoginAttempts +lockUntil +refreshTokens')` etc. when a query needs them (a past bug here: forgetting `+refreshTokens` on the login query crashed `issueTokenPair`).
- Register/login/forgot-password all return identical, generic responses regardless of whether the email exists, to avoid user enumeration.

### Backend request flow

`src/index.js` wires global middleware (helmet, cors w/ credentials, mongo-sanitize, hpp, cookie-parser, morgan in dev) → `routes/authRoutes.js` → per-route rate limiter (`middleware/rateLimiter.js`) → validator chain (`validators/authValidators.js`) → `middleware/validate.js` (turns express-validator errors into a single `AppError`) → `controllers/authController.js`. All controllers are wrapped in `middleware/asyncHandler.js` so rejected promises reach `middleware/errorHandler.js` (which hides internals unless `err.isOperational`, i.e. an `AppError`). `middleware/auth.js#protect` guards routes needing a valid access token (currently just `GET /api/auth/me`).

`src/index.js` hard-fails at startup if `MONGO_URI`/`JWT_ACCESS_SECRET`/`JWT_REFRESH_SECRET` are unset — no silent defaults for secrets.

`models/User.js` hashes passwords in a pre-save hook (bcrypt, cost 12) and strips all sensitive fields (`password`, token hashes, `refreshTokens`, lockout counters) in `toJSON` — safe to serialize a user doc directly in a response.

### Frontend

`AuthContext` (`client/src/context/AuthContext.jsx`) is the single source of truth for `user`/access-token state; pages call its methods rather than hitting `api` directly. On mount it silently attempts `/auth/refresh-token` to restore a session from the cookie. `client/src/api/axios.js` holds the access token in a module-level variable (not context) so the axios interceptors can read/write it without a render cycle, and auto-retries a single 401 by refreshing before failing.

Routing (`App.jsx`) is flat react-router v7 (`BrowserRouter`/`Routes`/`Route`), one page per file in `src/pages/`. `ProtectedRoute` is the only route guard, redirecting to `/login` when unauthenticated.

## Security-sensitive conventions to preserve

- Never move the access token into `localStorage`/`sessionStorage` — the in-memory-only design is deliberate (XSS mitigation).
- Never log or return a raw verification/reset token from the server except in the outbound email (`utils/email.js`); only hashes go to MongoDB.
- Keep new Mongo-sourced fields that are sensitive (`select: false`) out of the default query projection, and add them to `User.toJSON`'s strip list if they could ever end up on a document passed to `res.json`.
- Any new mutating auth endpoint that changes credentials should also clear `refreshTokens[]`, matching the reset-password behavior.
