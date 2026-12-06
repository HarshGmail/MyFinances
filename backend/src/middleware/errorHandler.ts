import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { AppError, ValidationError } from '../errors';
import logger from '../utils/logger';

function exposedClientErrorStatus(err: unknown): number | null {
  if (typeof err !== 'object' || err === null) return null;
  const { status, expose } = err as { status?: unknown; expose?: unknown };
  const isClientError = typeof status === 'number' && status >= 400 && status < 500;
  return expose === true && isClientError ? status : null;
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  const clientErrorStatus = exposedClientErrorStatus(err);
  if (clientErrorStatus !== null) {
    logger.warn({ status: clientErrorStatus, path: req.path }, 'Rejected client request');
    res.status(clientErrorStatus).json({
      success: false,
      message: (err as Error).message,
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      success: false,
      message: 'Validation error',
      errors: err.issues,
    });
    return;
  }

  if (err instanceof AppError) {
    if (err.statusCode >= 500) {
      logger.error({ err, path: req.path }, 'AppError');
    } else {
      logger.warn({ err: { name: err.name, message: err.message }, path: req.path }, 'AppError');
    }

    const body: Record<string, unknown> = {
      success: false,
      message: err.message,
    };
    if (err instanceof ValidationError && err.errors) {
      body.errors = err.errors;
    }
    res.status(err.statusCode).json(body);
    return;
  }

  logger.error({ err, path: req.path }, 'Unhandled error');
  res.status(500).json({
    success: false,
    message: 'Internal server error',
  });
}
