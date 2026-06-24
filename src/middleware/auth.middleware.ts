/**
 * Authentication Middleware
 * وسيط المصادقة
 * 
 * Provides:
 * - Token extraction and verification
 * - User attachment to request
 * - Role-based authorization
 */

import { Request, Response, NextFunction } from 'express';
import { verifyAccessToken, DecodedToken } from '../utils/jwt.utils';

// =====================================================
// Type Extensions
// =====================================================

/**
 * Extended Request interface with authenticated user
 */
export interface AuthRequest extends Request {
  user?: DecodedToken;
}

// =====================================================
// Authentication Middleware
// =====================================================

/**
 * Verify JWT token and attach user to request
 * التحقق من التوكن وإلحاق بيانات المستخدم بالطلب
 * 
 * Usage: Apply to protected routes
 * 
 * @example
 * router.get('/profile', authenticate, (req, res) => { ... });
 */
export function authenticate(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): void {
  try {
    // Extract token from Authorization header
    const authHeader = req.headers.authorization;
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        success: false,
        error: 'لم يتم توفير رمز المصادقة - No authentication token provided',
      });
      return;
    }

    const token = authHeader.split(' ')[1];
    
    if (!token) {
      res.status(401).json({
        success: false,
        error: 'رمز المصادقة غير صالح - Invalid authentication token format',
      });
      return;
    }

    // Verify token and extract payload
    const decoded = verifyAccessToken(token);
    
    // Attach user to request
    req.user = decoded;
    
    next();
  } catch (error: any) {
    if (error.name === 'TokenExpiredError') {
      res.status(401).json({
        success: false,
        error: 'انتهت صلاحية رمز المصادقة - Token expired',
        code: 'TOKEN_EXPIRED',
      });
      return;
    }
    
    if (error.name === 'JsonWebTokenError') {
      res.status(401).json({
        success: false,
        error: 'رمز المصادقة غير صالح - Invalid token',
        code: 'INVALID_TOKEN',
      });
      return;
    }

    res.status(401).json({
      success: false,
      error: 'فشل التحقق من المصادقة - Authentication failed',
    });
  }
}

// =====================================================
// Authorization Middleware
// =====================================================

/**
 * Check if authenticated user is an admin
 * التحقق من أن المستخدم مدير
 * 
 * Usage: Apply after authenticate middleware
 * 
 * @example
 * router.post('/admin-action', authenticate, authorizeAdmin, (req, res) => { ... });
 */
export function authorizeAdmin(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.user) {
    res.status(401).json({
      success: false,
      error: 'يجب تسجيل الدخول أولاً - Authentication required',
    });
    return;
  }

  if (req.user.role !== 'admin') {
    res.status(403).json({
      success: false,
      error: 'غير مصرح لك بهذه العملية - Admin access required',
    });
    return;
  }

  next();
}

/**
 * Check if authenticated user is a student
 * التحقق من أن المستخدم طالب
 */
export function authorizeStudent(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.user) {
    res.status(401).json({
      success: false,
      error: 'يجب تسجيل الدخول أولاً - Authentication required',
    });
    return;
  }

  if (req.user.role !== 'student') {
    res.status(403).json({
      success: false,
      error: 'هذه الصفحة للطلاب فقط - Student access required',
    });
    return;
  }

  next();
}

/**
 * Check if authenticated user has one of the allowed roles
 * التحقق من صلاحيات المستخدم
 */
export function authorize(allowedRoles: string[]) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      res.status(401).json({
        success: false,
        error: 'يجب تسجيل الدخول أولاً - Authentication required',
      });
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({
        success: false,
        error: 'غير مصرح لك بهذه العملية - Access denied',
      });
      return;
    }

    next();
  };
}

/**
 * Optional authentication - attaches user if token present, continues regardless
 * مصادقة اختيارية - يرفق المستخدم إذا وجد التوكن
 */
export function optionalAuth(
  req: AuthRequest,
  _res: Response,
  next: NextFunction
): void {
  try {
    const authHeader = req.headers.authorization;
    
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.split(' ')[1];
      if (token) {
        const decoded = verifyAccessToken(token);
        req.user = decoded;
      }
    }
  } catch {
    // Ignore errors - auth is optional
  }
  
  next();
}
