# 👤 Instagram Handles Lambda

> **Profile data collection and management system for Instagram users**

This AWS Lambda function processes Instagram profile handles by scraping profile information from the Hiker API and storing/updating it in the `insta_profiles` database table.

---

## 🌟 Overview

The lambda receives an array of Instagram usernames and:

1. **Fetches profile data** from the Hiker API for each username
2. **Creates or finds** corresponding OrianeUser records
3. **Stores/updates** profile information in the `insta_profiles` table
4. **Returns processing results** including success/failure counts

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

- ✅ **Concurrent Processing**: Processes multiple profiles concurrently with configurable limits
- ✅ **Retry Logic**: Automatically retries failed API calls with exponential backoff
- ✅ **Rate Limiting**: Respects API rate limits with configurable delays
- ✅ **Database Upserts**: Uses INSERT ... ON CONFLICT for efficient profile updates
- ✅ **Profile Picture Storage**: Downloads and stores profile pictures to S3 instead of using temporary Instagram URLs
- ✅ **Full Metadata Storage**: Stores complete Hiker API response as JSON for audit trail and data recovery
- ✅ **Timestamp Tracking**: Tracks both creation and update timestamps for profiles
- ✅ **Error Handling**: Comprehensive error handling with detailed result reporting
- ✅ **User Management**: Automatically creates OrianeUser records for new usernames

---

## 🗃️ Database Schema

The lambda works with two main tables:

### `oriane_users`

Stores basic user information and tracking metadata.

### `insta_profiles`

Stores detailed Instagram profile information including:

- Basic profile data (username, full_name, biography)
- Follower/following counts and media counts
- S3-hosted profile picture URLs (stored as `s3://oriane-handles/instagram/<username>/pfp.jpg`)
- Complete Hiker API responses (stored as `s3://oriane-handles/instagram/<username>/metadata.json`)
- Verification status and privacy settings
- Business account information and categories
- Engagement metrics (average likes/comments)
- Creation and update timestamps

---

## ⚠️ Error Handling

The lambda handles various error scenarios:

- ❌ **404 Not Found**: Profile doesn't exist on Instagram
- 🚦 **429 Rate Limit**: Temporary rate limiting from Hiker API
- 🌐 **Network Errors**: Connection timeouts and network issues
- 💾 **Database Errors**: Connection and query failures

All errors are logged and reported in the response results.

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
- `pg` - PostgreSQL database client
- `p-limit` - Concurrency limiting
- `dotenv` - Environment variable management
- `@aws-sdk/client-s3` - AWS S3 client for profile picture storage
- `@aws-sdk/lib-storage` - AWS S3 upload utilities

---

## ⚡ Performance Considerations

- Uses connection pooling for database operations
- Configurable concurrency limits to prevent overwhelming external APIs
- Efficient upsert operations to minimize database load
- Request delays to respect API rate limits
