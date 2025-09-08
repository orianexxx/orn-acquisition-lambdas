# 🎥 Instagram Content Collector Lambda

> **Sophisticated content acquisition system with advanced media handling and multi-runtime support**

A sophisticated TypeScript-based AWS Lambda function for collecting and managing Instagram reels content, featuring advanced media handling, intelligent content processing, and multi-runtime support (Bun, Node.js, or Deno).

---

## ✨ Core Features

- 🤖 **Smart Content Collection**

  - ✅ Automated Instagram reel collection with pagination support
  - ✅ Intelligent date-based content fetching with configurable lookback periods
  - ✅ Concurrent download management with customizable limits
  - ✅ Video quality selection and duration filtering

- 💾 **Storage & Processing**

  - ✅ AWS S3 for media storage
  - ✅ Aurora PostgreSQL for metadata storage
  - ✅ Automatic thumbnail extraction and processing
  - ✅ Configurable video quality selection
  - ✅ Protected content handling with watch status tracking

- ⚙️ **Runtime Support**

  - ✅ Primary support for Bun runtime (recommended for performance)
  - ✅ Compatible with Node.js 18+ runtime
  - ✅ Adaptable for Deno runtime
  - ✅ Docker support for all runtime environments

- 🚀 **Deployment Automation**
  - ✅ Streamlined AWS ECR image deployment
  - ✅ Platform-specific build optimization
  - ✅ Automatic repository creation
  - ✅ Integrated cleanup and error handling

---

## 🛠️ Technical Specifications

### 🎬 Content Processing Features

- **Video Processing**

  - Configurable maximum video duration (default: 300 seconds)
  - Adaptive video quality selection (default: 720px width)
  - Concurrent download management (default: 2 simultaneous downloads)

- **API Integration**
  - Rate-limited API requests with configurable delay
  - Exponential backoff retry mechanism
  - Debug mode for API response inspection

### 🧠 Core Functions

#### 📦 Content Collection

- `getUserClips(userId: string, pageId?: string)`: Fetches paginated reels with error handling and handles API responses for user content
- `fetchAndProcessReels(userId: string, cutoff: Date)`: Manages pagination and content processing flow with automatic retry logic
- `processReels(items: Reel[], cutoff: Date)`: Filters and processes reel batches based on publication date

#### 📷 Media Management

- `uploadThumbnailToS3(url: string, code: string)`: Handles thumbnail processing and S3 upload with organized storage paths
- `saveReel(reelData: Reel)`: Comprehensive reel processing including video quality selection, thumbnail extraction, and metadata storage
- `calculateCutoffDate(lastFetched?: string)`: Determines content fetch window based on last fetch date or configurable lookback period

#### 👤 User Management

- `validateEvent(event: any)`: Validates incoming event data across multiple sources (SQS, API Gateway, direct invocation)
- `getUserInfo(username: string)`: Retrieves user profile and fetch history with deactivation detection
- `updateUserLastFetched(username: string)`: Maintains fetch tracking for intelligent content collection scheduling

#### 🛠️ Utility Functions

- `sleep(ms: number)`: Facilitates controlled delays for rate limiting and retry mechanisms
- `handleApiError(error: AxiosError, op: string)`: Specialized error handling for API interactions

---

## 🔧 Environment Configuration

Create a `.env` file with the following configuration:

```env
# Content Processing
LOOKBACK_MONTHS=3              # Historical content fetch window
RETRIES=3                      # API retry attempts
MAX_VIDEO_DURATION=300         # Maximum video length (seconds)
VIDEO_QUALITY=720              # Target video quality (px width)
DOWNLOAD_CONCURRENCY=2         # Simultaneous download limit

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

- `user_id`: Instagram user identifier
- `username`: Instagram username

### insta_content

- `media_id`: Unique content identifier
- `code`: Instagram shortcode
- `video_url`: S3 video storage URL
- `image_url`: S3 thumbnail URL
- `caption`: Content caption
- `publish_date`: Publication timestamp
- `like_count`: Like counter
- `comment_count`: Comment counter
- `ig_play_count`: Play counter
- `reshare_count`: Share counter
- `coauthor_producers`: Co-creator array
- `username`: Creator username
- `user_id`: Creator ID
- `duration`: Video duration in seconds
- `is_downloaded`: Download status flag
- `is_watched`: Watch status flag
- `is_monitored`: Protection status flag

### oriane_users

- `username`: Instagram username
- `last_fetched`: Latest fetch timestamp
- `is_deactivated`: Account status flag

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

```json
{
  "statusCode": 200,
  "body": "{\"message\": \"Collected 15 reels for oriane_xyz\", \"count\": 15}"
}
```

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

## ⚠️ Error Handling

- 🌐 Comprehensive API error handling with retry mechanism and exponential backoff
- 💾 S3 upload failure management with detailed error logging
- 📊 Database operation error handling with transaction safety
- 🚦 Rate limiting protection with configurable delays
- ❌ Invalid profile handling with automatic deactivation detection
- ⚙️ Media processing error recovery with partial success capabilities
- 🚀 Deployment error handling with descriptive messaging

---

## ⚡ Performance Considerations

- 🔄 Concurrent download management with configurable limits
- ⚙️ Configurable quality selection for bandwidth optimization
- 🤖 Smart content filtering based on publication date
- ⚡ Efficient pagination handling with early termination
- 🚪 Resource-aware processing with timeout protection
- 🚦 Rate-limited API interactions to prevent throttling

---

## 🔒 Security Features

- 🚫 Protected content handling with special processing rules
- 🔐 Secure credential management with environment isolation
- 💾 S3 secure upload with proper content type enforcement
- 🚦 API rate limiting to prevent abuse
- 🔑 Access key protection with runtime-specific handling
- 🚀 Deployment security with ephemeral credentials

---

## 🤝 Contributing

1. Fork the repository
2. Create your feature branch
3. Implement changes with tests
4. Submit a pull request

---

## 📄 License

© 2025 Oriane Inc. All Rights Reserved.

This software is the proprietary and confidential property of Oriane Inc. No part of this software may be reproduced, distributed, or transmitted in any form or by any means, including photocopying, recording, or other electronic or mechanical methods, without the prior written permission of Oriane Inc.

This software is provided by Oriane Inc. "as is" and any express or implied warranties, including, but not limited to, the implied warranties of merchantability and fitness for a particular purpose are disclaimed. In no event shall Oriane Inc. be liable for any direct, indirect, incidental, special, exemplary, or consequential damages (including, but not limited to, procurement of substitute goods or services; loss of use, data, or profits; or business interruption) however caused and on any theory of liability, whether in contract, strict liability, or tort (including negligence or otherwise) arising in any way out of the use of this software, even if advised of the possibility of such damage.

Unauthorized use, reproduction, or distribution of this software or any portion of it may result in severe civil and criminal penalties, and will be prosecuted to the maximum extent possible under the law.
