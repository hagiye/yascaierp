import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ForbiddenException } from '@nestjs/common';
import { ApiExceptionFilter } from '../src/common/api-exception.filter.js';

test('API exception filter returns stable permission error metadata', () => {
  const filter = new ApiExceptionFilter();
  let statusCode = 0;
  let body: Record<string, unknown> = {};
  const response = {
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(value: Record<string, unknown>) {
      body = value;
      return this;
    },
  };
  const request = {
    requestId: '11111111-1111-4111-8111-111111111111',
    url: '/api/orders',
  };
  const host = {
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => response,
    }),
  };

  filter.catch(new ForbiddenException('Permission denied'), host as never);

  assert.equal(statusCode, 403);
  assert.equal(body.code, 'FORBIDDEN');
  assert.equal(body.requestId, request.requestId);
  assert.equal(body.path, '/api/orders');
});
