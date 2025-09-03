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

| Platform | Status | Lambdas | Description |
|----------|---------|---------|-------------|
| **Instagram** | ✅ **Complete** | 3 lambdas | Full profile, content, and collection system |
| **TikTok** | 🚧 **Planned** | Foundation ready | Prepared for future implementation |

### 📱 Instagram Lambda Suite

#### 🔍 **Handles Lambda** - Profile Data Collection
```bash
# Purpose: Profile scraping and management
# Storage: s3://oriane-contents/instagram/<username>/
```

**Key Features:**
- ✅ Profile data scraping via Hiker API
- ✅ Permanent profile picture storage
- ✅ Automatic OrianeUser record management
- ✅ Complete metadata preservation
- ✅ Comprehensive test coverage

#### 📹 **Content Lambda** - Individual Video Processing  
```bash
# Purpose: Process individual video codes
# Storage: s3://oriane-contents/instagram/content/<code>/
```

**Key Features:**
- ✅ Multi-source event processing (SQS, API Gateway, direct)
- ✅ Complete video metadata retrieval
- ✅ Database synchronization
- ✅ Multi-endpoint API fallback
- ✅ Concurrency control

#### 📊 **Acquisition Lambda** - Comprehensive Collection System
```bash
# Purpose: Bulk content collection and archival
# Storage: s3://oriane-contents/instagram/acquisition/
```

**Key Features:**
- ✅ Intelligent pagination with date filtering
- ✅ Concurrent download management (configurable limits)
- ✅ Advanced video quality selection
- ✅ Protected content handling
- ✅ Complete audit trail system

---

## 🗃️ Data Architecture

### Storage Organization
```
s3://oriane-contents/instagram/
├── <username>/                           # Profile data (Handles)
│   ├── pfp.jpg                          # Profile pictures
│   └── metadata.json                    # Complete profiles
├── content/<code>/                      # Individual videos (Content)  
│   └── metadata.json                    # Video responses
└── acquisition/                         # Collection data (Acquisition)
    ├── <userId>/collections/            # User collections
    │   └── <timestamp>_metadata.json    # API responses
    └── <username>/reels/<code>/         # Reel metadata
        └── metadata.json                # Complete responses
```

### Key Benefits
- **Complete data preservation** - Never lose original API responses
- **Full audit trail** - Track all collection activities
- **Data recovery** - Rebuild from S3 archives
- **Future flexibility** - Access to all original fields

---

## 🚀 Quick Start

### Prerequisites
- **AWS CLI** configured with appropriate credentials
- **Docker** running and accessible  
- **Environment files** configured for each lambda

### 1️⃣ Clone and Setup
```bash
git clone <repository-url>
cd orn-acquisition-lambdas
```

### 2️⃣ Configure Lambdas
Create `.env` files in each lambda directory:

```bash
# Example: lambdas/instagram/acquisition/.env
AWS_S3_BUCKET=oriane-contents
HIKER_API_KEY=your_api_key
HIKER_API_URL=https://api.hikerapi.com
DB_HOST=your_aurora_endpoint
# ... additional configurations
```

### 3️⃣ Interactive Deployment
```bash
./deploy-cli.sh
```

The CLI will guide you through:
1. **Platform selection** (Instagram, TikTok, etc.)
2. **Lambda selection** (acquisition, content, handles)  
3. **Configuration review**
4. **Automated deployment** to AWS ECR

---

## 📚 Documentation

| Document | Description |
|----------|-------------|
| [**SUMMARY.md**](docs/SUMMARY.md) | Complete feature overview and implementation status |
| [**CLI_USAGE.md**](docs/CLI_USAGE.md) | Interactive deployment system guide |
| [**METADATA_STORAGE.md**](docs/METADATA_STORAGE.md) | S3 architecture and data organization |
| [**CHANGELOG.md**](CHANGELOG.md) | Version history and feature additions |
| **Lambda READMEs** | Detailed documentation for each lambda function |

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

## 📄 License

© 2025 Oriane Inc. All Rights Reserved.

This software is the proprietary and confidential property of Oriane Inc. Unauthorized use, reproduction, or distribution is strictly prohibited.

---

<div align="center">

**🌟 Built with ❤️ by the Oriane Engineering Team**

*Powering the future of social media data collection and analysis*

</div>