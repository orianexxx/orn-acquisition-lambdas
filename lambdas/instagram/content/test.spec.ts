import { handler } from './index';


describe('Instagram Content Lambda', () => {
  test('Event validation - single code', async () => {
    const event = { code: 'C_2tlNVJHjo' }; // Real Instagram code
    const result = await handler(event);

    expect(result.statusCode).toBe(200);
    const body = JSON.parse(result.body);
    
    expect(typeof body.message).toBe('string');
    expect(body.message).toContain('Processed 1 video code');
    expect(body.codes).toContain('C_2tlNVJHjo');
    // Real code might be found or not, both are valid outcomes
    expect(body.successful + body.failed).toBe(1);
  });

  test('Event validation - multiple codes', async () => {
    const event = { codes: ['C7SB5uUMXyl', 'C9XEPDIpSJM'] }; // Real Instagram codes
    const result = await handler(event);

    expect(result.statusCode).toBe(200);
    const body = JSON.parse(result.body);
    
    expect(body.message).toContain('Processed 2 video code');
    expect(body.codes).toEqual(['C7SB5uUMXyl', 'C9XEPDIpSJM']);
    // Real codes might be found or not, both are valid outcomes
    expect(body.successful + body.failed).toBe(2);
  });

  test('Event validation - API Gateway event', async () => {
    const event = {
      body: JSON.stringify({ codes: ['DCceSjXpkSz'] }) // Real Instagram code
    };
    const result = await handler(event);

    expect(result.statusCode).toBe(200);
    const body = JSON.parse(result.body);
    
    expect(body.message).toContain('Processed 1 video code');
    expect(body.codes).toContain('DCceSjXpkSz');
    // Real code might be found or not, both are valid outcomes
    expect(body.successful + body.failed).toBe(1);
  });

  test('Event validation - SQS event', async () => {
    const event = {
      Records: [
        {
          body: JSON.stringify({ codes: ['DCUUglatmy5'] }) // Real Instagram code
        }
      ]
    };
    const result = await handler(event);

    expect(result.statusCode).toBe(200);
    const body = JSON.parse(result.body);
    
    expect(body.message).toContain('Processed 1 video code');
    expect(body.codes).toContain('DCUUglatmy5');
    // Real code might be found or not, both are valid outcomes
    expect(body.successful + body.failed).toBe(1);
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
