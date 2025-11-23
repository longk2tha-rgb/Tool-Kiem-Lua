export enum UserRole {
  FREE = 'FREE',
  PAID = 'PAID',
  UNLIMITED = 'UNLIMITED'
}

export interface User {
  email: string; // Changed from phone to email
  name: string;  // Added Full Name
  passwordHash: string; // Simplified for frontend demo
  credits: number;
  role: UserRole;
  unlimitedExpiry?: number; // Timestamp
}

export interface ExtractResult {
  docNumber: string; // Số ký hiệu văn bản
  date: string;      // Ngày, tháng văn bản
  title: string;     // Tên loại và trích dẫn
  pageNumber?: string; // Tờ số (Voice)
}

export interface HistoryItem {
  id: string;
  timestamp: number;
  type: 'SCAN_CAMERA' | 'SCAN_FILE' | 'PAYMENT';
  status: 'SUCCESS' | 'FAILED';
  details: string;
}

export interface PaymentPackage {
  id: number;
  amount: number;
  credits: number | 'UNLIMITED';
  label: string;
  durationDays?: number;
}