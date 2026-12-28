import type { ExecutionContext, ValidatedRequestData } from './auth.types';

declare global {
  namespace Express {
    interface Request {
      authContext: ExecutionContext;
      validated: ValidatedRequestData;
    }
  }
}

export {};
