import { handler } from './index';

describe('Instagram Acquisition Lambda', () => {
  // Simulate an API Gateway event
  const testEvent = {
    body: JSON.stringify({
      username: 'oriane_xyz'
    }),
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

  it('should handle Instagram acquisition request', async () => {
    console.log('Starting test...');
    
    try {
      const result = await handler(testEvent as any);
      console.log('Test result:', result);
      
      // Basic assertions
      expect(result).toBeDefined();
      expect(result.statusCode).toBeDefined();
      expect(typeof result.statusCode).toBe('number');
    } catch (error) {
      console.error('Test failed:', error);
      throw error;
    }
  }, 30000); // 30 second timeout
});
