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

  // Parse fields from service account JSON if present
  let saEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL || savedConfig.googleServiceAccountEmail || '';
  let saKey = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY || savedConfig.googleServiceAccountPrivateKey || '';
  const saJsonStr = process.env.GOOGLE_SERVICE_ACCOUNT_JSON || savedConfig.googleServiceAccountJson || '';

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
    storageMode: (process.env.STORAGE_MODE || savedConfig.storageMode || 'local') as 'local' | 'drive',
    googleDriveFolderId: process.env.GOOGLE_DRIVE_FOLDER_ID || savedConfig.googleDriveFolderId || '',
    googleServiceAccountEmail: saEmail,
    googleServiceAccountPrivateKey: saKey,
    googleServiceAccountJson: saJsonStr,
  };
};

// Helper to exchange Google Service Account for Access Token using pure Node.js crypto
const getGoogleAccessToken = async (config: StorageConfig): Promise<string> => {
  const clientEmail = config.googleServiceAccountEmail;
  const privateKey = config.googleServiceAccountPrivateKey;

  if (!clientEmail || !privateKey) {
    throw new Error('Chưa cấu hình tài khoản Google Service Account (Client Email, Private Key). Vui lòng cấu hình trong mục cài đặt.');
  }

  return new Promise((resolve, reject) => {
    try {
      // Format private key correctly (handling various copy-paste anomalies)
      let formattedPrivateKey = privateKey.trim();
      
      // Remove wrapping quotes if pasted with quotes
      if (formattedPrivateKey.startsWith('"') && formattedPrivateKey.endsWith('"')) {
        formattedPrivateKey = formattedPrivateKey.slice(1, -1);
      }
      if (formattedPrivateKey.startsWith("'") && formattedPrivateKey.endsWith("'")) {
        formattedPrivateKey = formattedPrivateKey.slice(1, -1);
      }

      // Replace literal escaped \n with actual newlines
      formattedPrivateKey = formattedPrivateKey.replace(/\\n/g, '\n');

      // Ensure standard PEM headers exist
      if (!formattedPrivateKey.includes('-----BEGIN PRIVATE KEY-----')) {
        const cleanKey = formattedPrivateKey
          .replace('-----END PRIVATE KEY-----', '')
          .replace(/[\s\r\n]/g, ''); // strip spaces and newlines to format cleanly
        formattedPrivateKey = `-----BEGIN PRIVATE KEY-----\n${cleanKey}\n-----END PRIVATE KEY-----`;
      } else if (!formattedPrivateKey.includes('-----END PRIVATE KEY-----')) {
        formattedPrivateKey = `${formattedPrivateKey.trim()}\n-----END PRIVATE KEY-----`;
      }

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
        iat: now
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
  const folderId = config.googleDriveFolderId;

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
    const folderId = config.googleDriveFolderId;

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
  const updated: StorageConfig = {
    storageMode: storageMode || current.storageMode,
    googleDriveFolderId: googleDriveFolderId !== undefined ? googleDriveFolderId : current.googleDriveFolderId,
    googleServiceAccountEmail: googleServiceAccountEmail !== undefined ? googleServiceAccountEmail : current.googleServiceAccountEmail,
    googleServiceAccountPrivateKey: googleServiceAccountPrivateKey !== undefined ? googleServiceAccountPrivateKey : current.googleServiceAccountPrivateKey,
    googleServiceAccountJson: googleServiceAccountJson !== undefined ? googleServiceAccountJson : current.googleServiceAccountJson,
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
          localDb.events.forEach((e: any) => mergedEventsMap.set(e.id, e));
          driveDb.events.forEach((e: any) => mergedEventsMap.set(e.id, e));
          
          localDb = {
            events: Array.from(mergedEventsMap.values()).sort((a: any, b: any) => b.date.localeCompare(a.date)),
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

if (process.env.NODE_ENV !== 'production' && !hasBuiltAssets) {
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
