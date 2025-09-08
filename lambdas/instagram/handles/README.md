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
      "processingTimeMs": 1500,
      "filtered": 0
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

**Response Fields:**

- `total`: Number of valid usernames processed
- `successful`: Number of profiles successfully processed
- `failed`: Number of profiles that failed processing
- `processingTimeMs`: Total processing time in milliseconds
- `filtered`: Number of invalid usernames filtered out during validation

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
- ✅ **Complete Schema Compliance**: Populates all required fields in both `oriane_users` and `insta_profiles` tables
- ✅ **Automatic User Watching**: All users added via handles lambda are automatically marked as `is_watched = true`
- ✅ **Timestamp Tracking**: Tracks creation, first fetch, and last fetch timestamps for comprehensive audit trail
- ✅ **Error Handling**: Comprehensive error handling with detailed result reporting for 404, 429, and network errors
- ✅ **User Management**: Automatically creates OrianeUser records for new usernames with proper default settings
- ✅ **Multi-Source Events**: Handles direct invocation, API Gateway, and SQS event formats
- ✅ **Connection Pooling**: Uses PostgreSQL connection pooling for efficient database operations
- ✅ **Input Validation**: Comprehensive username validation with Instagram pattern matching and length limits
- ✅ **Memory Protection**: Automatic batch size limiting to prevent Lambda timeouts and memory issues

---

## 🔄 Processing Workflow

For each username, the lambda follows this sequence:

1. **API Call**: Fetches profile data from Hiker API with retry logic
2. **User Management**: Finds or creates OrianeUser record with `is_watched = true` and all required fields
3. **Metadata Storage**: Saves complete Hiker API response to S3 as JSON
4. **Image Processing**: Downloads profile picture and uploads to S3
5. **Database Update**: Saves/updates structured profile data in `insta_profiles` table with all required fields
6. **Rate Limiting**: Adds delay before processing next username

**Key Behaviors:**

- All users added via handles lambda are automatically marked as `is_watched = true`
- All required database fields are populated with appropriate default values
- The lambda processes usernames in chunks to maintain concurrency while respecting rate limits
- Profile updates use INSERT ... ON CONFLICT to handle existing records gracefully
- Input validation filters out invalid usernames before processing begins
- Memory protection limits processing to 1000 usernames per invocation

---

## 🗃️ Database Schema

The lambda works with two main tables:

### `oriane_users`

Stores basic user information and tracking metadata. When a new username is processed, the lambda automatically creates an OrianeUser record with:

- **username**: Instagram username
- **environment**: Environment name (from ENVIRONMENT env var or 'production')
- **is_creator**: Set to `true` for all users added via handles lambda
- **is_watched**: Set to `true` for all users added via handles lambda (always watched)
- **is_deactivated**: Set to `false` initially
- **state_error**: Set to `false` initially
- **account_status**: Set to 'Pending' initially
- **created_at**: Timestamp when record was created
- **first_fetched**: Timestamp when profile was first fetched
- **last_fetched**: Timestamp when profile was last fetched

### `insta_profiles`

Stores detailed Instagram profile information including all required fields:

**Core Profile Data:**

- **user_id**: Instagram's internal user ID (primary key)
- **username**: Instagram username
- **full_name**: Display name from Instagram
- **biography**: Profile bio text
- **profile_pic**: S3-hosted profile picture URL (`https://oriane-handles.s3.us-east-1.amazonaws.com/instagram/<username>/pfp.jpg`)

**Engagement Metrics:**

- **followers_count**: Number of followers
- **following_count**: Number of following
- **media_count**: Total media count
- **posts_count**: Number of posts
- **average_likes**: Average likes per post
- **average_comments**: Average comments per post
- **engagement_rate**: Calculated engagement rate (set to null initially)

**Account Information:**

- **is_verified**: Verification status
- **is_private**: Privacy setting
- **is_business_account**: Business account flag
- **account_type**: Account type from Instagram
- **category**: Business category (if applicable)
- **external_url**: External website URL
- **public_email**: Public email address

**Tracking & Status:**

- **is_tracked**: Set to `true` for users added via handles lambda
- **is_onboarded**: Set to `false` initially
- **last_post_date**: Date of last post (set to null initially)
- **account_ref**: Account reference (set to null initially)
- **last_updated**: Last profile update timestamp

**System Fields:**

- **oriane_user_id**: Foreign key to `oriane_users` table
- **platform**: Always set to 'Instagram'
- **created_at**: Record creation timestamp
- **updated_at**: Last update timestamp

**Metadata Storage:**

- Complete Hiker API responses stored in S3 as JSON (`https://oriane-handles.s3.us-east-1.amazonaws.com/instagram/<username>/metadata.json`)

---

## 🔍 Input Validation

The lambda performs comprehensive validation on all input usernames:

**Validation Rules:**

- ✅ **Type Check**: Must be a string
- ✅ **Length Check**: 1-30 characters (Instagram username limits)
- ✅ **Pattern Check**: Only alphanumeric characters, dots, and underscores (`/^[a-zA-Z0-9._]+$/`)
- ✅ **Empty Filter**: Removes empty strings and whitespace-only usernames
- ✅ **Batch Limit**: Maximum 1000 usernames per invocation to prevent memory issues

**Validation Behavior:**

- Invalid usernames are filtered out before processing begins
- A warning is logged if any usernames are filtered
- The response includes a `filtered` count showing how many usernames were removed
- Processing continues with only valid usernames

**Example:**

```json
{
  "usernames": ["valid_user", "", "invalid@user", "another_valid_user", "x".repeat(35)]
}
```

Results in processing only: `["valid_user", "another_valid_user"]` with `filtered: 3`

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

## 🔄 Recent Updates

**Latest Improvements (v2.0)**

- ✅ **Input Validation & Sanitization**: Comprehensive username validation with Instagram pattern matching
- ✅ **Memory Protection**: Automatic limiting to 1000 usernames per invocation to prevent memory issues
- ✅ **Enhanced Error Reporting**: Detailed validation results with filtered username counts
- ✅ **Improved Logging**: Better visibility into processing with username previews and validation warnings
- ✅ **Database Connection Optimization**: Enhanced connection pool configuration with proper timeouts

**Database Schema Compliance (v1.0)**

- ✅ **Complete Field Population**: All required fields in both `oriane_users` and `insta_profiles` tables are now populated
- ✅ **Automatic User Watching**: All users added via handles lambda are automatically marked as `is_watched = true`
- ✅ **Enhanced Timestamp Tracking**: Added `first_fetched`, `last_fetched`, and `last_checked` timestamps to `oriane_users`
- ✅ **New Profile Fields**: Added `engagement_rate`, `last_post_date`, `account_ref`, `is_tracked`, and `is_onboarded` to `insta_profiles`
- ✅ **Improved Default Values**: Better default values for new user records with proper status flags

**Key Features:**

- **Robust Input Validation**: Filters invalid usernames and provides detailed feedback
- **Memory Safety**: Prevents Lambda timeouts with automatic batch size limiting
- **Complete Schema Compliance**: All database fields properly populated with appropriate defaults
- **Enhanced Monitoring**: Comprehensive logging and error reporting for production debugging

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
