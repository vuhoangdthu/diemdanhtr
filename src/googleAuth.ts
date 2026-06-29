import { initializeApp } from 'firebase/app';
import { getAuth, signInWithPopup, GoogleAuthProvider, onAuthStateChanged, User, signInWithCredential } from 'firebase/auth';
import firebaseConfig from '../firebase-applet-config.json';
import { AttendanceDatabase, ProofFile } from './types';

// Initialize Firebase
const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);

const provider = new GoogleAuthProvider();
// Add Google Drive file scope and profile/email scopes
provider.addScope('https://www.googleapis.com/auth/drive.file');
provider.addScope('https://www.googleapis.com/auth/userinfo.email');
provider.addScope('https://www.googleapis.com/auth/userinfo.profile');

let cachedAccessToken: string | null = null;
let isSigningIn = false;

// Initialize auth state listener
export const initAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) => {
  return onAuthStateChanged(auth, async (user: User | null) => {
    if (user) {
      // In Firebase Auth, a page refresh clears the in-memory provider credential accessToken.
      // If we don't have it cached, we will prompt the user to sign in to get a fresh token,
      // or we can use the cached one if available.
      if (cachedAccessToken) {
        if (onAuthSuccess) onAuthSuccess(user, cachedAccessToken);
      } else if (!isSigningIn) {
        // If logged in to Firebase but token is lost from memory, we can try to silent sign in
        // or let the user click sign-in. To be safe, we signal that auth token needs refresh.
        if (onAuthFailure) onAuthFailure();
      }
    } else {
      cachedAccessToken = null;
      if (onAuthFailure) onAuthFailure();
    }
  });
};

// Sign in with Google Popup
export const googleSignIn = async (): Promise<{ user: User; accessToken: string; idToken?: string } | null> => {
  const isIframe = typeof window !== 'undefined' && window.self !== window.top;

  if (isIframe) {
    return new Promise((resolve, reject) => {
      // Build same URL with auth_trigger flag
      const url = new URL(window.location.href);
      url.searchParams.set('auth_trigger', 'true');

      const popup = window.open(
        url.toString(),
        'GoogleAuthBridge',
        'width=550,height=650,status=no,resizable=yes,scrollbars=yes,centerscreen=yes'
      );

      if (!popup) {
        reject(
          new Error(
            'Trình duyệt đã chặn cửa sổ Popup. Vui lòng cấp quyền mở popup cho trang này, hoặc nhấn mở ứng dụng ở "Tab mới" để đăng nhập bình thường.'
          )
        );
        return;
      }

      const messageListener = async (event: MessageEvent) => {
        if (event.data && event.data.type === 'AUTH_SUCCESS') {
          window.removeEventListener('message', messageListener);
          clearInterval(checkClosedInterval);

          try {
            const { idToken, accessToken } = event.data;
            const credential = GoogleAuthProvider.credential(idToken, accessToken);
            const result = await signInWithCredential(auth, credential);
            cachedAccessToken = accessToken;
            resolve({ user: result.user, accessToken, idToken });
          } catch (err: any) {
            console.error('Lỗi thiết lập credentials trong iframe:', err);
            reject(err);
          }
        } else if (event.data && event.data.type === 'AUTH_FAILURE') {
          window.removeEventListener('message', messageListener);
          clearInterval(checkClosedInterval);
          reject(new Error(event.data.error || 'Lỗi cầu nối đăng nhập Google'));
        }
      };

      window.addEventListener('message', messageListener);

      const checkClosedInterval = setInterval(() => {
        if (popup.closed) {
          clearInterval(checkClosedInterval);
          window.removeEventListener('message', messageListener);
          reject(new Error('Cửa sổ đăng nhập đã bị đóng trước khi hoàn tất.'));
        }
      }, 1000);
    });
  }

  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Không thể lấy được Access Token từ Google Sign-in.');
    }

    cachedAccessToken = credential.accessToken;
    const idToken = credential.idToken || undefined;
    return { user: result.user, accessToken: cachedAccessToken, idToken };
  } catch (error: any) {
    console.error('Lỗi đăng nhập:', error);
    throw error;
  } finally {
    isSigningIn = false;
  }
};

// Log out
export const logout = async () => {
  await auth.signOut();
  cachedAccessToken = null;
};

export const getCachedToken = (): string | null => {
  return cachedAccessToken;
};

/**
 * Upload multiple files to Google Drive
 */
export const uploadProofFileToDrive = async (
  file: File,
  accessToken: string
): Promise<ProofFile> => {
  const metadata = {
    name: `minh_chung_${Date.now()}_${file.name}`,
    mimeType: file.type,
  };

  const formData = new FormData();
  formData.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], { type: 'application/json' })
  );
  formData.append('file', file);

  const response = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink,thumbnailLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      body: formData,
    }
  );

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({ error: { message: 'Unknown error' } }));
    throw new Error(errorData?.error?.message || `Upload Drive thất bại với code: ${response.status}`);
  }

  const data = await response.json();
  
  // Note: webViewLink provides a viewable web URL for the uploaded file in Google Drive.
  return {
    id: data.id,
    name: data.name,
    driveUrl: data.webViewLink || `https://drive.google.com/file/d/${data.id}/view`,
    thumbnailUrl: data.thumbnailLink || undefined,
  };
};

/**
 * Load attendance database from Google Drive
 */
export const loadDatabaseFromDrive = async (
  accessToken: string
): Promise<AttendanceDatabase | null> => {
  try {
    const searchRes = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=name%3D%27diemdanh_database.json%27%20and%20trashed%20%3D%20false&fields=files(id,name)`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );

    if (!searchRes.ok) {
      throw new Error(`Truy vấn file database thất bại với code: ${searchRes.status}`);
    }

    const searchData = await searchRes.json();
    const existingFile = searchData.files?.[0];

    if (existingFile) {
      const contentRes = await fetch(
        `https://www.googleapis.com/drive/v3/files/${existingFile.id}?alt=media`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
        }
      );

      if (contentRes.ok) {
        return await contentRes.json();
      } else {
        console.warn('Không thể đọc nội dung file database, tải lại mặc định.');
      }
    }
  } catch (err) {
    console.error('Lỗi khi tải database từ Google Drive:', err);
  }
  return null;
};

/**
 * Save attendance database to Google Drive
 */
export const saveDatabaseToDrive = async (
  dbData: AttendanceDatabase,
  accessToken: string
): Promise<string> => {
  const searchRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=name%3D%27diemdanh_database.json%27%20and%20trashed%20%3D%20false&fields=files(id,name)`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (!searchRes.ok) {
    throw new Error('Kiểm tra file database thất bại.');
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
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(dbData),
      }
    );

    if (!updateRes.ok) {
      throw new Error(`Cập nhật database thất bại với code: ${updateRes.status}`);
    }
    return existingFile.id;
  } else {
    // Create new file
    const metadata = {
      name: 'diemdanh_database.json',
      mimeType: 'application/json',
    };

    const formData = new FormData();
    formData.append(
      'metadata',
      new Blob([JSON.stringify(metadata)], { type: 'application/json' })
    );
    formData.append(
      'file',
      new Blob([JSON.stringify(dbData)], { type: 'application/json' })
    );

    const createRes = await fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
        body: formData,
      }
    );

    if (!createRes.ok) {
      throw new Error(`Tạo mới database thất bại với code: ${createRes.status}`);
    }

    const createData = await createRes.json();
    return createData.id;
  }
};
