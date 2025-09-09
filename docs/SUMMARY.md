# 🚀 Oriane Acquisition Lambdas - Complete Implementation Summary

> **Enterprise-grade social media data acquisition and archival system powered by AWS Lambda**

All three Instagram lambdas are now fully implemented with comprehensive metadata storage capabilities, advanced processing features, and enterprise-grade reliability.

## 🎯 System Overview

The Oriane Acquisition Lambdas project delivers a complete social media data collection ecosystem featuring:

- **🎯 Multi-platform support** - Instagram (complete), TikTok (planned)
- **🏗️ Modular architecture** - Specialized lambdas for different data types
- **📦 Advanced storage** - Organized S3 architecture with complete metadata preservation
- **🚀 Automated deployment** - Interactive CLI system for seamless AWS deployment
- **🛡️ Enterprise reliability** - Comprehensive error handling, retry logic, and audit trails
- **⚡ High performance** - Concurrent processing, intelligent rate limiting, and resource optimization

## 🚀 Completed Lambdas

### 1. 👤 **Handles Lambda** (`/handles/`)

**Purpose**: Profile data collection and management system for Instagram users

**Key Features**:

- ✅ **Concurrent Processing**: Processes multiple profiles concurrently with configurable limits (default: 3)
- ✅ **Retry Logic**: Automatically retries failed API calls with exponential backoff (default: 3 attempts)
- ✅ **Rate Limiting**: Respects API rate limits with configurable delays (default: 300ms between requests)
- ✅ **Database Upserts**: Uses INSERT ... ON CONFLICT for efficient profile updates
- ✅ **Profile Picture Storage**: Downloads and stores profile pictures to S3 with 1-year cache headers
- ✅ **Full Metadata Storage**: Stores complete Hiker API response as JSON in S3 for audit trail and data recovery
- ✅ **Complete Schema Compliance**: Populates all required fields in both `oriane_users` and `insta_profiles` tables
- ✅ **Automatic User Watching**: All users added via handles lambda are automatically marked as `is_watched = true`
- ✅ **Input Validation**: Comprehensive username validation with Instagram pattern matching and length limits
- ✅ **Memory Protection**: Automatic batch size limiting to prevent Lambda timeouts and memory issues

**Input Format**:

```json
{
  "usernames": ["username1", "username2", "username3"]
}
```

**Storage**:

- `s3://oriane-handles/instagram/<username>/pfp.jpg` (Profile pictures with 1-year cache)
- `s3://oriane-handles/instagram/<username>/metadata.json` (Complete Hiker API response)

### 2. 📹 **Content Lambda** (`/content/`)

**Purpose**: Individual video processing and metadata collection with complete comment system

**Key Features**:

- ✅ **Complete Data Acquisition**: Fetches both metadata and all available comments (up to 1000 per video)
- ✅ **Dual Storage**: Raw data in S3 + structured data in PostgreSQL
- ✅ **Smart Pagination**: Automatically discovers and uses working comment endpoints
- ✅ **Concurrent Processing**: Handles multiple video codes with configurable concurrency (default: 3)
- ✅ **Error Resilience**: Continues processing despite individual failures
- ✅ **Endpoint Discovery**: Automatically finds working Hiker API endpoints
- ✅ **Multi-Source Events**: Supports SQS, API Gateway, and direct invocation
- ✅ **Advanced Comment Collection**: Sophisticated pagination system with fallback strategies

**Input Format**:

```json
{
  "codes": ["ABC123def", "XYZ789ghi", "LMN456jkl"]
}
```

**Storage**:

- `s3://oriane-contents/instagram/<code>/metadata.json` (Complete video metadata excluding comments)
- `s3://oriane-contents/instagram/<code>/comments.json` (All comments with pagination metadata)
- `s3://oriane-contents/instagram/<code>/thumbnail.jpg` (Video thumbnail image)

### 3. 📊 **Acquisition Lambda** (`/acquisition/`)

**Purpose**: Comprehensive collection system with video downloads and bulk processing

**Key Features**:

- ✅ **New-Only by Design**: First-time users fetch all content within LOOKBACK_MONTHS, subsequent runs fetch only new content
- ✅ **Intelligent Pagination**: Advanced pagination with date filtering and early termination
- ✅ **Concurrent Download Management**: Configurable limits for simultaneous video downloads (default: 2)
- ✅ **Advanced Video Quality Selection**: Adaptive quality selection for bandwidth optimization (720p default)
- ✅ **Protected Content Handling**: Special handling for monitored content with watch-only processing
- ✅ **Complete Audit Trail System**: Comprehensive logging and metadata preservation
- ✅ **Optional Comments Collection**: Configurable comment fetching via DISABLE_COMMENTS flag
- ✅ **Rate Limit Protection**: Built-in 429 backoff with exponential backoff and jitter
- ✅ **SQS Integration**: Partial-batch retry support for resilient scaling

**Storage**:

- `s3://oriane-contents/instagram/acquisition/<userId>/collections/<timestamp>_metadata.json` (User collection metadata)
- `s3://oriane-contents/instagram/acquisition/<username>/reels/<code>/metadata.json` (Individual reel data)
- `s3://oriane-contents/instagram/acquisition/<username>/reels/<code>/video.mp4` (Downloaded video file)
- `s3://oriane-contents/instagram/acquisition/<username>/reels/<code>/thumbnail.jpg` (Video thumbnail)
- `s3://oriane-contents/instagram/acquisition/<username>/reels/<code>/comments.json` (Comments if enabled)

## 🛡️ Shared Features & Capabilities

### 🔄 **Advanced Processing Features**

- **🔄 Concurrent Processing**: All lambdas support configurable concurrent processing with intelligent rate limiting
- **🛡️ Error Resilience**: Comprehensive error handling with retry logic, exponential backoff, and graceful degradation
- **📊 Smart Pagination**: Advanced pagination systems with endpoint discovery and fallback strategies
- **🎯 New-Only Processing**: Acquisition lambda designed for incremental updates, avoiding duplicate processing
- **💾 Dual Storage**: Raw data preservation in S3 + structured data in PostgreSQL for maximum flexibility

### 🚦 **Rate Limiting & Performance**

- **⏱️ Configurable Delays**: Respects API rate limits with configurable delays (default: 300ms)
- **🔄 Exponential Backoff**: Built-in 429 handling with jitter for resilient API interactions
- **⚡ Memory Protection**: Automatic batch size limiting to prevent Lambda timeouts
- **🎛️ Concurrency Control**: Configurable processing limits to optimize performance vs API limits
- **📈 Scalable Architecture**: SQS integration with partial-batch retry for enterprise scaling

### 🔍 **Data Collection & Storage**

- **📸 Complete Media Collection**: Video downloads, thumbnails, and metadata preservation
- **💬 Advanced Comment Collection**: Sophisticated pagination system collecting up to 1000 comments per video
- **👤 Profile Management**: Complete profile data collection with automatic user watching
- **🗃️ Metadata Preservation**: Full Hiker API responses stored for audit trails and data recovery
- **🔗 Database Synchronization**: Real-time updates to PostgreSQL with comprehensive schema compliance

### 🛡️ **Security & Reliability**

- **🔐 Secure Credentials**: Environment-based configuration with AWS IAM integration
- **🚫 Protected Content Handling**: Special processing for monitored content with watch-only modes
- **✅ Input Validation**: Comprehensive validation with Instagram pattern matching and length limits
- **🔄 Connection Pooling**: Efficient database connection management with proper timeouts
- **📊 Audit Trails**: Complete logging and tracking for all processing activities

## 🗃️ Complete Data Architecture

### Storage Organization

#### 👤 **Handles Lambda Storage** (`s3://oriane-handles/instagram/`)

```
instagram/
├── <username>/
│   ├── pfp.jpg                          # Profile pictures (1-year cache)
│   └── metadata.json                    # Complete Hiker API response
```

#### 📹 **Content Lambda Storage** (`s3://oriane-contents/instagram/`)

```
instagram/
├── <code>/
│   ├── metadata.json                    # Complete video metadata (excluding comments)
│   ├── comments.json                    # All comments with pagination metadata
│   └── thumbnail.jpg                    # Video thumbnail image
```

#### 📊 **Acquisition Lambda Storage** (`s3://oriane-contents/instagram/`)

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

### Database Schema

#### **oriane_users** Table

- **username**: Instagram username (unique)
- **environment**: Environment name (default: 'production')
- **is_creator**: Creator flag (true for handles lambda users)
- **is_watched**: Watch status (true for handles lambda users)
- **is_deactivated**: Account deactivation status
- **state_error**: Error state flag
- **account_status**: Account status ('Pending', 'Active', etc.)
- **created_at**: Record creation timestamp
- **first_fetched**: First profile fetch timestamp
- **last_fetched**: Last profile fetch timestamp

#### **insta_profiles** Table

- **user_id**: Instagram's internal user ID (primary key)
- **username**: Instagram username
- **full_name**: Display name from Instagram
- **biography**: Profile bio text
- **profile_pic**: S3-hosted profile picture URL
- **followers_count**: Number of followers
- **following_count**: Number of following
- **media_count**: Total media count
- **is_verified**: Verification status
- **is_private**: Privacy setting
- **is_business_account**: Business account flag
- **engagement_rate**: Calculated engagement rate
- **last_updated**: Last profile update timestamp

#### **insta_content** Table

- **media_id**: Instagram media identifier (primary key)
- **code**: Instagram shortcode (unique)
- **username**: Creator username
- **user_id**: Creator Instagram ID
- **caption**: Video caption text
- **publish_date**: Publication timestamp
- **like_count**: Current like count
- **comment_count**: Current comment count
- **ig_play_count**: Current view count
- **duration**: Video duration in seconds
- **image_url**: S3 thumbnail URL
- **video_url**: S3 video URL
- **is_downloaded**: Download status flag
- **is_monitored**: Monitoring status
- **last_refreshed_at**: Last data refresh timestamp

## 🔧 Environment Configuration

### Common Configuration Variables

All lambdas use consistent environment variables:

#### **Database Configuration**

- `DB_HOST` - Aurora PostgreSQL endpoint
- `DB_PORT` - Database port (default: 5432)
- `DB_USER` - Database username
- `DB_PASSWORD` - Database password
- `DB_NAME` - Database name

#### **API Configuration**

- `HIKER_API_KEY` - Hiker API authentication key
- `HIKER_API_URL` - Hiker API endpoint (default: https://api.hikerapi.com)
- `DEBUG_HIKER` - API response inspection mode (default: false)

#### **AWS S3 Configuration**

- `AWS_S3_BUCKET` - S3 bucket name (oriane-handles or oriane-contents)
- `AWS_S3_REGION` - AWS region (default: us-east-1)

#### **Performance Tuning**

- `HIKER_REQUEST_DELAY_MS` - Delay between API requests (default: 300)
- `PROCESSING_CONCURRENCY` - Parallel processing limit (varies by lambda)
- `RETRIES` - Number of retry attempts (default: 3)

## 🛠️ Technical Stack

### **Core Technologies**

- **Runtime**: AWS Lambda with Node.js 18 runtime
- **Package Manager**: Bun for fast package management and testing
- **Language**: TypeScript for type safety and maintainability
- **Containerization**: Docker with optimized multi-stage builds
- **Database**: Aurora PostgreSQL with connection pooling
- **Storage**: AWS S3 with organized bucket architecture
- **Deployment**: AWS ECR with automated CI/CD

### **Key Dependencies**

- **`axios`** - HTTP client for Hiker API calls and media downloads
- **`pg`** - PostgreSQL database client with connection pooling
- **`@aws-sdk/client-s3`** - AWS S3 client for media, thumbnail, and metadata storage
- **`dotenv`** - Environment variable management and configuration

## 📊 Benefits Achieved

1. **Complete Data Preservation**: Never lose original API responses
2. **Full Audit Trail**: Track all data collection activities
3. **Data Recovery**: Rebuild databases from S3 archives
4. **Future Flexibility**: Access to all original fields
5. **Debugging Support**: Complete context for troubleshooting
6. **Performance**: Permanent S3 URLs replace temporary Instagram CDN
7. **Compliance**: Full data lineage and timestamp tracking
8. **Dual Storage Strategy**: Structured data in PostgreSQL + raw data in S3
9. **Comprehensive Metadata**: All engagement metrics and user information preserved
10. **Enterprise Reliability**: Production-ready with comprehensive error handling

## 🎯 Production Ready

All three lambdas are:

- ✅ **Fully Tested**: Unit and integration tests with bun test
- ✅ **Compiled and Error-Free**: TypeScript compilation with no errors
- ✅ **Containerized**: Docker images ready for AWS Lambda deployment
- ✅ **Comprehensively Documented**: Detailed README files for each lambda
- ✅ **Integrated**: Works with existing S3 permissions and AWS infrastructure
- ✅ **Ready for Deployment**: Interactive CLI system for seamless deployment
- ✅ **Enterprise-Grade**: Comprehensive error handling, retry logic, and audit trails
- ✅ **Performance Optimized**: Concurrent processing with intelligent rate limiting

Your complete Instagram data collection and archival system is now operational! 🎉
