import { AttendanceEvent } from './types';

export const getMockEvents = (): AttendanceEvent[] => {
  return [
    {
      id: 'mock-1',
      title: 'Họp Giao Ban Đầu Tuần',
      date: '2026-06-29', // Today (Monday)
      expectedDuration: '60 phút',
      startTime: '08:00',
      endTime: '09:00',
      attendees: [
        { name: 'Tôi (Cá nhân)', status: 'present', isCompanion: false },
        { name: 'Nguyễn Văn An', status: 'present', isCompanion: true },
        { name: 'Trần Thị Bình', status: 'present', isCompanion: true },
        { name: 'Lê Hoàng Cường', status: 'present', isCompanion: true },
        { name: 'Phạm Hồng Duy', status: 'present', isCompanion: true },
      ],
      proofFiles: [
        {
          id: 'mock-file-1',
          name: 'anh_hop_giao_ban.jpg',
          driveUrl: 'https://drive.google.com',
        }
      ],
      notes: 'Họp triển khai kế hoạch tuần cuối tháng 6/2026.',
      createdAt: '2026-06-29T08:00:00.000Z',
    },
    {
      id: 'mock-2',
      title: 'Lớp Chuyên Đề Công Nghệ Thông Tin',
      date: '2026-06-29', // Today (Monday)
      expectedDuration: '120 phút',
      startTime: '13:30',
      endTime: '15:30',
      attendees: [
        { name: 'Tôi (Cá nhân)', status: 'present', isCompanion: false },
        { name: 'Nguyễn Văn An', status: 'present', isCompanion: true },
        { name: 'Trần Thị Bình', status: 'present', isCompanion: true },
        { name: 'Lê Hoàng Cường', status: 'present', isCompanion: true },
      ],
      proofFiles: [],
      notes: 'Chuyên đề React 19 và Tailwind CSS v4.',
      createdAt: '2026-06-29T13:30:00.000Z',
    },
    {
      id: 'mock-3',
      title: 'Sinh Hoạt Câu Lạc Bộ Kỹ Năng',
      date: '2026-06-26', // Last Friday
      expectedDuration: '90 phút',
      startTime: '15:00',
      endTime: '16:30',
      attendees: [
        { name: 'Tôi (Cá nhân)', status: 'late', isCompanion: false },
        { name: 'Trần Thị Bình', status: 'present', isCompanion: true },
        { name: 'Lê Hoàng Cường', status: 'present', isCompanion: true },
        { name: 'Phạm Hồng Duy', status: 'present', isCompanion: true },
      ],
      proofFiles: [
        {
          id: 'mock-file-2',
          name: 'hoat_dong_clb.png',
          driveUrl: 'https://drive.google.com',
        }
      ],
      notes: 'Thực hành kỹ năng thuyết trình trước đám đông.',
      createdAt: '2026-06-26T15:00:00.000Z',
    },
    {
      id: 'mock-4',
      title: 'Seminar Nghiên Cứu Khoa Học',
      date: '2026-06-24', // Last Wednesday
      expectedDuration: '180 phút',
      startTime: '09:00',
      endTime: '12:00',
      attendees: [
        { name: 'Tôi (Cá nhân)', status: 'present', isCompanion: false },
        { name: 'Nguyễn Văn An', status: 'present', isCompanion: true },
        { name: 'Phạm Hồng Duy', status: 'present', isCompanion: true },
        { name: 'Vũ Minh Đức', status: 'present', isCompanion: true },
      ],
      proofFiles: [
        {
          id: 'mock-file-3',
          name: 'seminar_bao_cao.jpg',
          driveUrl: 'https://drive.google.com',
        }
      ],
      notes: 'Báo cáo tiến độ đề tài cấp cơ sở.',
      createdAt: '2026-06-24T09:00:00.000Z',
    },
    {
      id: 'mock-5',
      title: 'Hội Thảo Hướng Nghiệp Sinh Viên',
      date: '2026-06-15', // Earlier this month
      expectedDuration: '240 phút',
      startTime: '08:00',
      endTime: '12:00',
      attendees: [
        { name: 'Tôi (Cá nhân)', status: 'absent', isCompanion: false },
        { name: 'Nguyễn Văn An', status: 'present', isCompanion: true },
        { name: 'Vũ Minh Đức', status: 'present', isCompanion: true },
      ],
      proofFiles: [],
      notes: 'Phối hợp với doanh nghiệp tư vấn tuyển dụng.',
      createdAt: '2026-06-15T08:00:00.000Z',
    },
    {
      id: 'mock-6',
      title: 'Kiểm Tra Sức Khỏe Định Kỳ',
      date: '2026-06-10', // Earlier this month
      expectedDuration: '180 phút',
      startTime: '08:00',
      endTime: '11:00',
      attendees: [
        { name: 'Tôi (Cá nhân)', status: 'present', isCompanion: false },
        { name: 'Nguyễn Văn An', status: 'present', isCompanion: true },
        { name: 'Trần Thị Bình', status: 'present', isCompanion: true },
        { name: 'Vũ Minh Đức', status: 'present', isCompanion: true },
      ],
      proofFiles: [],
      notes: 'Khám sức khỏe định kỳ năm 2026.',
      createdAt: '2026-06-10T08:00:00.000Z',
    }
  ];
};
