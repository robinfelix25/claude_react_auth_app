import { Router } from 'express';
import {
  register,
  verifyEmail,
  resendVerification,
  login,
  refreshTokenHandler,
  logout,
  forgotPassword,
  resetPassword,
  getMe,
} from '../controllers/authController.js';
import { protect } from '../middleware/auth.js';
import validate from '../middleware/validate.js';
import {
  registerValidator,
  loginValidator,
  forgotPasswordValidator,
  resetPasswordValidator,
  resendVerificationValidator,
} from '../validators/authValidators.js';
import {
  registerLimiter,
  loginLimiter,
  forgotPasswordLimiter,
  refreshLimiter,
} from '../middleware/rateLimiter.js';

const router = Router();

router.post('/register', registerLimiter, registerValidator, validate, register);
router.get('/verify-email/:token', verifyEmail);
router.post('/resend-verification', registerLimiter, resendVerificationValidator, validate, resendVerification);
router.post('/login', loginLimiter, loginValidator, validate, login);
router.post('/refresh-token', refreshLimiter, refreshTokenHandler);
router.post('/logout', logout);
router.post('/forgot-password', forgotPasswordLimiter, forgotPasswordValidator, validate, forgotPassword);
router.post('/reset-password/:token', forgotPasswordLimiter, resetPasswordValidator, validate, resetPassword);
router.get('/me', protect, getMe);

export default router;
