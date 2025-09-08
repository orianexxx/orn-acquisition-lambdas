# 👤 Instagram Handles Lambda

> **Profile data collection and management system for Instagram users**

This AWS Lambda function processes Instagram profile handles by fetching profile information from the Hiker API and storing/updating it in the `insta_profiles` database table with comprehensive metadata storage.

---

## 🌟 Overview

The lambda receives an array of Instagram usernames and:

1. **Fetches profile data** from the Hiker API for each username with retry logic
2. **Creates or finds** corresponding OrianeUser records in the database
3. **Stores complete metadata** from Hiker API responses in S3 as JSON files
4. **Downloads and uploads profile pictures** to S3 for permanent storage
5. **Stores/updates** structured profile information in the `insta_profiles` table
6. **Returns processing results** including success/failure counts and timing metrics

---

## 📥 Input Format

The Lambda accepts Instagram usernames in multiple formats:

**Direct Invocation:**

```json
{
  "usernames": ["username1", "username2", "username3"]
}
```

**Single Username:**

```json
{
  "usernames": ["oriane_xyz"]
}
```

**API Gateway Event:**

```json
{
  "body": "{\"usernames\": [\"username1\", \"username2\"]}"
}
```

**SQS Event:**

```json
{
  "Records": [
    {
      "body": "{\"usernames\": [\"username1\", \"username2\"]}"
    }
  ]
}
```

## 📤 Response Format

```json
{
  "statusCode": 200,
  "body": {
    "message": "Profile processing completed",
    "summary": {
      "total": 3,
      "successful": 2,
      "failed": 1,
      "processingTimeMs": 1500
    },
    "results": [
      {
        "username": "username1",
        "success": true,
        "profileId": "123456789"
      },
      {
        "username": "username2",
        "success": false,
        "error": "Profile not found or API error"
      }
    ]
  }
}
```

---

## 🔧 Environment Variables

Required environment variables:

- `DB_HOST` - Database host
- `DB_PORT` - Database port (default: 5432)
- `DB_USER` - Database username
- `DB_PASSWORD` - Database password
- `DB_NAME` - Database name
- `HIKER_API_URL` - Hiker API base URL
- `HIKER_API_KEY` - Hiker API access key
- `AWS_S3_BUCKET` - S3 bucket for storing profile pictures (default: 'oriane-handles')
- `AWS_S3_REGION` - S3 region (default: 'us-east-1')
- `AWS_ACCESS_KEY_ID` - AWS access key (not needed in Lambda)
- `AWS_SECRET_ACCESS_KEY` - AWS secret key (not needed in Lambda)

**Note**: See `S3_SETUP.md` for S3 bucket setup instructions.

Optional environment variables:

- `RETRIES` - Number of retry attempts for API calls (default: 3)
- `HIKER_REQUEST_DELAY_MS` - Delay between API requests in milliseconds (default: 300)
- `DEBUG_HIKER` - Enable debug logging for Hiker API calls (default: false)
- `PROCESSING_CONCURRENCY` - Number of concurrent profile processing tasks (default: 3)
- `ENVIRONMENT` - Environment name for OrianeUser records (default: 'production')

---

## ✨ Key Features

- ✅ **Concurrent Processing**: Processes multiple profiles concurrently with configurable limits (default: 3)
- ✅ **Retry Logic**: Automatically retries failed API calls with exponential backoff (default: 3 attempts)
- ✅ **Rate Limiting**: Respects API rate limits with configurable delays (default: 300ms between requests)
- ✅ **Database Upserts**: Uses INSERT ... ON CONFLICT for efficient profile updates
- ✅ **Profile Picture Storage**: Downloads and stores profile pictures to S3 with 1-year cache headers
- ✅ **Full Metadata Storage**: Stores complete Hiker API response as JSON in S3 for audit trail and data recovery
- ✅ **Timestamp Tracking**: Tracks both creation and update timestamps for profiles
- ✅ **Error Handling**: Comprehensive error handling with detailed result reporting for 404, 429, and network errors
- ✅ **User Management**: Automatically creates OrianeUser records for new usernames with default settings
- ✅ **Multi-Source Events**: Handles direct invocation, API Gateway, and SQS event formats
- ✅ **Connection Pooling**: Uses PostgreSQL connection pooling for efficient database operations

---

## 🔄 Processing Workflow

For each username, the lambda follows this sequence:

1. **API Call**: Fetches profile data from Hiker API with retry logic
2. **User Management**: Finds or creates OrianeUser record in database
3. **Metadata Storage**: Saves complete Hiker API response to S3 as JSON
4. **Image Processing**: Downloads profile picture and uploads to S3
5. **Database Update**: Saves/updates structured profile data in `insta_profiles` table
6. **Rate Limiting**: Adds delay before processing next username

The lambda processes usernames in chunks to maintain concurrency while respecting rate limits.

---

## 🗃️ Database Schema

The lambda works with two main tables:

### `oriane_users`

Stores basic user information and tracking metadata. When a new username is processed, the lambda automatically creates an OrianeUser record with:

- Username from Instagram
- Check frequency: 12 hours (43200 seconds)
- Priority: medium
- Creator flag: true
- Account status: Pending
- Environment: production (or from ENVIRONMENT env var)

### `insta_profiles`

Stores detailed Instagram profile information including:

- Basic profile data (username, full_name, biography)
- Follower/following counts and media counts
- S3-hosted profile picture URLs (stored as `https://oriane-handles.s3.us-east-1.amazonaws.com/instagram/<username>/pfp.jpg`)
- Complete Hiker API responses (stored as `https://oriane-handles.s3.us-east-1.amazonaws.com/instagram/<username>/metadata.json`)
- Verification status and privacy settings
- Business account information and categories
- Engagement metrics (average likes/comments)
- Creation and update timestamps
- Foreign key relationship to `oriane_users` table

---

## ⚠️ Error Handling

The lambda handles various error scenarios:

- ❌ **404 Not Found**: Profile doesn't exist on Instagram (logged as warning, continues processing)
- 🚦 **429 Rate Limit**: Temporary rate limiting from Hiker API (waits 2x delay before retry)
- 🌐 **Network Errors**: Connection timeouts and network issues (retries with exponential backoff)
- 💾 **Database Errors**: Connection and query failures (logged and reported in results)
- 🔄 **Retry Logic**: Up to 3 attempts with increasing delays for transient failures
- 📊 **Partial Success**: Continues processing other usernames even if some fail

All errors are logged and reported in the response results with specific error messages.

---

## 🧪 Testing

Run tests with:

```bash
bun test
```

The test suite includes:

- Lambda handler input validation
- Response structure validation
- Error handling for invalid inputs
- Multiple username processing
- Function export verification

Note: The tests use Bun's built-in test runner for better performance and native TypeScript support.

---

## 🚀 Deployment

The lambda is containerized using the provided Dockerfile and can be deployed to AWS Lambda using standard container deployment processes.

---

## 📦 Dependencies

- `axios` - HTTP client for API calls and image downloads
- `pg` - PostgreSQL database client with connection pooling
- `dotenv` - Environment variable management
- `@aws-sdk/client-s3` - AWS S3 client for profile picture and metadata storage

---

## ⚡ Performance Considerations

- **Connection Pooling**: Uses PostgreSQL connection pooling for efficient database operations
- **Chunked Processing**: Processes usernames in configurable chunks to respect concurrency limits
- **Rate Limiting**: Configurable delays between API requests to prevent overwhelming external APIs
- **Efficient Upserts**: Uses INSERT ... ON CONFLICT for efficient profile updates
- **S3 Caching**: Sets appropriate cache headers (1 day for metadata, 1 year for profile pictures)
- **Parallel Processing**: Uses Promise.all() for concurrent processing within chunks
- **Memory Management**: Properly releases database connections and handles timeouts
