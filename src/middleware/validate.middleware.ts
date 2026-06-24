/**
 * Validation Middleware
 * وسيط التحقق من البيانات
 * 
 * Uses express-validator to validate request data
 */

import { Request, Response, NextFunction } from 'express';
import { validationResult, ValidationChain } from 'express-validator';

/**
 * Middleware to run validation chains and handle errors
 * وسيط لتشغيل سلاسل التحقق ومعالجة الأخطاء
 * 
 * @param validations - Array of validation chains
 * @returns Express middleware function
 */
export function validate(validations: ValidationChain[]) {
  return async (req: Request, res: Response, next: NextFunction) => {
    // Run all validations
    await Promise.all(validations.map(validation => validation.run(req)));

    // Check for errors
    const errors = validationResult(req);
    
    if (errors.isEmpty()) {
      return next();
    }

    // Format error messages
    const formattedErrors = errors.array().map(error => ({
      field: (error as any).path || 'unknown',
      message: error.msg,
    }));

    res.status(400).json({
      success: false,
      error: 'بيانات غير صالحة - Validation failed',
      details: formattedErrors,
    });
  };
}
