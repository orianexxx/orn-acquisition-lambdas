# 🚀 Oriane Acquisition Lambdas

> **Enterprise-grade social media data acquisition and archival system powered by AWS Lambda**

A comprehensive, production-ready system for collecting, processing, and storing social media content from Instagram (and future platforms) with advanced metadata preservation, intelligent processing, and automated deployment capabilities.

---

## 🌟 Overview

The Oriane Acquisition Lambdas project delivers a complete social media data collection ecosystem featuring:

- **🎯 Multi-platform support** - Instagram (complete), TikTok (planned)
- **🏗️ Modular architecture** - Specialized lambdas for different data types
- **📦 Advanced storage** - Organized S3 architecture with complete metadata preservation
- **🚀 Automated deployment** - Interactive CLI system for seamless AWS deployment
- **🛡️ Enterprise reliability** - Comprehensive error handling, retry logic, and audit trails
- **⚡ High performance** - Concurrent processing, intelligent rate limiting, and resource optimization

---

## 📋 System Architecture

### 🎭 Platform Lambdas

| Platform      | Status          | Lambdas          | Description                                  |
| ------------- | --------------- | ---------------- | -------------------------------------------- |
| **Instagram** | ✅ **Complete** | 3 lambdas        | Full profile, content, and collection system |
| **TikTok**    | 🚧 **Planned**  | Foundation ready | Prepared for future implementation           |

### 📱 Instagram Lambda Suite

#### 👤 **Handles Lambda** - Profile Data Collection & Management

```bash
# Purpose: Profile scraping and management
# Storage: s3://oriane-handles/instagram/<username>/
```

**Key Features:**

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

**Input Format:**

```json
{
  "usernames": ["username1", "username2", "username3"]
}
```

#### 📹 **Content Lambda** - Individual Video Processing & Metadata Collection

```bash
# Purpose: Process individual video codes with complete metadata and comments
# Storage: s3://oriane-contents/instagram/<code>/
```

**Key Features:**

- ✅ **Complete Data Acquisition**: Fetches both metadata and all available comments (up to 1000 per video)
- ✅ **Dual Storage**: Raw data in S3 + structured data in PostgreSQL
- ✅ **Smart Pagination**: Automatically discovers and uses working comment endpoints
- ✅ **Concurrent Processing**: Handles multiple video codes with configurable concurrency (default: 3)
- ✅ **Error Resilience**: Continues processing despite individual failures
- ✅ **Endpoint Discovery**: Automatically finds working Hiker API endpoints
- ✅ **Multi-Source Events**: Supports SQS, API Gateway, and direct invocation
- ✅ **Advanced Comment Collection**: Sophisticated pagination system with fallback strategies

**Input Format:**

```json
{
  "codes": ["ABC123def", "XYZ789ghi", "LMN456jkl"]
}
```

#### 📊 **Acquisition Lambda** - Comprehensive Collection System

```bash
# Purpose: Bulk content collection and archival with video downloads
# Storage: s3://oriane-contents/instagram/acquisition/
```

**Key Features:**

- ✅ **New-Only by Design**: First-time users fetch all content within LOOKBACK_MONTHS, subsequent runs fetch only new content
- ✅ **Intelligent Pagination**: Advanced pagination with date filtering and early termination
- ✅ **Concurrent Download Management**: Configurable limits for simultaneous video downloads (default: 2)
- ✅ **Advanced Video Quality Selection**: Adaptive quality selection for bandwidth optimization (720p default)
- ✅ **Protected Content Handling**: Special handling for monitored content with watch-only processing
- ✅ **Complete Audit Trail System**: Comprehensive logging and metadata preservation
- ✅ **Optional Comments Collection**: Configurable comment fetching via DISABLE_COMMENTS flag
- ✅ **Rate Limit Protection**: Built-in 429 backoff with exponential backoff and jitter
- ✅ **SQS Integration**: Partial-batch retry support for resilient scaling

---

## 🗃️ Data Architecture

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

### Key Benefits

- **Complete data preservation** - Never lose original API responses
- **Full audit trail** - Track all collection activities
- **Data recovery** - Rebuild from S3 archives
- **Future flexibility** - Access to all original fields
- **Dual storage strategy** - Structured data in PostgreSQL + raw data in S3
- **Comprehensive metadata** - All engagement metrics and user information preserved

---

## 🚀 Quick Start

### Prerequisites

- **AWS CLI** configured with appropriate credentials
- **Docker** running and accessible
- **Bun** package manager [[memory:8422907]]
- **Environment files** configured for each lambda

### 1️⃣ Clone and Setup

```bash
git clone <repository-url>
cd orn-acquisition-lambdas
```

### 2️⃣ Configure Lambdas

#### 👤 **Handles Lambda Configuration**

Create `lambdas/instagram/handles/.env`:

```bash
# Database Configuration
DB_HOST=your_aurora_endpoint
DB_PORT=5432
DB_USER=your_db_user
DB_PASSWORD=your_db_password
DB_NAME=your_db_name

# API Configuration
HIKER_API_KEY=your_hiker_api_key
HIKER_API_URL=https://api.hikerapi.com

# AWS S3 Configuration
AWS_S3_BUCKET=oriane-handles
AWS_S3_REGION=us-east-1

# Performance Tuning
RETRIES=3
HIKER_REQUEST_DELAY_MS=300
PROCESSING_CONCURRENCY=3
DEBUG_HIKER=false
ENVIRONMENT=production
```

#### 📹 **Content Lambda Configuration**

Create `lambdas/instagram/content/.env`:

```bash
# Database Configuration
DB_HOST=your_aurora_endpoint
DB_PORT=5432
DB_USER=your_db_user
DB_PASSWORD=your_db_password
DB_NAME=your_db_name

# API Configuration
HIKER_API_KEY=your_hiker_api_key
HIKER_API_URL=https://api.hikerapi.com

# AWS S3 Configuration
AWS_S3_BUCKET=oriane-contents
AWS_S3_REGION=us-east-1

# Performance Tuning
HIKER_REQUEST_DELAY_MS=300
PROCESSING_CONCURRENCY=3
MAX_COMMENTS_PER_VIDEO=1000
COMMENTS_PER_PAGE=50
DEBUG_HIKER=false
```

#### 📊 **Acquisition Lambda Configuration**

Create `lambdas/instagram/acquisition/.env`:

```bash
# Database Configuration
DB_HOST=your_aurora_endpoint
DB_PORT=5432
DB_USER=your_db_user
DB_PASSWORD=your_db_password
DB_NAME=your_db_name

# API Configuration
HIKER_API_KEY=your_hiker_api_key
HIKER_API_URL=https://api.hikerapi.com

# AWS S3 Configuration
AWS_S3_BUCKET=oriane-contents
AWS_S3_REGION=us-east-1

# Content Processing
LOOKBACK_MONTHS=3
RETRIES=3
HIKER_REQUEST_DELAY_MS=300
MAX_VIDEO_DURATION=300
VIDEO_QUALITY=720
PROCESSING_CONCURRENCY=2
REFRESH_COOLDOWN_MINUTES=60

# Behavior Flags
DISABLE_COMMENTS=false

# Development
DEBUG_HIKER=false
```

### 3️⃣ Testing

Run tests for each lambda [[memory:8432092]]:

```bash
# Test all lambdas
cd lambdas/instagram/handles && bun test
cd ../content && bun test
cd ../acquisition && bun test
```

### 4️⃣ Interactive Deployment

```bash
./deploy-cli.sh
```

The CLI will guide you through:

1. **Platform selection** (Instagram, TikTok, etc.)
2. **Lambda selection** (acquisition, content, handles)
3. **Configuration review**
4. **Automated deployment** to AWS ECR

---

## ⚡ Key Features & Capabilities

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

### 🎛️ **Configuration & Flexibility**

- **⚙️ Environment-Based Config**: Flexible configuration via environment variables
- **🎯 Quality Selection**: Adaptive video quality selection for bandwidth optimization
- **📅 Date Filtering**: Intelligent content filtering based on publication dates
- **🔄 Optional Features**: Configurable comment collection and processing options
- **🧪 Test Environment**: Optimized test modes for faster development cycles

---

## 📚 Documentation

### 📋 **Project Documentation**

| Document                                            | Description                                         |
| --------------------------------------------------- | --------------------------------------------------- |
| [**SUMMARY.md**](docs/SUMMARY.md)                   | Complete feature overview and implementation status |
| [**CLI_USAGE.md**](docs/CLI_USAGE.md)               | Interactive deployment system guide                 |
| [**METADATA_STORAGE.md**](docs/METADATA_STORAGE.md) | S3 architecture and data organization               |
| [**CHANGELOG.md**](CHANGELOG.md)                    | Version history and feature additions               |

### 📱 **Lambda Documentation**

| Lambda                                                               | Description                                            | Key Features                                                                              |
| -------------------------------------------------------------------- | ------------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| [**👤 Handles Lambda**](lambdas/instagram/handles/README.md)         | Profile data collection and management                 | Concurrent processing, input validation, profile picture storage, automatic user watching |
| [**📹 Content Lambda**](lambdas/instagram/content/README.md)         | Individual video processing with metadata and comments | Advanced comment pagination, endpoint discovery, dual storage, error resilience           |
| [**📊 Acquisition Lambda**](lambdas/instagram/acquisition/README.md) | Comprehensive collection system with video downloads   | New-only processing, intelligent pagination, concurrent downloads, rate limit protection  |
| [**🎵 TikTok Lambda**](lambdas/tiktok/README.md)                     | TikTok integration (planned)                           | Foundation ready for future implementation                                                |

---

## 🏗️ Deployment Architecture

### AWS Integration

- **🏢 Account**: 509399609859
- **🌍 Region**: us-east-1
- **👤 Role**: OrianeCollector
- **📦 Storage**: S3 (`oriane-contents`)
- **🗄️ Database**: Aurora PostgreSQL
- **🐳 Container**: ECR repositories

### CLI Features

- **Interactive selection** - Choose platforms and lambdas visually
- **Automatic validation** - Verify configurations and dependencies
- **Docker integration** - Build optimized containers automatically
- **Error handling** - Comprehensive validation and rollback
- **Progress tracking** - Color-coded output and status updates

---

## 🛠️ Technical Stack

### **Core Technologies**

- **Runtime**: AWS Lambda with Node.js 18 runtime
- **Package Manager**: Bun [[memory:8422907]] for fast package management and testing
- **Language**: TypeScript [[memory:8422913]] for type safety and maintainability
- **Containerization**: Docker with optimized multi-stage builds
- **Database**: Aurora PostgreSQL with connection pooling
- **Storage**: AWS S3 with organized bucket architecture
- **Deployment**: AWS ECR with automated CI/CD

### **Key Dependencies**

- **`axios`** - HTTP client for Hiker API calls and media downloads
- **`pg`** - PostgreSQL database client with connection pooling
- **`@aws-sdk/client-s3`** - AWS S3 client for media, thumbnail, and metadata storage
- **`dotenv`** - Environment variable management and configuration

### **Architecture Patterns**

- **Event-Driven**: SQS, API Gateway, and direct invocation support
- **Concurrent Processing**: Promise.allSettled for parallel operations
- **Error Resilience**: Exponential backoff with jitter and partial-batch retry
- **Dual Storage**: Structured data in PostgreSQL + raw data in S3
- **Rate Limiting**: Configurable delays and intelligent API throttling
- **Input Validation**: Comprehensive validation with pattern matching

### **Performance Optimizations**

- **Connection Pooling**: Efficient database connection management
- **Memory Management**: Automatic batch size limiting and timeout protection
- **Caching**: S3 cache headers for optimal content delivery
- **Concurrency Control**: Configurable processing limits to balance performance vs API limits
- **Smart Pagination**: Early termination and endpoint discovery for efficient data collection

---

## 📄 License

© 2025 Oriane Inc. All Rights Reserved.

This software is the proprietary and confidential property of Oriane Inc. Unauthorized use, reproduction, or distribution is strictly prohibited.

---

<div align="center">

**🌟 Built with ❤️ by the Oriane Engineering Team**

_Powering the future of social media data collection and analysis_

</div>
