import { z } from './z.js';

export const ErrorSchema = z.object({
  error: z.object({
    code: z.string().openapi({ example: 'VALIDATION_ERROR' }),
    message: z.string().openapi({ example: 'Request validation failed' }),
    issues: z
      .array(
        z.object({
          path: z.string(),
          message: z.string(),
        }),
      )
      .optional(),
  }),
});

export const errorResponses = {
  400: {
    description: 'Invalid request parameters or body',
    content: { 'application/json': { schema: ErrorSchema } },
  },
  413: {
    description: 'Payload too large',
    content: { 'application/json': { schema: ErrorSchema } },
  },
  429: {
    description: 'Rate limit exceeded',
    content: { 'application/json': { schema: ErrorSchema } },
  },
};
