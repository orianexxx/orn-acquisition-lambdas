# 🎥 Instagram Acquisition Lambda

> **Comprehensive Instagram Reels collection system with advanced media processing and intelligent data management**

A sophisticated TypeScript-based AWS Lambda function that systematically collects Instagram Reels from monitored users via the Hiker API, downloads media content, and stores comprehensive metadata in both PostgreSQL and AWS S3 with advanced comment pagination and intelligent content filtering.

---

## ✨ Core Features

- 🎯 **Intelligent Content Collection**

  - ✅ Automated Instagram Reels collection via Hiker API with full pagination support
  - ✅ Smart date-based filtering with configurable lookback periods (default: 3 months)
  - ✅ Monitored user validation with co-author support for collaborative content
  - ✅ Duplicate prevention with daily fetch tracking
  - ✅ Incremental updates - only processes new content since last run

- 💾 **Comprehensive Data Storage**

  - ✅ **PostgreSQL Database**: Structured metadata storage with engagement metrics
  - ✅ **AWS S3**: Raw API responses, media files, and organized content archives
  - ✅ **Dual Storage Strategy**: Complete Hiker API responses + processed database records
  - ✅ **Metadata Preservation**: Full API responses stored for audit and reprocessing

- 🎬 **Advanced Media Processing**

  - ✅ **Video Downloads**: Automatic video file acquisition with quality selection (720p default)
  - ✅ **Thumbnail Extraction**: High-quality thumbnail processing and S3 storage
  - ✅ **Duration Filtering**: Configurable video length limits (default: 5 minutes)
  - ✅ **Concurrent Processing**: Controlled parallel downloads with rate limiting
  - ✅ **Protected Content Handling**: Special processing for monitored content

- 💬 **Sophisticated Comment Collection**

  - ✅ **Complete Comment Pagination**: Fetches all comments up to configurable limits (1000 default)
  - ✅ **Multiple API Endpoints**: Fallback strategy across different Hiker API comment endpoints
  - ✅ **Intelligent Fallback**: Uses initial batch if pagination fails
  - ✅ **Performance Optimized**: Rate-limited requests with configurable delays
  - ✅ **Data Integrity**: Compares pagination results to ensure maximum comment capture

- ⚙️ **Runtime & Deployment**
  - ✅ **Bun Runtime**: Primary support for optimal performance [[memory:8422907]]
  - ✅ **Multi-Format Events**: Supports SQS, API Gateway, and direct invocation
  - ✅ **Docker Support**: Containerized deployment with ECR integration
  - ✅ **Error Resilience**: Comprehensive error handling with retry mechanisms

---

## 🛠️ Technical Specifications

### 🎬 Content Processing Pipeline

- **Video Processing**

  - Configurable maximum video duration (default: 300 seconds)
  - Adaptive video quality selection (default: 720px width)
  - Concurrent download management (default: 2 simultaneous downloads)
  - Automatic S3 upload with organized storage paths

- **API Integration**
  - Rate-limited Hiker API requests with configurable delay (300ms default)
  - Exponential backoff retry mechanism (3 attempts default)
  - Multiple endpoint fallback strategy for comment collection
  - Debug mode for API response inspection

### 🧠 Core Functions

#### 📦 Content Collection & Pagination

- `getUserClips(userId: string, pageId?: string)`: Fetches paginated reels from Hiker API with error handling
- `fetchAndProcessReels(userId: string, cutoff: Date)`: Manages complete pagination flow with automatic retry logic
- `processReels(items: Reel[], cutoff: Date)`: Filters and processes reel batches based on publication date
- `calculateCutoffDate(lastFetched?: string)`: Determines content fetch window based on last fetch or lookback period

#### 💬 Advanced Comment Collection

- `fetchAllComments(code: string, mediaId?: string)`: Comprehensive comment pagination with multiple endpoint fallbacks
- `tryCommentEndpoints(code: string, cursor?: string, mediaId?: string)`: Multi-endpoint strategy for comment collection
- `storeReelComments(reelData: Reel, username: string)`: Stores complete comment data with pagination metadata

#### 📷 Media & Storage Management

- `uploadThumbnailToS3(url: string, code: string)`: Handles thumbnail processing and S3 upload
- `saveReel(reelData: Reel)`: Comprehensive reel processing including video download, thumbnail extraction, and dual storage
- `storeReelMetadata(reelData: Reel, username: string)`: Stores complete Hiker API response in S3
- `storeCollectionMetadata(apiResponse: HikerApiResponse, userId: string, pageId?: string)`: Archives full API responses

#### 👤 User & Profile Management

- `validateEvent(event: any)`: Validates incoming event data across multiple sources (SQS, API Gateway, direct invocation)
- `getUserInfo(username: string)`: Retrieves user profile and fetch history with deactivation detection
- `updateUserLastFetched(username: string)`: Maintains fetch tracking for intelligent content collection scheduling

#### 🛠️ Utility & Error Handling

- `sleep(ms: number)`: Facilitates controlled delays for rate limiting and retry mechanisms
- `handleApiError(error: AxiosError, op: string)`: Specialized error handling for API interactions
- `tryUpsert(record: any, code: string)`: Database upsert with error handling and column validation

---

## 🔧 Environment Configuration

Create a `.env` file with the following configuration:

```env
# Content Processing
LOOKBACK_MONTHS=3              # Historical content fetch window
RETRIES=3                      # API retry attempts
MAX_VIDEO_DURATION=300         # Maximum video length (seconds)
VIDEO_QUALITY=720              # Target video quality (px width)
PROCESSING_CONCURRENCY=2       # Simultaneous processing limit

# Comment Pagination
MAX_COMMENTS_PER_VIDEO=1000    # Maximum comments to fetch per video
COMMENTS_PER_PAGE=50           # Comments per pagination request

# AWS Configuration
AWS_S3_BUCKET=oriane-contents  # S3 bucket for media storage
AWS_S3_REGION=us-east-1        # AWS region for S3 operations
AWS_ACCESS_KEY_ID=             # Local development only
AWS_SECRET_ACCESS_KEY=         # Local development only

# Database Configuration (Aurora PostgreSQL)
DB_HOST=                       # Aurora cluster endpoint
DB_PORT=                       # Database port (default: 5432)
DB_USER=                       # Database username
DB_PASSWORD=                   # Database password
DB_NAME=                       # Database name

# API Configuration
HIKER_API_KEY=                 # Hiker API authentication key
HIKER_API_URL=https://api.hikerapi.com  # Hiker API endpoint
HIKER_REQUEST_DELAY_MS=300     # Delay between API requests
DEBUG_HIKER=false              # API response inspection mode
```

---

## 🗃️ Database Schema

### insta_profiles

- `user_id`: Instagram user identifier (primary key)
- `username`: Instagram username (unique)

### insta_content

**Core Fields:**

- `media_id`: Unique content identifier (primary key)
- `code`: Instagram shortcode (unique)
- `username`: Creator username (from monitored profiles)
- `user_id`: Creator ID (from monitored profiles)
- `caption`: Content caption text
- `publish_date`: Publication timestamp (ISO string)
- `created_at`: Record creation timestamp
- `updated_at`: Last metadata update timestamp

**Engagement Metrics:**

- `like_count`: Like counter
- `comment_count`: Comment counter
- `ig_play_count`: Play counter
- `reshare_count`: Share counter
- `favorites_count`: Save counter

**Media Information:**

- `video_url`: S3 video storage URL
- `image_url`: S3 thumbnail URL
- `duration`: Video duration in seconds
- `coauthor_producers`: Co-creator array (JSON)

**Audio Information:**

- `audio_id`: Music/audio identifier
- `audio_title`: Song name
- `audio_url`: Audio preview URL

**Location & Metadata:**

- `location`: Location name
- `frames`: Video frame count (optional)
- `search_text`: Searchable text content (populated by indexing)

**Processing Flags:**

- `is_downloaded`: Download status flag (true if video successfully uploaded to S3)
- `is_watched`: Watch status flag (true when content has been processed)
- `is_monitored`: Whether this content is from monitored profiles (default: false)
- `is_extracted`: Content extraction status (default: false)
- `is_removed`: Content removal status (default: false)
- `is_embedded`: Embedding status (default: false)
- `is_cropped`: Cropping status (default: false)

**Monitoring & Tracking:**

- `monitored_by`: Array of usernames that monitor this content (includes actual monitored username)
- `last_refreshed_at`: Last data refresh timestamp

### oriane_users

- `username`: Instagram username (unique)
- `last_fetched`: Latest fetch timestamp (ISO string)
- `is_deactivated`: Account status flag

## 📁 S3 Storage Structure

### Content Organization

```
instagram/
├── {code}/                    # Individual reel storage
│   ├── metadata.json         # Complete Hiker API response (no comments)
│   ├── comments.json         # All comments with pagination metadata
│   ├── video.mp4            # Downloaded video file
│   └── thumbnail.jpg        # Video thumbnail
└── acquisition/
    └── {userId}/
        └── collections/
            └── {timestamp}_page_{pageId}_metadata.json  # Full API responses
```

---

## ⚙️ Runtime Support Details

### Bun Runtime (Recommended)

Offers superior performance and memory efficiency for serverless environments.

```bash
bun i
```

### Node.js Runtime

Compatible with standard AWS Lambda environments.

```bash
npm i
```

### Deno Runtime

Requires minimal adaptation of import statements and TypeScript configuration.

```bash
# Example conversion required for Deno compatibility
deno run --allow-net --allow-env --allow-read index.ts
```

---

## 🚀 Usage

### 📥 Input Format

The Lambda accepts Instagram usernames in multiple formats:

**Direct Invocation:**

```json
{
  "username": "oriane_xyz"
}
```

**API Gateway Event:**

```json
{
  "body": "{\"username\": \"oriane_xyz\"}"
}
```

**SQS Event:**

```json
{
  "Records": [
    {
      "body": "{\"username\": \"oriane_xyz\"}"
    }
  ]
}
```

### 📤 Response Format

**Success Response:**

```json
{
  "statusCode": 200,
  "body": "{\"message\": \"Collected 15 reels for oriane_xyz\", \"count\": 15}"
}
```

**Already Processed Today:**

```json
{
  "statusCode": 200,
  "body": "{\"message\": \"Username oriane_xyz already updated today\", \"count\": 0}"
}
```

**Debug Mode:**

```json
{
  "statusCode": 200,
  "body": "{\"debug\": \"schema logged\"}"
}
```

### 🔄 Processing Flow

1. **Event Validation**: Extracts username from various event formats
2. **User Lookup**: Validates user exists in monitored profiles
3. **Duplicate Check**: Prevents processing if already run today
4. **Date Calculation**: Determines content fetch window (last fetch or lookback period)
5. **Content Collection**: Fetches all reels via Hiker API with pagination
6. **Media Processing**: Downloads videos, thumbnails, and collects comments
7. **Dual Storage**: Saves to both PostgreSQL database and S3
8. **Completion**: Updates last_fetched timestamp

---

## 🧪 Testing Locally

The project includes a test file (`test.ts`) that simulates different event sources:

```bash
# Bun
bun test

# Node.js
npm test
```

The test script simulates an API Gateway event with a sample Instagram username ('oriane_xyz') to verify the entire collection flow.

---

## 🐳 Docker Support

### Bun Runtime

```bash
docker build -f Dockerfile.bun -t instagram-collector .
docker run -it --env-file .env instagram-collector
```

### Node.js Runtime

```bash
docker build -f Dockerfile.node -t instagram-collector .
docker run -it --env-file .env instagram-collector
```

---

## 🚀 Deployment

The project includes a `push_image.sh` script for automated deployment to AWS:

```bash
chmod +x push_image.sh
./push_image.sh
```

This script performs the following operations:

1. Creates an ECR repository if it doesn't exist
2. Authenticates Docker with AWS ECR
3. Builds a platform-specific Docker image (linux/amd64)
4. Tags and pushes the image to ECR
5. Handles cleanup of temporary files
6. Includes error handling and validation steps throughout the process

### 🔧 Deployment Configuration

The `push_image.sh` script uses these configuration variables:

- `ACCOUNT_ID`: AWS account identifier
- `AWS_REGION`: Target AWS region
- `FUNCTION_NAME`: Lambda function name
- `IMAGE_NAME`: ECR repository name
- `ROLE`: IAM role for execution

---

## 📄 Advanced Comment Collection System

Comprehensive comment collection with intelligent pagination and multiple endpoint fallbacks.

### 🎯 Key Features

- ✅ **Multi-Endpoint Strategy**: Tries different Hiker API comment endpoints with various parameter combinations
- ✅ **Complete Pagination**: Fetches all comments up to configurable limits (1000 default)
- ✅ **Intelligent Fallback**: Uses initial batch if pagination fails or returns fewer comments
- ✅ **Performance Optimized**: Rate-limited requests with configurable delays (300ms default)
- ✅ **Data Integrity**: Compares pagination results to ensure maximum comment capture
- ✅ **Safety Limits**: Prevents infinite loops with maximum page limits (100 pages)

### 📊 Configuration Options

```env
MAX_COMMENTS_PER_VIDEO=1000    # Maximum comments per video (recommended: 500-2000)
COMMENTS_PER_PAGE=50           # Comments per API call (recommended: 25-100)
HIKER_REQUEST_DELAY_MS=300     # Delay between comment requests
```

### 🔄 Comment Collection Process

1. **Initial Batch**: Extracts comments from main reel API response
2. **Pagination**: Attempts to fetch additional comments using multiple endpoints:
   - `/v2/media/comments` with `media_id` parameter
   - `/v2/media/comments` with `code` parameter
   - `/v2/media/comments` with `shortcode` parameter
3. **Fallback Logic**: Uses initial batch if pagination fails or returns fewer comments
4. **Storage**: Saves complete comment data with pagination metadata

### 📝 S3 Storage Structure

Comments are stored separately with comprehensive metadata:

```
instagram/{code}/
├── metadata.json     # Complete Hiker API response (excluding comments)
├── comments.json     # All comments with pagination metadata
├── video.mp4        # Downloaded video file
└── thumbnail.jpg    # Video thumbnail
```

### 📊 Performance Impact

- **Standard videos** (< 100 comments): +2-5 seconds
- **Popular videos** (100-1000 comments): +10-30 seconds
- **Viral videos** (1000+ comments): +30-120 seconds
- **Rate limiting** respected to prevent API throttling
- **Concurrent processing** maintains overall system performance

---

## ⚠️ Error Handling & Resilience

- 🌐 **API Error Handling**: Comprehensive Hiker API error handling with retry mechanism and exponential backoff
- 💾 **S3 Upload Management**: Graceful S3 upload failure handling with detailed error logging and partial success
- 📊 **Database Operations**: Robust database error handling with column validation and transaction safety
- 🚦 **Rate Limiting**: Built-in protection with configurable delays to prevent API throttling
- ❌ **Profile Validation**: Invalid profile handling with automatic deactivation detection
- ⚙️ **Media Processing**: Error recovery for video downloads, thumbnail processing, and comment collection
- 🔄 **Retry Logic**: Exponential backoff for failed API requests with maximum retry limits
- 🛡️ **Graceful Degradation**: Continues processing even if individual items fail
- 🚀 **Deployment Safety**: Comprehensive error handling with descriptive messaging and cleanup

---

## ⚡ Performance Considerations

- 🔄 **Concurrent Processing**: Configurable concurrent download management (default: 2 simultaneous)
- ⚙️ **Quality Optimization**: Adaptive video quality selection for bandwidth optimization (720p default)
- 🤖 **Smart Filtering**: Intelligent content filtering based on publication date and monitored users
- ⚡ **Efficient Pagination**: Early termination when reaching cutoff dates to minimize API calls
- 🚪 **Resource Management**: Timeout protection and memory-efficient processing
- 🚦 **Rate Limiting**: Built-in API rate limiting to prevent throttling (300ms delays)
- 📄 **Comment Optimization**: Advanced pagination with intelligent fallback strategies
- 🛑 **Fallback Logic**: Graceful degradation when pagination fails
- 💾 **Dual Storage**: Efficient storage strategy with both structured (DB) and raw (S3) data
- 🔄 **Incremental Updates**: Only processes new content since last fetch to minimize processing time

---

## 🔒 Security Features

- 🚫 **Protected Content**: Special handling for monitored content with watch-only processing
- 🔐 **Credential Management**: Secure environment variable isolation and runtime-specific credential handling
- 💾 **S3 Security**: Secure uploads with proper content type enforcement and access controls
- 🚦 **API Protection**: Rate limiting and request throttling to prevent abuse and API blocking
- 🔑 **Access Control**: Runtime-specific AWS credential handling (Lambda vs local development)
- 🚀 **Deployment Security**: Ephemeral credentials and secure ECR image deployment
- 🛡️ **Data Validation**: Input validation and sanitization for all user inputs
- 🔒 **SSL/TLS**: Secure database connections with SSL certificate handling for AWS RDS

---

## 🤝 Contributing

1. Fork the repository
2. Create your feature branch
3. Implement changes with tests
4. Submit a pull request

---

## 📦 Dependencies

- `axios` - HTTP client for Hiker API calls and media downloads
- `pg` - PostgreSQL database client for Aurora database connectivity
- `dotenv` - Environment variable management and configuration
- `@aws-sdk/client-s3` - AWS S3 client for media, thumbnail, and metadata storage

### ⚠️ Important: Runtime Compatibility

This lambda is optimized for Bun runtime [[memory:8422907]] and uses simple Promise.allSettled for concurrency control instead of external libraries to ensure compatibility across different runtime environments and avoid ES module issues.

---

## 📄 License

© 2025 Oriane Inc. All Rights Reserved.

This software is the proprietary and confidential property of Oriane Inc. No part of this software may be reproduced, distributed, or transmitted in any form or by any means, including photocopying, recording, or other electronic or mechanical methods, without the prior written permission of Oriane Inc.

This software is provided by Oriane Inc. "as is" and any express or implied warranties, including, but not limited to, the implied warranties of merchantability and fitness for a particular purpose are disclaimed. In no event shall Oriane Inc. be liable for any direct, indirect, incidental, special, exemplary, or consequential damages (including, but not limited to, procurement of substitute goods or services; loss of use, data, or profits; or business interruption) however caused and on any theory of liability, whether in contract, strict liability, or tort (including negligence or otherwise) arising in any way out of the use of this software, even if advised of the possibility of such damage.

Unauthorized use, reproduction, or distribution of this software or any portion of it may result in severe civil and criminal penalties, and will be prosecuted to the maximum extent possible under the law.
