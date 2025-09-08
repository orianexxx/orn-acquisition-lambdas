# 📹 Instagram Content Acquisition Lambda

> **Comprehensive Instagram video data acquisition and storage system**

AWS Lambda function that fetches complete Instagram video metadata and comments using video codes, storing data in both S3 and PostgreSQL.

---

## 🌟 Overview

This Lambda function receives Instagram video codes (shortcodes) and:

1. **Fetches complete video metadata** from the Hiker API (likes, views, comments, user info, music, location, etc.)
2. **Collects ALL comments** using advanced pagination (up to 1000 comments per video)
3. **Stores raw data in S3** (metadata and comments as separate JSON files)
4. **Updates/creates database records** in the `insta_content` table with structured data
5. **Downloads and stores thumbnails** in S3

---

## 🔄 Key Features

- 🎯 **Complete Data Acquisition**: Fetches both metadata and all available comments
- 📦 **Dual Storage**: Raw data in S3 + structured data in PostgreSQL
- 🔄 **Smart Pagination**: Automatically discovers and uses working comment endpoints
- ⚡ **Concurrent Processing**: Handles multiple video codes with configurable concurrency
- 🛡️ **Error Resilience**: Continues processing despite individual failures
- 🔍 **Endpoint Discovery**: Automatically finds working Hiker API endpoints

---

## 📊 Data Storage

### S3 Storage Structure

```
instagram/
├── {code}/
│   ├── metadata.json    # Complete Hiker API response (excluding comments)
│   ├── comments.json    # All comments with pagination metadata
│   └── thumbnail.jpg    # Video thumbnail image
```

### Database Schema

The lambda updates/creates records in the `insta_content` table with comprehensive video data including engagement metrics, user info, media details, and processing flags.

---

## 🚀 Usage

### 📥 Input Format

The Lambda accepts video codes in multiple formats:

**Single Code:**

```json
{
  "code": "ABC123def"
}
```

**Multiple Codes:**

```json
{
  "codes": ["ABC123def", "XYZ789ghi", "LMN456jkl"]
}
```

**SQS Event:**

```json
{
  "Records": [
    {
      "body": "{\"codes\": [\"ABC123def\", \"XYZ789ghi\"]}"
    }
  ]
}
```

### 📤 Response Format

```json
{
  "message": "Processed 3 video code(s)",
  "successful": 2,
  "failed": 1,
  "codes": ["ABC123def", "XYZ789ghi", "LMN456jkl"]
}
```

---

## 🔧 Environment Variables

### 🔴 Required

```bash
# Database Configuration
DB_HOST=                       # Database hostname
DB_PORT=                       # Database port (default: 5432)
DB_USER=                       # Database username
DB_PASSWORD=                   # Database password
DB_NAME=                       # Database name

# API Configuration
HIKER_API_KEY=                 # Hiker API authentication key
HIKER_API_URL=https://api.hikerapi.com  # Hiker API endpoint
```

### 🟡 Optional

```bash
# Performance Tuning
HIKER_REQUEST_DELAY_MS=300     # Delay between API requests (default: 300)
PROCESSING_CONCURRENCY=3       # Parallel processing limit (default: 3)

# Comment Pagination
MAX_COMMENTS_PER_VIDEO=1000    # Maximum comments to fetch per video (default: 1000)
COMMENTS_PER_PAGE=50           # Comments per pagination request (default: 50)

# AWS S3 Configuration
AWS_S3_BUCKET=oriane-contents  # S3 bucket for thumbnails (default: oriane-contents)
AWS_S3_REGION=us-east-1        # AWS region (default: us-east-1)

# Development
DEBUG_HIKER=false              # API response inspection mode (default: false)
```

---

## 🗃️ Database Schema

### insta_content Table

The Lambda updates/creates records with these fields:

**Core Fields:**

- `media_id` (Primary Key): Instagram media identifier
- `code`: Instagram shortcode (unique)
- `username`: Creator username
- `user_id`: Creator Instagram ID
- `caption`: Video caption text
- `publish_date`: Publication timestamp
- `created_at`: Record creation timestamp
- `updated_at`: Last metadata update timestamp

**Engagement Metrics:**

- `like_count`: Current like count
- `comment_count`: Current comment count
- `ig_play_count`: Current view count
- `reshare_count`: Current share count
- `favorites_count`: Current save count

**Media Information:**

- `duration`: Video duration in seconds
- `image_url`: S3 thumbnail URL
- `video_url`: S3 video URL (preserved from acquisition)
- `coauthor_producers`: Array of collaborators

**Audio Information:**

- `audio_id`: Music/audio identifier
- `audio_title`: Song/track name
- `audio_url`: Audio preview URL

**Location & Metadata:**

- `location`: Geographic location name
- `frames`: Video frame count (optional)
- `search_text`: Searchable text content (populated by indexing)

**Processing Flags:**

- `is_downloaded`: Download status flag (true if video successfully uploaded to S3)
- `is_watched`: Watch status flag (default: true)
- `is_monitored`: Whether this content is from monitored profiles (default: false)
- `is_extracted`: Content extraction status (default: false)
- `is_removed`: Content removal status (default: false)
- `is_embedded`: Embedding status (default: false)
- `is_cropped`: Cropping status (default: false)

**Monitoring & Tracking:**

- `monitored_by`: Array of usernames that monitor this content
- `last_refreshed_at`: Last data refresh timestamp

---

---

## 📄 Advanced Comment Pagination System

The lambda includes sophisticated comment pagination to capture complete comment datasets for viral videos.

### 🔄 How it Works

1. **Initial Batch**: Starts with comments from main video metadata response
2. **Endpoint Discovery**: Automatically tries 6+ different comment API endpoints
3. **Parameter Testing**: Tests multiple parameter combinations for each endpoint
4. **Complete Fetch**: Iterates through all comment pages up to configured limits
5. **Fallback Strategy**: Falls back to initial batch if pagination fails
6. **Smart Comparison**: Uses larger dataset between initial batch and paginated results

### 🛠️ Configuration

- `MAX_COMMENTS_PER_VIDEO`: Maximum comments to fetch (default: 1000)
- `COMMENTS_PER_PAGE`: Comments per API request (default: 50)
- Built-in safety limits prevent infinite loops (max 100 pages)

### 📁 S3 Storage Structure

```json
{
  "comments": [...],
  "storedAt": "2025-01-XX...",
  "source": "hiker-api",
  "version": "2.0",
  "type": "video-comments",
  "code": "ABC123def",
  "commentCount": 1247,
  "paginationUsed": true,
  "initialCommentCount": 50
}
```

### 🔍 Endpoint Discovery Process

The lambda systematically tries these endpoints with various parameter combinations:

1. `/v2/media/comments` - Primary endpoint
2. `/v1/media/comments` - Version 1 fallback
3. `/v2/media/{mediaId}/comments` - Path-based with media ID
4. `/v1/media/{mediaId}/comments` - Path-based v1
5. `/v2/media/by/code/{code}/comments` - Code-based endpoint
6. `/api/v1/media/comments` - Alternative API structure

**Parameter Testing:**

- `media_id`, `pk`, `id`, `code` as identifiers
- `count`, `limit` for pagination size
- `cursor`, `next_cursor`, `page_id`, `max_id` for pagination

---

## 🌐 API Endpoints Used

### Hiker API - Video Metadata Endpoints

The Lambda uses these endpoints in order of preference:

1. `GET /v2/media/info/by/code?code={code}` - Primary endpoint (returns 200 for found posts, 404 for unavailable)
2. `GET /v2/media/by/code?code={code}` - Fallback endpoint (deprecated but still functional)

**Endpoint Discovery:**

- Tests each endpoint until it finds the working one
- Caches the working endpoint for subsequent requests in the same execution
- Check logs for `✅ Working endpoint found and cached: [endpoint]`

### Hiker API - Comment Endpoints

The Lambda automatically discovers working comment endpoints by trying:

1. `GET /v2/media/comments` - Primary comment endpoint
2. `GET /v1/media/comments` - Version 1 fallback
3. `GET /v2/media/{mediaId}/comments` - Path-based endpoint
4. `GET /v1/media/{mediaId}/comments` - Path-based v1
5. `GET /v2/media/by/code/{code}/comments` - Code-based endpoint
6. `GET /api/v1/media/comments` - Alternative API structure

**Comment Pagination:**

- Tries multiple parameter combinations for each endpoint
- Supports various pagination cursors (`cursor`, `next_cursor`, `page_id`, `max_id`)
- Handles different response structures (`comments`, `data`, `items`, `edges`)
- Built-in safety limits prevent infinite loops (max 100 pages)

**Expected Response Structures:**

```json
// Video Metadata Response
{
  "status": "ok",
  "media_or_ad": {
    "pk": "12345678901234567",
    "code": "ABC123def",
    "taken_at": 1640995200,
    "caption": { "text": "Video caption" },
    "like_count": 1520,
    "comment_count": 89,
    "ig_play_count": 45670,
    "user": { "username": "creator", "pk": "987654321" },
    "video_duration": 15.5,
    "image_versions2": { "candidates": [{ "url": "thumbnail_url" }] }
  }
}

// Comment Response
{
  "comments": [...],
  "next_cursor": "cursor_string",
  "has_more": true
}
```

---

## 🚀 Deployment

### 🐳 Docker Build

```bash
docker build -t instagram-content-updater .
```

### 🧪 Local Testing

```bash
npm install
npm run build
npm start
```

### ☁️ AWS Lambda Deploy

1. Build Docker image
2. Push to AWS ECR
3. Create/update Lambda function with container image
4. Configure environment variables
5. Set up triggers (API Gateway, SQS, EventBridge)

---

## ⚠️ Error Handling

- ❌ **404 Responses**: Video not found (logged, continues processing)
- 🚦 **API Rate Limits**: Automatic delays and retry logic
- 💾 **Database Errors**: Column mismatch handling with fallback
- 🌐 **Network Issues**: Timeout and retry mechanisms
- ⚠️ **Invalid Input**: Validation with descriptive error messages

---

## 📊 Monitoring

Key metrics to monitor:

- **Success Rate**: Successful vs failed video processing
- **API Response Times**: Hiker API performance
- **Database Performance**: Query execution times
- **Error Rates**: Failed API calls and database operations
- **Memory Usage**: Lambda memory consumption
- **Duration**: Function execution time

---

## ⚡ Performance Considerations

- **Concurrency**: Configured via `PROCESSING_CONCURRENCY` (default: 3)
- **API Delays**: Respects rate limits with `HIKER_REQUEST_DELAY_MS` (default: 300ms)
- **Database Pooling**: Efficient PostgreSQL connection management
- **Memory Optimization**: Stream-based thumbnail processing with 60s timeout
- **Error Recovery**: Continues processing despite individual failures
- **Comment Pagination**: Automatically fetches all comments up to `MAX_COMMENTS_PER_VIDEO` limit
- **Fallback Strategy**: Falls back to initial comment batch if pagination fails
- **Endpoint Caching**: Caches working API endpoints to reduce discovery overhead
- **Parallel Storage**: Stores metadata and comments in S3 concurrently

---

## 📦 Dependencies

- `axios` - HTTP client for Hiker API calls and thumbnail downloads
- `pg` - PostgreSQL database client with connection pooling
- `@aws-sdk/client-s3` - AWS S3 client for metadata, comments, and thumbnail storage
- `dotenv` - Environment variable management

### ⚠️ Important: CommonJS Compatibility

This lambda uses simple Promise.allSettled for concurrency control to avoid ES module compatibility issues with AWS Lambda's CommonJS runtime.

---

## 🔒 Security

- Environment variables for sensitive data
- AWS IAM roles for service permissions
- SSL/TLS for database connections
- Secure S3 bucket access patterns

---

## 🧪 Testing

### 🚀 Running Tests

```bash
# Run tests with optimized test environment
NODE_ENV=test bun test

# Or run without environment variable (slower, full pagination)
bun test
```

### 🎯 Test Environment Optimization

The lambda includes intelligent test environment detection:

- **Test Mode**: Skips comment pagination to avoid timeouts, uses initial comments only
- **Production Mode**: Full comment pagination with multiple endpoint discovery
- **Performance**: Tests complete in ~13 seconds vs 21+ seconds with full pagination

### 📝 Test Event Format

Create a test event:

```json
{
  "codes": ["ABC123def", "XYZ789ghi"]
}
```

### 📊 Expected Console Output

**Test Environment (NODE_ENV=test):**

```
📋 Processing 2 video code(s): ABC123def, XYZ789ghi
🔄 Processing video ABC123def
🔍 Trying endpoint: /v2/media/info/by/code
✅ Working endpoint found and cached: /v2/media/info/by/code
📄 Starting comment collection for ABC123def
📄 Test environment detected - using initial comments only for ABC123def
📄 No initial comments found for ABC123def
📄 Storing video metadata for ABC123def
✅ Video metadata stored for ABC123def: https://bucket.s3.region.amazonaws.com/instagram/ABC123def/metadata.json
✅ Updated record for ABC123def (likes: 1520, views: 45670)
🎯 Completed processing: 2 successful, 0 failed
```

**Production Environment:**

```
📋 Processing 2 video code(s): ABC123def, XYZ789ghi
🔄 Processing video ABC123def
🔍 Trying endpoint: /v2/media/info/by/code
✅ Working endpoint found and cached: /v2/media/info/by/code
📄 Starting comment collection for ABC123def
📄 Starting comment pagination for ABC123def
🔍 Trying comment endpoint: /v2/media/comments with params: {media_id: "123456789", count: 50}
✅ Comments endpoint working: /v2/media/comments - found 50 comments
📄 Collected 50 comments (total: 50)
📄 Comment pagination completed for ABC123def: 50 total comments
📄 Storing 50 comments for ABC123def (initial batch)
✅ Video comments stored for ABC123def: https://bucket.s3.region.amazonaws.com/instagram/ABC123def/comments.json
📄 Storing video metadata for ABC123def
✅ Video metadata stored for ABC123def: https://bucket.s3.region.amazonaws.com/instagram/ABC123def/metadata.json
✅ Updated record for ABC123def (likes: 1520, views: 45670)
🎯 Completed processing: 2 successful, 0 failed
```
