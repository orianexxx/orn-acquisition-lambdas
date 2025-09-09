# 🎥 Instagram Acquisition Lambda

> Instagram Reels acquisition with video.mp4, thumbnail.jpg, metadata.json and optional
> comments.json, and resilient SQS-driven scaling.

A TypeScript AWS Lambda that collects Instagram Reels from monitored users via the Hiker API, stores metadata in PostgreSQL, and uploads media to S3. It supports new-only inserts by design, optional comments collection, rate-limit backoff, and SQS partial-batch retry.

---

## Key Behaviors (current)

- One username per invocation by default
  - SQS mapping configured with BatchSize=1 and 2s batching window.
- New-only by design
  - First-time users: fetch all content within LOOKBACK_MONTHS.
  - Subsequent runs: fetch only content on/after last_fetched day.
  - Existing media_ids are skipped entirely (no re-download/update).
- Optional comments collection
  - DISABLE_COMMENTS=true turns off comment fetching/storage.
- Resilient at scale
  - Detects HTTP 429, uses exponential backoff with jitter, and returns ReportBatchItemFailures to retry only rate-limited items.

---

## Environment (.env.sample)

Copy and edit `.env.sample` (preferred) for configuration. Important keys:

- Content window & performance
  - LOOKBACK_MONTHS=3
  - RETRIES=3
  - HIKER_REQUEST_DELAY_MS=300
  - MAX_VIDEO_DURATION=300
  - VIDEO_QUALITY=720
  - PROCESSING_CONCURRENCY=2
  - REFRESH_COOLDOWN_MINUTES=60 (not used for existing media; existing is skipped)
- Behavior flags
  - DISABLE_COMMENTS=false # true = do not fetch/store comments
- AWS S3
  - AWS_S3_BUCKET=oriane-contents
  - AWS_S3_REGION=us-east-1
  - (Local dev only) AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY
- Database (Aurora PostgreSQL)
  - DB_HOST, DB_PORT=5432, DB_USER, DB_PASSWORD, DB_NAME
- Hiker API
  - HIKER_API_KEY
  - HIKER_API_URL=https://api.hikerapi.com
  - DEBUG_HIKER=false

The pg Pool is capped (max=20) with timeouts to protect DB under high concurrency.

---

## Processing Flow

1. Validate event and extract username (supports SQS, API, direct).
2. Resolve userId and last_fetched; compute cutoff (max of last_fetched day vs LOOKBACK_MONTHS).
3. Page through /v2/user/clips with retries and backoff on 429.
4. For each recent reel (>= cutoff):
   - If media_id exists: skip entirely (new-only behavior).
   - Else, optional comments (unless DISABLE_COMMENTS=true).
   - Upload thumbnail; download/upload video unless skipped by duration.
   - Upsert insta_content: logs 🆕 Inserted vs ♻️ Updated clearly.
5. Update oriane_users.last_fetched.

---

## SQS Trigger (current)

- Queue: orn-instagram-acquisition_q
- BatchSize=1, MaximumBatchingWindowInSeconds=2
- FunctionResponseTypes=[ReportBatchItemFailures]
- ScalingConfig.MaximumConcurrency=1000 (still bounded by function/account concurrency)

This enforces one username per invocation by default.

---

## Storage

- PostgreSQL: insta_content, insta_profiles, oriane_users
  - insta_content includes created_at, updated_at, last_refreshed_at, flags, and engagement fields.
- S3 (instagram/{code}/)
  - metadata.json, video.mp4, thumbnail.jpg
  - comments.json (only when comments enabled)

---

## Deployment

Use the repository’s deploy CLI (root):

```bash
./deploy-cli.sh --platform instagram --lambda acquisition --yes
```

- Reads IMAGE_NAME and FUNCTION_NAME from lambdas/instagram/acquisition/.env (based on .env.sample)
- Builds with Dockerfile (Bun builder → AWS Lambda nodejs:18 runtime) and pushes to ECR

Note: Older scripts (push_image.sh, Dockerfile.bun/node) are not used here.

---

## Notes & Differences vs Legacy

- New-only by design (legacy always upserted updates).
- Comments optional via DISABLE_COMMENTS (legacy had no comments).
- 429 backoff + partial-batch retry (legacy had generic retries only).
- Coauthor fallback when main user is not monitored.
- Clear insert vs update logs (🆕/♻️) for observability.

---

## Local testing

```bash
bun test  # or npm test
```

The tests simulate different event shapes to validate the acquisition flow.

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
