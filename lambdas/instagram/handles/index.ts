import axios, { AxiosError } from 'axios';
import { Pool } from 'pg';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import dotenv from 'dotenv';

// Load environment variables
dotenv.config();

// Constants and configuration
const RETRIES                = Number(process.env.RETRIES                || 3);
const HIKER_REQUEST_DELAY_MS = Number(process.env.HIKER_REQUEST_DELAY_MS || 300);
const DEBUG_HIKER            = process.env.DEBUG_HIKER?.toLowerCase()    === 'true';
const PROCESSING_CONCURRENCY = Number(process.env.PROCESSING_CONCURRENCY || 3);
const S3_BUCKET              = process.env.AWS_S3_BUCKET                 || 'oriane-handles';
const S3_REGION              = process.env.AWS_S3_REGION                 || 'us-east-1';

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
  max: 20, // Maximum number of clients in the pool
  idleTimeoutMillis: 30000, // Close idle clients after 30 seconds
  connectionTimeoutMillis: 2000, // Return an error after 2 seconds if connection could not be established
});

// Sleep helper
function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// Username sanitation
// - trims whitespace
// - strips a leading '@'
// - strips trailing common punctuation like commas
// - validates allowed characters [A-Za-z0-9._] and length <= 50
function sanitizeUsername(raw: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  let u = raw.trim();
  if (u.startsWith('@')) u = u.slice(1);
  // remove trailing comma and common trailing punctuation/spaces
  u = u.replace(/[\s,;:!?]+$/g, '');
  // basic validation for Instagram-like usernames (max length 50)
  const re = /^[A-Za-z0-9._]{1,50}$/;
  if (!re.test(u)) return null;
  return u;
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
interface HikerUserProfile {
  user: {
    public_email: any;
    pk: string;
    username: string;
    full_name: string;
    is_private: boolean;
    profile_pic_url: string;
    profile_pic_url_hd: string;
    is_verified: boolean;
    media_count: number;
    follower_count: number;
    following_count: number;
    biography: string;
    external_url: string;
    account_type: string;
    is_business: boolean;
    category: string;
    average_like_count: number;
    average_comment_count: number;
  };
}

interface InstaProfile {
  userId: string;
  username: string;
  fullName?: string;
  biography?: string;
  followersCount?: number;
  followingCount?: number;
  mediaCount?: number;
  postsCount?: number;
  isVerified?: boolean;
  isPrivate?: boolean;
  profilePic?: string;
  publicEmail?: any;
  externalUrl?: string;
  orianeUserId?: number;
  platform: string;
  accountType?: string;
  isBusinessAccount?: boolean;
  category?: string;
  averageLikes?: number;
  averageComments?: number;
  lastUpdated: Date;
}

interface LambdaEvent {
  usernames: string[];
}

interface ProfileProcessingResult {
  username: string;
  success: boolean;
  error?: string;
  profileId?: string;
  retryable429?: boolean;
}

// Error handler for Hiker API
async function handleApiError(error: AxiosError, op: string, username: string): Promise<null> {
  if (error.response?.status === 404) {
    console.warn(`Profile not found for username: ${username}`);
    return null;
  }
  
  if (error.response?.status === 429) {
    console.warn(`Rate limit hit for ${username}, retrying after delay...`);
    await sleep(HIKER_REQUEST_DELAY_MS * 2);
    return null;
  }
  
  const status = error.response?.status;
  const detail = typeof error.response?.data === 'string' ? String(error.response?.data).slice(0, 200) : JSON.stringify(error.response?.data || {}, null, 0).slice(0, 200);
  console.error(`Error during ${op} for ${username}: status=${status} message=${error.message} detail=${detail}`);
  return null;
}

// Get user profile by username from Hiker API (returns profile and whether 429 was encountered)
async function getUserByUsername(username: string): Promise<{ profile: HikerUserProfile | null; retryable429: boolean }> {
  let lastError: AxiosError | null = null;
  let saw429 = false;

  for (let attempt = 1; attempt <= RETRIES; attempt++) {
    try {
      if (DEBUG_HIKER) {
        console.log(`[Attempt ${attempt}] Fetching profile for: ${username}`);
      }

      const response = await hikerApiClient.get<HikerUserProfile>(
        `/v2/user/by/username`,
        {
          params: { username },
          timeout: 30000
        }
      );

      if (attempt > 1) {
        console.log(`Successfully fetched profile for ${username} on attempt ${attempt}`);
      }

      return { profile: response.data, retryable429: false };
    } catch (error) {
      const axiosErr = error as AxiosError;
      lastError = axiosErr;
      if (axiosErr?.response?.status === 429) {
        saw429 = true;
      }

      if (attempt === RETRIES) {
        await handleApiError(axiosErr, 'getUserByUsername', username);
        return { profile: null, retryable429: saw429 };
      }

      const delayMs = HIKER_REQUEST_DELAY_MS * attempt;
      console.warn(`Attempt ${attempt} failed for ${username}, retrying in ${delayMs}ms...`);
      await sleep(delayMs);
    }
  }

  return { profile: null, retryable429: saw429 };
}

// Find or create OrianeUser record
async function findOrCreateOrianeUser(username: string): Promise<number | null> {
  const client = await pool.connect();
  
  try {
    // First try to find existing user
    const findResult = await client.query(
      'SELECT id FROM oriane_users WHERE username = $1',
      [username]
    );
    
    if (findResult.rows.length > 0) {
      // Update existing user to ensure is_watched = true and update last_checked
      await client.query(
        'UPDATE oriane_users SET is_watched = true, last_checked = NOW() WHERE username = $1',
        [username]
      );
      return findResult.rows[0].id;
    }
    
    // If not found, create a new one with all required fields
    const insertResult = await client.query(`
      INSERT INTO oriane_users (
        username, 
        environment,
        is_creator, 
        is_watched, 
        is_deactivated, 
        state_error, 
        account_status,
        error_message,
        check_frequency,
        created_at,
        first_fetched,
        last_fetched,
        last_checked
      ) VALUES (
        $1, $2, false, true, false, false, 'Pending', null, 1, NOW(), NOW(), NULL, NOW()
      ) RETURNING id
    `, [username, process.env.ENVIRONMENT || 'production']);
    
    if (insertResult.rows.length > 0) {
      console.log(`Created new OrianeUser for ${username} with ID: ${insertResult.rows[0].id}`);
      return insertResult.rows[0].id;
    }
    
    return null;
  } catch (error) {
    console.error(`Error finding/creating OrianeUser for ${username}:`, error);
    return null;
  } finally {
    client.release();
  }
}

// Store full Hiker API response as metadata in S3
async function storeProfileMetadata(profileData: HikerUserProfile, username: string): Promise<string | null> {
  try {
    console.log(`Storing profile metadata for ${username}`);
    
    // Generate S3 key for metadata
    const s3Key = `instagram/${username}/metadata.json`;
    
    // Prepare metadata with timestamp
    const metadata = {
      ...profileData,
      storedAt: new Date().toISOString(),
      source: 'hiker-api',
      version: '1.0'
    };
    
    // Upload metadata to S3
    const uploadCommand = new PutObjectCommand({
      Bucket: S3_BUCKET,
      Key: s3Key,
      Body: JSON.stringify(metadata, null, 2),
      ContentType: 'application/json',
      CacheControl: 'max-age=86400', // 1 day cache
      Metadata: {
        username: username,
        dataType: 'hiker-profile-response',
        storedAt: new Date().toISOString()
      }
    });
    
    await s3Client.send(uploadCommand);
    
    const s3Url = `https://${S3_BUCKET}.s3.${S3_REGION}.amazonaws.com/${s3Key}`;
    console.log(`✅ Profile metadata stored for ${username}: ${s3Url}`);
    
    return s3Url;
  } catch (error: any) {
    console.error(`Failed to store profile metadata for ${username}:`, error.message);
    return null;
  }
}

// Download and upload profile picture to S3
async function uploadProfilePictureToS3(profilePicUrl: string, username: string): Promise<string | null> {
  if (!profilePicUrl) return null;
  
  try {
    console.log(`Downloading profile picture for ${username} from: ${profilePicUrl}`);
    
    // Download the image
    const response = await axios.get(profilePicUrl, {
      responseType: 'arraybuffer',
      timeout: 30000,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      }
    });
    
    if (response.status !== 200) {
      console.warn(`Failed to download profile picture for ${username}: HTTP ${response.status}`);
      return null;
    }
    
    // Generate S3 key
    const s3Key = `instagram/${username}/pfp.jpg`;
    
    // Upload to S3
    const uploadCommand = new PutObjectCommand({
      Bucket: S3_BUCKET,
      Key: s3Key,
      Body: response.data,
      ContentType: 'image/jpeg',
      CacheControl: 'max-age=31536000', // 1 year cache
      Metadata: {
        username: username,
        originalUrl: profilePicUrl,
        uploadedAt: new Date().toISOString()
      }
    });
    
    await s3Client.send(uploadCommand);
    
    const s3Url = `https://${S3_BUCKET}.s3.${S3_REGION}.amazonaws.com/${s3Key}`;
    console.log(`✅ Profile picture uploaded for ${username}: ${s3Url}`);
    
    return s3Url;
  } catch (error: any) {
    console.error(`Failed to upload profile picture for ${username}:`, error.message);
    return null;
  }
}

// Save or update profile in database
async function saveProfile(profileData: HikerUserProfile, orianeUserId: number): Promise<boolean> {
  const client = await pool.connect();
  
  try {
    const externalUserProfile = profileData.user;
    const originalProfilePicUrl = externalUserProfile.profile_pic_url_hd || externalUserProfile.profile_pic_url;
    
    // Store full Hiker API response as metadata
    await storeProfileMetadata(profileData, externalUserProfile.username);
    
    // Upload profile picture to S3 and get our URL
    const s3ProfilePicUrl = await uploadProfilePictureToS3(originalProfilePicUrl, externalUserProfile.username);
    
    const profilePayload = {
      user_id: externalUserProfile.pk,
      username: externalUserProfile.username,
      full_name: externalUserProfile.full_name || null,
      biography: externalUserProfile.biography || null,
      followers_count: externalUserProfile.follower_count || 0,
      following_count: externalUserProfile.following_count || 0,
      media_count: externalUserProfile.media_count || 0,
      posts_count: externalUserProfile.media_count || 0,
      is_verified: externalUserProfile.is_verified || false,
      is_private: externalUserProfile.is_private || false,
      profile_pic: s3ProfilePicUrl || null,
      public_email: externalUserProfile.public_email || null,
      external_url: externalUserProfile.external_url || null,
      oriane_user_id: orianeUserId,
      platform: 'Instagram',
      account_type: externalUserProfile.account_type || null,
      is_business_account: externalUserProfile.is_business || false,
      category: externalUserProfile.category || null,
      average_likes: externalUserProfile.average_like_count || 0,
      average_comments: externalUserProfile.average_comment_count || 0,
      last_updated: new Date(),
      // Additional fields for complete schema
      engagement_rate: null, // Will be calculated later
      last_post_date: null, // Not available from profile API
      account_ref: null, // Not available from profile API
      is_tracked: true, // Set to true for users added via handles lambda
      is_onboarded: false // Set to false initially
    };
    
    await client.query(`
      INSERT INTO insta_profiles (
        user_id, username, full_name, biography, followers_count, following_count, 
        media_count, posts_count, is_verified, is_private, profile_pic, public_email, external_url,
        oriane_user_id, platform, account_type, is_business_account, category,
        average_likes, average_comments, last_updated, created_at, updated_at,
        engagement_rate, last_post_date, account_ref, is_tracked, is_onboarded
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, NOW(), NOW(),
        $22, $23, $24, $25, $26
      )
      ON CONFLICT (user_id) DO UPDATE SET
        username = EXCLUDED.username,
        full_name = EXCLUDED.full_name,
        biography = EXCLUDED.biography,
        followers_count = EXCLUDED.followers_count,
        following_count = EXCLUDED.following_count,
        media_count = EXCLUDED.media_count,
        posts_count = EXCLUDED.posts_count,
        is_verified = EXCLUDED.is_verified,
        is_private = EXCLUDED.is_private,
        profile_pic = EXCLUDED.profile_pic,
        public_email = EXCLUDED.public_email,
        external_url = EXCLUDED.external_url,
        account_type = EXCLUDED.account_type,
        is_business_account = EXCLUDED.is_business_account,
        category = EXCLUDED.category,
        average_likes = EXCLUDED.average_likes,
        average_comments = EXCLUDED.average_comments,
        last_updated = EXCLUDED.last_updated,
        engagement_rate = EXCLUDED.engagement_rate,
        last_post_date = EXCLUDED.last_post_date,
        account_ref = EXCLUDED.account_ref,
        is_tracked = EXCLUDED.is_tracked,
        is_onboarded = EXCLUDED.is_onboarded,
        updated_at = NOW()
    `, [
      profilePayload.user_id,
      profilePayload.username,
      profilePayload.full_name,
      profilePayload.biography,
      profilePayload.followers_count,
      profilePayload.following_count,
      profilePayload.media_count,
      profilePayload.posts_count,
      profilePayload.is_verified,
      profilePayload.is_private,
      profilePayload.profile_pic,
      profilePayload.public_email,
      profilePayload.external_url,
      profilePayload.oriane_user_id,
      profilePayload.platform,
      profilePayload.account_type,
      profilePayload.is_business_account,
      profilePayload.category,
      profilePayload.average_likes,
      profilePayload.average_comments,
      profilePayload.last_updated,
      profilePayload.engagement_rate,
      profilePayload.last_post_date,
      profilePayload.account_ref,
      profilePayload.is_tracked,
      profilePayload.is_onboarded
    ]);
    
    console.log(`Profile for ${profilePayload.username} (Insta User ID: ${profilePayload.user_id}) saved/updated successfully`);
    return true;
  } catch (error) {
    console.error(`Error saving profile for ${profileData.user.username}:`, error);
    return false;
  } finally {
    client.release();
  }
}

// Process a single profile
async function processProfile(username: string): Promise<ProfileProcessingResult> {
  const cleaned = sanitizeUsername(username);
  if (!cleaned) {
    console.warn(`Skipping invalid username format: ${username}`);
    return { username, success: false, error: 'invalid_username_format' };
  }
  console.log(`Processing profile for username: ${cleaned}`);
  
  try {
    // Fetch profile from Hiker API
    const { profile: profileData, retryable429 } = await getUserByUsername(cleaned);
    if (!profileData) {
      return {
        username,
        success: false,
        error: retryable429 ? 'rate_limited' : 'Profile not found or API error',
        retryable429
      };
    }
    
    // Find or create corresponding OrianeUser
    const orianeUserId = await findOrCreateOrianeUser(username);
    if (!orianeUserId) {
      return {
        username,
        success: false,
        error: 'Failed to find/create OrianeUser record'
      };
    }
    
    // Save profile to database
    const saved = await saveProfile(profileData, orianeUserId);
    if (!saved) {
      return {
        username,
        success: false,
        error: 'Failed to save profile to database'
      };
    }
    
    // Add delay between requests to avoid rate limiting
    await sleep(HIKER_REQUEST_DELAY_MS);
    
    return {
      username,
      success: true,
      profileId: profileData.user.pk
    };
  } catch (error: any) {
    console.error(`Error processing profile for ${username}:`, error);
    return {
      username,
      success: false,
      error: error.message
    };
  }
}

// Helper: upload audit JSON to S3 (returns s3 url or null)
async function uploadAuditJsonToS3(key: string, payload: any): Promise<string | null> {
  try {
    const uploadCommand = new PutObjectCommand({
      Bucket: S3_BUCKET,
      Key: key,
      Body: JSON.stringify(payload, null, 2),
      ContentType: 'application/json',
      CacheControl: 'max-age=600',
      Metadata: { dataType: 'audit' }
    });
    await s3Client.send(uploadCommand);
    return `https://${S3_BUCKET}.s3.${S3_REGION}.amazonaws.com/${key}`;
  } catch (e: any) {
    console.error('Failed to upload audit JSON to S3:', e.message);
    return null;
  }
}

// Parse event from different sources (API Gateway, SQS, direct)
function parseEvent(event: any): { usernames: string[]; invalid: string[] } | null {
  try {
    const collected: string[] = [];
    const invalid: string[] = [];

    const addName = (v: any) => {
      if (typeof v === 'string') {
        const cleaned = sanitizeUsername(v);
        if (cleaned) collected.push(cleaned); else invalid.push(v as string);
      } else if (v != null) {
        invalid.push(String(v));
      }
    };

    const addArray = (arr: any) => {
      if (Array.isArray(arr)) {
        for (const v of arr) addName(v);
      }
    };

    // Direct event with usernames or username
    if (event.usernames && Array.isArray(event.usernames)) addArray(event.usernames);
    if (typeof event.username === 'string') addName(event.username);

    // API Gateway event - parse body
    if (event.body) {
      try {
        const parsed = JSON.parse(event.body);
        if (parsed) {
          if (Array.isArray(parsed.usernames)) addArray(parsed.usernames);
          if (typeof parsed.username === 'string') addName(parsed.username);
        }
      } catch {
        // body might be a raw username string
        addName(event.body);
      }
    }

    // SQS event - iterate all Records
    if (Array.isArray(event.Records)) {
      for (const rec of event.Records) {
        const body = rec?.body;
        if (!body) continue;
        try {
          const parsed = JSON.parse(body);
          if (parsed) {
            if (Array.isArray(parsed.usernames)) addArray(parsed.usernames);
            if (typeof parsed.username === 'string') addName(parsed.username);
          }
        } catch {
          // body may just be a string username
          addName(body);
        }
      }
    }

    if (collected.length === 0 && invalid.length === 0) return null;
    return { usernames: collected, invalid };
  } catch (error) {
    console.error('Error parsing event:', error);
    return null;
  }
}

// Main Lambda handler
export const handler = async (event: any, context?: any): Promise<any> => {
  console.log('Instagram Handles Lambda started');

  // Special handling for SQS events to support partial batch failures (retry on 429)
  if (Array.isArray(event?.Records)) {
    const batchItemFailures: { itemIdentifier: string }[] = [];

    for (const rec of event.Records) {
      const msgId = rec.messageId;
      let body = rec.body;
      let usernames: string[] = [];
      try {
        const parsed = JSON.parse(body);
        if (Array.isArray(parsed?.usernames)) usernames = parsed.usernames;
        else if (typeof parsed?.username === 'string') usernames = [parsed.username];
        else if (typeof parsed === 'string') usernames = [parsed];
      } catch {
        if (typeof body === 'string' && body.trim().length > 0) usernames = [body.trim()];
      }

      // sanitation + minimal filtering and cap per record
      const invalid: string[] = [];
      usernames = usernames
        .filter((u: any) => typeof u === 'string' && u.trim().length > 0)
        .map((u: string) => {
          const cleaned = sanitizeUsername(u);
          if (!cleaned) invalid.push(u);
          return cleaned;
        })
        .filter((u: string | null): u is string => !!u);

      if (invalid.length > 0) {
        console.warn(`Record ${msgId}: skipped invalid usernames count=${invalid.length} sample=[${invalid.slice(0,5).join(', ')}]`);
      }

      const maxUsernames = 1000;
      if (usernames.length > maxUsernames) {
        console.warn(`Dropped due to cap (>1000) for record ${msgId}: count=${usernames.length - maxUsernames}`);
        usernames = usernames.slice(0, maxUsernames);
      }

      let anyRetryable429 = false;
      for (const u of usernames) {
        const r = await processProfile(u);
        if (!r.success && r.retryable429) anyRetryable429 = true;
      }

      if (anyRetryable429) {
        batchItemFailures.push({ itemIdentifier: msgId });
      }
    }

    // Return SQS partial batch failures format
    return { batchItemFailures };
  }

  // Parse usernames from different event types (API/direct)
  const parsedEvent = parseEvent(event);
  const allInputs = parsedEvent?.usernames || [];
  const invalidInputs = parsedEvent?.invalid || [];

  console.log(`Processing ${allInputs.length} usernames: [${allInputs.slice(0, 5).join(', ')}${allInputs.length > 5 ? '...' : ''}]`);

  if (!allInputs || !Array.isArray(allInputs) || allInputs.length === 0) {
    return {
      statusCode: 400,
      body: JSON.stringify({ error: 'Invalid input: usernames array is required' })
    };
  }

  // Apply sanitation/validation for API/direct mode as well
  const sanitized: string[] = [];
  const newlyInvalid: string[] = [];
  for (const u of allInputs) {
    const cleaned = typeof u === 'string' ? sanitizeUsername(u) : null;
    if (cleaned) sanitized.push(cleaned); else newlyInvalid.push(String(u));
  }
  const validUsernames = sanitized;
  const filteredInvalid = newlyInvalid.length + invalidInputs.length;

  // Limit processing to prevent memory issues (max 1000 usernames per invocation)
  const maxUsernames = 1000;
  let droppedDueToCap = 0;
  let droppedUsernames: string[] = [];
  if (validUsernames.length > maxUsernames) {
    droppedUsernames = validUsernames.slice(maxUsernames);
    droppedDueToCap = droppedUsernames.length;
    console.warn(`Limiting processing to ${maxUsernames} usernames (received ${validUsernames.length})`);
  }

  // Audit: log invalid inputs explicitly and write to S3
  if (filteredInvalid > 0 || droppedDueToCap > 0) {
    const reqId = context?.awsRequestId || `${Date.now()}`;
    const audit: any = {
      requestId: reqId,
      timestamps: new Date().toISOString(),
      totals: {
        received: allInputs.length,
        filtered_invalid: filteredInvalid,
        dropped_due_to_cap: droppedDueToCap
      },
      samples: {
        invalid_first_20: (invalidInputs.concat(newlyInvalid)).slice(0, 20),
        dropped_first_20: droppedUsernames.slice(0, 20)
      }
    };

    // Log invalid usernames explicitly in chunks
    if (invalidInputs.length > 0) {
      console.warn(`Invalid usernames (non-string/empty), count=${invalidInputs.length}`);
      for (let i = 0; i < invalidInputs.length; i += 100) {
        console.warn(`Invalid usernames chunk [${i}-${Math.min(i + 100, invalidInputs.length)}): ${invalidInputs.slice(i, i + 100).join(', ')}`);
      }
    }

    if (droppedDueToCap > 0) {
      console.warn(`Dropped due to cap (>${maxUsernames}): count=${droppedDueToCap}`);
      for (let i = 0; i < droppedUsernames.length; i += 100) {
        console.warn(`Dropped usernames chunk [${i}-${Math.min(i + 100, droppedUsernames.length)}): ${droppedUsernames.slice(i, i + 100).join(', ')}`);
      }
    }

    // Upload detailed audit payload
    const key = `audit/handles/${reqId}.json`;
    await uploadAuditJsonToS3(key, { ...audit, invalid_usernames: invalidInputs, dropped_usernames: droppedUsernames });
  }

  // Apply cap to the list we will actually process
  const toProcess = validUsernames.slice(0, Math.min(validUsernames.length, maxUsernames));

  if (toProcess.length === 0) {
    return {
      statusCode: 400,
      body: JSON.stringify({ error: 'Invalid input: no valid usernames provided' })
    };
  }

  const startTime = Date.now();
  const results: ProfileProcessingResult[] = [];
  
  try {
    // Process profiles with concurrency control
    const allUsernames = toProcess;
    const profileResults: ProfileProcessingResult[] = [];
    
    // Process usernames in chunks to respect concurrency limits
    for (let i = 0; i < allUsernames.length; i += PROCESSING_CONCURRENCY) {
      const chunk = allUsernames.slice(i, i + PROCESSING_CONCURRENCY);
      const chunkResults = await Promise.all(
        chunk.map(username => processProfile(username.trim()))
      );
      profileResults.push(...chunkResults);
    }
    results.push(...profileResults);
    
    const successCount = results.filter(r => r.success).length;
    const failureCount = results.filter(r => !r.success).length;
    
    const processingTime = Date.now() - startTime;
    
    console.log(`Processing completed in ${processingTime}ms`);
    console.log(`Success: ${successCount}, Failures: ${failureCount}`);
    
    return {
      statusCode: 200,
      body: JSON.stringify({
        message: 'Profile processing completed',
        summary: {
          total: toProcess.length,
          successful: successCount,
          failed: failureCount,
          processingTimeMs: processingTime,
          filtered_invalid: filteredInvalid,
          dropped_due_to_cap: droppedDueToCap
        },
        results: results
      })
    };
  } catch (error: any) {
    console.error('Lambda execution error:', error);
    
    return {
      statusCode: 500,
      body: JSON.stringify({
        error: 'Internal server error',
        message: error.message,
        results: results
      })
    };
  }
};

// Export for testing
export { processProfile, getUserByUsername, saveProfile, uploadProfilePictureToS3, storeProfileMetadata };
