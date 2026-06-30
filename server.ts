import express from 'express';
import path from 'path';
import fs from 'fs';
import multer from 'multer';
import dotenv from 'dotenv';
import crypto from 'crypto';
import os from 'os';

// Load environment variables
dotenv.config();

const app = express();
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// Storage folders - Use /tmp on Vercel because of read-only filesystem
const IS_VERCEL = process.env.VERCEL === '1' || !!process.env.NOW_REGION;
const DATA_DIR = IS_VERCEL ? path.join(os.tmpdir(), 'data') : path.join(process.cwd(), 'data');
const PROOF_IMAGES_DIR = path.join(DATA_DIR, 'proof_images');
const CONFIG_FILE = path.join(DATA_DIR, 'storage_config.json');
const DATABASE_FILE = path.join(DATA_DIR, 'diemdanh_database.json');

// Ensure directories exist
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(PROOF_IMAGES_DIR)) {
  fs.mkdirSync(PROOF_IMAGES_DIR, { recursive: true });
}

// Multer config for local uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, PROOF_IMAGES_DIR);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    const cleanName = file.originalname.replace(/[^a-zA-Z0-9.]/g, '_');
    cb(null, `${uniqueSuffix}-${cleanName}`);
  }
});
const upload = multer({ storage });

// ============================================================================
// CẤU HÌNH GÁN CỨNG (HARDCODED CONFIG) CHO VERCEL / CLOUD RUN
// Bạn có thể điền trực tiếp thông tin cấu hình Google Drive tại đây.
// Khi triển khai trên Vercel, các thông tin này sẽ được sử dụng trực tiếp 
// mà không bị mất khi Serverless khởi động lại (Cold Start).
// ============================================================================
const HARDCODED_CONFIG = {
  // Chế độ lưu trữ: 'local' (cục bộ) hoặc 'drive' (Google Drive)
  // Đổi thành 'drive' nếu bạn muốn kích hoạt đồng bộ Google Drive mặc định
  storageMode: 'drive',

  // ID Thư mục Google Drive dùng để lưu ảnh minh chứng và database
  googleDriveFolderId: '1Ic54yEpXTjfJKT9GzaydtdrUkHCOnPkcDT6IrG1hOJZ775GUZideZPGX3mvFdS3YcpzH1ixF',

  // Email của tài khoản dịch vụ Google (Service Account Email)
  // Ví dụ: abc-xyz@project-id.iam.gserviceaccount.com
  googleServiceAccountEmail: 'diemdanh-drive-sync@diemdanhminhchung.iam.gserviceaccount.com',

  // Khóa riêng tư của tài khoản dịch vụ (Service Account Private Key)
  // Bạn có thể dán toàn bộ khóa bắt đầu bằng "-----BEGIN PRIVATE KEY-----" 
  // và kết thúc bằng "-----END PRIVATE KEY-----"
  googleServiceAccountPrivateKey: '-----BEGIN PRIVATE KEY-----\nMIIEvAIBADANBgkqhkiG9w0BAQEFAASCBKYwggSiAgEAAoIBAQDCepSCtW2GssV4\nTteDx78jJ/tbvInoRh43TlPIGmlgKaQmhlXfXSeR8pCMWLM0tY2Yn4RDAowP6wt2\nz4DapxjA3n6a5hycOIwbbkKq6XctMHhR/JQe27P7zDMQ4BBqcq54H6CMKfY2WIVM\nzuOIq2Xqz/kBYwQYElKFzCINSdQecGg/she3ObykEHys1wqgsKuIsBWAA4jSwJvJ\npritC5G2OsWKb3fZpL/74YrYI9Ukvvu7V67KkLtQiTnpWCY0t+pdPdy3JXAp3XLN\n4iZYjQAAfMqV0N8qAt6GSPJy/ZazUp40cMvhACTKe/kviqxJLGlW2SozuAzSNL2S\n50Bj8oQDAgMBAAECggEADCuj2WdlZcpDpySqW9UnWUz6VkJyKbntnSdtNDbjt+b5\nnof5asOHibYk2Dhnncy4zwxruGfTgES4A6TqGutD4zOchH2r3HwbcU7RCqVJ1hpt\nuGL2maHFKmS1uc1T3N2CNpxzRyI/H4wiaqA0Rz+QRR9KJXPFWoSwnmGCeTnQ3C18\nfJTYNVAjL49vNUQQpE+wQb9HFUhxIRcgLbXS3W665e5lx+/lMONxWkhrHMp3V/v3\ndCVZvIWiPkzIo2SvLMjkPJ6ARW22M9qwJf7YPjORR83I4iBgZZ6nSiM5uXG7X+Z2\nypw/vdMpfCd5AnEvvq0IvGskw8JEgvA+TwXwZNOW3QKBgQDtDYs258mpjoPKaamE\nBaslpQP1HbR1xZaLZrBKvhQxhdyBjx2obHJZ2EBD5CGwos38osJhgltS8xuB99lk\nF2eWtbO6tKcufD1MgMGGopHT8uQmbVXltjQNe+CkcrFGLaTA+ygO1dGurx9pUiof\nmXyBkJykm+21sXTeKpJn4K8vNwKBgQDSBeg8IESRg7SvH2nNtwvBIq0axmWFBUvK\ngyIjDUVqpYXtDFyLa/vcWNzoE0m5CyHJhu17jh66CDy0Xj8sfCyj7mB2XhNklDWE\nx7G70+3iWBIg68YgLwmXBcTMxTCXzY1wGQrFimKrDly+yMw602ecVMjUL1E665ia\nD9YyMU6/lQKBgDZNpPeF7491A0HKJLgGqGcuPxLWpDFaexsiAf6NPoj9tj7DrzKW\n7Tchr88doo4ZLYDTNB4sQ4lkAYgrY9Rm/CbtJuf9XFLsyQoOcMbL1QYtnRAkecnu\njEwOda6WS3/dEuHWZx3G44rVuSdiWB33BiuUGh4nTjQSG8iNDg7XzKnPAoGAToUy\n3DfcKuMozEhcUDLdTCnguh/umJrwSRhZzO0LROH5fjSe7OlEUo9Ol92ONIZ67VNq\nukTaLAckWvLZf5I1Rly658YoTfQzRh86zdRgHb17mZ9MhX/QgAwCFeSrVDXfaUeT\nhWNFnFpURmfgIyYimIoCQ4IlRngKp57AICfbHzkCgYBiwERUITP2L3/BXxdsc4YB\ndQ1OHdN7Eb0rSelKOsQtIs7v9bXr9JHZAeiWGYM7V9ZBaq2WDK0p+javhBK9v6vh\niJNLvz4PnmqDPJuuj+rzjsIUL5Fkt6IGi/lCBK9sXzGEVa3u1JnR6obgDe0GGNC2\nugFMV4MqSw1xzW2DFbugRA==\n-----END PRIVATE KEY-----\n',

  // Hoặc bạn có thể dán toàn bộ nội dung file JSON của Service Account vào đây
  googleServiceAccountJson: '',
};
// ============================================================================

// Helper to load current storage config (merge environment with saved file config)
interface StorageConfig {
  storageMode: 'local' | 'drive';
  googleDriveFolderId?: string;
  googleServiceAccountEmail?: string;
  googleServiceAccountPrivateKey?: string;
  googleServiceAccountJson?: string;
}

const getStorageConfig = (): StorageConfig => {
  let savedConfig: Partial<StorageConfig> = {};
  if (fs.existsSync(CONFIG_FILE)) {
    try {
      savedConfig = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8'));
    } catch (e) {
      console.error('Lỗi đọc storage_config.json:', e);
    }
  }

  // 1. Lấy giá trị mặc định từ cấu hình gán cứng (HARDCODED_CONFIG) nếu có thiết lập
  let storageMode = HARDCODED_CONFIG.storageMode;
  let googleDriveFolderId = HARDCODED_CONFIG.googleDriveFolderId;
  let saEmail = HARDCODED_CONFIG.googleServiceAccountEmail;
  let saKey = HARDCODED_CONFIG.googleServiceAccountPrivateKey;
  let saJsonStr = HARDCODED_CONFIG.googleServiceAccountJson;

  // 2. Nếu không có cấu hình gán cứng (hoặc để trống), fallback về biến môi trường (Environment Variables) hoặc cấu hình đã lưu (CONFIG_FILE)
  if (!storageMode || storageMode === 'local') {
    storageMode = (process.env.STORAGE_MODE || savedConfig.storageMode || 'local') as 'local' | 'drive';
  }
  if (!googleDriveFolderId) {
    googleDriveFolderId = process.env.GOOGLE_DRIVE_FOLDER_ID || savedConfig.googleDriveFolderId || '';
  }
  if (!saEmail) {
    saEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL || savedConfig.googleServiceAccountEmail || '';
  }
  if (!saKey) {
    saKey = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY || savedConfig.googleServiceAccountPrivateKey || '';
  }
  if (!saJsonStr) {
    saJsonStr = process.env.GOOGLE_SERVICE_ACCOUNT_JSON || savedConfig.googleServiceAccountJson || '';
  }

  // Tự động phát hiện nếu người dùng dán toàn bộ file JSON vào ô Private Key hoặc cấu hình Private Key gán cứng
  if (saKey && saKey.trim().startsWith('{')) {
    try {
      const saParsed = JSON.parse(saKey.trim());
      if (saParsed.client_email) saEmail = saParsed.client_email;
      if (saParsed.private_key) saKey = saParsed.private_key;
    } catch (e: any) {
      console.warn('Không thể tự động phân tích saKey dạng JSON, chuyển về xử lý chuỗi khóa thông thường:', e.message);
    }
  }

  if (saJsonStr) {
    try {
      let cleanedJson = saJsonStr.trim();
      // If wrapped in literal double quotes, unwrap them
      if (cleanedJson.startsWith('"') && cleanedJson.endsWith('"')) {
        cleanedJson = cleanedJson.slice(1, -1);
      }
      
      // Attempt JSON parse
      const saParsed = JSON.parse(cleanedJson);
      if (saParsed.client_email) saEmail = saParsed.client_email;
      if (saParsed.private_key) saKey = saParsed.private_key;
    } catch (e: any) {
      console.error('Lỗi phân tích cú pháp GOOGLE_SERVICE_ACCOUNT_JSON:', e.message);
      // Fallback: if it has escaped quotes and backslashes, unescape it
      try {
        const unescaped = saJsonStr.replace(/\\n/g, '\n').replace(/\\"/g, '"');
        const saParsed = JSON.parse(unescaped);
        if (saParsed.client_email) saEmail = saParsed.client_email;
        if (saParsed.private_key) saKey = saParsed.private_key;
      } catch (innerErr: any) {
        console.error('Lỗi phân tích cú pháp fallback JSON:', innerErr.message);
      }
    }
  }

  return {
    storageMode,
    googleDriveFolderId,
    googleServiceAccountEmail: saEmail,
    googleServiceAccountPrivateKey: saKey,
    googleServiceAccountJson: saJsonStr,
  };
};

// Helper to exchange Google Service Account for Access Token using pure Node.js crypto
const getGoogleAccessToken = async (config: StorageConfig): Promise<string> => {
  let clientEmail = (config.googleServiceAccountEmail || '').trim();
  const privateKey = config.googleServiceAccountPrivateKey;

  // Clean client email of any potential wrapping quotes
  if (clientEmail.startsWith('"') && clientEmail.endsWith('"')) {
    clientEmail = clientEmail.slice(1, -1).trim();
  }
  if (clientEmail.startsWith("'") && clientEmail.endsWith("'")) {
    clientEmail = clientEmail.slice(1, -1).trim();
  }

  if (!clientEmail || !privateKey) {
    throw new Error('Chưa cấu hình tài khoản Google Service Account (Client Email, Private Key). Vui lòng cấu hình trong mục cài đặt.');
  }

  return new Promise((resolve, reject) => {
    try {
      let rawKey = privateKey.trim();
      
      // If the private key was pasted inside a JSON wrapper, extract it
      if (rawKey.startsWith('{')) {
        try {
          const parsed = JSON.parse(rawKey);
          if (parsed.private_key) {
            rawKey = parsed.private_key.trim();
          }
        } catch (e) {}
      }

      // Standardize any literal escapes (like \n, \r, \t, etc.) into true carriage/newlines
      let cleanKey = rawKey
        .replace(/\\n/g, '\n')
        .replace(/\\r/g, '\n')
        .replace(/\\t/g, '')
        .replace(/\\"/g, '"')
        .replace(/\\'/g, "'")
        .replace(/\\\\/g, '\\')
        .replace(/\r\n/g, '\n')
        .replace(/\r/g, '\n');

      // Unquote if wrapped in literal quotes
      if (cleanKey.startsWith('"') && cleanKey.endsWith('"')) {
        cleanKey = cleanKey.slice(1, -1).trim();
      }
      if (cleanKey.startsWith("'") && cleanKey.endsWith("'")) {
        cleanKey = cleanKey.slice(1, -1).trim();
      }

      // Robustly extract the base64 characters located BETWEEN standard BEGIN and END headers
      let base64Body = '';
      const beginMarker = '-----BEGIN';
      const endMarker = '-----END';
      
      const beginIdx = cleanKey.indexOf(beginMarker);
      const endIdx = cleanKey.indexOf(endMarker);
      
      if (beginIdx !== -1 && endIdx !== -1 && endIdx > beginIdx) {
        // Skip the BEGIN line header
        const beginLineEnd = cleanKey.indexOf('\n', beginIdx);
        if (beginLineEnd !== -1 && beginLineEnd < endIdx) {
          base64Body = cleanKey.substring(beginLineEnd, endIdx);
        } else {
          base64Body = cleanKey.substring(beginIdx + beginMarker.length, endIdx);
        }
      } else {
        // If no markers found, the entire string is the base64 content
        base64Body = cleanKey;
      }

      // Strip any invalid non-base64 characters from the extracted body
      base64Body = base64Body.replace(/[^A-Za-z0-9+/=]/g, '');

      // Chunk base64 into standard 64-character lines to build a perfect standard PEM structure
      const chunks = [];
      for (let i = 0; i < base64Body.length; i += 64) {
        chunks.push(base64Body.substring(i, i + 64));
      }
      const formattedPrivateKey = `-----BEGIN PRIVATE KEY-----\n${chunks.join('\n')}\n-----END PRIVATE KEY-----`;

      const header = {
        alg: 'RS256',
        typ: 'JWT'
      };

      const now = Math.floor(Date.now() / 1000);
      const claim = {
        iss: clientEmail,
        scope: 'https://www.googleapis.com/auth/drive',
        aud: 'https://oauth2.googleapis.com/token',
        exp: now + 3600,
        iat: now - 60 // backdate by 60s to defend against minor server NTP clock drift
      };

      const base64UrlEncode = (str: string) => {
        return Buffer.from(str)
          .toString('base64')
          .replace(/=/g, '')
          .replace(/\+/g, '-')
          .replace(/\//g, '_');
      };

      const tokenHeader = base64UrlEncode(JSON.stringify(header));
      const tokenClaim = base64UrlEncode(JSON.stringify(claim));
      const signInput = `${tokenHeader}.${tokenClaim}`;

      const sign = crypto.createSign('RSA-SHA256');
      sign.update(signInput);
      const signature = sign.sign(formattedPrivateKey, 'base64')
        .replace(/=/g, '')
        .replace(/\+/g, '-')
        .replace(/\//g, '_');

      const jwt = `${signInput}.${signature}`;

      fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
          assertion: jwt
        })
      })
        .then(async (res) => {
          if (!res.ok) {
            const errText = await res.text();
            throw new Error(`Google OAuth API trả về lỗi: ${errText}`);
          }
          return res.json();
        })
        .then((data: any) => {
          if (data.access_token) {
            resolve(data.access_token);
          } else {
            reject(new Error('Phản hồi không chứa access_token'));
          }
        })
        .catch(err => {
          reject(err);
        });
    } catch (err) {
      reject(err);
    }
  });
};

// Google Drive Helper to search or create file
const saveToGoogleDrive = async (
  config: StorageConfig,
  fileName: string,
  mimeType: string,
  content: Buffer | string
): Promise<string> => {
  const token = await getGoogleAccessToken(config);
  let folderId = (config.googleDriveFolderId || '').trim();
  if (folderId.startsWith('"') && folderId.endsWith('"')) {
    folderId = folderId.slice(1, -1).trim();
  }
  if (folderId.startsWith("'") && folderId.endsWith("'")) {
    folderId = folderId.slice(1, -1).trim();
  }

  // Search if file already exists (within folder if specified)
  let searchQuery = `name = '${fileName}' and trashed = false`;
  if (folderId) {
    searchQuery += ` and '${folderId}' in parents`;
  }

  const searchRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(searchQuery)}&fields=files(id,name)`,
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );

  if (!searchRes.ok) {
    throw new Error(`Lỗi tìm kiếm file trên Drive: ${await searchRes.text()}`);
  }

  const searchData = await searchRes.json();
  const existingFile = searchData.files?.[0];

  if (existingFile) {
    // Update existing file content
    const updateRes = await fetch(
      `https://www.googleapis.com/upload/drive/v3/files/${existingFile.id}?uploadType=media`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': mimeType,
        },
        body: content,
      }
    );

    if (!updateRes.ok) {
      throw new Error(`Cập nhật file ${fileName} trên Drive thất bại: ${await updateRes.text()}`);
    }
    return existingFile.id;
  } else {
    // Create new file
    const metadata: any = {
      name: fileName,
      mimeType: mimeType,
    };
    if (folderId) {
      metadata.parents = [folderId];
    }

    const formData = new FormData();
    formData.append(
      'metadata',
      new Blob([JSON.stringify(metadata)], { type: 'application/json' })
    );
    formData.append(
      'file',
      new Blob([content], { type: mimeType })
    );

    const createRes = await fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: formData,
      }
    );

    if (!createRes.ok) {
      throw new Error(`Tạo mới file ${fileName} trên Drive thất bại: ${await createRes.text()}`);
    }

    const createData = await createRes.json();
    return createData.id;
  }
};

// Google Drive Helper to load content
const loadFromGoogleDrive = async (config: StorageConfig, fileName: string): Promise<Buffer | null> => {
  try {
    const token = await getGoogleAccessToken(config);
    let folderId = (config.googleDriveFolderId || '').trim();
    if (folderId.startsWith('"') && folderId.endsWith('"')) {
      folderId = folderId.slice(1, -1).trim();
    }
    if (folderId.startsWith("'") && folderId.endsWith("'")) {
      folderId = folderId.slice(1, -1).trim();
    }

    let searchQuery = `name = '${fileName}' and trashed = false`;
    if (folderId) {
      searchQuery += ` and '${folderId}' in parents`;
    }

    const searchRes = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(searchQuery)}&fields=files(id,name)`,
      {
        headers: { Authorization: `Bearer ${token}` },
      }
    );

    if (!searchRes.ok) return null;
    const searchData = await searchRes.json();
    const existingFile = searchData.files?.[0];

    if (existingFile) {
      const contentRes = await fetch(
        `https://www.googleapis.com/drive/v3/files/${existingFile.id}?alt=media`,
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );

      if (contentRes.ok) {
        const arrayBuffer = await contentRes.arrayBuffer();
        return Buffer.from(arrayBuffer);
      }
    }
  } catch (err) {
    console.error(`Lỗi load file ${fileName} từ Drive:`, err);
  }
  return null;
};

// --- API ENDPOINTS ---

// 1. Get current storage configuration
app.get('/api/config', (req, res) => {
  const config = getStorageConfig();
  // Mask secret details for security
  res.json({
    storageMode: config.storageMode,
    googleDriveFolderId: config.googleDriveFolderId || '',
    googleServiceAccountEmail: config.googleServiceAccountEmail,
    googleServiceAccountPrivateKey: config.googleServiceAccountPrivateKey ? '•••••••• (Đã cấu hình)' : '',
    googleServiceAccountJson: config.googleServiceAccountJson ? '•••••••• (Đã cấu hình file JSON)' : '',
    isConfigured: !!(config.googleServiceAccountEmail && config.googleServiceAccountPrivateKey),
    localStoragePath: DATA_DIR
  });
});

// 2. Save storage configuration
app.post('/api/config', (req, res) => {
  const {
    storageMode,
    googleDriveFolderId,
    googleServiceAccountEmail,
    googleServiceAccountPrivateKey,
    googleServiceAccountJson
  } = req.body;

  const current = getStorageConfig();

  // Filter out masked placeholders so they don't overwrite real values
  const finalPrivateKey = (googleServiceAccountPrivateKey && googleServiceAccountPrivateKey.includes('••••'))
    ? current.googleServiceAccountPrivateKey
    : (googleServiceAccountPrivateKey !== undefined ? googleServiceAccountPrivateKey : current.googleServiceAccountPrivateKey);

  const finalJson = (googleServiceAccountJson && googleServiceAccountJson.includes('••••'))
    ? current.googleServiceAccountJson
    : (googleServiceAccountJson !== undefined ? googleServiceAccountJson : current.googleServiceAccountJson);

  const updated: StorageConfig = {
    storageMode: storageMode || current.storageMode,
    googleDriveFolderId: googleDriveFolderId !== undefined ? googleDriveFolderId : current.googleDriveFolderId,
    googleServiceAccountEmail: googleServiceAccountEmail !== undefined ? googleServiceAccountEmail : current.googleServiceAccountEmail,
    googleServiceAccountPrivateKey: finalPrivateKey,
    googleServiceAccountJson: finalJson,
  };

  try {
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(updated, null, 2), 'utf-8');
    res.json({ success: true, message: 'Cấu hình Service Account đã được lưu thành công trên server!' });
  } catch (err: any) {
    res.status(500).json({ error: `Không thể ghi cấu hình: ${err.message}` });
  }
});

// 3. Load attendance database
app.get('/api/db', async (req, res) => {
  let localDb: any = { events: [] };
  if (fs.existsSync(DATABASE_FILE)) {
    try {
      localDb = JSON.parse(fs.readFileSync(DATABASE_FILE, 'utf-8'));
    } catch (e) {
      console.error('Lỗi phân tích cú pháp database cục bộ:', e);
    }
  }

  // Bổ sung phòng thủ dữ liệu: Đảm bảo localDb luôn là đối tượng và có thuộc tính events dạng mảng
  if (!localDb || typeof localDb !== 'object') {
    localDb = { events: [] };
  }
  if (!Array.isArray(localDb.events)) {
    localDb.events = [];
  }

  const config = getStorageConfig();
  if (config.storageMode === 'drive' && config.googleServiceAccountEmail && config.googleServiceAccountPrivateKey) {
    try {
      console.log('Đang đồng bộ tải cơ sở dữ liệu từ Google Drive...');
      const driveBuffer = await loadFromGoogleDrive(config, 'diemdanh_database.json');
      if (driveBuffer) {
        const driveDb = JSON.parse(driveBuffer.toString('utf-8'));
        // If drive DB is newer or we prefer merging, merge them
        if (driveDb && Array.isArray(driveDb.events)) {
          // Simple union merge based on id
          const mergedEventsMap = new Map();
          localDb.events.forEach((e: any) => {
            if (e && e.id) mergedEventsMap.set(e.id, e);
          });
          driveDb.events.forEach((e: any) => {
            if (e && e.id) mergedEventsMap.set(e.id, e);
          });
          
          localDb = {
            events: Array.from(mergedEventsMap.values()).sort((a: any, b: any) => {
              const dateA = a && a.date ? a.date : '';
              const dateB = b && b.date ? b.date : '';
              return dateB.localeCompare(dateA);
            }),
            lastSyncedAt: new Date().toISOString()
          };

          // Save back the merged local file
          fs.writeFileSync(DATABASE_FILE, JSON.stringify(localDb, null, 2), 'utf-8');
        }
      }
    } catch (err: any) {
      console.error('Lỗi khi tải đồng bộ từ Drive:', err.message);
      // Fallback silently to local database
    }
  }

  // Đảm bảo kết quả trả về luôn có thuộc tính events hợp lệ trước khi gửi cho client
  if (!localDb || typeof localDb !== 'object') {
    localDb = { events: [] };
  }
  if (!Array.isArray(localDb.events)) {
    localDb.events = [];
  }

  res.json(localDb);
});

// 4. Save attendance database
app.post('/api/db', async (req, res) => {
  const dbData = req.body;
  if (!dbData || !Array.isArray(dbData.events)) {
    return res.status(400).json({ error: 'Định dạng dữ liệu không hợp lệ.' });
  }

  try {
    // First, save locally
    fs.writeFileSync(DATABASE_FILE, JSON.stringify(dbData, null, 2), 'utf-8');

    // If Google Drive active, sync to Drive
    const config = getStorageConfig();
    let driveSyncSuccess = false;
    let driveFileId = '';

    if (config.storageMode === 'drive' && config.googleServiceAccountEmail && config.googleServiceAccountPrivateKey) {
      try {
        console.log('Đang đồng bộ lưu cơ sở dữ liệu lên Google Drive...');
        driveFileId = await saveToGoogleDrive(
          config,
          'diemdanh_database.json',
          'application/json',
          Buffer.from(JSON.stringify(dbData, null, 2), 'utf-8')
        );
        driveSyncSuccess = true;
      } catch (err: any) {
        console.error('Lỗi lưu Drive:', err.message);
      }
    }

    res.json({
      success: true,
      driveSyncSuccess,
      driveFileId,
      message: driveSyncSuccess 
        ? 'Đã lưu cục bộ và đồng bộ thành công lên Google Drive!' 
        : 'Đã lưu cục bộ thành công trên Server (Đồng bộ Drive đang tạm tắt hoặc lỗi).'
    });
  } catch (err: any) {
    res.status(500).json({ error: `Lỗi lưu database: ${err.message}` });
  }
});

// 5. Upload multiple files
app.post('/api/upload', upload.array('files'), async (req, res) => {
  const files = req.files as Express.Multer.File[];
  if (!files || files.length === 0) {
    return res.status(400).json({ error: 'Không có file nào được tải lên.' });
  }

  const config = getStorageConfig();
  const results = [];

  for (const file of files) {
    const localUrl = `/api/files/view/${file.filename}`;
    let driveUrl = '#';
    let driveId = '';
    let driveSuccess = false;

    // If Google Drive is active, try uploading to Drive too
    if (config.storageMode === 'drive' && config.googleServiceAccountEmail && config.googleServiceAccountPrivateKey) {
      try {
        const fileContent = fs.readFileSync(file.path);
        driveId = await saveToGoogleDrive(config, file.filename, file.mimetype, fileContent);
        driveUrl = `https://drive.google.com/file/d/${driveId}/view`;
        driveSuccess = true;
      } catch (err: any) {
        console.error(`Lỗi upload file ${file.originalname} lên Drive:`, err.message);
      }
    }

    results.push({
      id: driveId || `local-${Date.now()}-${Math.round(Math.random() * 1000)}`,
      name: file.originalname,
      driveUrl: driveSuccess ? driveUrl : localUrl,
      thumbnailUrl: localUrl, // Local thumbnail preview works universally
      localPath: file.path,
      localFilename: file.filename,
      driveSync: driveSuccess
    });
  }

  res.json({ success: true, files: results });
});

// 6. Serves local files
app.get('/api/files/view/:filename', (req, res) => {
  const filename = req.params.filename;
  const safeFilename = path.basename(filename);
  const filePath = path.join(PROOF_IMAGES_DIR, safeFilename);

  if (fs.existsSync(filePath)) {
    res.sendFile(filePath);
  } else {
    res.status(404).send('Không tìm thấy tệp tin.');
  }
});

// Vite server integrations
const distPath = path.join(process.cwd(), 'dist');
const hasBuiltAssets = fs.existsSync(path.join(distPath, 'index.html'));

if (process.env.NODE_ENV !== 'production') {
  async function startServer() {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`Server is running in development mode at http://localhost:${PORT}`);
    });
  }
  startServer();
} else if (!IS_VERCEL) {
  // Production server (like Google Cloud Run) - NOT Vercel
  app.use(express.static(distPath));
  app.get('*', (req, res) => {
    res.sendFile(path.join(distPath, 'index.html'));
  });
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server is running at http://localhost:${PORT}`);
  });
}

export default app;
