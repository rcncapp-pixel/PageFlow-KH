export type PagePlatform = 'Facebook' | 'TikTok' | 'Instagram' | 'Telegram';

export type AppUserRole = 'admin' | 'manager' | 'staff';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: AppUserRole;
  staffId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StaffMember {
  id: string;
  name: string;
  role: string;
  phone: string;
  status: 'active' | 'off';
  assignedUid?: string;
  createdByUid?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface SalesPage {
  id: string;
  name: string;
  platform: PagePlatform;
  staffId: string;
  assignedUid?: string;
  category: string;
  isActive: boolean;
  createdByUid?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface DailyPageMetric {
  id: string;
  batchId?: string; // Groups multiple Pages submitted together as one Album
  date: string; // YYYY-MM-DD
  staffId: string;
  pageId: string;
  createdByUid?: string;
  botAbandonedCount: number; // អតិថិជនចុចឆាតបតចោលចំនួន
  customerRepliedCount: number; // អតិថិជនតបឆាតចំនួន
  customerNoReplyCount: number; // អតិថិជនមិនតបឆាតចំនួន
  staffSlowReplyCount: number; // បុគ្គលិកតបឆាតយឺតជាមួយអតិថិជនចំនួន
  commentImagePostedCount: number; // បុគ្គលិកបានផុស Comment រូបភាពក្នុង Page ចំនួន
  commentImageNotPostedCount: number; // មិនបានផុស Comment រូបភាពក្នុង Page ចំនួន
  note: string;
  createdAt?: string;
  updatedAt: string;
}

export type TelegramAutoMode = 'combined' | 'per_staff';

export interface TelegramAutoScheduleConfig {
  enabled: boolean;
  sendTime: string; // HH:MM in Asia/Phnom_Penh
  mode: TelegramAutoMode;
  scale: 2 | 3;
  sendOnSubmit: boolean;
  skipIfEmpty: boolean;
  lastSentDate?: string;
  lastSentAt?: string;
  lastSentSummary?: string;
  updatedByUid?: string;
}

export interface StoreData {
  staff: StaffMember[];
  pages: SalesPage[];
  entries: DailyPageMetric[];
  telegramAutoConfig?: TelegramAutoScheduleConfig;
}

export type ServerEvent =
  | { type: 'sync:init'; payload: StoreData & { activeClients: number } }
  | { type: 'presence:count'; payload: { count: number } }
  | { type: 'entry:created'; payload: DailyPageMetric }
  | { type: 'entries:batch_created'; payload: DailyPageMetric[] }
  | { type: 'entry:updated'; payload: DailyPageMetric }
  | { type: 'entry:deleted'; payload: { id: string } }
  | { type: 'staff:created'; payload: StaffMember }
  | { type: 'staff:updated'; payload: StaffMember }
  | { type: 'staff:deleted'; payload: { id: string } }
  | { type: 'page:created'; payload: SalesPage }
  | { type: 'page:updated'; payload: SalesPage }
  | { type: 'page:deleted'; payload: { id: string } }
  | { type: 'telegram:config_updated'; payload: TelegramAutoScheduleConfig };
