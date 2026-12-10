import { AppError } from '../utils/errors.js';

export function validate(schemas) {
  return (req, _res, next) => {
    const validated = {};

    for (const part of ['params', 'query', 'body']) {
      const schema = schemas[part];
      if (!schema) continue;

      const result = schema.safeParse(req[part]);
      if (!result.success) {
        const details = result.error.issues.map((issue) => ({
          field: issue.path.join('.') || part,
          message: issue.message,
        }));
        return next(new AppError('Validation failed', 400, 'VALIDATION_ERROR', details));
      }

      validated[part] = result.data;
      if (part === 'body') {
        req.body = result.data;
      }
    }

    req.validated = validated;
    next();
  };
}
