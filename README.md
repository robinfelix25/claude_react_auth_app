# Authentication System (React + Express + MongoDB)

A complete, production-style authentication system: registration with email
verification, login, JWT access/refresh tokens, and password reset — built
with Express + MongoDB on the backend and a minimal React (Vite) frontend.

## Stack

- **Backend**: Node.js, Express, MongoDB/Mongoose, JWT, bcrypt, nodemailer
- **Frontend**: React 18, Vite, react-router-dom, axios

## Setup

### 1. MongoDB

Have a MongoDB instance available (local install or [Atlas](https://www.mongodb.com/atlas)).

### 2. Backend

```bash
cd server
cp .env.example .env   # fill in MONGO_URI and generate JWT secrets, e.g.:
                        #   openssl rand -hex 64
npm install
npm run dev             # starts on http://localhost:5000
```

If `SMTP_HOST` is left blank in `.env`, verification/reset emails are printed
to the server console instead of being sent — handy for trying the full flow
without setting up an SMTP provider.

### 3. Frontend

```bash
cd client
cp .env.example .env    # defaults to http://localhost:5000/api
npm install
npm run dev              # starts on http://localhost:5173
```

### 4. Try it out

1. Go to `http://localhost:5173/register` and create an account.
2. Check the server console (or your inbox, if SMTP is configured) for the
   verification link, and open it.
3. Log in, and you'll land on a protected `/dashboard` route backed by
   `GET /api/auth/me`.
4. Try "Forgot password" to test the reset flow end-to-end.

## API

All routes are prefixed with `/api/auth`.

| Method | Route                      | Description                              |
| ------ | --------------------------- | ---------------------------------------- |
| POST   | `/register`                 | Create an account, sends verification email |
| GET    | `/verify-email/:token`      | Verify email from the emailed link        |
| POST   | `/resend-verification`      | Resend verification email                 |
| POST   | `/login`                    | Log in, returns access token + sets refresh cookie |
| POST   | `/refresh-token`            | Rotate refresh token, issue new access token |
| POST   | `/logout`                   | Revoke refresh token, clear cookie        |
| POST   | `/forgot-password`          | Send password reset email                 |
| POST   | `/reset-password/:token`    | Set a new password                        |
| GET    | `/me`                       | Current user (requires `Authorization: Bearer <token>`) |

## Security measures implemented

- **Password hashing**: bcrypt, cost factor 12.
- **JWT strategy**: short-lived (15m) access token returned in the response
  body and kept in memory on the client (never in `localStorage`); long-lived
  (7d) refresh token stored as an `httpOnly`, `secure`, `sameSite=strict`
  cookie scoped to `/api/auth`. A hash of each active refresh token is stored
  server-side so sessions can be revoked; tokens rotate on every refresh.
- **Email verification & password reset tokens**: random 256-bit tokens;
  only their SHA-256 hash is stored, so a database leak doesn't yield usable
  tokens. Both expire (24h / 30m by default).
- **Account lockout**: 5 failed login attempts locks the account for 15
  minutes.
- **User enumeration resistance**: register/login/forgot-password all return
  generic, identical responses whether or not the email exists.
- **Rate limiting**: per-route limits on register, login, and forgot-password.
- **Input validation**: `express-validator` enforces email format and a
  minimum password complexity (length, upper/lower/digit).
- **Hardened HTTP layer**: `helmet` (secure headers), `cors` restricted to the
  configured client origin with credentials, `express-mongo-sanitize`
  (NoSQL-injection protection), `hpp` (HTTP parameter pollution), and a small
  JSON body-size limit.
- **No sensitive data leakage**: password hash, token hashes, and lockout
  counters are excluded from query results by default (`select: false`) and
  stripped from any JSON serialization of a user document.
- **Centralized error handling**: unexpected errors are logged server-side
  but never leak stack traces or internals to the client in production.

## Notes / production considerations

- Rotate `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` to strong random values
  before deploying — never use the example placeholders.
- Set `NODE_ENV=production` so refresh cookies require HTTPS (`secure: true`).
- Configure real SMTP credentials for `.env` so verification/reset emails
  are actually delivered.
- This is a reference implementation aimed at demonstrating the full flow
  end-to-end; for a real product you may also want CSRF tokens on
  cookie-authenticated routes, structured logging, and an audit trail for
  auth events.
