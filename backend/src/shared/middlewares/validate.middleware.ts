import type { NextFunction, Request, Response } from 'express';
import type { ZodTypeAny, z } from 'zod';
import { BadRequestError } from '../errors/app-error';

export interface ValidationSchemas<
  TBody extends ZodTypeAny = ZodTypeAny,
  TQuery extends ZodTypeAny = ZodTypeAny,
  TParams extends ZodTypeAny = ZodTypeAny,
> {
  body?: TBody;
  query?: TQuery;
  params?: TParams;
}

export function validate<
  TBody extends ZodTypeAny = ZodTypeAny,
  TQuery extends ZodTypeAny = ZodTypeAny,
  TParams extends ZodTypeAny = ZodTypeAny,
>(schemas: ValidationSchemas<TBody, TQuery, TParams>) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const validated: {
      body?: z.infer<TBody>;
      query?: z.infer<TQuery>;
      params?: z.infer<TParams>;
    } = {};

    if (schemas.body) {
      const parsedBody = schemas.body.safeParse(req.body);
      if (!parsedBody.success) {
        return next(new BadRequestError('Invalid request body', parsedBody.error.flatten()));
      }
      validated.body = parsedBody.data;
    }

    // Express 5 pitfall: req.query is a read-only getter — store parsed data in req.validated.
    if (schemas.query) {
      const parsedQuery = schemas.query.safeParse(req.query);
      if (!parsedQuery.success) {
        return next(new BadRequestError('Invalid query parameters', parsedQuery.error.flatten()));
      }
      validated.query = parsedQuery.data;
    }

    if (schemas.params) {
      const parsedParams = schemas.params.safeParse(req.params);
      if (!parsedParams.success) {
        return next(new BadRequestError('Invalid route parameters', parsedParams.error.flatten()));
      }
      validated.params = parsedParams.data;
    }

    req.validated = { ...req.validated, ...validated };
    next();
  };
}
