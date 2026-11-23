/** Consistent error JSON { error: { code, message } } and error logging (NFR-35). */
import type { ErrorRequestHandler, RequestHandler } from 'express';
import { HttpError, notFound } from '../errors.js';
import type { Logger } from '../logger.js';

export const notFoundHandler: RequestHandler = () => {
  throw notFound();
};

export function errorHandler(logger: Logger): ErrorRequestHandler {
  return (err, req, res, _next) => {
    let status = 500;
    let code = 'internal_error';
    let message = 'Internal server error';
    let details: unknown;
    if (err instanceof HttpError) {
      ({ status, code, message, details } = err);
    } else if (err?.type === 'entity.parse.failed') {
      status = 400;
      code = 'invalid_json';
      message = 'Request body is not valid JSON';
    } else if (err?.type === 'entity.too.large') {
      status = 413;
      code = 'payload_too_large';
      message = 'Request body too large';
    } else if (typeof err?.status === 'number' && err.status >= 400 && err.status < 500) {
      status = err.status;
      code = 'bad_request';
      message = 'Bad request';
    }
    if (status >= 500) {
      logger.error('unhandled error', { requestId: res.locals.requestId, method: req.method, path: req.path, err });
    }
    if (res.headersSent) return;
    res.status(status).json({ error: { code, message, ...(details !== undefined ? { details } : {}) } });
  };
}
