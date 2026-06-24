/**
 * Error Handler Middleware
 * وسيط معالجة الأخطاء
 * 
 * Centralized error handling for the application
 * معالجة مركزية للأخطاء في التطبيق
 */

import { Request, Response, NextFunction } from 'express';

// =====================================================
// Custom Error Class
// =====================================================

/**
 * Application-specific error class
 * فئة أخطاء خاصة بالتطبيق
 */
export class AppError extends Error {
  statusCode: number;
  isOperational: boolean;
  code?: string;

  constructor(
    message: string,
    statusCode: number = 500,
    code?: string
  ) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = true;
    this.code = code;

    Error.captureStackTrace(this, this.constructor);
  }
}

// =====================================================
// Error Response Interface
// =====================================================

interface ErrorResponse {
  success: false;
  error: string;
  code?: string;
  stack?: string;
  details?: any;
}

// =====================================================
// Error Handler
// =====================================================

/**
 * Global error handler middleware
 * وسيط معالجة الأخطاء العام
 * 
 * Catches all errors and sends appropriate response
 */
export function errorHandler(
  err: Error | AppError,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  // Log error for debugging
  console.error('Error:', {
    name: err.name,
    message: err.message,
    stack: process.env.NODE_ENV === 'development' ? err.stack : undefined,
  });

  // Default error response
  const response: ErrorResponse = {
    success: false,
    error: 'حدث خطأ في الخادم - Internal server error',
  };

  let statusCode = 500;

  // Handle known error types
  if (err instanceof AppError) {
    statusCode = err.statusCode;
    response.error = err.message;
    if (err.code) response.code = err.code;
  } else if (err.name === 'ValidationError') {
    statusCode = 400;
    response.error = 'بيانات غير صالحة - Validation error';
    response.details = err.message;
  } else if (err.name === 'PrismaClientKnownRequestError') {
    statusCode = 400;
    response.error = 'خطأ في قاعدة البيانات - Database error';
  } else if (err.name === 'PrismaClientValidationError') {
    statusCode = 400;
    response.error = 'بيانات غير صالحة - Invalid data format';
  } else if (err.name === 'MulterError') {
    statusCode = 400;
    response.error = 'خطأ في رفع الملف - File upload error';
    response.details = err.message;
  } else if (err.name === 'JsonWebTokenError') {
    statusCode = 401;
    response.error = 'رمز المصادقة غير صالح - Invalid token';
  } else if (err.name === 'TokenExpiredError') {
    statusCode = 401;
    response.error = 'انتهت صلاحية رمز المصادقة - Token expired';
    response.code = 'TOKEN_EXPIRED';
  }

  // Include stack trace in development
  if (process.env.NODE_ENV === 'development') {
    response.stack = err.stack;
  }

  res.status(statusCode).json(response);
}

// =====================================================
// Async Handler Wrapper
// =====================================================

/**
 * Wrapper for async route handlers to catch errors
 * غلاف لمعالجات المسارات غير المتزامنة لالتقاط الأخطاء
 * 
 * @example
 * router.get('/users', asyncHandler(async (req, res) => {
 *   const users = await User.findAll();
 *   res.json(users);
 * }));
 */
export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<any>
) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}
