# 📹 Instagram Content Metadata Updater Lambda

> **Smart metadata refresh system for individual Instagram videos**

AWS Lambda function to update Instagram content metadata by video codes.

---

## 🌟 Overview

This Lambda function receives Instagram video codes (shortcodes) and:

1. **Checks if the video exists** in the `insta_content` database table
2. **Fetches fresh metadata** (likes, views, comments, etc.) from the Hiker API
3. **Updates existing records** with the latest metrics
4. **Creates new records** for videos not yet in the database

---

## 🔄 Key Differences from Acquisition Lambda

- 🎯 **Input**: Receives video codes instead of usernames
- ⚡ **Processing**: Updates individual videos rather than bulk profile acquisition
- 🔍 **Scope**: Focused on metadata refresh rather than content discovery
- 🌐 **API Usage**: Uses `/v2/media/info` endpoint instead of `/v2/user/clips`

---

## ✨ Key Features

- ✅ **Individual Video Processing**: Handle single codes or arrays of codes
- ✅ **Metadata Updates**: Fresh likes, views, comments, and engagement metrics
- ✅ **Smart Upserts**: Updates existing records, creates new ones when needed
- ✅ **Concurrency Control**: Configurable parallel processing limits
- ✅ **Error Resilience**: Graceful handling of API failures and missing videos
- ✅ **S3 Integration**: Thumbnail upload and storage
- ✅ **Database Integration**: PostgreSQL with connection pooling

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
RETRIES=3                      # API retry attempts (default: 3)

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

- `media_id` (Primary Key): Instagram media identifier
- `code`: Instagram shortcode (unique)
- `username`: Creator username
- `user_id`: Creator Instagram ID
- `caption`: Video caption text
- `publish_date`: Publication timestamp
- `like_count`: Current like count
- `comment_count`: Current comment count
- `ig_play_count`: Current view count
- `reshare_count`: Current share count
- `coauthor_producers`: Array of collaborators
- `duration`: Video duration in seconds
- `image_url`: S3 thumbnail URL
- `video_url`: S3 video URL (preserved from acquisition)
- `is_downloaded`: Download status flag (preserved)
- `is_watched`: Watch status flag (preserved)
- `updated_at`: Last metadata update timestamp

---

## 🌐 API Endpoints Used

### Hiker API - Endpoint Discovery

The Lambda automatically discovers the correct Hiker API endpoint by trying these options in order:

1. `GET /v2/media/info?code={code}` - REST convention with query parameter
2. `GET /v2/media/info/{code}` - REST convention with path parameter
3. `GET /v2/post/info?code={code}` - Alternative naming with query parameter
4. `GET /v2/post/info/{code}` - Alternative naming with path parameter
5. `GET /v2/media?code={code}` - Simple media endpoint with query parameter
6. `GET /v2/media/{code}` - Simple media endpoint with path parameter

**First Run Discovery:**

- On the first video processed, the Lambda will test each endpoint until it finds the working one
- Once found, it caches and continues using that endpoint for all subsequent videos in the same execution
- Check the logs for `✅ Working endpoint found and cached: [endpoint]` to see which one works
- This optimization reduces API discovery overhead for batch processing

**Expected Response Structure:**

```json
{
  "response": {
    "media": {
      "pk": "12345678901234567",
      "code": "ABC123def",
      "taken_at": 1640995200,
      "caption": { "text": "Video caption" },
      "like_count": 1520,
      "comment_count": 89,
      "ig_play_count": 45670,
      "reshare_count": 12,
      "user": { "username": "creator", "pk": "987654321" },
      "video_duration": 15.5,
      "image_versions2": { "candidates": [{ "url": "thumbnail_url" }] }
    }
  }
}
```

**Manual Override:**
Once you know the working endpoint, you can optimize performance by hardcoding it in the `getVideoMetadata()` function.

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
- **API Delays**: Respects rate limits with `HIKER_REQUEST_DELAY_MS`
- **Database Pooling**: Efficient connection management
- **Memory Optimization**: Stream-based thumbnail processing
- **Error Recovery**: Continues processing despite individual failures

---

## 🔒 Security

- Environment variables for sensitive data
- AWS IAM roles for service permissions
- SSL/TLS for database connections
- Secure S3 bucket access patterns

---

## 🧪 Testing

Create a test event:

```json
{
  "codes": ["ABC123def", "XYZ789ghi"]
}
```

Expected console output:

```
📋 Processing 2 video code(s): ABC123def, XYZ789ghi
🔄 Processing video ABC123def
✅ Updated record for ABC123def (likes: 1520, views: 45670)
🔄 Processing video XYZ789ghi
✅ Created record for XYZ789ghi (likes: 832, views: 12450)
🎯 Completed processing: 2 successful, 0 failed
```
