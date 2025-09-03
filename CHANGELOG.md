# Changelog

All notable changes to the Oriane Acquisition Lambdas project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2025-01-27

### 🎉 Initial Release - Complete Instagram Data Acquisition System

This marks the first complete release of the Oriane Acquisition Lambdas project, featuring a comprehensive Instagram data collection and archival system with advanced deployment automation.

### ✨ Added

#### 🚀 Interactive Lambda Deployment CLI System
- **Interactive platform and lambda selection** via `deploy-cli.sh`
- **Modular architecture** with separated concerns across `lib/` directory
- **Comprehensive error handling** and validation throughout deployment process
- **Docker build and ECR push automation** with platform-specific optimization
- **Color-coded output** and progress tracking for enhanced user experience
- **Automatic .env file validation** and configuration management
- **AWS integration** with Account ID 509399609859, Region us-east-1, Role OrianeCollector

#### 📱 Instagram Handles Lambda - Profile Data Collection
- **Profile data scraping** via Hiker API with comprehensive metadata capture
- **Automated profile picture download** and permanent S3 storage
- **OrianeUser record creation and updates** with intelligent deduplication
- **Complete metadata preservation** with creation and update timestamps
- **Comprehensive test suite** with real API integration testing
- **Storage architecture**: `s3://oriane-contents/instagram/<username>/`

#### 📹 Instagram Content Lambda - Individual Video Processing  
- **Individual video/post code processing** from multiple event sources
- **Multi-source event support** (SQS, API Gateway, direct invocation)
- **Complete Hiker API video metadata retrieval** with multiple endpoint fallback
- **Database updates** with latest video information and status tracking
- **Comprehensive error handling** and detailed logging
- **Storage architecture**: `s3://oriane-contents/instagram/content/<code>/`

#### 📊 Instagram Acquisition Lambda - Comprehensive Collection System
- **Automated reel collection** with intelligent pagination and date-based filtering
- **Smart content fetching** with configurable lookback periods (default: 3 months)
- **Concurrent download management** with customizable limits (default: 2 simultaneous)
- **Advanced video quality selection** and duration filtering (default: 720px, 300s max)
- **Protected content handling** with watch status tracking and special processing
- **Advanced storage architecture** with organized collection and reel metadata
- **Performance optimizations** including rate limiting, retry logic, and resource awareness
- **Enterprise features** including complete audit trails and data recovery capabilities

#### 🎵 TikTok Platform Foundation
- **Platform structure** ready for future TikTok lambda implementations
- **Architecture consistency** following same patterns as Instagram lambdas
- **Integration readiness** with existing CLI deployment system

#### 📚 Comprehensive Documentation Suite
- **SUMMARY.md**: Complete implementation overview with feature status indicators
- **CLI_USAGE.md**: Interactive deployment CLI guide with examples and troubleshooting
- **METADATA_STORAGE.md**: S3 data architecture documentation with diagrams
- **Lambda-specific READMEs**: Detailed documentation for each lambda function
- **Environment configuration guidelines** with security best practices
- **Complete architecture coverage** for production deployments

#### 🔧 Infrastructure & Configuration
- **Comprehensive .gitignore** supporting multiple languages (Node.js, Python, Go, Rust, etc.)
- **IDE and editor configurations** for modern development environments
- **AWS, Docker, and deployment artifact** exclusions
- **Cursor AI and modern tooling** support

### 🛡️ Security & Reliability Features

#### Error Resilience
- **S3 failures don't break core functionality** with graceful degradation
- **Rate limiting with configurable delays** to prevent API abuse
- **Retry logic with exponential backoff** for transient failures
- **Multi-endpoint API fallback** for enhanced reliability

#### Data Integrity
- **Complete API response preservation** for full audit trails
- **Timestamp tracking** for all data collection activities
- **Data recovery capabilities** from S3 archives
- **Future flexibility** with access to all original API response fields

#### Performance Optimization
- **Resource-aware processing** with timeout protection
- **Efficient pagination handling** with early termination capabilities
- **Smart content filtering** based on publication dates and user preferences
- **Concurrent operations** with configurable limits to balance speed and resource usage

### 🏗️ Technical Architecture

#### Runtime Support
- **Primary runtime**: Bun (optimized for performance and memory efficiency)
- **Node.js 18+ compatibility** for standard AWS Lambda environments
- **Docker containerization** for all runtime environments
- **TypeScript implementation** for full type safety and developer experience

#### AWS Integration
- **S3 storage** with organized bucket structure (`oriane-contents`)
- **Aurora PostgreSQL** for metadata and relationship storage
- **ECR repository management** with automatic creation and cleanup
- **Lambda deployment** optimized for serverless environments

#### Storage Architecture
```
s3://oriane-contents/instagram/
├── <username>/                           # Profile data (Handles Lambda)
│   ├── pfp.jpg                          # Permanent profile pictures
│   └── metadata.json                    # Complete profile responses
├── content/<code>/                      # Individual videos (Content Lambda)
│   └── metadata.json                    # Complete video responses
└── acquisition/                         # Collection data (Acquisition Lambda)
    ├── <userId>/collections/            # User clip collections
    │   └── <timestamp>_metadata.json    # Complete API responses
    └── <username>/reels/<code>/         # Individual reel data
        └── metadata.json                # Complete reel responses
```

### 🎯 Production Benefits

- **Complete data preservation** - Never lose original API responses
- **Full audit trail** - Track all data collection activities with timestamps
- **Data recovery capabilities** - Rebuild databases from S3 archives
- **Future flexibility** - Access to all original fields for new features
- **Debugging support** - Complete context available for troubleshooting
- **Performance optimization** - Permanent S3 URLs replace temporary Instagram CDN
- **Compliance ready** - Full data lineage and timestamp tracking

### 📦 Dependencies

#### Core Dependencies (All Lambdas)
- **@aws-sdk/client-s3**: ^3.485.0 - S3 operations and storage management  
- **@aws-sdk/credential-providers**: ^3.772.0 - AWS authentication
- **@aws-sdk/lib-storage**: ^3.775.0 - Multipart upload handling
- **axios**: ^1.6.2 - HTTP requests and API communication
- **dotenv**: ^16.3.1 - Environment configuration management
- **pg**: ^8.16.0 - PostgreSQL database connectivity

#### Development Dependencies
- **TypeScript**: ^5.3.2 - Type safety and compilation
- **Jest**: ^29.7.0 - Testing framework
- **@types/node**: ^20.10.0 - Node.js type definitions
- **@types/pg**: ^8.15.2 - PostgreSQL type definitions

#### Specialized Dependencies
- **p-limit**: ^4.0.0 - Concurrency control (Content Lambda)

### 🔄 Environment Configuration

All lambdas support comprehensive environment configuration:

#### AWS Configuration
- `AWS_S3_BUCKET=oriane-contents` (matches IAM permissions)
- `AWS_S3_REGION=us-east-1` (consistent with deployment region)
- Credential management via IAM roles (production) or environment variables (development)

#### API Configuration  
- `HIKER_API_URL` & `HIKER_API_KEY` for external API access
- `HIKER_REQUEST_DELAY_MS=300` for rate limiting
- `DEBUG_HIKER=false` for API response inspection

#### Processing Configuration
- `LOOKBACK_MONTHS=3` for content fetch windows
- `MAX_VIDEO_DURATION=300` for video filtering
- `VIDEO_QUALITY=720` for quality selection
- `DOWNLOAD_CONCURRENCY=2` for performance tuning
- `RETRIES=3` for error resilience

#### Database Configuration
- Aurora PostgreSQL connection settings
- Connection pooling and timeout configurations

### 🧪 Testing

- **Unit tests** for core functionality across all lambdas
- **Integration tests** where applicable (Handles Lambda with real API)
- **Docker testing** support for containerized environments
- **Local development** testing with environment simulation

### 🚢 Deployment

#### CLI Deployment System
```bash
./deploy-cli.sh
```

#### Manual Deployment Support
- Docker build with platform-specific optimization (`linux/amd64`)
- ECR repository creation and management
- Image tagging and push automation
- Cleanup and error handling throughout process

#### Configuration Management
- `.env` file validation and extraction
- AWS credentials verification
- Docker availability checking
- Lambda directory structure validation

---

## Architecture Decisions

### Storage Strategy
- **S3 for media and metadata**: Permanent storage with organized bucket structure
- **PostgreSQL for relationships**: Efficient querying and data integrity
- **Complete API response preservation**: Future-proof data architecture

### Runtime Selection
- **Bun as primary runtime**: Superior performance and memory efficiency
- **Node.js compatibility**: Broad ecosystem support and AWS Lambda optimization
- **Docker containerization**: Consistent deployment across environments

### Error Handling Philosophy
- **Graceful degradation**: Core functionality continues even with peripheral failures
- **Comprehensive logging**: Detailed success/failure reporting for troubleshooting
- **Retry mechanisms**: Exponential backoff for transient failures
- **Resource protection**: Rate limiting and timeout protection

### Multi-Platform Design
- **Modular architecture**: Easy addition of new platforms (TikTok, YouTube, etc.)
- **Consistent patterns**: Standardized approach across all lambdas
- **Shared infrastructure**: Common CLI and deployment tools

---

*This changelog documents the complete initial implementation of the Oriane Acquisition Lambdas project. Future releases will follow semantic versioning and document incremental changes, bug fixes, and new platform additions.*
