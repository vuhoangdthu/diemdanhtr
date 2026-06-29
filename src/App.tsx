import { useState, useEffect, useRef, DragEvent, ChangeEvent, FormEvent } from 'react';
import {
  Calendar,
  UserCheck,
  Clock,
  Image as ImageIcon,
  Upload,
  Download,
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
  Check,
  Settings,
  Database,
  Server
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import {
  AttendanceEvent,
  AttendanceDatabase,
  Attendee,
  AttendanceStatus,
  ProofFile
} from './types';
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
  // Sync Status
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'success' | 'error'>('idle');
  const [syncMessage, setSyncMessage] = useState<string>('');

  // Storage and System configuration state
  const [showConfigPanel, setShowConfigPanel] = useState(false);
  const [config, setConfig] = useState<{
    storageMode: 'local' | 'drive';
    googleDriveFolderId: string;
    googleServiceAccountEmail: string;
    googleServiceAccountPrivateKey: string;
    googleServiceAccountJson: string;
    isConfigured: boolean;
    localStoragePath: string;
  }>({
    storageMode: 'local',
    googleDriveFolderId: '',
    googleServiceAccountEmail: '',
    googleServiceAccountPrivateKey: '',
    googleServiceAccountJson: '',
    isConfigured: false,
    localStoragePath: ''
  });

  // Edit config inputs
  const [editStorageMode, setEditStorageMode] = useState<'local' | 'drive'>('local');
  const [editServiceAccountEmail, setEditServiceAccountEmail] = useState('');
  const [editServiceAccountPrivateKey, setEditServiceAccountPrivateKey] = useState('');
  const [editServiceAccountJson, setEditServiceAccountJson] = useState('');
  const [editFolderId, setEditFolderId] = useState('');
  const [isSavingConfig, setIsSavingConfig] = useState(false);
  const [configPanelMessage, setConfigPanelMessage] = useState<{ type: 'success' | 'error', text: string } | null>(null);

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
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [filePreviews, setFilePreviews] = useState<{ name: string; url: string }[]>([]);

  // Loading and feedback states
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<string>('');
  const [formError, setFormError] = useState<string>('');

  // Drag and drop state
  const [isDragActive, setIsDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Load database from server
  const fetchDatabase = async () => {
    setSyncStatus('syncing');
    setSyncMessage('Đang kết nối tải dữ liệu từ Server...');
    try {
      const res = await fetch('/api/db');
      if (res.ok) {
        const data = await res.json();
        setEvents(data.events || []);
        setSyncStatus('success');
        setSyncMessage(data.lastSyncedAt ? 'Đồng bộ dữ liệu thành công!' : 'Đã tải cơ sở dữ liệu từ Server.');
      } else {
        throw new Error('Lỗi tải dữ liệu từ Server');
      }
    } catch (err: any) {
      console.error('Lỗi tải database:', err);
      setSyncStatus('error');
      setSyncMessage('Lỗi kết nối Server. Đang chạy chế độ ngoại tuyến tạm thời.');
    }
  };

  // Save database to server
  const saveDatabase = async (updatedEvents: AttendanceEvent[]) => {
    setSyncStatus('syncing');
    setSyncMessage('Đang lưu trữ dữ liệu lên Server...');
    try {
      const res = await fetch('/api/db', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          events: updatedEvents,
          lastSyncedAt: new Date().toISOString()
        })
      });

      if (res.ok) {
        const data = await res.json();
        setSyncStatus(data.driveSyncSuccess ? 'success' : 'idle');
        setSyncMessage(data.message);
      } else {
        throw new Error('Không thể lưu lên Server.');
      }
    } catch (err: any) {
      console.error('Lỗi khi lưu database:', err);
      setSyncStatus('error');
      setSyncMessage('Lưu trữ thất bại! Không thể kết nối với Server.');
    }
  };

  // Fetch storage config from server
  const fetchConfig = async () => {
    try {
      const res = await fetch('/api/config');
      if (res.ok) {
        const data = await res.json();
        setConfig(data);
        setEditStorageMode(data.storageMode);
        setEditServiceAccountEmail(data.googleServiceAccountEmail || '');
        setEditServiceAccountPrivateKey(''); // Leave blank on UI unless user updates it
        setEditServiceAccountJson(''); // Leave blank on UI unless user updates it
        setEditFolderId(data.googleDriveFolderId || '');
      }
    } catch (err) {
      console.error('Lỗi lấy cấu hình lưu trữ:', err);
    }
  };

  // Save storage config to server
  const handleSaveConfig = async (e: FormEvent) => {
    e.preventDefault();
    setIsSavingConfig(true);
    setConfigPanelMessage(null);
    try {
      const payload: any = {
        storageMode: editStorageMode,
        googleDriveFolderId: editFolderId
      };
      if (editServiceAccountEmail) payload.googleServiceAccountEmail = editServiceAccountEmail;
      if (editServiceAccountPrivateKey) payload.googleServiceAccountPrivateKey = editServiceAccountPrivateKey;
      if (editServiceAccountJson) payload.googleServiceAccountJson = editServiceAccountJson;

      const res = await fetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (res.ok) {
        setConfigPanelMessage({ type: 'success', text: 'Đã lưu cấu hình Service Account và áp dụng thành công!' });
        await fetchConfig();
        await fetchDatabase();
        setTimeout(() => {
          setShowConfigPanel(false);
          setConfigPanelMessage(null);
        }, 1500);
      } else {
        let errMsg = 'Lỗi không rõ khi lưu cấu hình';
        try {
          const errData = await res.json();
          errMsg = errData.error || errMsg;
        } catch (jsonErr) {
          try {
            const textErr = await res.text();
            if (textErr && textErr.trim() && textErr.length < 200) {
              errMsg = textErr;
            }
          } catch (textErr) {}
        }
        throw new Error(errMsg);
      }
    } catch (err: any) {
      setConfigPanelMessage({ type: 'error', text: err.message || 'Lỗi khi lưu cấu hình' });
    } finally {
      setIsSavingConfig(false);
    }
  };

  // Export database as JSON file (Backup)
  const handleExportData = () => {
    try {
      const dataStr = JSON.stringify({ events }, null, 2);
      const dataUri = 'data:application/json;charset=utf-8,' + encodeURIComponent(dataStr);
      const exportFileDefaultName = `nhatky_backup_${new Date().toISOString().split('T')[0]}.json`;

      const linkElement = document.createElement('a');
      linkElement.setAttribute('href', dataUri);
      linkElement.setAttribute('download', exportFileDefaultName);
      linkElement.click();
    } catch (err: any) {
      alert('Không thể xuất dữ liệu: ' + err.message);
    }
  };

  // Import database from JSON file (Restore)
  const handleImportData = (e: ChangeEvent<HTMLInputElement>) => {
    const fileReader = new FileReader();
    if (e.target.files && e.target.files[0]) {
      fileReader.readAsText(e.target.files[0], "UTF-8");
      fileReader.onload = async (event) => {
        try {
          const parsed = JSON.parse(event.target?.result as string);
          if (parsed && Array.isArray(parsed.events)) {
            if (window.confirm('Bạn có chắc chắn muốn khôi phục dữ liệu từ tệp này? Toàn bộ hoạt động hiện tại trên máy chủ sẽ bị thay thế.')) {
              setEvents(parsed.events);
              await saveDatabase(parsed.events);
              setConfigPanelMessage({ type: 'success', text: 'Khôi phục và đồng bộ dữ liệu thành công!' });
            }
          } else {
            alert('Tệp tin không đúng định dạng sao lưu (Thiếu trường events).');
          }
        } catch (err: any) {
          alert('Không thể đọc tệp sao lưu: ' + err.message);
        }
      };
    }
  };

  // 1. Initial Load
  useEffect(() => {
    fetchConfig();
    fetchDatabase();
  }, []);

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

      // A. Upload proof images directly to backend Server (and optionally Drive in background)
      if (selectedFiles.length > 0) {
        setUploadProgress(`Đang tải ${selectedFiles.length} tệp minh chứng lên máy chủ...`);
        const formData = new FormData();
        selectedFiles.forEach(file => {
          formData.append('files', file);
        });

        try {
          const res = await fetch('/api/upload', {
            method: 'POST',
            body: formData
          });

          if (res.ok) {
            const data = await res.json();
            if (data.success && Array.isArray(data.files)) {
              data.files.forEach((fileObj: any) => {
                proofFilesList.push({
                  id: fileObj.id,
                  name: fileObj.name,
                  driveUrl: fileObj.driveUrl,
                  thumbnailUrl: fileObj.thumbnailUrl
                });
              });
            }
          } else {
            throw new Error('Lỗi phản hồi từ máy chủ');
          }
        } catch (uploadErr: any) {
          console.error('Lỗi khi tải tệp lên server:', uploadErr);
          // Fallback to local preview URLs
          selectedFiles.forEach((file, index) => {
            proofFilesList.push({
              id: `local-fallback-${Date.now()}-${index}`,
              name: file.name,
              driveUrl: '#',
              thumbnailUrl: filePreviews[index]?.url || ''
            });
          });
        }
      }

      // Build personal attendee
      const personalAttendee: Attendee = {
        name: 'Tôi (Cá nhân)',
        status: 'present',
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

      // C. Save back to server
      setUploadProgress('Đang lưu trữ sự kiện lên máy chủ...');
      await saveDatabase(updatedEvents);

      // D. Reset Form States
      setFormTitle('');
      setFormNotes('');
      setFormAttendees([]);
      setSelectedFiles([]);
      filePreviews.forEach(p => URL.revokeObjectURL(p.url)); // Cleanup URLs
      setFilePreviews([]);
      setUploadProgress('');
      alert('Đã lưu sự kiện điểm danh và minh chứng thành công!');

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
    await saveDatabase(updatedEvents);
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
                  Nhật ký
                </h1>
                <p className="mt-0.5 text-sm text-slate-500" id="app-subtitle">
                  Tự động lưu trữ và đồng bộ thông tin
                </p>
              </div>
            </div>

            {/* Profile widget and Server/Drive storage status */}
            <div className="flex flex-wrap items-center gap-3" id="auth-panel">
              <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 p-1.5 pr-4 shadow-2xs" id="profile-connected">
                <div className={`flex h-8 w-8 items-center justify-center rounded-full text-white ${
                  config.storageMode === 'drive' ? 'bg-emerald-500' : 'bg-teal-500'
                }`}>
                  {config.storageMode === 'drive' ? <Cloud className="h-4.5 w-4.5" /> : <Server className="h-4.5 w-4.5" />}
                </div>
                <div className="text-left">
                  <p className="text-xs font-bold text-slate-900 leading-none">
                    Lưu trữ: {config.storageMode === 'drive' ? 'Google Drive' : 'Máy chủ Cục bộ'}
                  </p>
                  <div className="mt-0.5 flex items-center gap-1">
                    <span className={`inline-block h-1.5 w-1.5 rounded-full ${
                      config.storageMode === 'drive' && config.isConfigured ? 'bg-emerald-500 animate-pulse' : 'bg-teal-500 animate-pulse'
                    }`}></span>
                    <span className="text-[10px] font-medium text-slate-500">
                      {config.storageMode === 'drive' 
                        ? (config.isConfigured ? 'Đang đồng bộ tự động' : 'Chưa nhập API Keys') 
                        : 'Lưu trữ server an toàn'}
                    </span>
                  </div>
                </div>

                <button
                  onClick={() => {
                    setEditStorageMode(config.storageMode);
                    setEditServiceAccountEmail(config.googleServiceAccountEmail || '');
                    setEditServiceAccountPrivateKey('');
                    setEditServiceAccountJson('');
                    setEditFolderId(config.googleDriveFolderId || '');
                    setShowConfigPanel(true);
                  }}
                  title="Cấu hình hệ thống &amp; Đồng bộ"
                  className="ml-3 rounded-full bg-slate-200/60 p-1.5 text-slate-500 hover:bg-slate-200 hover:text-slate-800 transition-colors"
                  id="btn-settings"
                >
                  <Settings className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* 2. System Settings Panel Modal */}
      <AnimatePresence>
        {showConfigPanel && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs"
          >
            <motion.div
              initial={{ scale: 0.95, y: 15 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.95, y: 15 }}
              className="w-full max-w-lg rounded-2xl border border-slate-100 bg-white p-6 shadow-xl space-y-5"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <Settings className="h-5 w-5 text-teal-600" />
                  <h2 className="text-lg font-bold text-slate-900">Cấu hình Hệ thống &amp; Lưu trữ</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setShowConfigPanel(false)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-50 hover:text-slate-600 transition-colors"
                >
                  <XCircle className="h-5 w-5" />
                </button>
              </div>

              <form onSubmit={handleSaveConfig} className="space-y-4">
                {configPanelMessage && (
                  <div className={`p-3 rounded-lg text-xs font-semibold border ${
                    configPanelMessage.type === 'success' 
                      ? 'bg-emerald-50 border-emerald-100 text-emerald-800' 
                      : 'bg-rose-50 border-rose-100 text-rose-800'
                  }`}>
                    {configPanelMessage.text}
                  </div>
                )}

                <div className="space-y-2">
                  <label className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Nơi lưu trữ &amp; Phương thức đồng bộ
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setEditStorageMode('local')}
                      className={`flex flex-col items-center justify-center gap-2 rounded-xl border p-4 text-center transition-all ${
                        editStorageMode === 'local'
                          ? 'border-teal-500 bg-teal-50/50 text-teal-900 shadow-sm ring-1 ring-teal-500'
                          : 'border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 text-slate-700'
                      }`}
                    >
                      <Server className="h-5 w-5 text-teal-600" />
                      <div>
                        <p className="text-xs font-bold">Lưu cục bộ Server</p>
                        <p className="text-[10px] text-slate-400">An toàn, lưu trên đĩa cứng máy chủ</p>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setEditStorageMode('drive')}
                      className={`flex flex-col items-center justify-center gap-2 rounded-xl border p-4 text-center transition-all ${
                        editStorageMode === 'drive'
                          ? 'border-teal-500 bg-teal-50/50 text-teal-900 shadow-sm ring-1 ring-teal-500'
                          : 'border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 text-slate-700'
                      }`}
                    >
                      <Cloud className="h-5 w-5 text-emerald-600" />
                      <div>
                        <p className="text-xs font-bold">Đồng bộ Google Drive</p>
                        <p className="text-[10px] text-slate-400">Chạy ngầm thông qua App Connection</p>
                      </div>
                    </button>
                  </div>
                </div>

                {editStorageMode === 'drive' && (
                  <div className="space-y-3.5 border-t border-slate-100 pt-3.5">
                    <div className="rounded-lg bg-emerald-50/70 border border-emerald-100 p-3 text-[11px] text-emerald-800 leading-relaxed">
                      <p className="font-bold">⚙️ Đồng bộ qua Google Service Account (Bypass Popups hoàn toàn):</p>
                      <p className="mt-0.5">
                        Phương thức này sử dụng tài khoản dịch vụ chạy ngầm bảo mật tuyệt đối. 
                        Bạn chỉ cần <strong>chia sẻ Thư mục Google Drive của bạn</strong> cho email của Service Account với quyền Người chỉnh sửa (Editor).
                      </p>
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-bold text-slate-700 flex items-center justify-between">
                        <span>Cách 1: Dán Toàn Bộ Nội Dung Tệp JSON Key <span className="text-[10px] text-teal-600 font-normal">(Khuyên dùng - Nhanh nhất)</span></span>
                      </label>
                      <textarea
                        rows={3}
                        value={editServiceAccountJson}
                        onChange={(e) => setEditServiceAccountJson(e.target.value)}
                        placeholder='Dán toàn bộ nội dung file JSON vào đây (Ví dụ: { "type": "service_account", "project_id": ... })'
                        className="w-full rounded-lg border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs font-mono focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-teal-500"
                      />
                    </div>

                    <div className="relative flex py-1 items-center">
                      <div className="flex-grow border-t border-slate-150"></div>
                      <span className="flex-shrink mx-4 text-[10px] font-bold text-slate-400 uppercase">Hoặc Nhập Thủ Công</span>
                      <div className="flex-grow border-t border-slate-150"></div>
                    </div>

                    <div className="space-y-2">
                      <div className="space-y-1">
                        <label className="text-xs font-bold text-slate-700">Google Service Account Email (Client Email)</label>
                        <input
                          type="email"
                          value={editServiceAccountEmail}
                          onChange={(e) => setEditServiceAccountEmail(e.target.value)}
                          placeholder={config.googleServiceAccountEmail || "username@project-id.iam.gserviceaccount.com"}
                          className="w-full rounded-lg border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-teal-500"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-xs font-bold text-slate-700">Service Account Private Key</label>
                        <textarea
                          rows={2}
                          value={editServiceAccountPrivateKey}
                          onChange={(e) => setEditServiceAccountPrivateKey(e.target.value)}
                          placeholder={config.googleServiceAccountPrivateKey ? "•••••••• (Đã cấu hình, nhập mới để cập nhật)" : "-----BEGIN PRIVATE KEY-----\n..."}
                          className="w-full rounded-lg border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs font-mono focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-teal-500"
                        />
                      </div>
                    </div>

                    <div className="space-y-1 border-t border-slate-100 pt-3">
                      <label className="text-xs font-bold text-slate-700">Thư mục Google Drive (Folder ID)</label>
                      <input
                        type="text"
                        value={editFolderId}
                        onChange={(e) => setEditFolderId(e.target.value)}
                        placeholder="Ví dụ: 1a2b3c4d5e... (Folder ID được share với Email Service Account ở trên)"
                        className="w-full rounded-lg border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-teal-500"
                      />
                      <p className="text-[10px] text-slate-400 leading-normal">
                        *Lưu ý: Bắt buộc phải nhập Folder ID của thư mục đã được bạn chia sẻ quyền Editor cho Email Service Account ở trên.
                      </p>
                    </div>
                  </div>
                )}

                {/* Sao lưu & Khôi phục dữ liệu ngoại tuyến (Offline Backup & Restore) */}
                <div className="space-y-2 border-t border-slate-100 pt-3.5">
                  <label className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Phương án tối ưu: Sao lưu &amp; Khôi phục ngoại tuyến
                  </label>
                  <p className="text-[10px] text-slate-400 leading-normal">
                    Phương án đơn giản, an toàn tuyệt đối và nhanh chóng nhất. Bạn có thể tải toàn bộ tệp nhật ký về máy tính hoặc tải lên để khôi phục bất cứ lúc nào mà không cần cấu hình đám mây phức tạp.
                  </p>
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <button
                      type="button"
                      onClick={handleExportData}
                      className="flex items-center justify-center gap-2 rounded-xl border border-teal-200 bg-teal-50/25 py-2.5 px-3 text-center text-xs font-bold text-teal-700 hover:bg-teal-50 transition-all shadow-xs"
                    >
                      <Download className="h-4 w-4" />
                      Xuất File JSON (Backup)
                    </button>

                    <label className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50/40 py-2.5 px-3 text-center text-xs font-bold text-slate-700 hover:bg-slate-100 transition-all cursor-pointer shadow-xs">
                      <Upload className="h-4 w-4 text-slate-600" />
                      <span>Nhập File JSON (Restore)</span>
                      <input
                        type="file"
                        accept=".json"
                        onChange={handleImportData}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
                  <button
                    type="button"
                    onClick={() => setShowConfigPanel(false)}
                    className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-500 hover:bg-slate-50 hover:text-slate-700 transition-colors"
                  >
                    Hủy bỏ
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingConfig}
                    className="rounded-xl bg-teal-600 px-4 py-2 text-xs font-bold text-white shadow-md shadow-teal-500/10 hover:bg-teal-500 transition-colors disabled:opacity-50"
                  >
                    {isSavingConfig ? 'Đang lưu...' : 'Lưu & Áp dụng'}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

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
              <button
                onClick={() => fetchDatabase()}
                className="flex items-center gap-1 font-semibold text-teal-600 hover:text-teal-800 transition-colors"
              >
                <RefreshCw className="h-3 w-3" />
                <span>Đồng bộ lại</span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8" id="main-content">
        {/* Offline & System Notice Banner */}
        <div className="mb-6 rounded-xl border border-teal-200 bg-teal-50/50 p-4" id="system-notice">
          <div className="flex items-start gap-3">
            <Database className="h-5 w-5 text-teal-600 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-semibold text-teal-900">
                Lưu trữ dữ liệu: {config.storageMode === 'drive' ? 'Đồng bộ Google Drive đám mây' : 'Lưu cục bộ trên Server'}
              </h3>
              <p className="mt-1 text-xs text-teal-700 leading-relaxed">
                {config.storageMode === 'drive' ? (
                  <>
                    Hệ thống đang hoạt động ở chế độ <strong>Đồng bộ Google Drive (Chạy ngầm)</strong>. Toàn bộ thông tin điểm danh và hình ảnh minh chứng sẽ tự động lưu cục bộ trên server và đồng bộ lên thư mục Google Drive của bạn một cách an toàn và bảo mật.
                  </>
                ) : (
                  <>
                    Dữ liệu điểm danh và minh chứng của bạn đang được lưu trữ an toàn trong thư mục <code>{config.localStoragePath}</code> trên Server. Để đồng bộ tự động lên tài khoản Google Drive cá nhân của bạn mà không cần đăng nhập popup, vui lòng nhấn nút <strong>Cấu hình (Biểu tượng Bánh răng)</strong> ở góc trên bên phải.
                  </>
                )}
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* ==================== LEFT COLUMN: ADD EVENT FORM ==================== */}
          <div className="lg:col-span-5 space-y-6" id="left-column">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
              <div className="mb-5 flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <div className="rounded-lg bg-teal-50 p-1.5 text-teal-600">
                    <Plus className="h-5 w-5" />
                  </div>
                  <h2 className="text-lg font-bold text-slate-900">Ghi nhật ký</h2>
                </div>
              </div>

              <form onSubmit={handleSubmitEvent} className="space-y-5" id="attendance-form">
                {/* Event Name */}
                <div>
                  <label htmlFor="title" className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                    Tên hoạt động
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
                          <span className="text-xs font-semibold text-slate-800 truncate" title={att.name}>
                            {att.name}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveAttendee(index)}
                            className="p-1.5 text-slate-400 hover:text-rose-500 hover:bg-rose-50 rounded-lg transition-all"
                            title="Xóa người tham gia"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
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
                    placeholder="Hoạt động, địa điểm..."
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
                      <span>Lưu</span>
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
                  Xem nhật ký
                </button>
              </div>

              {/* REPORT SECTION */}
              <div className="space-y-6" id="reports-section">
                
                {/* 1. Header Filter & Report Tab Controls */}
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-4">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Thống Kê Hoạt Động Cá Nhân</h3>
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
                    <span className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Thời Lượng</span>
                    <span className="text-2xl font-extrabold text-teal-600 font-mono">
                      {(() => {
                        const mins = reportMetrics.totalDurationMinutes;
                        if (mins <= 0) return '0p';
                        if (mins < 60) return `${mins}p`;
                        const hrs = Math.floor(mins / 60);
                        const rMins = mins % 60;
                        return rMins > 0 ? `${hrs}g${rMins}` : `${hrs}g`;
                      })()}
                    </span>
                  </div>
                  <div className="rounded-xl border border-slate-100 bg-slate-50/50 p-3.5 text-center">
                    <span className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Bạn Đồng Hành</span>
                    <span className="text-2xl font-extrabold text-amber-500 font-mono">{reportMetrics.totalCompanionsCount}</span>
                  </div>
                  <div className="rounded-xl border border-slate-100 bg-slate-50/50 p-3.5 text-center">
                    <span className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">TB / Buổi</span>
                    <span className="text-2xl font-extrabold text-slate-700 font-mono">
                      {reportMetrics.totalEvents > 0 
                        ? `${Math.round(reportMetrics.totalDurationMinutes / reportMetrics.totalEvents)}p`
                        : '0p'
                      }
                    </span>
                  </div>
                </div>

                {/* 3. Visual Attendance Attendance Level Progress bar */}
                <div className="rounded-xl border border-teal-100/75 p-4 bg-gradient-to-r from-teal-500/[0.03] to-emerald-500/[0.03] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div>
                    <span className="block text-xs font-bold text-teal-900 uppercase tracking-wide">Nhật ký rèn luyện cá nhân</span>
                    <p className="text-[11px] text-slate-500 mt-0.5">Tất cả hoạt động đều được lưu trữ.</p>
                  </div>
                  <div className="rounded-lg bg-teal-50/80 px-3 py-1.5 text-teal-700 font-mono text-xs font-extrabold border border-teal-100/60 self-start sm:self-center">
                    Tích lũy: {reportMetrics.totalEvents} buổi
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
                              <span className="hidden sm:inline-block font-mono text-xs font-extrabold px-2.5 py-0.5 rounded-full border bg-teal-50 text-teal-700 border-teal-100">
                                Đã ghi nhận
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
                                <span className="block font-bold text-slate-500 text-[10px] uppercase tracking-wider mb-2">Người cùng tham gia</span>
                                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                  {event.attendees.map((att, idx) => {
                                    const isSelf = att.isCompanion === false || att.name.includes("Tôi") || att.name.includes("Cá nhân");
                                    return (
                                      <div key={idx} className="flex items-center justify-between rounded-lg border border-slate-100 bg-white p-2 px-3">
                                        <span className="text-xs font-semibold text-slate-800 truncate">{att.name}</span>
                                        <span className={`inline-block font-bold text-[10px] px-2 py-0.5 rounded-full leading-none ${
                                          isSelf
                                            ? 'bg-teal-50 text-teal-700 border border-teal-100'
                                            : 'bg-slate-50 text-slate-600 border border-slate-100'
                                        }`}>
                                          {isSelf ? 'Bạn (Cá nhân)' : 'Bạn đồng hành'}
                                        </span>
                                      </div>
                                    );
                                  })}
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
          <p>© 2026 Nhật lý hoạt động cá nhân.</p>
          <div className="flex items-center gap-1.5 text-teal-600">
            <Cloud className="h-4 w-4" />
            <span>Đồng bộ hóa đám mây Google Workspace</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
