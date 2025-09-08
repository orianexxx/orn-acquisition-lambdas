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
  
  console.error(`Error during ${op} for ${username}:`, error.message);
  return null;
}

// Get user profile by username from Hiker API
async function getUserByUsername(username: string): Promise<HikerUserProfile | null> {
  let lastError: AxiosError | null = null;
  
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
      
      return response.data;
    } catch (error) {
      lastError = error as AxiosError;
      
      if (attempt === RETRIES) {
        return await handleApiError(lastError, 'getUserByUsername', username);
      }
      
      const delayMs = HIKER_REQUEST_DELAY_MS * attempt;
      console.warn(`Attempt ${attempt} failed for ${username}, retrying in ${delayMs}ms...`);
      await sleep(delayMs);
    }
  }
  
  return null;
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
  console.log(`Processing profile for username: ${username}`);
  
  try {
    // Fetch profile from Hiker API
    const profileData = await getUserByUsername(username);
    if (!profileData) {
      return {
        username,
        success: false,
        error: 'Profile not found or API error'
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

// Parse event from different sources (API Gateway, SQS, direct)
function parseEvent(event: any): { usernames: string[] } | null {
  try {
    // Direct event with usernames array
    if (event.usernames && Array.isArray(event.usernames)) {
      return { usernames: event.usernames };
    }
    
    // API Gateway event - parse body
    if (event.body) {
      const parsed = JSON.parse(event.body);
      if (parsed.usernames && Array.isArray(parsed.usernames)) {
        return { usernames: parsed.usernames };
      }
    }
    
    // SQS event - parse from Records
    if (event.Records && event.Records.length > 0) {
      const parsed = JSON.parse(event.Records[0].body);
      if (parsed.usernames && Array.isArray(parsed.usernames)) {
        return { usernames: parsed.usernames };
      }
    }
    
    return null;
  } catch (error) {
    console.error('Error parsing event:', error);
    return null;
  }
}

// Main Lambda handler
export const handler = async (event: any): Promise<any> => {
  console.log('Instagram Handles Lambda started');
  
  // Parse usernames from different event types
  const parsedEvent = parseEvent(event);
  const usernames = parsedEvent?.usernames || [];
  
  console.log(`Processing ${usernames.length} usernames: [${usernames.slice(0, 5).join(', ')}${usernames.length > 5 ? '...' : ''}]`);
  
  if (!usernames || !Array.isArray(usernames) || usernames.length === 0) {
    return {
      statusCode: 400,
      body: JSON.stringify({
        error: 'Invalid input: usernames array is required'
      })
    };
  }

  // Validate usernames - filter out empty strings and invalid usernames
  const validUsernames = usernames.filter(username => 
    typeof username === 'string' && 
    username.trim().length > 0 && 
    username.trim().length <= 30 && // Instagram username max length
    /^[a-zA-Z0-9._]+$/.test(username.trim()) // Instagram username pattern
  );

  // Limit processing to prevent memory issues (max 1000 usernames per invocation)
  const maxUsernames = 1000;
  if (validUsernames.length > maxUsernames) {
    console.warn(`Limiting processing to ${maxUsernames} usernames (received ${validUsernames.length})`);
    validUsernames.splice(maxUsernames);
  }

  if (validUsernames.length === 0) {
    return {
      statusCode: 400,
      body: JSON.stringify({
        error: 'Invalid input: no valid usernames provided'
      })
    };
  }

  if (validUsernames.length !== usernames.length) {
    console.warn(`Filtered out ${usernames.length - validUsernames.length} invalid usernames`);
  }
  
  const startTime = Date.now();
  const results: ProfileProcessingResult[] = [];
  
  try {
    // Process profiles with concurrency control
    const allUsernames = validUsernames;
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
          total: validUsernames.length,
          successful: successCount,
          failed: failureCount,
          processingTimeMs: processingTime,
          filtered: usernames.length - validUsernames.length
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
