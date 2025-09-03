# Instagram Lambdas Metadata Storage

All three Instagram lambdas now store complete Hiker API responses as metadata in S3 for audit trails, data recovery, and future analysis.

## 🗃️ S3 Storage Structure

### 📱 Handles Lambda

```
s3://oriane-contents/instagram/<username>/
├── pfp.jpg           # Profile picture (permanent)
└── metadata.json     # Complete Hiker profile response
```

### 📹 Content Lambda

```
s3://oriane-contents/instagram/content/<code>/
└── metadata.json     # Complete Hiker video response
```

### 📊 Acquisition Lambda

```
s3://oriane-contents/instagram/acquisition/<userId>/
├── collections/
│   └── <timestamp>_page_<pageId>_metadata.json  # Full API collection responses
└── reels/<code>/
    └── metadata.json                             # Individual reel data
```

## 📝 Metadata Format

Each metadata.json includes:

### Common Fields

```json
{
  "storedAt": "2024-01-15T10:30:00.000Z",
  "source": "hiker-api",
  "version": "1.0",
  "type": "profile|video-content|individual-reel|user-clips-collection"
  // ... original Hiker API response data
}
```

### Handles Lambda

```json
{
  "user": {
    /* Full Instagram profile data */
  },
  "storedAt": "2024-01-15T10:30:00.000Z",
  "source": "hiker-api",
  "version": "1.0",
  "type": "profile"
}
```

### Content Lambda

```json
{
  "media": {
    /* Full video/post metadata */
  },
  "storedAt": "2024-01-15T10:30:00.000Z",
  "source": "hiker-api",
  "version": "1.0",
  "type": "video-content"
}
```

### Acquisition Lambda - Collections

```json
{
  "response": {
    "items": [
      /* Array of reels */
    ]
  },
  "next_page_id": "...",
  "storedAt": "2024-01-15T10:30:00.000Z",
  "source": "hiker-api",
  "version": "1.0",
  "type": "user-clips-collection",
  "userId": "123456789",
  "pageId": "abc123",
  "itemCount": 25
}
```

### Acquisition Lambda - Individual Reels

```json
{
  "media": {
    /* Full reel data */
  },
  "storedAt": "2024-01-15T10:30:00.000Z",
  "source": "hiker-api",
  "version": "1.0",
  "type": "individual-reel",
  "username": "example_user"
}
```

## 🔧 S3 Object Metadata

Each file includes S3 object metadata:

### Handles

- `username`: Instagram username
- `dataType`: "hiker-profile-response"
- `storedAt`: ISO timestamp

### Content

- `code`: Instagram post/video code
- `dataType`: "hiker-video-response"
- `storedAt`: ISO timestamp

### Acquisition - Collections

- `userId`: Instagram user ID
- `pageId`: API pagination ID
- `dataType`: "hiker-clips-collection"
- `storedAt`: ISO timestamp
- `itemCount`: Number of items in collection

### Acquisition - Individual Reels

- `code`: Instagram reel code
- `username`: Instagram username
- `dataType`: "hiker-reel-response"
- `storedAt`: ISO timestamp

## 🎯 Benefits

1. **Complete Data Backup**: Never lose original API responses
2. **Audit Trail**: Know exactly when and what data was collected
3. **Data Recovery**: Rebuild database from S3 if needed
4. **Future Analysis**: Access to all original fields for new features
5. **Debugging**: Full context for troubleshooting API changes
6. **Compliance**: Complete data lineage tracking

## 📊 Cache Settings

- **Metadata Files**: 1 day cache (`max-age=86400`)
- **Profile Pictures**: 1 year cache (`max-age=31536000`)

## 🛡️ Error Handling

- S3 upload failures don't break lambda execution
- Errors are logged but processing continues
- Original functionality remains intact

## 🔍 Usage Examples

### Query by Username

```
s3://oriane-contents/instagram/advocat_dk/metadata.json
s3://oriane-contents/instagram/advocat_dk/pfp.jpg
```

### Query by Content Code

```
s3://oriane-contents/instagram/content/ABC123/metadata.json
```

### Query User's Collection History

```
s3://oriane-contents/instagram/acquisition/123456789/collections/
```

### Query Individual Reel

```
s3://oriane-contents/instagram/acquisition/username/reels/ABC123/metadata.json
```

All lambdas now provide complete Instagram data archival with full audit capabilities! 🎉
