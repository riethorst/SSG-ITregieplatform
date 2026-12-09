export class AppError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
  }
}
export const badRequest = (msg: string, details?: unknown) => new AppError(400, 'BAD_REQUEST', msg, details);
export const unauthorized = (msg = 'Niet ingelogd') => new AppError(401, 'UNAUTHORIZED', msg);
export const forbidden = (msg = 'Geen toegang') => new AppError(403, 'FORBIDDEN', msg);
export const notFound = (msg = 'Niet gevonden') => new AppError(404, 'NOT_FOUND', msg);
export const conflict = (code: string, msg: string, details?: unknown) => new AppError(409, code, msg, details);
