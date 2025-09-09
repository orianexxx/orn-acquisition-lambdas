# 🗃️ Instagram Lambdas Metadata Storage Architecture

> **Comprehensive data archival system with complete metadata preservation**

All three Instagram lambdas store complete Hiker API responses as metadata in S3 for audit trails, data recovery, and future analysis. This dual storage strategy ensures both structured data in PostgreSQL and raw data preservation in S3.

## 🌟 Overview

The metadata storage system provides:

- **📦 Complete Data Preservation**: Never lose original API responses
- **🔍 Full Audit Trail**: Track all data collection activities with timestamps
- **🔄 Data Recovery**: Rebuild databases from S3 archives if needed
- **🚀 Future Flexibility**: Access to all original fields for new features
- **🛡️ Compliance**: Full data lineage and timestamp tracking
- **⚡ Performance**: Permanent S3 URLs replace temporary Instagram CDN links

## 🗃️ S3 Storage Structure

### 👤 **Handles Lambda Storage** (`s3://oriane-handles/instagram/`)

```
instagram/
├── <username>/
│   ├── pfp.jpg                          # Profile pictures (1-year cache)
│   └── metadata.json                    # Complete Hiker API response
```

**Storage Details:**

- **Profile Pictures**: Downloaded and stored permanently with 1-year cache headers
- **Metadata**: Complete Hiker API profile response with all fields preserved
- **Cache Strategy**: Profile pictures cached for 1 year, metadata for 1 day

### 📹 **Content Lambda Storage** (`s3://oriane-contents/instagram/`)

```
instagram/
├── <code>/
│   ├── metadata.json                    # Complete video metadata (excluding comments)
│   ├── comments.json                    # All comments with pagination metadata
│   └── thumbnail.jpg                    # Video thumbnail image
```

**Storage Details:**

- **Video Metadata**: Complete Hiker API response excluding comments
- **Comments**: Separate file with all comments and pagination metadata
- **Thumbnails**: Downloaded and stored permanently
- **Cache Strategy**: All files cached for 1 day

### 📊 **Acquisition Lambda Storage** (`s3://oriane-contents/instagram/`)

```
instagram/
├── acquisition/
│   ├── <userId>/collections/            # User collection metadata
│   │   └── <timestamp>_metadata.json    # API responses with pagination
│   └── <username>/reels/<code>/         # Individual reel data
│       ├── metadata.json                # Complete Hiker API response
│       ├── video.mp4                    # Downloaded video file
│       ├── thumbnail.jpg                # Video thumbnail
│       └── comments.json                # Comments (if enabled)
```

**Storage Details:**

- **Collection Metadata**: Complete API responses for user clip collections
- **Individual Reels**: Complete reel data with video files and thumbnails
- **Video Files**: Downloaded and stored permanently (if not skipped by duration)
- **Comments**: Optional comment collection based on DISABLE_COMMENTS flag
- **Cache Strategy**: Metadata cached for 1 day, media files for 1 year

## 📝 Metadata Format & Schema

### Common Metadata Fields

Each metadata.json file includes standardized fields for tracking and identification:

```json
{
  "storedAt": "2024-01-15T10:30:00.000Z",
  "source": "hiker-api",
  "version": "2.0",
  "type": "profile|video-content|individual-reel|user-clips-collection",
  "lambda": "handles|content|acquisition",
  "processingTimeMs": 1500,
  "retryCount": 0
  // ... original Hiker API response data
}
```

### 👤 **Handles Lambda Metadata**

**File**: `s3://oriane-handles/instagram/<username>/metadata.json`

```json
{
  "user": {
    "pk": "12345678901234567",
    "username": "example_user",
    "full_name": "Example User",
    "biography": "User bio text",
    "profile_pic_url": "https://instagram.com/profile_pic.jpg",
    "follower_count": 1500,
    "following_count": 300,
    "media_count": 45,
    "is_verified": false,
    "is_private": false,
    "is_business_account": true,
    "account_type": 2,
    "category": "Business",
    "external_url": "https://example.com",
    "public_email": "user@example.com"
  },
  "storedAt": "2024-01-15T10:30:00.000Z",
  "source": "hiker-api",
  "version": "2.0",
  "type": "profile",
  "lambda": "handles",
  "processingTimeMs": 1200,
  "retryCount": 0,
  "username": "example_user",
  "profileId": "12345678901234567"
}
```

### 📹 **Content Lambda Metadata**

**File**: `s3://oriane-contents/instagram/<code>/metadata.json`

```json
{
  "media_or_ad": {
    "pk": "12345678901234567",
    "code": "ABC123def",
    "taken_at": 1640995200,
    "caption": {
      "text": "Video caption text"
    },
    "like_count": 1520,
    "comment_count": 89,
    "ig_play_count": 45670,
    "reshare_count": 45,
    "favorites_count": 23,
    "user": {
      "username": "creator",
      "pk": "987654321"
    },
    "video_duration": 15.5,
    "image_versions2": {
      "candidates": [
        {
          "url": "https://instagram.com/thumbnail.jpg",
          "width": 1080,
          "height": 1920
        }
      ]
    },
    "video_versions": [
      {
        "url": "https://instagram.com/video.mp4",
        "width": 720,
        "height": 1280,
        "type": 101
      }
    ]
  },
  "storedAt": "2024-01-15T10:30:00.000Z",
  "source": "hiker-api",
  "version": "2.0",
  "type": "video-content",
  "lambda": "content",
  "processingTimeMs": 2500,
  "retryCount": 0,
  "code": "ABC123def",
  "mediaId": "12345678901234567"
}
```

### 📹 **Content Lambda Comments**

**File**: `s3://oriane-contents/instagram/<code>/comments.json`

```json
{
  "comments": [
    {
      "pk": "comment_id_123",
      "text": "Great video!",
      "created_at": 1640995200,
      "user": {
        "username": "commenter",
        "pk": "commenter_id"
      },
      "like_count": 5
    }
  ],
  "storedAt": "2024-01-15T10:30:00.000Z",
  "source": "hiker-api",
  "version": "2.0",
  "type": "video-comments",
  "code": "ABC123def",
  "commentCount": 1247,
  "paginationUsed": true,
  "initialCommentCount": 50,
  "endpointsTried": ["/v2/media/comments", "/v1/media/comments"],
  "processingTimeMs": 15000
}
```

### 📊 **Acquisition Lambda - Collections**

**File**: `s3://oriane-contents/instagram/acquisition/<userId>/collections/<timestamp>_metadata.json`

```json
{
  "response": {
    "items": [
      {
        "pk": "reel_id_1",
        "code": "ABC123def",
        "taken_at": 1640995200,
        "caption": {
          "text": "Reel caption"
        },
        "like_count": 1000,
        "comment_count": 50,
        "ig_play_count": 5000,
        "user": {
          "username": "creator",
          "pk": "user_id"
        }
      }
    ],
    "more_available": true,
    "next_max_id": "next_page_token"
  },
  "storedAt": "2024-01-15T10:30:00.000Z",
  "source": "hiker-api",
  "version": "2.0",
  "type": "user-clips-collection",
  "lambda": "acquisition",
  "userId": "123456789",
  "username": "example_user",
  "pageId": "abc123",
  "itemCount": 25,
  "hasMore": true,
  "nextPageId": "next_page_token",
  "processingTimeMs": 3000,
  "retryCount": 0
}
```

### 📊 **Acquisition Lambda - Individual Reels**

**File**: `s3://oriane-contents/instagram/acquisition/<username>/reels/<code>/metadata.json`

```json
{
  "media_or_ad": {
    "pk": "12345678901234567",
    "code": "ABC123def",
    "taken_at": 1640995200,
    "caption": {
      "text": "Reel caption text"
    },
    "like_count": 1520,
    "comment_count": 89,
    "ig_play_count": 45670,
    "user": {
      "username": "creator",
      "pk": "987654321"
    },
    "video_duration": 15.5,
    "image_versions2": {
      "candidates": [
        {
          "url": "https://instagram.com/thumbnail.jpg"
        }
      ]
    },
    "video_versions": [
      {
        "url": "https://instagram.com/video.mp4",
        "type": 101
      }
    ]
  },
  "storedAt": "2024-01-15T10:30:00.000Z",
  "source": "hiker-api",
  "version": "2.0",
  "type": "individual-reel",
  "lambda": "acquisition",
  "username": "example_user",
  "code": "ABC123def",
  "mediaId": "12345678901234567",
  "processingTimeMs": 2000,
  "retryCount": 0,
  "videoDownloaded": true,
  "thumbnailDownloaded": true,
  "commentsCollected": true
}
```

## 🔧 S3 Object Metadata & Headers

Each file includes comprehensive S3 object metadata for tracking and optimization:

### 👤 **Handles Lambda Metadata**

**Profile Pictures** (`pfp.jpg`):

- `Content-Type`: `image/jpeg`
- `Cache-Control`: `max-age=31536000` (1 year)
- `username`: Instagram username
- `dataType`: "profile-picture"
- `storedAt`: ISO timestamp
- `source`: "hiker-api"

**Profile Metadata** (`metadata.json`):

- `Content-Type`: `application/json`
- `Cache-Control`: `max-age=86400` (1 day)
- `username`: Instagram username
- `dataType`: "hiker-profile-response"
- `storedAt`: ISO timestamp
- `source`: "hiker-api"
- `version`: "2.0"

### 📹 **Content Lambda Metadata**

**Video Metadata** (`metadata.json`):

- `Content-Type`: `application/json`
- `Cache-Control`: `max-age=86400` (1 day)
- `code`: Instagram post/video code
- `dataType`: "hiker-video-response"
- `storedAt`: ISO timestamp
- `source`: "hiker-api"
- `version`: "2.0"

**Comments** (`comments.json`):

- `Content-Type`: `application/json`
- `Cache-Control`: `max-age=86400` (1 day)
- `code`: Instagram post/video code
- `dataType`: "hiker-comments-response"
- `storedAt`: ISO timestamp
- `source`: "hiker-api"
- `version`: "2.0"
- `commentCount`: Number of comments collected

**Thumbnails** (`thumbnail.jpg`):

- `Content-Type`: `image/jpeg`
- `Cache-Control`: `max-age=86400` (1 day)
- `code`: Instagram post/video code
- `dataType`: "video-thumbnail"
- `storedAt`: ISO timestamp
- `source`: "hiker-api"

### 📊 **Acquisition Lambda Metadata**

**Collection Metadata** (`<timestamp>_metadata.json`):

- `Content-Type`: `application/json`
- `Cache-Control`: `max-age=86400` (1 day)
- `userId`: Instagram user ID
- `username`: Instagram username
- `pageId`: API pagination ID
- `dataType`: "hiker-clips-collection"
- `storedAt`: ISO timestamp
- `source`: "hiker-api"
- `version`: "2.0"
- `itemCount`: Number of items in collection

**Individual Reel Metadata** (`metadata.json`):

- `Content-Type`: `application/json`
- `Cache-Control`: `max-age=86400` (1 day)
- `code`: Instagram reel code
- `username`: Instagram username
- `dataType`: "hiker-reel-response"
- `storedAt`: ISO timestamp
- `source`: "hiker-api"
- `version`: "2.0"

**Video Files** (`video.mp4`):

- `Content-Type`: `video/mp4`
- `Cache-Control`: `max-age=31536000` (1 year)
- `code`: Instagram reel code
- `username`: Instagram username
- `dataType`: "downloaded-video"
- `storedAt`: ISO timestamp
- `source`: "hiker-api"
- `quality`: Video quality (720p, 1080p, etc.)

**Video Thumbnails** (`thumbnail.jpg`):

- `Content-Type`: `image/jpeg`
- `Cache-Control`: `max-age=31536000` (1 year)
- `code`: Instagram reel code
- `username`: Instagram username
- `dataType`: "video-thumbnail"
- `storedAt`: ISO timestamp
- `source`: "hiker-api"

## 🎯 Benefits & Use Cases

### 📦 **Data Preservation**

1. **Complete Data Backup**: Never lose original API responses
2. **Future-Proof Storage**: Access to all original fields for new features
3. **API Version Compatibility**: Preserve data from different API versions
4. **Data Recovery**: Rebuild database from S3 archives if needed

### 🔍 **Audit & Compliance**

1. **Full Audit Trail**: Know exactly when and what data was collected
2. **Data Lineage**: Complete tracking of data sources and processing
3. **Compliance**: Meet regulatory requirements for data retention
4. **Debugging**: Full context for troubleshooting API changes

### ⚡ **Performance & Optimization**

1. **Permanent URLs**: Replace temporary Instagram CDN links with permanent S3 URLs
2. **Optimized Caching**: Strategic cache headers for different content types
3. **Bandwidth Savings**: Reduce API calls by storing complete responses
4. **Fast Retrieval**: Direct S3 access for data analysis and processing

### 🔄 **Data Processing**

1. **Batch Processing**: Process large datasets from S3 archives
2. **Data Analysis**: Access to complete historical data for analytics
3. **Feature Development**: Use raw data to build new features
4. **Data Migration**: Easy migration between systems using S3 archives

## 📊 Cache Strategy & Performance

### **Cache Headers by Content Type**

| Content Type         | Cache Duration     | Reason                                    |
| -------------------- | ------------------ | ----------------------------------------- |
| **Profile Pictures** | 1 year (31536000s) | Rarely change, high bandwidth             |
| **Video Files**      | 1 year (31536000s) | Permanent content, large files            |
| **Metadata Files**   | 1 day (86400s)     | May need updates, small files             |
| **Thumbnails**       | 1 day (86400s)     | Balance between freshness and performance |
| **Comments**         | 1 day (86400s)     | May have new comments, moderate size      |

### **Performance Benefits**

- **Reduced API Calls**: Store complete responses to minimize future API usage
- **Faster Access**: Direct S3 access vs API calls for data retrieval
- **Bandwidth Optimization**: Strategic caching reduces data transfer
- **Cost Efficiency**: Lower API costs and reduced Lambda execution time

## 🛡️ Error Handling & Resilience

### **S3 Upload Strategy**

- **Non-Blocking**: S3 upload failures don't break lambda execution
- **Graceful Degradation**: Processing continues even if metadata storage fails
- **Error Logging**: Comprehensive logging of S3 operations
- **Retry Logic**: Automatic retries for transient S3 failures

### **Data Integrity**

- **Atomic Operations**: Complete metadata files or none at all
- **Validation**: Verify file integrity after upload
- **Backup Strategy**: Multiple storage locations for critical data
- **Monitoring**: Track S3 upload success rates and performance

## 🔍 Usage Examples & Queries

### **Query by Username (Handles)**

```bash
# Profile data
s3://oriane-handles/instagram/advocat_dk/metadata.json
s3://oriane-handles/instagram/advocat_dk/pfp.jpg

# List all profiles
aws s3 ls s3://oriane-handles/instagram/ --recursive
```

### **Query by Content Code (Content)**

```bash
# Video metadata and comments
s3://oriane-contents/instagram/ABC123def/metadata.json
s3://oriane-contents/instagram/ABC123def/comments.json
s3://oriane-contents/instagram/ABC123def/thumbnail.jpg

# Find all videos by code pattern
aws s3 ls s3://oriane-contents/instagram/ --recursive | grep "ABC123"
```

### **Query User's Collection History (Acquisition)**

```bash
# Collection metadata
s3://oriane-contents/instagram/acquisition/123456789/collections/

# List all collections for a user
aws s3 ls s3://oriane-contents/instagram/acquisition/123456789/collections/
```

### **Query Individual Reel (Acquisition)**

```bash
# Complete reel data
s3://oriane-contents/instagram/acquisition/username/reels/ABC123def/metadata.json
s3://oriane-contents/instagram/acquisition/username/reels/ABC123def/video.mp4
s3://oriane-contents/instagram/acquisition/username/reels/ABC123def/thumbnail.jpg
s3://oriane-contents/instagram/acquisition/username/reels/ABC123def/comments.json

# Find all reels for a user
aws s3 ls s3://oriane-contents/instagram/acquisition/username/reels/ --recursive
```

### **Data Analysis Queries**

```bash
# Count total profiles stored
aws s3 ls s3://oriane-handles/instagram/ --recursive | wc -l

# Find videos with comments
aws s3 ls s3://oriane-contents/instagram/ --recursive | grep "comments.json"

# Get storage usage by lambda
aws s3 ls s3://oriane-handles/ --recursive --summarize
aws s3 ls s3://oriane-contents/ --recursive --summarize
```

## 🚀 Advanced Features

### **Data Export & Migration**

- **Complete Export**: Export all data from S3 for migration or backup
- **Selective Export**: Export specific data types or date ranges
- **Format Conversion**: Convert between different data formats
- **Cross-Platform**: Easy migration to other storage systems

### **Analytics & Reporting**

- **Storage Metrics**: Track storage usage and costs
- **Data Quality**: Monitor data completeness and accuracy
- **Performance Metrics**: Track processing times and success rates
- **Usage Analytics**: Understand data access patterns

### **Integration & Automation**

- **Event-Driven**: Trigger processing based on S3 events
- **Batch Processing**: Process large datasets from S3
- **Data Pipeline**: Integrate with data processing pipelines
- **Monitoring**: Automated monitoring and alerting

All lambdas now provide complete Instagram data archival with full audit capabilities, optimized performance, and enterprise-grade reliability! 🎉
