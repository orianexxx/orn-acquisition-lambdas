import axios, { AxiosError } from 'axios';
import { Pool } from 'pg';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import dotenv from 'dotenv';

// Load environment variables
dotenv.config();

// Constants and configuration
const S3_BUCKET              = process.env.AWS_S3_BUCKET                 || 'oriane-contents';
const S3_REGION              = process.env.AWS_S3_REGION                 || 'us-east-1';
const HIKER_REQUEST_DELAY_MS = Number(process.env.HIKER_REQUEST_DELAY_MS || 300);
const PROCESSING_CONCURRENCY = Number(process.env.PROCESSING_CONCURRENCY || 3);
const MAX_COMMENTS_PER_VIDEO = Number(process.env.MAX_COMMENTS_PER_VIDEO || 1000);
const DEBUG_HIKER            = process.env.DEBUG_HIKER?.toLowerCase()    === 'true' && process.env.NODE_ENV !== 'test';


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

// Fetch all comments for a video with pagination
async function fetchAllComments(videoData: VideoMetadata, code: string): Promise<any[]> {
  let allComments: any[] = [];
  let cursor = null;
  let page = 1;
  
  console.log(`📄 Starting comment pagination for ${code}`);
  
  while (allComments.length < MAX_COMMENTS_PER_VIDEO) {
    try {
      // Add delay to respect API limits
      if (page > 1) await sleep(HIKER_REQUEST_DELAY_MS);
      
      console.log(`📄 Fetching comments page ${page} for ${code}`);
      
      // Try different comment endpoints
      const commentData = await tryCommentEndpoints(videoData, code, cursor);
      
      if (!commentData || !commentData.comments || commentData.comments.length === 0) {
        console.log(`📄 No more comments found for ${code} at page ${page}`);
        break;
      }
      
      allComments.push(...commentData.comments);
      console.log(`📄 Collected ${commentData.comments.length} comments (total: ${allComments.length})`);
      
      // Check if we have a cursor for next page
      cursor = commentData.next_cursor || commentData.nextCursor || commentData.page_id || commentData.max_id;
      
      if (!cursor) {
        console.log(`📄 No pagination cursor found, ending pagination for ${code}`);
        break;
      }
      
      page++;
      
      // Safety check to prevent infinite loops
      if (page > 100) {
        console.log(`📄 Reached maximum page limit (100) for ${code}`);
        break;
      }
      
    } catch (error: any) {
      console.error(`❌ Error fetching comments page ${page} for ${code}:`, error.message);
      break;
    }
  }
  
  console.log(`📄 Comment pagination completed for ${code}: ${allComments.length} total comments`);
  return allComments;
}

// Fetch comments from Hiker API using the working endpoint
async function tryCommentEndpoints(videoData: VideoMetadata, code: string, cursor?: string): Promise<any> {
  const mediaPk  = String(videoData.media.pk);
  const userPk   = String(videoData.media.user?.pk || '');
  const compositeId = (videoData.media as any).id || (userPk ? `${mediaPk}_${userPk}` : mediaPk);

  // Use the working endpoint with both id and media_id parameters
  const endpoint = '/v2/media/comments';
  const params: any = { 
    id: compositeId, 
    media_id: compositeId 
  };
  
  // Add pagination cursor if provided
  if (cursor) {
    params.page_id = cursor;
    params.max_id = cursor;
  }
  
  try {
    console.log(`🔍 Fetching comments from ${endpoint} with params:`, params);
    
    const response = await hikerApiClient.get(endpoint, { params, timeout: 10_000 });
    
    // Parse response data
    const d = response.data || {};
    const resp = d.response || d;
    const comments = resp.items || resp.comments || d.comments || d.data || d.items || d.edges || [];
    const next = d.next_cursor || d.next_page_id || resp.next_page_id || d.page_id || d.max_id || resp.next_max_id || null;

    if (Array.isArray(comments)) {
      console.log(`✅ Found ${comments.length} comments for ${code}`);
      return {
        comments,
        next_cursor: next ?? null,
        has_more: Boolean(next),
      };
    }

    console.log(`⚠️ No comments found for ${code}`);
    return { comments: [], next_cursor: null, has_more: false };
    
  } catch (error: any) {
    const status = error.response?.status;
    if (status === 404) {
      console.log(`⚠️ 404 for ${code}: Comments not accessible or media not found`);
    } else if (status === 422) {
      console.log(`⚠️ 422 for ${code}: API validation error`);
    } else if (status === 403) {
      console.log(`⚠️ 403 for ${code}: Access forbidden`);
    } else if (status === 401) {
      console.log(`⚠️ 401 for ${code}: Authentication failed`);
    } else if (error.code === 'ECONNABORTED') {
      console.log(`⚠️ Timeout for ${code}`);
    } else {
      console.log(`⚠️ Error for ${code} (${status || 'unknown'}): ${error.message}`);
    }
    return { comments: [], next_cursor: null, has_more: false };
  }
}

// Store video comments separately in S3 with pagination support
async function storeVideoComments(videoData: VideoMetadata, code: string): Promise<string | null> {
  try {
    console.log(`📄 Starting comment collection for ${code}`);
    
    // First, try to get comments from the media response (initial batch)
    let initialComments = videoData.media.comments || [];
    console.log(`📄 Found ${initialComments.length} initial comments in video metadata`);
    
    // Then fetch all comments using pagination
    let allComments: any[] = [];
    let paginationSuccess = false;
    
    try {
      allComments = await fetchAllComments(videoData, code);
      paginationSuccess = allComments.length > 0;
    } catch (paginationError: any) {
      console.log(`⚠️ Pagination failed for ${code}, falling back to initial comments:`, paginationError.message);
      allComments = initialComments;
    }
    
    // If pagination returned fewer comments than initial batch, use initial batch
    if (allComments.length < initialComments.length) {
      console.log(`📄 Using initial comments (${initialComments.length}) as pagination returned fewer (${allComments.length})`);
      allComments = initialComments;
    }
    
    // If we have no comments at all, check if this might be expected
    if (!allComments || allComments.length === 0) {
      // Check if the video has a comment count that suggests comments should exist
      const expectedCommentCount = videoData.media.comment_count || 0;
      if (expectedCommentCount > 0) {
        console.log(`⚠️ No comments found for ${code} but video shows ${expectedCommentCount} comments - API may not support comment access`);
      } else {
        console.log(`📄 No comments to store for ${code} (video has no comments)`);
      }
      return null;
    }
    
    const source = paginationSuccess && allComments.length > initialComments.length ? 'pagination' : 'initial batch';
    console.log(`📄 Storing ${allComments.length} comments for ${code} (${source})`);
    
    // Generate S3 key for comments
    const s3Key = `instagram/${code}/comments.json`;
    
    // Prepare comments data with metadata
    const commentsData = {
      comments: allComments,
      storedAt: new Date().toISOString(),
      source: 'hiker-api',
      version: '2.0', // Updated version for pagination support
      type: 'video-comments',
      code: code,
      commentCount: allComments.length,
      paginationUsed: paginationSuccess && allComments.length > initialComments.length,
      initialCommentCount: initialComments.length,
      expectedCommentCount: videoData.media.comment_count || 0,
      paginationSuccess: paginationSuccess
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
        commentCount: allComments.length.toString(),
        storedAt: new Date().toISOString()
      }
    });
    
    await s3Client.send(uploadCommand);
    
    const s3Url = `https://${S3_BUCKET}.s3.${S3_REGION}.amazonaws.com/${s3Key}`;
    console.log(`✅ Video comments stored for ${code}: ${s3Url}`);
    
    return s3Url;
  } catch (error: any) {
    // Check if it's an S3 permissions error
    if (error.name === 'AccessDenied' || error.Code === 'AccessDenied') {
      console.warn(`⚠️ S3 permissions issue for ${code} comments storage - continuing without S3 storage`);
      console.warn(`   Error: ${error.message}`);
    } else {
      console.error(`❌ Failed to store video comments for ${code}:`, error.message);
    }
    return null;
  }
}

// Store Hiker API response as metadata in S3 (excluding comments)
async function storeVideoMetadata(videoData: VideoMetadata, code: string): Promise<string | null> {
  try {
    console.log(`📄 Storing video metadata for ${code}`);
    
    // Generate S3 key for metadata
    const s3Key = `instagram/${code}/metadata.json`;
    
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
    // Check if it's an S3 permissions error
    if (error.name === 'AccessDenied' || error.Code === 'AccessDenied') {
      console.warn(`⚠️ S3 permissions issue for ${code} metadata storage - continuing without S3 storage`);
      console.warn(`   Error: ${error.message}`);
    } else {
      console.error(`❌ Failed to store video metadata for ${code}:`, error.message);
    }
    return null;
  }
}

// Fetch individual video metadata by code
async function getVideoMetadata(code: string): Promise<VideoMetadata | undefined> {
  // Validate video code format (Instagram codes are typically 11 characters, base64-like)
  if (!code || code.length < 8 || code.length > 15) {
    console.log(`❌ Invalid video code format: "${code}"`);
    return undefined;
  }
  
  // Use the working endpoint directly
  const endpoint = '/v2/media/info/by/code';
  return await tryEndpoint(endpoint, code);
}

// Helper function to try a specific endpoint
async function tryEndpoint(endpoint: string, code: string): Promise<VideoMetadata | undefined> {
  try {
    // For /v2/media/info/by/code and /v2/media/by/code endpoints,
    // the code is passed as a query parameter, not in the path
    const params = { code };
    
    const resp = await hikerApiClient.get<any>(endpoint, { params });
    
    // Check if the API returned success status and media data
    if (resp.data.status === 'ok' && resp.data.media_or_ad) {
      console.log(`✅ Found media data in resp.data.media_or_ad`);
      return { media: resp.data.media_or_ad } as VideoMetadata;
    }
    
    // Legacy fallback parsing (in case API structure changes)
    if (resp.data.response) {
      console.log(`✅ Using legacy resp.data.response structure`);
      return resp.data.response as VideoMetadata;
    } else if (resp.data.media) {
      console.log(`✅ Using legacy resp.data.media structure`);
      return { media: resp.data.media } as VideoMetadata;
    } else if (resp.data.pk && resp.data.code) {
      console.log(`✅ Using resp.data directly as media object`);
      return { media: resp.data } as VideoMetadata;
    }
    
    console.log(`❌ No recognizable response structure found`);
    console.log(`  - Response keys:`, Object.keys(resp.data));
    return undefined;
    
  } catch (err) {
    const error = err as AxiosError;
    if (error.response?.status === 404) {
      console.log(`❓ Video ${code} not found on ${endpoint}`);
    } else if (error.response?.status === 401) {
      console.log(`🔐 Authentication failed on ${endpoint}`);
    } else if (error.response?.status === 403) {
      console.log(`🚫 Access forbidden on ${endpoint}`);
    } else {
      console.log(`⚠️ Error with ${endpoint} (${error.response?.status || 'unknown'}): ${error.message}`);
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

  const sql = `INSERT INTO insta_content (${columns.map(c => `"${c}"`).join(', ')}) VALUES (${params.join(', ')}) ON CONFLICT ("code") DO UPDATE SET ${updates}`;

  try {
    await pool.query(sql, values);
    return null;
  } catch (err: any) {
    return err;
  }
}

// Thumbnail upload (buffered)
async function uploadThumbnailToS3(url: string, code: string): Promise<string | null> {
  try {
    const resp = await axios.get<ArrayBuffer>(url, { responseType: 'arraybuffer', timeout: 60_000 });
    const key = `instagram/${code}/thumbnail.jpg`;
    await s3Client.send(new PutObjectCommand({
      Bucket: S3_BUCKET,
      Key: key,
      Body: new Uint8Array(resp.data),
      ContentType: 'image/jpeg',
    }));
    return `https://${S3_BUCKET}.s3.${S3_REGION}.amazonaws.com/${key}`;
  } catch (error: any) {
    // Check if it's an S3 permissions error
    if (error.name === 'AccessDenied' || error.Code === 'AccessDenied') {
      console.warn(`⚠️ S3 permissions issue for ${code} thumbnail upload - continuing without thumbnail storage`);
      console.warn(`   Error: ${error.message}`);
    } else {
      console.error(`Thumbnail upload failed for ${code}:`, error.message);
    }
    return null;
  }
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

  // Additional fields often present on media info payloads
  const clipsMetadata: any = (m as any)?.clips_metadata || undefined;
  const originalSoundInfo: any = clipsMetadata?.original_sound_info || undefined;
  const remoteVideoUrl: string | undefined = (m as any)?.video_url;
  const image_versions: any[] | undefined = (m as any)?.image_versions;
  const thumbnail_url: string | undefined = (m as any)?.thumbnail_url;

  // Normalize coauthor producers to usernames (DB column is text[])
  const coauthorUsernames: string[] = Array.isArray(coauthor_producers)
    ? coauthor_producers.map((c: any) => c?.username).filter((x: any) => typeof x === 'string')
    : [];

  // Compute audio fields with robust fallbacks (align with acquisition)
  const audioId: string | null = (
    music_metadata?.music_id ||
    music_metadata?.music_canonical_id ||
    (originalSoundInfo?.audio_asset_id != null ? String(originalSoundInfo.audio_asset_id) : undefined) ||
    clipsMetadata?.music_canonical_id ||
    clipsMetadata?.audio_ranking_info?.best_audio_cluster_id ||
    null
  );
  const audioTitle: string | null = (
    music_metadata?.song_name ||
    originalSoundInfo?.original_audio_title ||
    null
  );
  const audioPreviewUrl: string | null = (
    music_metadata?.preview_url ||
    originalSoundInfo?.progressive_download_url ||
    null
  );

  // Compute location string (prefer name, then address, then lat,lng)
  const locationStr: string | null = (
    (location as any)?.name ||
    (location as any)?.address ||
    ((location as any)?.lat != null && (location as any)?.lng != null
      ? `${(location as any).lat},${(location as any).lng}`
      : null)
  ) || null;

  const username = user?.username || '';
  const user_id = user?.pk;
  
  if (!user_id) {
    console.error(`⚠️ No user_id for video ${media_id}`);
    return;
  }

  // Check if video exists in database
  const exists = await checkVideoExists(code);

  // Handle thumbnail (try multiple sources and keep remote URL if S3 upload fails)
  let thumbnail_s3_url: string | null = null;
  const thumb: string | undefined = (
    image_versions2?.candidates?.[0]?.url ||
    (Array.isArray(image_versions) ? image_versions[0]?.url : undefined) ||
    thumbnail_url
  );
  if (thumb) {
    const uploaded = await uploadThumbnailToS3(thumb, code);
    thumbnail_s3_url = uploaded || null;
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
    audio_id: audioId,
    audio_title: audioTitle,
    audio_url: audioPreviewUrl,
    location: locationStr,
    coauthor_producers: coauthorUsernames,
    duration: video_duration,
    image_url: thumbnail_s3_url || thumb || null,
    updated_at: new Date().toISOString(),
  };

  // If this is a new record, set initial flags
  if (!exists) {
    record.is_downloaded = false;
    record.is_watched = true; // Content has been processed/viewed
    // Use remote video URL if provided by API; otherwise, leave null to be filled by acquisition
    record.video_url = remoteVideoUrl ?? null;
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
    const results: PromiseSettledResult<boolean>[] = [];
    
    // Process codes in chunks to respect concurrency limits
    for (let i = 0; i < codes.length; i += PROCESSING_CONCURRENCY) {
      const chunk = codes.slice(i, i + PROCESSING_CONCURRENCY);
      const chunkResults = await Promise.allSettled(
        chunk.map(code => processVideoCode(code))
      );
      results.push(...chunkResults);
    }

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
