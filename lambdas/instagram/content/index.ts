import axios, { AxiosError } from 'axios';
import pLimit from 'p-limit';
import { Pool } from 'pg';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import dotenv from 'dotenv';

// Load environment variables
dotenv.config();

// Constants and configuration
const RETRIES                = Number(process.env.RETRIES                || 3);
const S3_BUCKET              = process.env.AWS_S3_BUCKET                 || 'oriane-contents';
const S3_REGION              = process.env.AWS_S3_REGION                 || 'us-east-1';
const HIKER_REQUEST_DELAY_MS = Number(process.env.HIKER_REQUEST_DELAY_MS || 300);
const PROCESSING_CONCURRENCY = Number(process.env.PROCESSING_CONCURRENCY || 3);
const DEBUG_HIKER            = process.env.DEBUG_HIKER?.toLowerCase()    === 'true';

const limit = pLimit(PROCESSING_CONCURRENCY);

// Cache the working endpoint to avoid discovery on every call
let workingEndpoint: string | null = null;

// Database pool (Aurora Postgres)
const pool = new Pool({
  host:     process.env.DB_HOST,
  port:     Number(process.env.DB_PORT || 5432),
  user:     process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  ssl: {
    rejectUnauthorized: false, // AWS RDS requires SSL but uses self-signed certs
  },
});

// Sleep helper
function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// Hiker API client
const hikerApiClient = axios.create({
  baseURL: process.env.HIKER_API_URL,
  headers: {
    'x-access-key': process.env.HIKER_API_KEY!,
    'Content-Type': 'application/json',
  },
  maxRedirects: 3,
  timeout: 30_000,
});

// S3 client
const isLambda = !!process.env.AWS_LAMBDA_FUNCTION_NAME;
const s3Client = isLambda
  ? new S3Client({ region: S3_REGION })
  : new S3Client({
      region: S3_REGION,
      credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
      },
    });

// Types
interface VideoMetadata {
  media: {
    pk: string;
    taken_at: number;
    code: string;
    caption?: { text?: string };
    like_count?: number;
    comment_count?: number;
    ig_play_count?: number;
    reshare_count?: number;
    save_count?: number;
    user?: { username?: string; pk: string };
    coauthor_producers?: { username: string }[];
    video_duration?: number;
    video_versions?: { width: number; url: string }[];
    image_versions2?: { candidates?: { url: string }[] };
    music_metadata?: {
      music_id?: string;
      music_canonical_id?: string;
      artist_name?: string;
      song_name?: string;
      audio_cluster_id?: string;
      preview_url?: string;
    };
    location?: {
      pk?: string;
      name?: string;
      address?: string;
      lat?: number;
      lng?: number;
    };
    comments?: Array<{
      pk?: string;
      text?: string;
      user?: { username?: string; pk?: string };
      created_at?: number;
    }>;
  };
}

interface HikerMediaResponse {
  response: VideoMetadata;
}

// Error handler for Hiker API
async function handleApiError(error: AxiosError, op: string): Promise<boolean> {
  if (error.response?.status === 404) return true;
  console.error(`Error during ${op}:`, error.message);
  return false;
}

// Store video comments separately in S3
async function storeVideoComments(videoData: VideoMetadata, code: string): Promise<string | null> {
  try {
    const comments = videoData.media.comments;
    
    if (!comments || comments.length === 0) {
      console.log(`📄 No comments to store for ${code}`);
      return null;
    }
    
    console.log(`📄 Storing ${comments.length} comments for ${code}`);
    
    // Generate S3 key for comments
    const s3Key = `instagram/content/${code}/comments.json`;
    
    // Prepare comments data with metadata
    const commentsData = {
      comments: comments,
      storedAt: new Date().toISOString(),
      source: 'hiker-api',
      version: '1.0',
      type: 'video-comments',
      code: code,
      commentCount: comments.length
    };
    
    // Upload comments to S3
    const uploadCommand = new PutObjectCommand({
      Bucket: S3_BUCKET,
      Key: s3Key,
      Body: JSON.stringify(commentsData, null, 2),
      ContentType: 'application/json',
      CacheControl: 'max-age=86400', // 1 day cache
      Metadata: {
        code: code,
        dataType: 'hiker-video-comments',
        commentCount: comments.length.toString(),
        storedAt: new Date().toISOString()
      }
    });
    
    await s3Client.send(uploadCommand);
    
    const s3Url = `https://${S3_BUCKET}.s3.${S3_REGION}.amazonaws.com/${s3Key}`;
    console.log(`✅ Video comments stored for ${code}: ${s3Url}`);
    
    return s3Url;
  } catch (error: any) {
    console.error(`❌ Failed to store video comments for ${code}:`, error.message);
    return null;
  }
}

// Store Hiker API response as metadata in S3 (excluding comments)
async function storeVideoMetadata(videoData: VideoMetadata, code: string): Promise<string | null> {
  try {
    console.log(`📄 Storing video metadata for ${code}`);
    
    // Generate S3 key for metadata
    const s3Key = `instagram/content/${code}/metadata.json`;
    
    // Create a copy of videoData without comments
    const metadataWithoutComments = {
      ...videoData,
      media: {
        ...videoData.media,
        comments: undefined // Exclude comments from metadata
      }
    };
    
    // Prepare metadata with timestamp
    const metadata = {
      ...metadataWithoutComments,
      storedAt: new Date().toISOString(),
      source: 'hiker-api',
      version: '1.0',
      type: 'video-content'
    };
    
    // Upload metadata to S3
    const uploadCommand = new PutObjectCommand({
      Bucket: S3_BUCKET,
      Key: s3Key,
      Body: JSON.stringify(metadata, null, 2),
      ContentType: 'application/json',
      CacheControl: 'max-age=86400', // 1 day cache
      Metadata: {
        code: code,
        dataType: 'hiker-video-response',
        storedAt: new Date().toISOString()
      }
    });
    
    await s3Client.send(uploadCommand);
    
    const s3Url = `https://${S3_BUCKET}.s3.${S3_REGION}.amazonaws.com/${s3Key}`;
    console.log(`✅ Video metadata stored for ${code}: ${s3Url}`);
    
    return s3Url;
  } catch (error: any) {
    console.error(`❌ Failed to store video metadata for ${code}:`, error.message);
    return null;
  }
}

// Fetch individual video metadata by code
async function getVideoMetadata(code: string): Promise<VideoMetadata | undefined> {
  // If we already found a working endpoint, use it directly
  if (workingEndpoint) {
    return await tryEndpoint(workingEndpoint, code);
  }
  
  // Try multiple possible endpoints to find the working one
  const possibleEndpoints = [
    '/v2/media/info',     // Most likely based on REST conventions
    '/v2/post/info',      // Alternative naming
    '/v2/media',          // Simple media endpoint with code param
  ];
  
  for (const endpoint of possibleEndpoints) {
    console.log(`🔍 Trying endpoint: ${endpoint}`);
    
    const result = await tryEndpoint(endpoint, code);
    if (result) {
      workingEndpoint = endpoint; // Cache the working endpoint
      console.log(`✅ Working endpoint found and cached: ${endpoint}`);
      return result;
    }
    
    // Also try RESTful path parameter style for this endpoint
    const pathEndpoint = `${endpoint}/${code}`;
    console.log(`🔍 Trying path parameter style: ${pathEndpoint}`);
    const pathResult = await tryEndpoint(pathEndpoint, code);
    if (pathResult) {
      workingEndpoint = pathEndpoint; // Cache the working endpoint
      console.log(`✅ Working endpoint found and cached: ${pathEndpoint}`);
      return pathResult;
    }
  }
  
  // If we get here, none of the endpoints worked
  console.error(`❌ No working endpoint found for video ${code}`);
  return undefined;
}

// Helper function to try a specific endpoint
async function tryEndpoint(endpoint: string, code: string): Promise<VideoMetadata | undefined> {
  try {
    let params: any = {};
    let url = endpoint;
    
    // If endpoint contains the actual code, it's a path parameter
    // Otherwise, it's a query parameter
    if (endpoint.includes(code)) {
      // Path parameter style - already includes the code in URL
      url = endpoint;
      params = {};
    } else {
      // Query parameter style - add code as query param
      url = endpoint;
      params = { code };
    }
    
    const resp = await hikerApiClient.get<HikerMediaResponse>(url, { params });
    return resp.data.response;
    
  } catch (err) {
    const error = err as AxiosError;
    if (error.response?.status === 404) {
      console.log(`❓ Video ${code} not found on ${endpoint}`);
    } else if (error.response?.status === 400 || error.response?.status === 405) {
      console.log(`❌ Endpoint ${endpoint} not supported`);
    } else {
      console.log(`⚠️ Error with ${endpoint}:`, error.message);
    }
    return undefined;
  }
}

// Check if video exists in database
async function checkVideoExists(code: string): Promise<boolean> {
  try {
    const result = await pool.query('SELECT 1 FROM insta_content WHERE code = $1', [code]);
    return (result.rowCount ?? 0) > 0;
  } catch (error) {
    console.error(`Error checking if video ${code} exists:`, error);
    return false;
  }
}

// Helper to attempt upsert and return error if any
async function tryUpsert(record: any, code: string): Promise<any> {
  const columns = Object.keys(record);
  const values = columns.map(key => record[key]);
  const params = columns.map((_, i) => `$${i + 1}`);
  const updates = columns
    .filter(col => col !== 'media_id')
    .map(col => `"${col}" = EXCLUDED."${col}"`)
    .join(', ');

  const sql = `INSERT INTO insta_content (${columns.map(c => `"${c}"`).join(', ')}) VALUES (${params.join(', ')}) ON CONFLICT ("media_id") DO UPDATE SET ${updates}`;

  try {
    await pool.query(sql, values);
    return null;
  } catch (err: any) {
    return err;
  }
}

// Thumbnail upload (buffered)
async function uploadThumbnailToS3(url: string, code: string): Promise<string> {
  const resp = await axios.get<ArrayBuffer>(url, { responseType: 'arraybuffer', timeout: 60_000 });
  const key = `instagram/${code}/thumbnail.jpg`;
  await s3Client.send(new PutObjectCommand({
    Bucket: S3_BUCKET,
    Key: key,
    Body: new Uint8Array(resp.data),
    ContentType: 'image/jpeg',
  }));
  return `https://${S3_BUCKET}.s3.${S3_REGION}.amazonaws.com/${key}`;
}

// Update or create video record with fresh metadata
async function updateVideoMetadata(videoData: VideoMetadata): Promise<void> {
  const m = videoData.media;
  if (!m) {
    console.error('No media data in response');
    return;
  }

  const {
    pk: media_id,
    code,
    caption,
    like_count,
    comment_count,
    ig_play_count,
    reshare_count = 0,
    save_count = 0,
    user,
    coauthor_producers = [],
    video_duration = 0,
    image_versions2,
    music_metadata,
    location,
    taken_at,
  } = m;

  const username = user?.username || '';
  const user_id = user?.pk;
  
  if (!user_id) {
    console.error(`⚠️ No user_id for video ${media_id}`);
    return;
  }

  // Check if video exists in database
  const exists = await checkVideoExists(code);

  // Handle thumbnail
  let thumbnail_s3_url: string | null = null;
  const thumb = image_versions2?.candidates?.[0]?.url;
  if (thumb) {
    try {
      thumbnail_s3_url = await uploadThumbnailToS3(thumb, code);
    } catch (e) {
      console.error(`Thumbnail upload failed for ${code}:`, e);
    }
  }

  // Build the record with updated metadata
  const record: any = {
    media_id,
    code,
    username,
    user_id,
    caption: caption?.text || '',
    publish_date: new Date(taken_at * 1000).toISOString(),
    like_count,
    comment_count,
    ig_play_count,
    reshare_count,
    favorites_count: save_count,
    audio_id: music_metadata?.music_id || music_metadata?.music_canonical_id || null,
    audio_title: music_metadata?.song_name || null,
    audio_url: music_metadata?.preview_url || null,
    location: location?.name || null,
    coauthor_producers,
    duration: video_duration,
    image_url: thumbnail_s3_url,
    updated_at: new Date().toISOString(),
  };

  // If this is a new record, set initial flags
  if (!exists) {
    record.is_downloaded = false;
    record.is_watched = false;
    record.video_url = null;
  }

  // Attempt upsert with error handling
  let err = await tryUpsert(record, code);
  if (err?.code === '42703') {
    const m = err.message.match(/column "(\w+)"/i);
    if (m) {
      console.warn(`⚠️ Column ${m[1]} missing, dropping it and retrying…`);
      delete record[m[1]];
      err = await tryUpsert(record, code);
    }
  }

  if (err) {
    console.error(`❌ Upsert error for ${code}:`, err);
  } else {
    const action = exists ? 'Updated' : 'Created';
    console.log(`✅ ${action} record for ${code} (likes: ${like_count}, views: ${ig_play_count})`);
  }
}

// Process a single video code
async function processVideoCode(code: string): Promise<boolean> {
  try {
    console.log(`🔄 Processing video ${code}`);
    
    // Add delay to respect API limits
    await sleep(HIKER_REQUEST_DELAY_MS);
    
    // Fetch video metadata from Hiker API
    const videoData = await getVideoMetadata(code);
    
    if (!videoData) {
      console.log(`⚠️ No metadata found for ${code}`);
      return false;
    }

    // Store full Hiker API response as metadata (excluding comments)
    // and store comments separately
    await Promise.all([
      storeVideoMetadata(videoData, code),
      storeVideoComments(videoData, code)
    ]);

    // Update or create the record
    await updateVideoMetadata(videoData);
    return true;
  } catch (error) {
    console.error(`❌ Error processing video ${code}:`, error);
    return false;
  }
}

// Validate event shape and extract video codes
async function validateEvent(event: any): Promise<{ codes: string[] }> {
  let codes: string[] = [];

  // Handle SQS event
  if (event.Records?.[0]?.body) {
    const payload = JSON.parse(event.Records[0].body);
    if (payload.code) {
      codes = Array.isArray(payload.code) ? payload.code : [payload.code];
    } else if (payload.codes) {
      codes = Array.isArray(payload.codes) ? payload.codes : [payload.codes];
    }
  }
  // Handle direct API Gateway event
  else if (event.body) {
    const payload = JSON.parse(event.body);
    if (payload.code) {
      codes = Array.isArray(payload.code) ? payload.code : [payload.code];
    } else if (payload.codes) {
      codes = Array.isArray(payload.codes) ? payload.codes : [payload.codes];
    }
  }
  // Handle direct invocation
  else if (event.code) {
    codes = Array.isArray(event.code) ? event.code : [event.code];
  } else if (event.codes) {
    codes = Array.isArray(event.codes) ? event.codes : [event.codes];
  }

  if (codes.length === 0) {
    throw new Error('Video code(s) are required');
  }

  // Validate codes are strings and not empty
  codes = codes.filter(code => typeof code === 'string' && code.trim().length > 0);
  
  if (codes.length === 0) {
    throw new Error('Valid video code(s) are required');
  }

  return { codes };
}

// Lambda handler
export const handler = async (event: any): Promise<any> => {
  try {
    const { codes } = await validateEvent(event);
    console.log(`📋 Processing ${codes.length} video code(s): ${codes.join(', ')}`);

    if (DEBUG_HIKER && codes.length > 0) {
      const sample = await getVideoMetadata(codes[0]);
      console.log('🛠️ Hiker API raw response:', JSON.stringify(sample, null, 2));
      return { statusCode: 200, body: JSON.stringify({ debug: 'schema logged', sampleCode: codes[0] }) };
    }

    // Process all video codes with concurrency control
    const results = await Promise.allSettled(
      codes.map(code => limit(() => processVideoCode(code)))
    );

    // Count successes and failures
    const successful = results.filter(r => r.status === 'fulfilled' && r.value).length;
    const failed = results.length - successful;

    console.log(`🎯 Completed processing: ${successful} successful, ${failed} failed`);

    return {
      statusCode: 200,
      body: JSON.stringify({
        message: `Processed ${codes.length} video code(s)`,
        successful,
        failed,
        codes: codes,
      }),
    };
  } catch (error) {
    console.error('Handler error:', error);
    return {
      statusCode: 500,
      body: JSON.stringify({
        error: (error as Error).message,
      }),
    };
  }
};
