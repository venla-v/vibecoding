import type { ErrorRequestHandler, RequestHandler } from 'express';
import type { Logger } from './logger.js';

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

export const badRequest = (message: string, details?: unknown) =>
  new HttpError(400, 'bad_request', message, details);
export const unauthorized = (message = 'Authentication required') => new HttpError(401, 'unauthorized', message);

export const notFoundHandler: RequestHandler = (_req, _res, next) => {
  next(new HttpError(404, 'not_found', 'Not found'));
};

/** Structured JSON errors: { error: { code, message, details? } }. Unknown errors are logged, not leaked. */
export function errorHandler(logger: Logger): ErrorRequestHandler {
  return (err, req, res, _next) => {
    if (err instanceof HttpError) {
      if (err.status >= 500) logger.error('request failed', { reqId: res.locals.reqId, err });
      res.status(err.status).json({
        error: { code: err.code, message: err.message, ...(err.details !== undefined ? { details: err.details } : {}) },
      });
      return;
    }
    // body-parser errors (malformed JSON, too large) carry a status/type.
    const e = err as { status?: number; type?: string; message?: string };
    if (e && typeof e.status === 'number' && e.status >= 400 && e.status < 500) {
      const code = e.type === 'entity.too.large' ? 'payload_too_large' : 'bad_request';
      res.status(e.status).json({ error: { code, message: e.type === 'entity.too.large' ? 'Request body too large' : 'Malformed request' } });
      return;
    }
    logger.error('unhandled error', { reqId: res.locals.reqId, method: req.method, path: req.path, err });
    res.status(500).json({ error: { code: 'internal', message: 'Internal server error' } });
  };
}
