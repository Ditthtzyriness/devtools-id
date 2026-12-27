import { z, extendZodWithOpenApi } from '@hono/zod-openapi';

extendZodWithOpenApi(z);

export { z };
export type { OpenAPIHono } from '@hono/zod-openapi';
