import axios, { AxiosError } from 'axios';
import { Pool } from 'pg';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import dotenv from 'dotenv';

// Load environment variables
dotenv.config();

// Constants and configuration
const MONTHS_AGO             = Number(process.env.LOOKBACK_MONTHS        || 3);
const RETRIES                = Number(process.env.RETRIES                || 3);
const S3_BUCKET              = process.env.AWS_S3_BUCKET                 || 'oriane-contents';
const S3_REGION              = process.env.AWS_S3_REGION                 || 'us-east-1';
const HIKER_REQUEST_DELAY_MS = Number(process.env.HIKER_REQUEST_DELAY_MS || 300);
const MAX_VIDEO_DURATION     = Number(process.env.MAX_VIDEO_DURATION     || 300);  // seconds
const VIDEO_QUALITY          = Number(process.env.VIDEO_QUALITY          || 720);  // px width
const PROCESSING_CONCURRENCY = Number(process.env.PROCESSING_CONCURRENCY || 2);
const MAX_COMMENTS_PER_VIDEO = Number(process.env.MAX_COMMENTS_PER_VIDEO || 1000);
const DEBUG_HIKER            = process.env.DEBUG_HIKER?.toLowerCase()    === 'true';
const REFRESH_COOLDOWN_MIN   = Number(process.env.REFRESH_COOLDOWN_MINUTES || 60);
const COMMENTS_ENABLED       = process.env.DISABLE_COMMENTS?.toLowerCase() !== 'true';

// Using chunk-based concurrency control with PROCESSING_CONCURRENCY limit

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
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
});

// Sleep helper
function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// Jittered backoff helper
function backoffWithJitter(baseMs: number, attempt: number, maxMs = 5000): number {
  const exp = Math.min(baseMs * Math.pow(2, attempt - 1), maxMs);
  const jitter = Math.floor(Math.random() * Math.max(250, Math.floor(exp * 0.25)));
  return exp + jitter;
}

// Parse Retry-After header into milliseconds (supports seconds or HTTP-date)
function parseRetryAfterMs(retryAfter: any): number | undefined {
  if (!retryAfter) return undefined;
  const s = String(retryAfter).trim();
  if (/^\d+$/.test(s)) {
    const sec = Number(s);
    if (isFinite(sec) && sec >= 0) return sec * 1000;
    return undefined;
  }
  const date = Date.parse(s);
  if (!isNaN(date)) {
    const ms = date - Date.now();
    return ms > 0 ? ms : undefined;
  }
  return undefined;
}

// Transient error to propagate retryable conditions (e.g., 429)
class TransientError extends Error {
  status?: number;
  waitMs?: number;
  constructor(message: string, status?: number, waitMs?: number) {
    super(message);
    this.status = status;
    this.waitMs = waitMs;
    this.name = 'TransientError';
  }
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
interface Reel {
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

interface HikerApiResponse {
  response: { items: Reel[] };
  next_page_id?: string;
}

// Error handler for Hiker API
async function handleApiError(error: AxiosError, op: string): Promise<boolean> {
  const status = error.response?.status;
  if (status === 404) return true;
  const detail = typeof error.response?.data === 'string'
    ? String(error.response?.data).slice(0, 200)
    : JSON.stringify(error.response?.data || {}, null, 0).slice(0, 200);
  console.error(`Error during ${op}: status=${status} message=${error.message} detail=${detail}`);
  return false;
}

// Fetch all comments for a reel with pagination
async function fetchAllComments(reelData: Reel): Promise<any[]> {
  if (!COMMENTS_ENABLED) return [];
  const code = reelData.media.code;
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
      const commentData = await tryCommentEndpoints(reelData, cursor);
      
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
async function tryCommentEndpoints(reelData: Reel, cursor?: string): Promise<any> {
  if (!COMMENTS_ENABLED) return { comments: [], next_cursor: null, has_more: false };
  const code = reelData.media.code;
  const mediaPk = String(reelData.media.pk);
  const userPk = String(reelData.media.user?.pk || '');
  const compositeId = (reelData.media as any).id || (userPk ? `${mediaPk}_${userPk}` : mediaPk);
  
  // Use the working endpoint with both id and media_id parameters
  const endpoint = '/v2/media/comments';
  const baseParams: any = { 
    id: compositeId, 
    media_id: compositeId 
  };
  
  // Add pagination cursor if provided
  if (cursor) {
    baseParams.page_id = cursor;
    baseParams.max_id = cursor;
  }
  
  for (let attempt = 1; attempt <= RETRIES; attempt++) {
    const params = { ...baseParams };
    try {
      console.log(`🔍 Fetching comments from ${endpoint} with params:`, params);
      const response = await hikerApiClient.get(endpoint, { params, timeout: 10_000 });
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
if (status === 429) {
        const ra = error.response?.headers?.['retry-after'];
        const raMs = parseRetryAfterMs(ra);
        const wait = Math.max(raMs ?? 0, backoffWithJitter(750, attempt, 30000));
        console.warn(`Rate limit while fetching comments for ${code} (attempt ${attempt}/${RETRIES}) - waiting ${wait}ms (retry-after=${ra ?? 'n/a'})`);
        await sleep(wait);
        continue;
      }
      if (status === 404) {
        console.log(`⚠️ 404 for ${code}: Comments not accessible or media not found`);
        break;
      } else if (status === 422) {
        console.log(`⚠️ 422 for ${code}: API validation error`);
        break;
      } else if (status === 403) {
        console.log(`⚠️ 403 for ${code}: Access forbidden`);
        break;
      } else if (status === 401) {
        console.log(`⚠️ 401 for ${code}: Authentication failed`);
        break;
      } else if (error.code === 'ECONNABORTED') {
        console.log(`⚠️ Timeout for ${code}`);
      } else {
        console.log(`⚠️ Error for ${code} (${status || 'unknown'}): ${error.message}`);
      }
      const wait = backoffWithJitter(300, attempt, 5000);
      await sleep(wait);
    }
  }
  return { comments: [], next_cursor: null, has_more: false };
}

// Store full Hiker API collection response as metadata in S3
async function storeCollectionMetadata(apiResponse: HikerApiResponse, userId: string, pageId?: string): Promise<string | null> {
  try {
    const pageIdentifier = pageId ? `_page_${pageId}` : '_page_1';
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    console.log(`📄 Storing collection metadata for user ${userId}${pageIdentifier}`);
    
    // Generate S3 key for collection metadata
    const s3Key = `instagram/acquisition/${userId}/collections/${timestamp}${pageIdentifier}_metadata.json`;
    
    // Prepare metadata with timestamp
    const metadata = {
      ...apiResponse,
      storedAt: new Date().toISOString(),
      source: 'hiker-api',
      version: '1.0',
      type: 'user-clips-collection',
      userId: userId,
      pageId: pageId || null,
      itemCount: apiResponse.response.items.length
    };
    
    // Upload metadata to S3
    const uploadCommand = new PutObjectCommand({
      Bucket: S3_BUCKET,
      Key: s3Key,
      Body: JSON.stringify(metadata, null, 2),
      ContentType: 'application/json',
      CacheControl: 'max-age=86400', // 1 day cache
      Metadata: {
        userId: userId,
        pageId: pageId || 'first',
        dataType: 'hiker-clips-collection',
        storedAt: new Date().toISOString(),
        itemCount: apiResponse.response.items.length.toString()
      }
    });
    
    await s3Client.send(uploadCommand);
    
    const s3Url = `https://${S3_BUCKET}.s3.${S3_REGION}.amazonaws.com/${s3Key}`;
    console.log(`✅ Collection metadata stored for user ${userId}: ${s3Url}`);
    
    return s3Url;
  } catch (error: any) {
    if (error.name === 'AccessDenied' || error.Code === 'AccessDenied') {
      console.error(`❌ S3 Access Denied for collection metadata storage for user ${userId}. Check IAM permissions for s3:PutObject on bucket ${S3_BUCKET}`);
    } else {
      console.error(`❌ Failed to store collection metadata for user ${userId}:`, error.message);
    }
    return null;
  }
}

// Store reel comments separately in S3 with pagination support
async function storeReelComments(reelData: Reel, username: string): Promise<string | null> {
  try {
    const code = reelData.media.code;
    console.log(`📄 Starting comment collection for ${code} by ${username}`);
    
    // First, try to get comments from the reel response (initial batch)
    let initialComments = reelData.media.comments || [];
    
    // Then fetch all comments using pagination
    let allComments: any[] = [];
    
    try {
      allComments = await fetchAllComments(reelData);
    } catch (paginationError: any) {
      console.log(`⚠️ Pagination failed for ${code}, falling back to initial comments:`, paginationError.message);
      allComments = initialComments;
    }
    
    // If pagination returned fewer comments than initial batch, use initial batch
    if (allComments.length < initialComments.length) {
      console.log(`📄 Using initial comments (${initialComments.length}) as pagination returned fewer (${allComments.length})`);
      allComments = initialComments;
    }
    
    if (!allComments || allComments.length === 0) {
      console.log(`📄 No comments to store for ${code}`);
      return null;
    }
    
    console.log(`📄 Storing ${allComments.length} comments for ${code} by ${username} (${allComments.length > initialComments.length ? 'with pagination' : 'initial batch'})`);
    
    // Generate S3 key for comments
    const s3Key = `instagram/${code}/comments.json`;
    
    // Prepare comments data with metadata
    const commentsData = {
      comments: allComments,
      storedAt: new Date().toISOString(),
      source: 'hiker-api',
      version: '2.0', // Updated version for pagination support
      type: 'reel-comments',
      code: code,
      username: username,
      commentCount: allComments.length,
      paginationUsed: allComments.length > initialComments.length,
      initialCommentCount: initialComments.length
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
        username: username,
        dataType: 'hiker-reel-comments',
        commentCount: allComments.length.toString(),
        storedAt: new Date().toISOString()
      }
    });
    
    await s3Client.send(uploadCommand);
    
    const s3Url = `https://${S3_BUCKET}.s3.${S3_REGION}.amazonaws.com/${s3Key}`;
    console.log(`✅ Reel comments stored for ${code}: ${s3Url}`);
    
    return s3Url;
  } catch (error: any) {
    if (error.name === 'AccessDenied' || error.Code === 'AccessDenied') {
      console.error(`❌ S3 Access Denied for reel comments storage for ${reelData.media.code}. Check IAM permissions for s3:PutObject on bucket ${S3_BUCKET}`);
    } else {
      console.error(`❌ Failed to store reel comments for ${reelData.media.code}:`, error.message);
    }
    return null;
  }
}

// Store individual reel metadata in S3 (excluding comments)
async function storeReelMetadata(reelData: Reel, username: string): Promise<string | null> {
  try {
    const code = reelData.media.code;
    console.log(`📄 Storing reel metadata for ${code} by ${username}`);
    
    // Generate S3 key for individual reel metadata
    const s3Key = `instagram/${code}/metadata.json`;
    
    // Create a copy of reelData without comments
    const metadataWithoutComments = {
      ...reelData,
      media: {
        ...reelData.media,
        comments: undefined // Exclude comments from metadata
      }
    };
    
    // Prepare metadata with timestamp
    const metadata = {
      ...metadataWithoutComments,
      storedAt: new Date().toISOString(),
      source: 'hiker-api',
      version: '1.0',
      type: 'individual-reel',
      username: username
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
        username: username,
        dataType: 'hiker-reel-response',
        storedAt: new Date().toISOString()
      }
    });
    
    await s3Client.send(uploadCommand);
    
    const s3Url = `https://${S3_BUCKET}.s3.${S3_REGION}.amazonaws.com/${s3Key}`;
    console.log(`✅ Reel metadata stored for ${code}: ${s3Url}`);
    
    return s3Url;
  } catch (error: any) {
    if (error.name === 'AccessDenied' || error.Code === 'AccessDenied') {
      console.error(`❌ S3 Access Denied for reel metadata storage for ${reelData.media.code}. Check IAM permissions for s3:PutObject on bucket ${S3_BUCKET}`);
    } else {
      console.error(`❌ Failed to store reel metadata for ${reelData.media.code}:`, error.message);
    }
    return null;
  }
}

// Fetch a page of reels
async function getUserClips(userId: string, pageId?: string): Promise<HikerApiResponse | undefined> {
  try {
    const params: Record<string,string> = { user_id: userId };
    if (pageId) params.page_id = pageId;
    const resp = await hikerApiClient.get<HikerApiResponse>('/v2/user/clips', { params });
    return resp.data;
  } catch (err: any) {
    const axiosErr = err as AxiosError;
    const status = axiosErr?.response?.status;
    const op = `getUserClips userId=${userId} pageId=${pageId || 'first'}`;
    const is404 = await handleApiError(axiosErr, op);
    if (is404) return { response: { items: [] } };
    if (status === 429) {
      const ra = (axiosErr.response as any)?.headers?.['retry-after'];
      const raMs = parseRetryAfterMs(ra);
      // Bubble up a retryable signal including suggested wait from Retry-After if present
      throw new TransientError('rate_limited_429', 429, raMs);
    }
    if ((err as any)?.code === 'ECONNABORTED') {
      // Timeout - let caller backoff and retry
      throw new TransientError('timeout', 408);
    }
    throw new Error('Hiker API Error: getUserClips failed');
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
    if (error.name === 'AccessDenied' || error.Code === 'AccessDenied') {
      console.error(`❌ S3 Access Denied for thumbnail upload to ${code}. Check IAM permissions for s3:PutObject on bucket ${S3_BUCKET}`);
    } else {
      console.error(`❌ Thumbnail upload failed for ${code}:`, error.message);
    }
    return null;
  }
}

// Helper to attempt upsert and return error if any
async function tryUpsert(record: any, code: string): Promise<'inserted' | 'updated' | Error> {
  const cols = Object.keys(record);
  const setCols = cols.filter(c => c !== 'media_id');

  // Build UPDATE first
  const updParams = setCols.map((_, i) => `$${i + 1}`).join(', ');
  const updSet = setCols.map((c, i) => `"${c}"=${updParams.split(', ')[i]}`).join(', ');
  const updValues = setCols.map(k => record[k]);
  const updSql = `UPDATE insta_content SET ${updSet} WHERE "media_id" = $${setCols.length + 1}`;

  try {
    const updRes = await pool.query(updSql, [...updValues, record.media_id]);
    if (updRes.rowCount && updRes.rowCount > 0) return 'updated';
  } catch (e) {
    // fall back to insert path on update error
  }

  // INSERT path
  const insParams = cols.map((_, i) => `$${i + 1}`).join(', ');
  const insSql = `INSERT INTO insta_content (${cols.map(c => `"${c}"`).join(', ')}) VALUES (${insParams}) ON CONFLICT ("media_id") DO NOTHING`;
  try {
    const insRes = await pool.query(insSql, cols.map(k => record[k]));
    if (insRes.rowCount && insRes.rowCount > 0) return 'inserted';
  } catch (err: any) {
    return err;
  }

  // If insert did nothing due to race, assume updated
  return 'updated';
}

// Save or upsert a reel with duration & download logic
async function saveReel(reelData: Reel): Promise<void> {
  const m = reelData.media;
  if (!m) return;

  // Cooldown skip for already-refreshed media to avoid heavy work
  try {
    const existing = await pool.query('SELECT last_refreshed_at, is_downloaded, image_url, video_url FROM insta_content WHERE media_id = $1', [String(m.pk)]);
    if (existing.rowCount && existing.rowCount > 0) {
      const last = existing.rows[0].last_refreshed_at ? new Date(existing.rows[0].last_refreshed_at) : null;
      const cutoff = new Date(Date.now() - REFRESH_COOLDOWN_MIN * 60 * 1000);
      if (last && last > cutoff) {
        await pool.query('UPDATE insta_content SET is_watched = true, last_refreshed_at = NOW(), updated_at = NOW() WHERE media_id = $1', [String(m.pk)]);
        console.log(`⏭️ Skipped refresh for ${m.code} (within cooldown ${REFRESH_COOLDOWN_MIN}m)`);
        return;
      }
    }
  } catch (e) {
    console.warn(`Cooldown pre-check failed for ${m.code}:`, (e as any)?.message || e);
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
    video_versions = [],
    image_versions2,
    music_metadata,
    location,
    taken_at,
  } = m;

  // Additional fields often present on clips list payloads
  const clipsMetadata: any = (m as any)?.clips_metadata || undefined;
  const originalSoundInfo: any = clipsMetadata?.original_sound_info || undefined;
  const remoteVideoUrl: string | undefined = (m as any)?.video_url;
  const image_versions: any[] | undefined = (m as any)?.image_versions;
  const thumbnail_url: string | undefined = (m as any)?.thumbnail_url;

  // Normalize coauthor producers to usernames (DB column is text[])
  const coauthorUsernames: string[] = Array.isArray(coauthor_producers)
    ? coauthor_producers.map((c: any) => c?.username).filter((x: any) => typeof x === 'string')
    : [];

  // Compute audio fields with robust fallbacks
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
    console.error(`⚠️ No user_id for reel ${media_id}`);
    return;
  }

  // Profile lookup - check main user and coauthors
  let monitoredProfile: any = null;
  let actualUsername = username;

  // First try the main user
  let profRes = await pool.query('SELECT user_id, username FROM insta_profiles WHERE username = $1', [username]);
  
  if (profRes.rowCount && profRes.rowCount > 0) {
    monitoredProfile = profRes.rows[0];
    actualUsername = profRes.rows[0].username;
  } else if (coauthor_producers.length > 0) {
    // If main user not found, check coauthors
    console.log(`🔍 Main user ${username} not monitored, checking coauthors: ${coauthor_producers.map(c => c.username).join(', ')}`);
    
    for (const coauthor of coauthor_producers) {
      profRes = await pool.query('SELECT user_id, username FROM insta_profiles WHERE username = $1', [coauthor.username]);
      if (profRes.rowCount && profRes.rowCount > 0) {
        monitoredProfile = profRes.rows[0];
        actualUsername = profRes.rows[0].username;
        console.log(`✅ Found monitored coauthor: ${actualUsername} for reel ${code}`);
        break;
      }
    }
  }

  if (!monitoredProfile) {
    console.error(`⚠️ No monitored profiles found for reel ${code} (main: ${username}, coauthors: ${coauthor_producers.map(c => c.username).join(', ')})`);
    return;
  }

  const protRes = await pool.query('SELECT * FROM insta_content WHERE is_monitored = true AND code = $1', [code]);

  // Store full Hiker API reel response as metadata (excluding comments)
  // and store comments separately using the monitored username
await Promise.all([
    storeReelMetadata(reelData, actualUsername),
    ...(COMMENTS_ENABLED ? [storeReelComments(reelData, actualUsername)] : [])
  ]);

  // Choose nearest quality (guard against empty arrays)
  let best: { width: number; url: string } | undefined = undefined;
  if (Array.isArray(video_versions) && video_versions.length > 0) {
    best = video_versions.reduce((p, c) =>
      Math.abs(c.width - VIDEO_QUALITY) < Math.abs((p?.width ?? Infinity) - VIDEO_QUALITY) ? c : p,
      video_versions[0]
    );
  }

  // Thumbnail (try multiple sources and fall back to remote URL if S3 upload fails)
  let thumbnail_s3_url: string | null = null;
  const thumb: string | undefined = (
    image_versions2?.candidates?.[0]?.url ||
    (Array.isArray(image_versions) ? image_versions[0]?.url : undefined) ||
    thumbnail_url
  );
  if (thumb) {
    try {
      thumbnail_s3_url = await uploadThumbnailToS3(thumb, code);
    } catch (e) {
      console.error(`Thumbnail upload failed for ${code}:`, e);
    }
  }

  // Protected => mark watched only
  if ((protRes?.rowCount || 0) > 0) {
    const protectedRecord = {
      media_id,
      code,
      is_watched: true,
      last_refreshed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    const err = await tryUpsert(protectedRecord, code);
    if (err) console.error(`Error marking protected ${code}:`, err);
    return;
  }

  // Build record using monitored username
  const record: any = {
    media_id,
    code,
    username: actualUsername, // Use the monitored username instead of original
    user_id: monitoredProfile.user_id, // Use the monitored user_id  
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
    image_url: thumbnail_s3_url || thumb || null,
    video_url: null as string | null,
    duration: video_duration,
    is_downloaded: false,
    is_watched: true,
    // Additional required columns
    created_at: new Date().toISOString(),
    is_monitored: false,
    is_extracted: false,
    is_removed: false,
    last_refreshed_at: new Date().toISOString(),
    monitored_by: [actualUsername], // Track which username this was monitored by
    search_text: '', // Will be populated by search indexing
    is_embedded: false,
    frames: null,
    is_cropped: false,
    updated_at: new Date().toISOString(),
  };

  // Skip long videos
if (video_duration > MAX_VIDEO_DURATION) {
    let result = await tryUpsert(record, code);
    if (result instanceof Error && (result as any).code === '42703') {
      const m = (result as any).message.match(/column "(\w+)"/i);
      if (m) {
        delete record[m[1]];
        result = await tryUpsert(record, code);
      }
    }
    if (result instanceof Error) {
      console.error(`Upsert skip-long error for ${code}:`, result);
    } else {
      console.log(`⏭️ Skipped ${code} (${video_duration}s) - ${result}`);
    }
    return;
  }

  // Download & upload video (with fallbacks to remote URL)
  if (best?.url) {
    try {
      const resp = await axios.get<ArrayBuffer>(best.url, { responseType: 'arraybuffer', timeout: 60_000 });
      const key = `instagram/${code}/video.mp4`;
      await s3Client.send(new PutObjectCommand({
        Bucket: S3_BUCKET,
        Key: key,
        Body: new Uint8Array(resp.data),
        ContentType: 'video/mp4',
      }));
      record.video_url = `https://${S3_BUCKET}.s3.${S3_REGION}.amazonaws.com/${key}`;
      record.is_downloaded = true;
      console.log(`✅ Uploaded video for ${code}`);
    } catch (e: any) {
      if (e.name === 'AccessDenied' || e.Code === 'AccessDenied') {
        console.error(`❌ S3 Access Denied for video upload to ${code}. Check IAM permissions for s3:PutObject on bucket ${S3_BUCKET}`);
      } else {
        console.error(`❌ Video upload failed for ${code}:`, e.message);
      }
      if (!record.video_url && remoteVideoUrl) {
        record.video_url = remoteVideoUrl;
        console.log(`➡️  Falling back to remote video URL for ${code}`);
      }
    }
  } else if (remoteVideoUrl) {
    record.video_url = remoteVideoUrl;
    console.log(`➡️  Using remote video URL for ${code} (no downloadable versions provided)`);
  }

  // Upsert final record
  const res = await tryUpsert(record, code);
  if (res instanceof Error) {
    if ((res as any)?.code === '42703') {
      const m = (res as any).message.match(/column "(\w+)"/i);
      if (m) {
        console.warn(`⚠️ Column ${m[1]} missing, dropping it and retrying…`);
        delete (record as any)[m[1]];
        const retry = await tryUpsert(record, code);
        if (retry instanceof Error) {
          console.error(`❌ Upsert error for ${code}:`, retry);
        } else {
          console.log(`${retry === 'inserted' ? '🆕 Inserted' : '♻️ Updated'} ${code} (after dropping ${m[1]})`);
        }
        return;
      }
    }
    console.error(`❌ Upsert error for ${code}:`, res);
  } else {
    console.log(`${res === 'inserted' ? '🆕 Inserted' : '♻️ Updated'} ${code}`);
  }
}

// Validate event shape
async function validateEvent(event: any): Promise<{ username: string }> {
  if (event.Records?.[0]?.body) {
    const p = JSON.parse(event.Records[0].body);
    if (!p.username) throw new Error('Username is required');
    return { username: p.username };
  }
  if (event.body) {
    const p = JSON.parse(event.body);
    if (!p.username) throw new Error('Username is required');
    return { username: p.username };
  }
  if (event.username) return { username: event.username };
  throw new Error('Username is required');
}

// Get user_id + lastFetched
async function getUserInfo(username: string): Promise<{ userId: string; lastFetched?: string }> {
  const pr = await pool.query('SELECT user_id FROM insta_profiles WHERE username = $1', [username]);
  const uf = await pool.query('SELECT last_fetched FROM oriane_users WHERE username = $1', [username]);
  if (pr.rowCount === 0) {
    await pool.query('UPDATE oriane_users SET is_deactivated = true WHERE username = $1', [username]);
    throw new Error(`Profile not found for ${username}`);
  }
  return { userId: pr.rows[0].user_id, lastFetched: uf.rows[0]?.last_fetched };
}

// Cutoff calculation
function calculateCutoffDate(lastFetched?: string): Date {
  const today = new Date(); today.setHours(0,0,0,0);
  const cutoff = new Date(); cutoff.setMonth(cutoff.getMonth() - MONTHS_AGO);
  if (lastFetched) {
    const lf = new Date(lastFetched); lf.setHours(0,0,0,0);
    if (lf > cutoff) return lf;
  }
  return cutoff;
}

// Process a page of reels
async function processReels(items: Reel[], cutoff: Date): Promise<number> {
  const recent = items.filter(r => new Date(r.media.taken_at * 1000) >= cutoff);
  console.log(`Found ${recent.length} reels since ${cutoff.toISOString()}`);
  if (!recent.length) return 0;
  // Process reels in chunks to respect concurrency limits
  let successful = 0;
  for (let i = 0; i < recent.length; i += PROCESSING_CONCURRENCY) {
    const chunk = recent.slice(i, i + PROCESSING_CONCURRENCY);
    const chunkResults = await Promise.allSettled(chunk.map(r => saveReel(r)));
    successful += chunkResults.filter(x => x.status === 'fulfilled').length;
  }
  return successful;
}

// Paging through all reels
async function fetchAndProcessReels(userId: string, cutoff: Date): Promise<{ count: number; rateLimited: boolean }> {
  let next: string|undefined = undefined, total = 0;
  let saw429 = false;
  while (true) {
    let data: HikerApiResponse|undefined;
    let success = false;
for (let attempt=1; attempt<=RETRIES; attempt++) {
      try {
        data = await getUserClips(userId, next);
        await sleep(HIKER_REQUEST_DELAY_MS);
        if (data?.response.items) { success = true; break; }
      } catch (e: any) {
        if (e instanceof TransientError && e.status === 429) {
          saw429 = true;
          const wait = Math.max(e.waitMs ?? 0, backoffWithJitter(1000, attempt, 30000));
          console.warn(`Rate limit while fetching clips for user=${userId} page=${next || 'first'} attempt=${attempt}/${RETRIES} - waiting ${wait}ms`);
          await sleep(wait);
          continue;
        } else if (e instanceof TransientError && e.message === 'timeout') {
          const wait = backoffWithJitter(800, attempt, 15000);
          console.warn(`Timeout fetching clips for user=${userId} page=${next || 'first'} attempt=${attempt}/${RETRIES} - waiting ${wait}ms`);
          await sleep(wait);
          continue;
        }
      }
      const wait = backoffWithJitter(400, attempt, 10000);
      await sleep(wait);
    }
    if (!success || !data?.response.items) break;

    total += await processReels(data.response.items, cutoff);
    if (data.response.items.some(r => new Date(r.media.taken_at*1000) < cutoff)) break;
    if (!data.next_page_id) break;
    next = data.next_page_id;
  }
  return { count: total, rateLimited: saw429 };
}

// Update last_fetched
async function updateUserLastFetched(username: string): Promise<void> {
  try {
    await pool.query('UPDATE oriane_users SET last_fetched = $1 WHERE username = $2', [new Date().toISOString(), username]);
  } catch (error) {
    console.error('Failed to update last_fetched:', error);
  }
}

// Lambda handler
export const handler = async (event: any): Promise<any> => {
  try {
    // SQS batch-aware processing with partial batch failures for 429
    if (Array.isArray(event?.Records)) {
      const batchItemFailures: { itemIdentifier: string }[] = [];
      for (const rec of event.Records) {
        const msgId = rec.messageId;
        try {
          const body = rec.body ? JSON.parse(rec.body) : {};
          const username = body.username || event.username;
          if (!username) {
            console.warn(`Skipping record ${msgId}: missing username`);
            continue;
          }
          const { userId, lastFetched } = await getUserInfo(username);

          const today = new Date(); today.setHours(0,0,0,0);
          if (lastFetched && new Date(lastFetched).setHours(0,0,0,0) === today.getTime()) {
            console.log(`Username ${username} already updated today`);
            continue;
          }

          const cutoff = calculateCutoffDate(lastFetched);
const res = await fetchAndProcessReels(userId, cutoff);
          if (!res.rateLimited) {
            await updateUserLastFetched(username);
          }
          if (res.rateLimited) {
            // Signal retry for this record only
            batchItemFailures.push({ itemIdentifier: msgId });
          }
        } catch (err: any) {
          if (err instanceof TransientError && err.status === 429) {
            batchItemFailures.push({ itemIdentifier: msgId });
          } else {
            console.error(`Record ${msgId} failed:`, err?.message || err);
          }
        }
      }
      return { batchItemFailures };
    }

    // Non-SQS path (API/direct)
    const { username } = await validateEvent(event);
    const { userId, lastFetched } = await getUserInfo(username);

    if (DEBUG_HIKER) {
      const sample = await getUserClips(userId);
      console.log('🛠️ Hiker API raw:', JSON.stringify(sample, null, 2));
      return { statusCode: 200, body: JSON.stringify({ debug: 'schema logged' }) };
    }

    const today = new Date(); today.setHours(0,0,0,0);
    if (lastFetched && new Date(lastFetched).setHours(0,0,0,0) === today.getTime()) {
      return { statusCode: 200, body: JSON.stringify({ message: `Username ${username} already updated today`, count: 0 }) };
    }

    const cutoff = calculateCutoffDate(lastFetched);
const res = await fetchAndProcessReels(userId, cutoff);
    if (!res.rateLimited) {
      await updateUserLastFetched(username);
    }

    return { statusCode: 200, body: JSON.stringify({ message: `Collected ${res.count} reels for ${username}`, count: res.count, rateLimited: res.rateLimited }) };
  } catch (e) {
    console.error('Handler error:', e);
    return { statusCode: 500, body: JSON.stringify({ error: (e as Error).message }) };
  }
};
