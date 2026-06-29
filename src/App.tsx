import { useState, useEffect, useRef, DragEvent, ChangeEvent, FormEvent } from 'react';
import {
  Calendar,
  UserCheck,
  Clock,
  Image as ImageIcon,
  Upload,
  Trash2,
  Plus,
  CheckCircle2,
  XCircle,
  AlertCircle,
  LogOut,
  RefreshCw,
  FileText,
  Cloud,
  CloudLightning,
  Users,
  Search,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Sparkles,
  Check
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import {
  AttendanceEvent,
  AttendanceDatabase,
  Attendee,
  AttendanceStatus,
  ProofFile
} from './types';
import {
  initAuth,
  googleSignIn,
  logout,
  uploadProofFileToDrive,
  loadDatabaseFromDrive,
  saveDatabaseToDrive
} from './googleAuth';
import { getMockEvents } from './mockData';
import {
  formatDateString,
  getWeekRange,
  getMonthRange,
  isDateInRange,
  calculateMetrics,
  getAttendeeSummaries,
  calculatePersonalMetrics,
  getCompanionSummaries
} from './utils';

export default function App() {
  // Auth state
  const [user, setUser] = useState<any>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'success' | 'error'>('idle');
  const [syncMessage, setSyncMessage] = useState<string>('');

  // App core database
  const [events, setEvents] = useState<AttendanceEvent[]>([]);

  // Filtering states
  const [filterDate, setFilterDate] = useState<string>('2026-06-29'); // Default to metadata time
  const [reportTab, setReportTab] = useState<'day' | 'week' | 'month'>('week');
  const [historySearch, setHistorySearch] = useState<string>('');
  const [expandedEventId, setExpandedEventId] = useState<string | null>(null);

  // Form input states
  const [formTitle, setFormTitle] = useState<string>('');
  const [formDate, setFormDate] = useState<string>('2026-06-29');
  const [formDuration, setFormDuration] = useState<string>('90 phút');
  const [formStartTime, setFormStartTime] = useState<string>('08:00');
  const [formEndTime, setFormEndTime] = useState<string>('09:30');
  const [formNotes, setFormNotes] = useState<string>('');
  const [bulkAttendeesInput, setBulkAttendeesInput] = useState<string>('');
  const [formAttendees, setFormAttendees] = useState<Attendee[]>([]);
  const [personalStatus, setPersonalStatus] = useState<AttendanceStatus>('present');
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [filePreviews, setFilePreviews] = useState<{ name: string; url: string }[]>([]);

  // Loading and feedback states
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<string>('');
  const [formError, setFormError] = useState<string>('');

  // Drag and drop state
  const [isDragActive, setIsDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // 1. Initial Load & Auth Sync
  useEffect(() => {
    // A. Load from LocalStorage first to show immediate content
    const localDbStr = localStorage.getItem('diemdanh_db');
    if (localDbStr) {
      try {
        const parsed = JSON.parse(localDbStr) as AttendanceDatabase;
        setEvents(parsed.events || []);
      } catch (e) {
        console.error('Failed to parse local storage DB:', e);
        setEvents(getMockEvents());
      }
    } else {
      // Prepopulate with rich mock events
      const mocks = getMockEvents();
      setEvents(mocks);
      localStorage.setItem('diemdanh_db', JSON.stringify({ events: mocks }));
    }

    // B. Setup Firebase Auth
    initAuth(
      async (firebaseUser, token) => {
        setUser(firebaseUser);
        setAccessToken(token);
        // Automatically sync database from Google Drive when authenticated
        triggerDriveSync(token, firebaseUser);
      },
      () => {
        setUser(null);
        setAccessToken(null);
      }
    );
  }, []);

  // Sync to local storage whenever events state changes
  const saveToLocalStorage = (newEvents: AttendanceEvent[]) => {
    localStorage.setItem('diemdanh_db', JSON.stringify({ events: newEvents }));
  };

  // Google Drive Sync handler
  const triggerDriveSync = async (token: string, currentUser: any) => {
    setSyncStatus('syncing');
    setSyncMessage('Đang kết nối Google Drive...');
    try {
      const driveDb = await loadDatabaseFromDrive(token);
      
      const localDbStr = localStorage.getItem('diemdanh_db');
      let currentLocalEvents: AttendanceEvent[] = [];
      if (localDbStr) {
        try {
          currentLocalEvents = (JSON.parse(localDbStr) as AttendanceDatabase).events || [];
        } catch (_) {}
      } else {
        currentLocalEvents = events;
      }

      if (driveDb && driveDb.events) {
        // Merge strategy: combine local and remote, resolving duplicates by createdAt time
        const mergedEvents = mergeDatabases(currentLocalEvents, driveDb.events);
        setEvents(mergedEvents);
        saveToLocalStorage(mergedEvents);

        // Upload merged back to Google Drive to keep both in perfect sync
        await saveDatabaseToDrive({ events: mergedEvents, lastSyncedAt: new Date().toISOString() }, token);
        setSyncStatus('success');
        setSyncMessage('Đã đồng bộ thành công với Google Drive!');
      } else {
        // No DB on drive, upload current local DB to drive
        await saveDatabaseToDrive({ events: currentLocalEvents, lastSyncedAt: new Date().toISOString() }, token);
        setSyncStatus('success');
        setSyncMessage('Đã tạo mới và lưu trữ database trên Google Drive!');
      }
    } catch (err: any) {
      console.error('Lỗi đồng bộ Google Drive:', err);
      setSyncStatus('error');
      setSyncMessage('Không thể đồng bộ. Đang chạy ở chế độ offline.');
    }
  };

  // Merge local & remote arrays
  const mergeDatabases = (local: AttendanceEvent[], remote: AttendanceEvent[]): AttendanceEvent[] => {
    const map = new Map<string, AttendanceEvent>();
    local.forEach((e) => map.set(e.id, e));
    remote.forEach((e) => {
      const existing = map.get(e.id);
      if (!existing || new Date(e.createdAt) > new Date(existing.createdAt)) {
        map.set(e.id, e);
      }
    });
    return Array.from(map.values()).sort((a, b) => b.date.localeCompare(a.date));
  };

  // 2. Authentication triggers
  const handleSignIn = async () => {
    setIsLoggingIn(true);
    try {
      const res = await googleSignIn();
      if (res) {
        setUser(res.user);
        setAccessToken(res.accessToken);
        await triggerDriveSync(res.accessToken, res.user);
      }
    } catch (err) {
      console.error('Google Sign in failed:', err);
      setSyncStatus('error');
      setSyncMessage('Đăng nhập Google thất bại.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleSignOut = async () => {
    const confirmLogout = window.confirm('Bạn có muốn đăng xuất khỏi tài khoản Google? Minh chứng mới sẽ chỉ lưu trữ cục bộ.');
    if (!confirmLogout) return;
    try {
      await logout();
      setUser(null);
      setAccessToken(null);
      setSyncStatus('idle');
      setSyncMessage('');
    } catch (err) {
      console.error('Logout failed:', err);
    }
  };

  // 3. Attendee input parsing
  const handleAddBulkAttendees = () => {
    if (!bulkAttendeesInput.trim()) return;
    
    // Split by comma
    const names = bulkAttendeesInput
      .split(',')
      .map(name => name.trim())
      .filter(name => name.length > 0);

    const newAttendees: Attendee[] = names.map(name => ({
      name,
      status: 'present'
    }));

    // Prevent duplicates in the current list
    const existingNames = new Set(formAttendees.map(a => a.name.toLowerCase()));
    const filteredNew = newAttendees.filter(a => !existingNames.has(a.name.toLowerCase()));

    setFormAttendees([...formAttendees, ...filteredNew]);
    setBulkAttendeesInput('');
  };

  const handleUpdateAttendeeStatus = (index: number, status: AttendanceStatus) => {
    const updated = [...formAttendees];
    updated[index].status = status;
    setFormAttendees(updated);
  };

  const handleRemoveAttendee = (index: number) => {
    const updated = [...formAttendees];
    updated.splice(index, 1);
    setFormAttendees(updated);
  };

  // 4. File drag and drop handling
  const handleDrag = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setIsDragActive(true);
    } else if (e.type === "dragleave") {
      setIsDragActive(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragActive(false);

    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) {
      const filesArray = (Array.from(e.dataTransfer.files) as File[]).filter(file => file.type.startsWith('image/'));
      handleFilesSelected(filesArray);
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const filesArray = (Array.from(e.target.files) as File[]).filter(file => file.type.startsWith('image/'));
      handleFilesSelected(filesArray);
    }
  };

  const handleFilesSelected = (files: File[]) => {
    setSelectedFiles(prev => [...prev, ...files]);
    
    // Create local object URLs for instant display
    const newPreviews = files.map(file => ({
      name: file.name,
      url: URL.createObjectURL(file)
    }));
    setFilePreviews(prev => [...prev, ...newPreviews]);
  };

  const handleRemoveFile = (index: number) => {
    setSelectedFiles(prev => prev.filter((_, i) => i !== index));
    
    // Revoke object URL to avoid memory leak
    URL.revokeObjectURL(filePreviews[index].url);
    setFilePreviews(prev => prev.filter((_, i) => i !== index));
  };

  // 5. Submit new event
  const handleSubmitEvent = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!formTitle.trim()) {
      setFormError('Vui lòng nhập tên sự kiện/hoạt động.');
      return;
    }

    setIsSubmitting(true);
    setUploadProgress('Đang xử lý...');

    try {
      const proofFilesList: ProofFile[] = [];

      // A. Upload proof images if signed in to Google Drive
      if (accessToken && selectedFiles.length > 0) {
        for (let i = 0; i < selectedFiles.length; i++) {
          const file = selectedFiles[i];
          setUploadProgress(`Đang tải ảnh minh chứng ${i + 1}/${selectedFiles.length} lên Google Drive...`);
          try {
            const uploaded = await uploadProofFileToDrive(file, accessToken);
            proofFilesList.push(uploaded);
          } catch (uploadErr) {
            console.error(`Failed to upload ${file.name}:`, uploadErr);
            // If failed, fall back to locally saved blob preview
            proofFilesList.push({
              id: `local-fail-${Date.now()}-${i}`,
              name: file.name,
              driveUrl: '#',
              thumbnailUrl: filePreviews[i]?.url
            });
          }
        }
      } else if (selectedFiles.length > 0) {
        // Not logged in to Drive but uploaded files - save with temporary Object URLs
        selectedFiles.forEach((file, index) => {
          proofFilesList.push({
            id: `local-offline-${Date.now()}-${index}`,
            name: file.name,
            driveUrl: '#',
            thumbnailUrl: filePreviews[index]?.url
          });
        });
      }

      // Build personal attendee
      const personalAttendee: Attendee = {
        name: user?.displayName || 'Tôi (Cá nhân)',
        status: personalStatus,
        isCompanion: false
      };

      // Build companion attendees
      const companionAttendees: Attendee[] = formAttendees.map(att => ({
        ...att,
        isCompanion: true
      }));

      // B. Construct new AttendanceEvent
      const newEvent: AttendanceEvent = {
        id: `event-${Date.now()}`,
        title: formTitle,
        date: formDate,
        expectedDuration: formDuration,
        startTime: formStartTime,
        endTime: formEndTime,
        attendees: [personalAttendee, ...companionAttendees],
        proofFiles: proofFilesList,
        notes: formNotes || undefined,
        createdAt: new Date().toISOString()
      };

      const updatedEvents = [newEvent, ...events];
      setEvents(updatedEvents);
      saveToLocalStorage(updatedEvents);

      // C. Save back to Google Drive if connected
      if (accessToken) {
        setUploadProgress('Đang đồng bộ cơ sở dữ liệu lên Google Drive...');
        try {
          await saveDatabaseToDrive({ events: updatedEvents, lastSyncedAt: new Date().toISOString() }, accessToken);
          setSyncStatus('success');
          setSyncMessage('Đã thêm sự kiện và đồng bộ lên Google Drive!');
        } catch (syncErr) {
          console.error('Drive save failed on new event:', syncErr);
          setSyncStatus('error');
          setSyncMessage('Lưu cục bộ thành công. Đồng bộ Drive thất bại.');
        }
      }

      // D. Reset Form States
      setFormTitle('');
      setFormNotes('');
      setFormAttendees([]);
      setSelectedFiles([]);
      filePreviews.forEach(p => URL.revokeObjectURL(p.url)); // Cleanup URLs
      setFilePreviews([]);
      setUploadProgress('');
      alert('Đã lưu sự kiện điểm danh thành công!');

    } catch (err: any) {
      console.error('Error saving event:', err);
      setFormError('Có lỗi xảy ra khi lưu sự kiện: ' + err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  // 6. Delete Event
  const handleDeleteEvent = async (id: string, title: string) => {
    const confirmed = window.confirm(`Bạn có chắc chắn muốn xóa sự kiện "${title}"? Thao tác này sẽ cập nhật cơ sở dữ liệu và không thể hoàn tác.`);
    if (!confirmed) return;

    const updatedEvents = events.filter(e => e.id !== id);
    setEvents(updatedEvents);
    saveToLocalStorage(updatedEvents);

    if (accessToken) {
      setSyncStatus('syncing');
      setSyncMessage('Đang đồng bộ xóa dữ liệu lên Google Drive...');
      try {
        await saveDatabaseToDrive({ events: updatedEvents, lastSyncedAt: new Date().toISOString() }, accessToken);
        setSyncStatus('success');
        setSyncMessage('Đã xóa sự kiện và đồng bộ thành công!');
      } catch (err) {
        console.error('Failed to sync delete:', err);
        setSyncStatus('error');
        setSyncMessage('Đã xóa cục bộ. Đồng bộ Drive thất bại.');
      }
    }
  };

  // 7. Calculate filters and statistics for reports
  const getFilteredEventsForReports = () => {
    if (reportTab === 'day') {
      return events.filter(e => e.date === filterDate);
    } else if (reportTab === 'week') {
      const range = getWeekRange(filterDate);
      return events.filter(e => isDateInRange(e.date, range.start, range.end));
    } else { // month
      const range = getMonthRange(filterDate);
      return events.filter(e => isDateInRange(e.date, range.start, range.end));
    }
  };

  const reportEvents = getFilteredEventsForReports();
  const reportMetrics = calculatePersonalMetrics(reportEvents);
  const companionSummaries = getCompanionSummaries(reportEvents);

  // Format reports range text
  const getReportRangeText = () => {
    if (reportTab === 'day') {
      const [y, m, d] = filterDate.split('-');
      return `Ngày ${d}/${m}/${y}`;
    } else if (reportTab === 'week') {
      const range = getWeekRange(filterDate);
      const [, sm, sd] = range.start.split('-');
      const [ey, em, ed] = range.end.split('-');
      return `Tuần từ ${sd}/${sm} đến ${ed}/${em}/${ey}`;
    } else {
      const [y, m] = filterDate.split('-');
      return `Tháng ${m}/${y}`;
    }
  };

  // Filtered list for the chronological event log
  const filteredEventsForHistory = events.filter(e => {
    const searchLower = historySearch.toLowerCase();
    const matchesSearch = e.title.toLowerCase().includes(searchLower) || 
      (e.notes && e.notes.toLowerCase().includes(searchLower)) ||
      e.attendees.some(a => a.name.toLowerCase().includes(searchLower));
    return matchesSearch;
  });

  return (
    <div className="min-h-screen bg-slate-50 font-sans text-slate-800 antialiased" id="main-container">
      {/* 1. Header Banner */}
      <header className="border-b border-slate-200 bg-white shadow-xs" id="app-header">
        <div className="mx-auto max-w-7xl px-4 py-5 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="rounded-xl bg-teal-500 p-2.5 text-white shadow-md shadow-teal-500/20" id="app-logo">
                <UserCheck className="h-6 w-6" />
              </div>
              <div>
                <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl" id="app-title">
                  Hệ thống Điểm danh &amp; Minh chứng
                </h1>
                <p className="mt-0.5 text-sm text-slate-500" id="app-subtitle">
                  Tự động lưu trữ hình ảnh minh chứng lên Google Drive cá nhân
                </p>
              </div>
            </div>

            {/* Profile widget and Google drive status */}
            <div className="flex flex-wrap items-center gap-3" id="auth-panel">
              {user ? (
                <div className="flex items-center gap-3 rounded-full border border-slate-200 bg-slate-50 p-1.5 pr-4 shadow-2xs" id="profile-connected">
                  {user.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={user.displayName}
                      className="h-8 w-8 rounded-full border border-teal-500"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-teal-500 text-sm font-semibold text-white">
                      {user.displayName?.charAt(0) || 'U'}
                    </div>
                  )}
                  <div className="text-left">
                    <p className="text-xs font-semibold text-slate-900 leading-none">{user.displayName}</p>
                    <div className="mt-0.5 flex items-center gap-1">
                      <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                      <span className="text-[10px] font-medium text-slate-500">Đã kết nối Drive</span>
                    </div>
                  </div>
                  <button
                    onClick={handleSignOut}
                    title="Đăng xuất khỏi Google"
                    className="ml-2 rounded-full p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-600 transition-colors"
                    id="btn-signout"
                  >
                    <LogOut className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <button
                  onClick={handleSignIn}
                  disabled={isLoggingIn}
                  className="gsi-material-button flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm transition-all hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-teal-500 focus:ring-offset-2 disabled:opacity-50"
                  id="btn-signin"
                >
                  <svg className="h-4 w-4" viewBox="0 0 48 48">
                    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"></path>
                    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"></path>
                    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"></path>
                    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"></path>
                  </svg>
                  <span>{isLoggingIn ? 'Đang kết nối...' : 'Đăng nhập Google'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Sync banner status bar if there is a message */}
      <AnimatePresence>
        {syncMessage && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className={`border-b text-xs py-2 px-4 transition-colors ${
              syncStatus === 'success'
                ? 'bg-emerald-50 border-emerald-100 text-emerald-800'
                : syncStatus === 'syncing'
                ? 'bg-amber-50 border-amber-100 text-amber-800'
                : 'bg-rose-50 border-rose-100 text-rose-800'
            }`}
            id="sync-status-banner"
          >
            <div className="mx-auto max-w-7xl flex items-center justify-between">
              <div className="flex items-center gap-2">
                {syncStatus === 'syncing' && <RefreshCw className="h-3.5 w-3.5 animate-spin" />}
                {syncStatus === 'success' && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />}
                {syncStatus === 'error' && <AlertCircle className="h-3.5 w-3.5 text-rose-500" />}
                <span className="font-medium">{syncMessage}</span>
              </div>
              {user && syncStatus !== 'syncing' && (
                <button
                  onClick={() => triggerDriveSync(accessToken!, user)}
                  className="flex items-center gap-1 font-semibold text-teal-600 hover:text-teal-800 transition-colors"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>Đồng bộ lại</span>
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8" id="main-content">
        {/* Offline Warning Banner */}
        {!user && (
          <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4" id="offline-alert">
            <div className="flex items-start gap-3">
              <AlertCircle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-semibold text-amber-900">Chưa đăng nhập tài khoản Google</h3>
                <p className="mt-1 text-xs text-amber-700 leading-relaxed">
                  Bạn đang chạy ở chế độ <strong>Lưu trữ Cục bộ (Offline)</strong>. Điểm danh và thông tin sự kiện vẫn được lưu trong trình duyệt của bạn. Tuy nhiên, để tải ảnh minh chứng trực tiếp lên Google Drive cá nhân và tránh mất mát dữ liệu khi xóa cache, vui lòng nhấn nút <strong>Đăng nhập Google</strong> ở góc trên.
                </p>
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* ==================== LEFT COLUMN: ADD EVENT FORM ==================== */}
          <div className="lg:col-span-5 space-y-6" id="left-column">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
              <div className="mb-5 flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <div className="rounded-lg bg-teal-50 p-1.5 text-teal-600">
                    <Plus className="h-5 w-5" />
                  </div>
                  <h2 className="text-lg font-bold text-slate-900">Điểm Danh Cá Nhân &amp; Bạn Đồng Hành</h2>
                </div>
              </div>

              <form onSubmit={handleSubmitEvent} className="space-y-5" id="attendance-form">
                {/* Event Name */}
                <div>
                  <label htmlFor="title" className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                    Tên Sự Kiện / Lớp Học / Buổi Họp
                  </label>
                  <input
                    type="text"
                    id="title"
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    placeholder="Ví dụ: Họp chi bộ tháng 6, Lớp Kỹ năng..."
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none transition-all focus:border-teal-500 focus:ring-2 focus:ring-teal-500/10 placeholder:text-slate-400"
                  />
                </div>

                {/* Date & Duration Row */}
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="date" className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                      Ngày diễn ra
                    </label>
                    <div className="relative">
                      <input
                        type="date"
                        id="date"
                        value={formDate}
                        onChange={(e) => setFormDate(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none transition-all focus:border-teal-500 focus:ring-2 focus:ring-teal-500/10"
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="duration" className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                      Thời gian dự kiến
                    </label>
                    <input
                      type="text"
                      id="duration"
                      value={formDuration}
                      onChange={(e) => setFormDuration(e.target.value)}
                      placeholder="90 phút, 2 giờ,..."
                      className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none transition-all focus:border-teal-500 focus:ring-2 focus:ring-teal-500/10 placeholder:text-slate-400"
                    />
                  </div>
                </div>

                {/* Time Range Row */}
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="startTime" className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                      Từ giờ
                    </label>
                    <input
                      type="time"
                      id="startTime"
                      value={formStartTime}
                      onChange={(e) => setFormStartTime(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none transition-all focus:border-teal-500 focus:ring-2 focus:ring-teal-500/10"
                    />
                  </div>
                  <div>
                    <label htmlFor="endTime" className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                      Đến giờ
                    </label>
                    <input
                      type="time"
                      id="endTime"
                      value={formEndTime}
                      onChange={(e) => setFormEndTime(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none transition-all focus:border-teal-500 focus:ring-2 focus:ring-teal-500/10"
                    />
                  </div>
                </div>

                {/* Trạng thái điểm danh cá nhân (Của tôi) */}
                <div className="rounded-xl border border-teal-200/60 bg-teal-50/25 p-4" id="personal-attendance-selector">
                  <label className="block text-xs font-bold text-teal-800 uppercase tracking-wider mb-2">
                    Trạng thái điểm danh của bạn (Tôi)
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setPersonalStatus('present')}
                      className={`rounded-xl py-2 text-xs font-bold transition-all border ${
                        personalStatus === 'present'
                          ? 'bg-emerald-500 text-white border-emerald-500 shadow-xs'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      Có mặt
                    </button>
                    <button
                      type="button"
                      onClick={() => setPersonalStatus('late')}
                      className={`rounded-xl py-2 text-xs font-bold transition-all border ${
                        personalStatus === 'late'
                          ? 'bg-amber-500 text-white border-amber-500 shadow-xs'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      Đi muộn
                    </button>
                    <button
                      type="button"
                      onClick={() => setPersonalStatus('absent')}
                      className={`rounded-xl py-2 text-xs font-bold transition-all border ${
                        personalStatus === 'absent'
                          ? 'bg-rose-500 text-white border-rose-500 shadow-xs'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      Vắng mặt
                    </button>
                  </div>
                </div>

                {/* Companion Importer */}
                <div className="rounded-xl border border-slate-100 bg-slate-50/50 p-4">
                  <label htmlFor="bulk" className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                    Thêm Người Tham Gia Cùng
                  </label>
                  <p className="text-[11px] text-slate-500 mb-2">
                    Nhập tên những người sẽ cùng tham gia với bạn (cách nhau bằng dấu phẩy)
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      id="bulk"
                      value={bulkAttendeesInput}
                      onChange={(e) => setBulkAttendeesInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddBulkAttendees();
                        }
                      }}
                      placeholder="An, Bình, Cường..."
                      className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none transition-all focus:border-teal-500 placeholder:text-slate-400"
                    />
                    <button
                      type="button"
                      onClick={handleAddBulkAttendees}
                      className="rounded-xl bg-teal-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-teal-700 transition-colors"
                    >
                      Thêm
                    </button>
                  </div>
                </div>

                {/* Checklist of Attendees */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
                      Danh sách người tham gia cùng ({formAttendees.length})
                    </span>
                    {formAttendees.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setFormAttendees([])}
                        className="text-[11px] font-semibold text-rose-500 hover:underline"
                      >
                        Xóa tất cả
                      </button>
                    )}
                  </div>

                  {formAttendees.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200 p-5 text-center text-xs text-slate-400">
                      Chưa thêm ai tham gia cùng (Sự kiện cá nhân đơn lẻ).
                    </div>
                  ) : (
                    <div className="max-h-56 overflow-y-auto rounded-xl border border-slate-200 bg-white divide-y divide-slate-100" id="attendees-form-list">
                      {formAttendees.map((att, index) => (
                        <div key={index} className="flex items-center justify-between p-2.5 px-3 hover:bg-slate-50/50">
                          <span className="text-xs font-semibold text-slate-800 truncate max-w-[140px]" title={att.name}>
                            {att.name}
                          </span>
                          <div className="flex items-center gap-1">
                            {/* Toggle buttons for status */}
                            <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50">
                              <button
                                type="button"
                                onClick={() => handleUpdateAttendeeStatus(index, 'present')}
                                className={`rounded-md px-2 py-0.5 text-[10px] font-bold transition-all ${
                                  att.status === 'present'
                                    ? 'bg-emerald-500 text-white shadow-sm'
                                    : 'text-slate-500 hover:text-slate-800'
                                }`}
                                title="Có mặt"
                              >
                                Mặt
                              </button>
                              <button
                                type="button"
                                onClick={() => handleUpdateAttendeeStatus(index, 'late')}
                                className={`rounded-md px-2 py-0.5 text-[10px] font-bold transition-all ${
                                  att.status === 'late'
                                    ? 'bg-amber-500 text-white shadow-sm'
                                    : 'text-slate-500 hover:text-slate-800'
                                }`}
                                title="Đi muộn"
                              >
                                Muộn
                              </button>
                              <button
                                type="button"
                                onClick={() => handleUpdateAttendeeStatus(index, 'absent')}
                                className={`rounded-md px-2 py-0.5 text-[10px] font-bold transition-all ${
                                  att.status === 'absent'
                                    ? 'bg-rose-500 text-white shadow-sm'
                                    : 'text-slate-500 hover:text-slate-800'
                                }`}
                                title="Vắng mặt"
                              >
                                Vắng
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRemoveAttendee(index)}
                              className="p-1 text-slate-300 hover:text-rose-500 transition-colors"
                              title="Xóa đối tượng"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Multiple Image Evidence Upload */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                    Ảnh Minh Chứng (Cho phép chọn nhiều file)
                  </label>
                  <div
                    onDragEnter={handleDrag}
                    onDragOver={handleDrag}
                    onDragLeave={handleDrag}
                    onDrop={handleDrop}
                    onClick={() => fileInputRef.current?.click()}
                    className={`relative flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-5 text-center cursor-pointer transition-all ${
                      isDragActive
                        ? 'border-teal-500 bg-teal-50/50'
                        : 'border-slate-200 bg-slate-50 hover:bg-slate-100/50 hover:border-slate-300'
                    }`}
                    id="dropzone"
                  >
                    <input
                      type="file"
                      ref={fileInputRef}
                      onChange={handleFileChange}
                      multiple
                      accept="image/*"
                      className="hidden"
                    />
                    <div className="rounded-full bg-white p-2.5 shadow-xs mb-2 text-slate-400">
                      <Upload className="h-5 w-5 text-slate-500" />
                    </div>
                    <p className="text-xs font-bold text-slate-700">Kéo thả ảnh vào đây hoặc Click để chọn</p>
                    <p className="text-[10px] text-slate-400 mt-1">Định dạng JPEG, PNG hỗ trợ tối đa dung lượng</p>
                  </div>

                  {/* Queued files preview */}
                  {filePreviews.length > 0 && (
                    <div className="mt-3" id="files-previews-list">
                      <p className="text-[11px] font-semibold text-slate-500 uppercase mb-2">Ảnh đã chọn ({filePreviews.length})</p>
                      <div className="grid grid-cols-4 gap-2">
                        {filePreviews.map((preview, index) => (
                          <div key={index} className="group relative aspect-square rounded-lg border border-slate-200 overflow-hidden bg-slate-50">
                            <img src={preview.url} alt="thumbnail" className="h-full w-full object-cover" />
                            <div className="absolute inset-0 bg-slate-950/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                              <button
                                type="button"
                                onClick={() => handleRemoveFile(index)}
                                className="p-1 rounded-full bg-rose-600 text-white hover:bg-rose-700 transition-colors"
                                title="Loại bỏ ảnh"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                            <span className="absolute bottom-0 inset-x-0 bg-slate-900/80 text-[8px] text-white px-1 py-0.5 truncate leading-none">
                              {preview.name}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Optional Notes */}
                <div>
                  <label htmlFor="notes" className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                    Ghi chú thêm (Tùy chọn)
                  </label>
                  <textarea
                    id="notes"
                    value={formNotes}
                    onChange={(e) => setFormNotes(e.target.value)}
                    placeholder="Nội dung thảo luận, bài học chính, địa điểm..."
                    rows={2}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none transition-all focus:border-teal-500 placeholder:text-slate-400 resize-none"
                  ></textarea>
                </div>

                {formError && (
                  <div className="flex items-start gap-2 rounded-lg bg-rose-50 border border-rose-100 p-3 text-xs text-rose-700">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span className="font-medium">{formError}</span>
                  </div>
                )}

                {/* Submit button with progress indicator */}
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full flex items-center justify-center gap-2 rounded-xl bg-teal-600 py-3 text-sm font-bold text-white shadow-md shadow-teal-600/10 hover:bg-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-500 focus:ring-offset-2 transition-all disabled:opacity-50"
                  id="btn-submit-form"
                >
                  {isSubmitting ? (
                    <>
                      <RefreshCw className="h-4 w-4 animate-spin" />
                      <span className="text-xs">{uploadProgress || 'Đang xử lý...'}</span>
                    </>
                  ) : (
                    <>
                      <Check className="h-4 w-4" />
                      <span>Lưu Sự Kiện &amp; Điểm Danh</span>
                    </>
                  )}
                </button>
              </form>
            </div>
          </div>

          {/* ==================== RIGHT COLUMN: REPORTS & JOURNAL ==================== */}
          <div className="lg:col-span-7 space-y-6" id="right-column">
            
            {/* TAB SELECTOR FOR THE RIGHT WIDGETS */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
              <div className="flex border-b border-slate-200 mb-6" id="right-tab-selectors">
                <button
                  onClick={() => {}}
                  className="border-b-2 border-teal-600 px-4 pb-3 text-sm font-bold text-teal-600 transition-colors"
                >
                  Báo Cáo &amp; Nhật Ký Hoạt Động
                </button>
              </div>

              {/* REPORT SECTION */}
              <div className="space-y-6" id="reports-section">
                
                {/* 1. Header Filter & Report Tab Controls */}
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-4">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Thống Kê Chuyên Cần Cá Nhân</h3>
                    <p className="text-xs text-slate-500 mt-0.5">{getReportRangeText()}</p>
                  </div>

                  <div className="flex items-center gap-2">
                    {/* Time Range Selector Day/Week/Month */}
                    <div className="inline-flex rounded-xl border border-slate-200 p-1 bg-slate-50">
                      <button
                        onClick={() => setReportTab('day')}
                        className={`rounded-lg px-2.5 py-1 text-xs font-bold transition-all ${
                          reportTab === 'day' ? 'bg-white text-teal-600 shadow-sm' : 'text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        Ngày
                      </button>
                      <button
                        onClick={() => setReportTab('week')}
                        className={`rounded-lg px-2.5 py-1 text-xs font-bold transition-all ${
                          reportTab === 'week' ? 'bg-white text-teal-600 shadow-sm' : 'text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        Tuần
                      </button>
                      <button
                        onClick={() => setReportTab('month')}
                        className={`rounded-lg px-2.5 py-1 text-xs font-bold transition-all ${
                          reportTab === 'month' ? 'bg-white text-teal-600 shadow-sm' : 'text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        Tháng
                      </button>
                    </div>

                    {/* Date picker to shift focus */}
                    <input
                      type="date"
                      value={filterDate}
                      onChange={(e) => setFilterDate(e.target.value)}
                      className="rounded-xl border border-slate-200 bg-white p-1.5 px-2.5 text-xs font-medium outline-none text-slate-700 hover:bg-slate-50"
                    />
                  </div>
                </div>

                {/* 2. Key Statistics Bento Grid */}
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-4" id="stats-bento">
                  <div className="rounded-xl border border-slate-100 bg-slate-50/50 p-3.5 text-center">
                    <span className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Số Sự Kiện</span>
                    <span className="text-2xl font-extrabold text-slate-900 font-mono">{reportMetrics.totalEvents}</span>
                  </div>
                  <div className="rounded-xl border border-slate-100 bg-slate-50/50 p-3.5 text-center">
                    <span className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Cá Nhân Đạt</span>
                    <span className="text-2xl font-extrabold text-teal-600 font-mono">{reportMetrics.presentRate}%</span>
                  </div>
                  <div className="rounded-xl border border-slate-100 bg-slate-50/50 p-3.5 text-center">
                    <span className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Số Lần Muộn</span>
                    <span className="text-2xl font-extrabold text-amber-500 font-mono">{reportMetrics.lateCount}</span>
                  </div>
                  <div className="rounded-xl border border-slate-100 bg-slate-50/50 p-3.5 text-center">
                    <span className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Số Lần Vắng</span>
                    <span className="text-2xl font-extrabold text-rose-500 font-mono">{reportMetrics.absentCount}</span>
                  </div>
                </div>

                {/* 3. Visual Attendance Attendance Level Progress bar */}
                <div className="rounded-xl border border-slate-100 p-4 bg-slate-50/50">
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-bold text-slate-700">Tỷ lệ chuyên cần cá nhân của bạn</span>
                    <span className="font-mono font-extrabold text-teal-600">{reportMetrics.presentRate}%</span>
                  </div>
                  <div className="relative h-2.5 w-full bg-slate-200 rounded-full overflow-hidden">
                    <div
                      className="absolute top-0 bottom-0 left-0 bg-teal-500 rounded-full transition-all duration-500"
                      style={{ width: `${reportMetrics.presentRate}%` }}
                    ></div>
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-slate-400 mt-2 font-semibold">
                    <span>Tổng số sự kiện tham gia: {reportMetrics.totalEvents}</span>
                    <span className="flex items-center gap-2">
                      <span className="flex items-center gap-0.5"><span className="h-1.5 w-1.5 rounded-full bg-teal-500"></span>Có mặt: {reportMetrics.presentCount}</span>
                      <span className="flex items-center gap-0.5"><span className="h-1.5 w-1.5 rounded-full bg-amber-500"></span>Đi muộn: {reportMetrics.lateCount}</span>
                      <span className="flex items-center gap-0.5"><span className="h-1.5 w-1.5 rounded-full bg-rose-500"></span>Vắng mặt: {reportMetrics.absentCount}</span>
                    </span>
                  </div>
                </div>

                {/* 4. Attendee performance table */}
                <div>
                  <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-3">
                    Bạn Đồng Hành Thân Thiết (Cùng tham gia)
                  </h4>

                  {companionSummaries.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-400">
                      Không có ai tham gia chung trong các sự kiện thuộc mốc thời gian này.
                    </div>
                  ) : (
                    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                            <th className="p-3">Họ và tên bạn đồng hành</th>
                            <th className="p-3 text-center">Số buổi tham gia chung</th>
                            <th className="p-3 text-right">Tần suất đồng hành</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                          {companionSummaries.map((summary, idx) => (
                            <tr key={idx} className="hover:bg-slate-50/50">
                              <td className="p-3 font-semibold text-slate-900">{summary.name}</td>
                              <td className="p-3 text-center font-mono font-bold text-slate-700">{summary.totalEventsJoined} / {reportMetrics.totalEvents}</td>
                              <td className="p-3 text-right">
                                <span className={`inline-block font-mono font-extrabold text-xs px-2 py-0.5 rounded-full ${
                                  summary.relationPercentage >= 75
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : summary.relationPercentage >= 40
                                    ? 'bg-amber-50 text-amber-700'
                                    : 'bg-slate-100 text-slate-600'
                                }`}>
                                  {summary.relationPercentage}%
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

              </div>

              {/* CHRONOLOGICAL EVENT LOG / JOURNAL */}
              <div className="mt-8 border-t border-slate-100 pt-6" id="journal-section">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between mb-4">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Nhật Ký Sự Kiện &amp; Minh Chứng</h3>
                    <p className="text-xs text-slate-500 mt-0.5">Danh sách toàn bộ hoạt động đã ghi nhận</p>
                  </div>

                  {/* Search Bar */}
                  <div className="relative w-full sm:w-60">
                    <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Tìm sự kiện, đối tượng..."
                      value={historySearch}
                      onChange={(e) => setHistorySearch(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-4 text-xs outline-none transition-all focus:border-teal-500 placeholder:text-slate-400"
                    />
                  </div>
                </div>

                {filteredEventsForHistory.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-400">
                    Không tìm thấy sự kiện nào khớp với bộ lọc tìm kiếm.
                  </div>
                ) : (
                  <div className="space-y-4" id="history-events-list">
                    {filteredEventsForHistory.map((event) => {
                      const isExpanded = expandedEventId === event.id;
                      const [y, m, d] = event.date.split('-');
                      const personalAttendee = event.attendees.find(a => a.isCompanion === false) || event.attendees[0];
                      const personalStatusLabel = personalAttendee?.status === 'present' 
                        ? 'Tôi: Có mặt' 
                        : personalAttendee?.status === 'late' 
                        ? 'Tôi: Đi muộn' 
                        : 'Tôi: Vắng mặt';
                      const personalStatusColor = personalAttendee?.status === 'present'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-100'
                        : personalAttendee?.status === 'late'
                        ? 'bg-amber-50 text-amber-700 border-amber-100'
                        : 'bg-rose-50 text-rose-700 border-rose-100';
                      const companionCount = event.attendees.filter(a => a.isCompanion !== false).length;
                      
                      return (
                        <div
                          key={event.id}
                          className="rounded-xl border border-slate-150 bg-white shadow-2xs overflow-hidden transition-all hover:border-slate-300"
                        >
                          {/* Event Card Header summary */}
                          <div
                            onClick={() => setExpandedEventId(isExpanded ? null : event.id)}
                            className="flex items-center justify-between p-4 cursor-pointer hover:bg-slate-50/40"
                          >
                            <div className="flex items-start gap-3">
                              <div className="rounded-lg bg-teal-50 p-2 text-teal-600 shrink-0">
                                <Calendar className="h-5 w-5" />
                              </div>
                              <div>
                                <h4 className="text-sm font-bold text-slate-900 leading-tight">
                                  {event.title}
                                </h4>
                                <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-slate-500 text-[11px] font-semibold">
                                  <span className="font-mono text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded">
                                    {`${d}/${m}/${y}`}
                                  </span>
                                  <span className="flex items-center gap-1 font-mono">
                                    <Clock className="h-3 w-3" />
                                    {event.startTime} - {event.endTime} ({event.expectedDuration})
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-3">
                              {/* Roster performance badge */}
                              <span className={`hidden sm:inline-block font-mono text-xs font-extrabold px-2.5 py-0.5 rounded-full border ${personalStatusColor}`}>
                                {personalStatusLabel}
                              </span>
                              <div className="text-right">
                                <span className="text-xs font-bold text-slate-700">
                                  {companionCount} người
                                </span>
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Cùng tham gia</p>
                              </div>
                              {isExpanded ? (
                                <ChevronUp className="h-4 w-4 text-slate-400" />
                              ) : (
                                <ChevronDown className="h-4 w-4 text-slate-400" />
                              )}
                            </div>
                          </div>

                          {/* Expanded Event Content */}
                          {isExpanded && (
                            <div className="border-t border-slate-100 bg-slate-50/40 p-4 space-y-4">
                              {/* Notes */}
                              {event.notes && (
                                <div className="text-xs rounded-xl border border-slate-100 bg-white p-3">
                                  <span className="block font-bold text-slate-500 text-[10px] uppercase tracking-wider mb-1">Ghi chú sự kiện</span>
                                  <p className="text-slate-700 font-medium leading-relaxed">{event.notes}</p>
                                </div>
                              )}

                              {/* Attendees check list state */}
                              <div>
                                <span className="block font-bold text-slate-500 text-[10px] uppercase tracking-wider mb-2">Chi tiết danh sách điểm danh</span>
                                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                  {event.attendees.map((att, idx) => (
                                    <div key={idx} className="flex items-center justify-between rounded-lg border border-slate-100 bg-white p-2 px-3">
                                      <span className="text-xs font-semibold text-slate-800 truncate max-w-[150px]">{att.name}</span>
                                      <span className={`inline-block font-bold text-[10px] px-2 py-0.5 rounded-full leading-none ${
                                        att.status === 'present'
                                          ? 'bg-emerald-100 text-emerald-800'
                                          : att.status === 'late'
                                          ? 'bg-amber-100 text-amber-800'
                                          : 'bg-rose-100 text-rose-800'
                                      }`}>
                                        {att.status === 'present' ? 'Có mặt' : att.status === 'late' ? 'Đi muộn' : 'Vắng'}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              </div>

                              {/* Google Drive Proof Links and thumbnails */}
                              <div>
                                <span className="block font-bold text-slate-500 text-[10px] uppercase tracking-wider mb-2">Ảnh Minh Chứng (Google Drive)</span>
                                {event.proofFiles.length === 0 ? (
                                  <div className="text-xs italic text-slate-400 bg-white p-3 rounded-xl border border-dashed border-slate-200">
                                    Không có ảnh minh chứng cho sự kiện này.
                                  </div>
                                ) : (
                                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                                    {event.proofFiles.map((file, idx) => {
                                      const isLocalOffline = file.driveUrl === '#';
                                      return (
                                        <div key={idx} className="group relative rounded-xl border border-slate-200 overflow-hidden bg-white aspect-video flex flex-col justify-between shadow-2xs">
                                          {file.thumbnailUrl ? (
                                            <img src={file.thumbnailUrl} alt="thumbnail" className="h-16 w-full object-cover border-b border-slate-100" />
                                          ) : (
                                            <div className="h-16 w-full bg-slate-100 flex items-center justify-center border-b border-slate-100">
                                              <ImageIcon className="h-5 w-5 text-slate-400" />
                                            </div>
                                          )}
                                          <div className="p-1.5 flex items-center justify-between gap-1">
                                            <span className="text-[9px] font-semibold text-slate-600 truncate flex-1" title={file.name}>
                                              {file.name}
                                            </span>
                                            {isLocalOffline ? (
                                              <span className="text-[8px] font-bold text-amber-600 flex items-center gap-0.5" title="Chưa đồng bộ lên Drive">
                                                <CloudLightning className="h-2.5 w-2.5 shrink-0" /> Local
                                              </span>
                                            ) : (
                                              <a
                                                href={file.driveUrl}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="rounded bg-teal-50 p-1 text-teal-600 hover:bg-teal-100 transition-colors"
                                                title="Mở trong Google Drive"
                                              >
                                                <ExternalLink className="h-3 w-3" />
                                              </a>
                                            )}
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>

                              {/* Destructive Deletion with explicit confirmation */}
                              <div className="flex justify-end pt-2 border-t border-slate-100">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteEvent(event.id, event.title)}
                                  className="flex items-center gap-1 text-[11px] font-bold text-rose-500 hover:text-rose-700 bg-rose-50 hover:bg-rose-100/50 p-1.5 px-3 rounded-lg transition-colors"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  <span>Xóa Sự Kiện</span>
                                </button>
                              </div>
                            </div>
                          )}

                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

            </div>
          </div>
        </div>
      </main>

      {/* FOOTER */}
      <footer className="border-t border-slate-200 bg-white py-6 mt-16 text-center text-xs text-slate-400" id="app-footer">
        <div className="mx-auto max-w-7xl px-4 flex flex-col sm:flex-row items-center justify-between gap-4 font-semibold">
          <p>© 2026 Điểm danh &amp; Minh chứng Google Drive. Thiết kế tinh tế cho nghiệp vụ quản lý.</p>
          <div className="flex items-center gap-1.5 text-teal-600">
            <Cloud className="h-4 w-4" />
            <span>Đồng bộ hóa đám mây Google Workspace</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
