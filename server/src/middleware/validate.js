import { validationResult } from 'express-validator';
import AppError from '../utils/AppError.js';

export default function validate(req, res, next) {
  const result = validationResult(req);
  if (result.isEmpty()) return next();

  const firstError = result.array()[0];
  next(new AppError(firstError.msg, 400));
}
