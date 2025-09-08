import { handler } from './index';
import { readFileSync } from 'fs';
import { join } from 'path';

describe('Instagram Handles Lambda', () => {
  // Test Instagram accounts from test.csv file
  const testCsvPath = join(__dirname, 'test.csv');
  const testCsvContent = readFileSync(testCsvPath, 'utf-8');
  const testUsernames = testCsvContent
    .split('\n')
    .map(line => line.trim())
    .filter(line => line.length > 0);

  test('Event validation - single username', async () => {
    const event = { usernames: [testUsernames[0]] };
    const result = await handler(event);

    expect(result.statusCode).toBe(200);
    const body = JSON.parse(result.body);
    
    expect(body.message).toContain('Profile processing completed');
    expect(body.summary).toBeDefined();
    expect(body.summary.total).toBe(1);
    expect(body.results).toBeDefined();
    expect(Array.isArray(body.results)).toBe(true);
  });

  test('Event validation - multiple usernames', async () => {
    const event = { usernames: [testUsernames[0], testUsernames[1]] };
    const result = await handler(event);

    expect(result.statusCode).toBe(200);
    const body = JSON.parse(result.body);
    
    expect(body.message).toContain('Profile processing completed');
    expect(body.summary.total).toBe(2);
    expect(body.results).toHaveLength(2);
  });

  test('Event validation - all test usernames', async () => {
    const event = { usernames: testUsernames };
    const result = await handler(event);

    expect(result.statusCode).toBe(200);
    const body = JSON.parse(result.body);
    
    expect(body.message).toContain('Profile processing completed');
    expect(body.summary.total).toBe(testUsernames.length);
    expect(body.results).toHaveLength(testUsernames.length);
    
    // Check that all usernames are represented in results
    const resultUsernames = body.results.map((r: any) => r.username);
    testUsernames.forEach(username => {
      expect(resultUsernames).toContain(username);
    });
  }, 60000); // Longer timeout for multiple profiles

  test('Event validation - API Gateway event', async () => {
    const event = {
      body: JSON.stringify({ usernames: [testUsernames[2]] }),
      headers: {},
      httpMethod: 'POST',
      isBase64Encoded: false,
      path: '/',
      pathParameters: null,
      queryStringParameters: null,
      requestContext: null,
      resource: '',
      stageVariables: null,
      resourcePath: '',
      multiValueHeaders: {},
      multiValueQueryStringParameters: null
    };
    
    const result = await handler(event as any);

    expect(result.statusCode).toBe(200);
    const body = JSON.parse(result.body);
    
    expect(body.message).toContain('Profile processing completed');
    expect(body.summary.total).toBe(1);
  });

  test('Event validation - SQS event', async () => {
    const event = {
      Records: [
        {
          body: JSON.stringify({ usernames: [testUsernames[3]] })
        }
      ]
    };
    
    const result = await handler(event as any);

    expect(result.statusCode).toBe(200);
    const body = JSON.parse(result.body);
    
    expect(body.message).toContain('Profile processing completed');
    expect(body.summary.total).toBe(1);
  });

  test('Error handling - missing usernames', async () => {
    const event = {}; // No usernames provided
    const result = await handler(event);

    expect(result.statusCode).toBe(400);
    const body = JSON.parse(result.body);
    
    expect(body.error).toContain('usernames array is required');
  });

  test('Error handling - empty usernames array', async () => {
    const event = { usernames: [] };
    const result = await handler(event);

    expect(result.statusCode).toBe(400);
    const body = JSON.parse(result.body);
    
    expect(body.error).toContain('usernames array is required');
  });

  test('Error handling - invalid usernames type', async () => {
    const event = { usernames: 'not-an-array' };
    const result = await handler(event);

    expect(result.statusCode).toBe(400);
    const body = JSON.parse(result.body);
    
    expect(body.error).toContain('usernames array is required');
  });

  test('Error handling - null usernames', async () => {
    const event = { usernames: null };
    const result = await handler(event);

    expect(result.statusCode).toBe(400);
    const body = JSON.parse(result.body);
    
    expect(body.error).toContain('usernames array is required');
  });

  test('Profile processing result structure', async () => {
    const event = { usernames: [testUsernames[4]] };
    const result = await handler(event);

    expect(result.statusCode).toBe(200);
    const body = JSON.parse(result.body);
    
    // Check response structure
    expect(body.message).toBeDefined();
    expect(body.summary).toBeDefined();
    expect(body.summary.total).toBeDefined();
    expect(body.summary.successful).toBeDefined();
    expect(body.summary.failed).toBeDefined();
    expect(body.summary.processingTimeMs).toBeDefined();
    expect(body.results).toBeDefined();
    
    // Check individual result structure
    if (body.results.length > 0) {
      const firstResult = body.results[0];
      expect(firstResult.username).toBeDefined();
      expect(firstResult.success).toBeDefined();
      expect(typeof firstResult.success).toBe('boolean');
      
      if (firstResult.success) {
        expect(firstResult.profileId).toBeDefined();
      } else {
        expect(firstResult.error).toBeDefined();
      }
    }
  });

  test('Concurrency handling - multiple usernames processed', async () => {
    const event = { usernames: [testUsernames[0], testUsernames[1], testUsernames[2]] };
    const startTime = Date.now();
    const result = await handler(event);
    const endTime = Date.now();

    expect(result.statusCode).toBe(200);
    const body = JSON.parse(result.body);
    
    expect(body.summary.total).toBe(3);
    expect(body.results).toHaveLength(3);
    
    // Processing should complete within reasonable time (not sequential delays)
    const processingTime = endTime - startTime;
    expect(processingTime).toBeLessThan(30000); // Should be faster than sequential processing
    
    // Verify processing time is reported
    expect(body.summary.processingTimeMs).toBeDefined();
    expect(body.summary.processingTimeMs).toBeGreaterThan(0);
  }, 45000); // Allow time for concurrent processing
});
