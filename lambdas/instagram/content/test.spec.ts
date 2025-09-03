import { handler } from './index';

describe('Instagram Content Lambda', () => {
  test('Event validation - single code', async () => {
    const event = { code: 'TestCode123' };
    const result = await handler(event);

    expect(result.statusCode).toBe(200);
    const body = JSON.parse(result.body);
    
    expect(body.message).toContain('Processed 1 video code');
    expect(body.codes).toContain('TestCode123');
    // Note: Processing may fail due to missing API keys in test env, but event parsing works
  });

  test('Event validation - multiple codes', async () => {
    const event = { codes: ['TestCode123', 'TestCode456'] };
    const result = await handler(event);

    expect(result.statusCode).toBe(200);
    const body = JSON.parse(result.body);
    
    expect(body.message).toContain('Processed 2 video code');
    expect(body.codes).toEqual(['TestCode123', 'TestCode456']);
  });

  test('Event validation - API Gateway event', async () => {
    const event = {
      body: JSON.stringify({ codes: ['TestCode123'] })
    };
    const result = await handler(event);

    expect(result.statusCode).toBe(200);
    const body = JSON.parse(result.body);
    
    expect(body.message).toContain('Processed 1 video code');
    expect(body.codes).toContain('TestCode123');
  });

  test('Event validation - SQS event', async () => {
    const event = {
      Records: [
        {
          body: JSON.stringify({ codes: ['TestCode123'] })
        }
      ]
    };
    const result = await handler(event);

    expect(result.statusCode).toBe(200);
    const body = JSON.parse(result.body);
    
    expect(body.message).toContain('Processed 1 video code');
    expect(body.codes).toContain('TestCode123');
  });

  test('Error handling - missing video codes', async () => {
    const event = {}; // No codes provided
    const result = await handler(event);

    expect(result.statusCode).toBe(500);
    const body = JSON.parse(result.body);
    
    expect(body.error).toContain('Video code(s) are required');
  });

  test('Error handling - empty codes array', async () => {
    const event = { codes: [] };
    const result = await handler(event);

    expect(result.statusCode).toBe(500);
    const body = JSON.parse(result.body);
    
    expect(body.error).toContain('Video code(s) are required');
  });

  test('Error handling - invalid codes', async () => {
    const event = { codes: ['', '   ', null] };
    const result = await handler(event);

    expect(result.statusCode).toBe(500);
    const body = JSON.parse(result.body);
    
    expect(body.error).toContain('Valid video code(s) are required');
  });
});
