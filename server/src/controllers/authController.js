import User from '../models/User.js';
import AppError from '../utils/AppError.js';
import asyncHandler from '../middleware/asyncHandler.js';
import { sendVerificationEmail, sendPasswordResetEmail } from '../utils/email.js';
import {
  createRandomToken,
  hashToken,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  refreshTokenExpiryDate,
} from '../utils/tokens.js';

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_MINUTES = 15;

const REFRESH_COOKIE_NAME = 'refreshToken';
const refreshCookieOptions = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict',
  path: '/api/auth',
  maxAge: 7 * 24 * 60 * 60 * 1000,
});

function setRefreshCookie(res, token) {
  res.cookie(REFRESH_COOKIE_NAME, token, refreshCookieOptions());
}

function clearRefreshCookie(res) {
  res.clearCookie(REFRESH_COOKIE_NAME, { ...refreshCookieOptions(), maxAge: undefined });
}

async function issueTokenPair(user, res) {
  const accessToken = signAccessToken(user);
  const refreshToken = signRefreshToken(user);

  user.refreshTokens.push({
    tokenHash: hashToken(refreshToken),
    expiresAt: refreshTokenExpiryDate(),
  });
  // Cap stored sessions per user to avoid unbounded growth.
  if (user.refreshTokens.length > 10) {
    user.refreshTokens = user.refreshTokens.slice(-10);
  }
  await user.save();

  setRefreshCookie(res, refreshToken);
  return accessToken;
}

export const register = asyncHandler(async (req, res) => {
  const { name, email, password } = req.body;

  const existing = await User.findOne({ email });
  if (existing) {
    // Avoid confirming which emails are already registered.
    return res.status(201).json({
      message: 'If that email is available, an account has been created. Please check your inbox to verify it.',
    });
  }

  const user = new User({ name, email, password });

  const { raw, hash } = createRandomToken();
  user.verificationTokenHash = hash;
  user.verificationTokenExpires = new Date(
    Date.now() + (parseInt(process.env.EMAIL_VERIFICATION_EXPIRES_MIN, 10) || 1440) * 60 * 1000
  );

  await user.save();
  await sendVerificationEmail(user.email, raw);

  res.status(201).json({
    message: 'Account created. Please check your email to verify your account.',
  });
});

export const verifyEmail = asyncHandler(async (req, res) => {
  const { token } = req.params;
  const hash = hashToken(token);

  const user = await User.findOne({
    verificationTokenHash: hash,
    verificationTokenExpires: { $gt: new Date() },
  }).select('+verificationTokenHash +verificationTokenExpires');

  if (!user) {
    throw new AppError('Verification link is invalid or has expired.', 400);
  }

  user.isVerified = true;
  user.verificationTokenHash = undefined;
  user.verificationTokenExpires = undefined;
  await user.save();

  res.json({ message: 'Email verified successfully. You can now log in.' });
});

export const resendVerification = asyncHandler(async (req, res) => {
  const { email } = req.body;
  const user = await User.findOne({ email });

  if (user && !user.isVerified) {
    const { raw, hash } = createRandomToken();
    user.verificationTokenHash = hash;
    user.verificationTokenExpires = new Date(
      Date.now() + (parseInt(process.env.EMAIL_VERIFICATION_EXPIRES_MIN, 10) || 1440) * 60 * 1000
    );
    await user.save();
    await sendVerificationEmail(user.email, raw);
  }

  res.json({ message: 'If an unverified account exists for that email, a new verification link has been sent.' });
});

export const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  const user = await User.findOne({ email }).select(
    '+password +failedLoginAttempts +lockUntil +refreshTokens'
  );

  const genericError = () => new AppError('Invalid email or password.', 401);

  if (!user) throw genericError();

  if (user.isLocked()) {
    throw new AppError(
      `Account temporarily locked due to repeated failed logins. Try again after ${user.lockUntil.toISOString()}.`,
      423
    );
  }

  const validPassword = await user.comparePassword(password);
  if (!validPassword) {
    user.failedLoginAttempts += 1;
    if (user.failedLoginAttempts >= MAX_FAILED_ATTEMPTS) {
      user.lockUntil = new Date(Date.now() + LOCK_MINUTES * 60 * 1000);
      user.failedLoginAttempts = 0;
    }
    await user.save();
    throw genericError();
  }

  if (!user.isVerified) {
    throw new AppError('Please verify your email before logging in.', 403);
  }

  user.failedLoginAttempts = 0;
  user.lockUntil = undefined;

  const accessToken = await issueTokenPair(user, res);

  res.json({
    accessToken,
    user: user.toJSON(),
  });
});

export const refreshTokenHandler = asyncHandler(async (req, res) => {
  const token = req.cookies?.[REFRESH_COOKIE_NAME];
  if (!token) throw new AppError('Not authenticated', 401);

  let payload;
  try {
    payload = verifyRefreshToken(token);
  } catch {
    clearRefreshCookie(res);
    throw new AppError('Session expired. Please log in again.', 401);
  }

  const incomingHash = hashToken(token);
  const user = await User.findOne({
    _id: payload.sub,
    'refreshTokens.tokenHash': incomingHash,
  }).select('+refreshTokens');

  if (!user) {
    clearRefreshCookie(res);
    throw new AppError('Session expired. Please log in again.', 401);
  }

  // Rotate: remove the used refresh token and issue a brand new pair.
  user.refreshTokens = user.refreshTokens.filter((rt) => rt.tokenHash !== incomingHash);

  const accessToken = await issueTokenPair(user, res);

  res.json({ accessToken, user: user.toJSON() });
});

export const logout = asyncHandler(async (req, res) => {
  const token = req.cookies?.[REFRESH_COOKIE_NAME];

  if (token) {
    try {
      const payload = verifyRefreshToken(token);
      const incomingHash = hashToken(token);
      await User.updateOne(
        { _id: payload.sub },
        { $pull: { refreshTokens: { tokenHash: incomingHash } } }
      );
    } catch {
      // Token already invalid/expired - nothing to clean up.
    }
  }

  clearRefreshCookie(res);
  res.json({ message: 'Logged out.' });
});

export const forgotPassword = asyncHandler(async (req, res) => {
  const { email } = req.body;
  const user = await User.findOne({ email });

  if (user) {
    const { raw, hash } = createRandomToken();
    user.resetPasswordTokenHash = hash;
    user.resetPasswordExpires = new Date(
      Date.now() + (parseInt(process.env.PASSWORD_RESET_EXPIRES_MIN, 10) || 30) * 60 * 1000
    );
    await user.save();
    await sendPasswordResetEmail(user.email, raw);
  }

  res.json({ message: 'If an account exists for that email, a password reset link has been sent.' });
});

export const resetPassword = asyncHandler(async (req, res) => {
  const { token } = req.params;
  const { password } = req.body;
  const hash = hashToken(token);

  const user = await User.findOne({
    resetPasswordTokenHash: hash,
    resetPasswordExpires: { $gt: new Date() },
  }).select('+resetPasswordTokenHash +resetPasswordExpires +refreshTokens');

  if (!user) {
    throw new AppError('Reset link is invalid or has expired.', 400);
  }

  user.password = password;
  user.resetPasswordTokenHash = undefined;
  user.resetPasswordExpires = undefined;
  // Invalidate all existing sessions since the password/credentials changed.
  user.refreshTokens = [];
  await user.save();

  clearRefreshCookie(res);
  res.json({ message: 'Password reset successfully. Please log in with your new password.' });
});

export const getMe = asyncHandler(async (req, res) => {
  res.json({ user: req.user.toJSON() });
});
