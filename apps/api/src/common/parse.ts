import { HttpStatus } from '@nestjs/common';
import type { z } from 'zod';
import { ApiException } from './api-exception.js';

/** Тело или query по схеме контракта; ошибка — 400 invalid_request с полем и причиной. */
export function parse<T extends z.ZodType>(schema: T, value: unknown): z.infer<T> {
  const result = schema.safeParse(value ?? {});
  if (result.success) return result.data;
  const issue = result.error.issues[0]!;
  const field = issue.path.join('.') || 'тело запроса';
  throw new ApiException(HttpStatus.BAD_REQUEST, 'invalid_request', `${field}: ${issue.message}`);
}
