/**
 * DISHA PYQ — Smart Notification Manager Types
 */

export type NotificationChannel = 'in_app' | 'web_push' | 'android_push' | 'email';

export type NotificationPriority = 'low' | 'normal' | 'high' | 'urgent';

export type CampaignStatus =
  | 'DRAFT'
  | 'SCHEDULED'
  | 'RUNNING'
  | 'PAUSED'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'EXPIRED';

export type DeepLinkScreen =
  | 'home'
  | 'revision'
  | 'live_tests'
  | 'pyq_vault'
  | 'topics'
  | 'membership'
  | 'analytics'
  | 'merit_rank'
  | 'custom_url';

export type StudentSegmentType =
  | 'all'
  | 'new_users'
  | 'active_users'
  | 'inactive_users'
  | 'free_users'
  | 'premium_users'
  | 'expiring_premium'
  | 'expired_premium'
  | 'incomplete_tests'
  | 'pending_revisions'
  | 'low_activity';

export interface SegmentFilterConfig {
  segmentType: StudentSegmentType;
  targetExam?: string;
  subjectId?: string;
  inactiveDays?: number;
}

export interface SegmentEstimateResult {
  segmentType: StudentSegmentType;
  estimatedCount: number;
  userIds: string[];
  source: 'supabase_rpc' | 'local_fallback';
}

export interface ABVariantContent {
  title?: string;
  hindiTitle?: string;
  message?: string;
  hindiMessage?: string;
  actionButtonLabel?: string;
  scheduledTimeOffsetMinutes?: number;
}

export interface NotificationCampaign {
  id: string;
  name: string;
  title: string;
  hindiTitle: string;
  message: string;
  hindiMessage: string;
  imageUrl?: string;
  category: string;
  priority: NotificationPriority;
  status: CampaignStatus;
  channels: NotificationChannel[];
  deepLinkScreen: DeepLinkScreen;
  deepLinkPayload?: Record<string, any>;
  actionButtonLabel?: string;
  targetSegment: SegmentFilterConfig;
  estimatedAudience: number;
  scheduledAt?: string;
  expiresAt?: string;
  abTestEnabled: boolean;
  abVariants?: {
    A: ABVariantContent;
    B: ABVariantContent;
  };
  sentCount: number;
  deliveredCount: number;
  failedCount: number;
  readCount: number;
  clickCount: number;
  createdBy: string;
  createdAt: string;
  updatedAt?: string;
}

export type AutomationGroup =
  | 'study_revision'
  | 'exam_prep'
  | 'membership'
  | 'engagement';

export interface NotificationAutomationRule {
  id: string;
  ruleKey: string;
  groupName: AutomationGroup;
  name: string;
  description: string;
  isEnabled: boolean;
  triggerCondition: Record<string, any>;
  scheduleTime?: string;
  cooldownHours: number;
  maxPerWeek: number;
  priority: NotificationPriority;
  templateKey?: string;
  channels: NotificationChannel[];
  lastExecutedAt?: string;
  totalTriggeredCount: number;
}

export interface NotificationTemplate {
  id: string;
  templateKey: string;
  category:
    | 'welcome'
    | 'study'
    | 'revision'
    | 'test'
    | 'exam'
    | 'offer'
    | 'membership'
    | 'payment'
    | 'achievement';
  name: string;
  titleEn: string;
  titleHi: string;
  messageEn: string;
  messageHi: string;
  variables: string[];
  defaultDeepLink: DeepLinkScreen;
  defaultActionLabel: string;
  isActive: boolean;
}

export interface GlobalNotificationConfig {
  maxPerStudentPerDay: number;
  maxPerStudentPerWeek: number;
  minGapMinutes: number;
  quietHoursEnabled: boolean;
  quietHoursStart: string; // HH:MM
  quietHoursEnd: string;   // HH:MM
  timezone: string;        // Asia/Kolkata
  batchSize: number;
  maxRetries: number;
  backoffBaseSeconds: number;
  allowTransactionalDuringQuietHours: boolean;
}

export interface StudentNotificationPreferences {
  userId?: string;
  studyReminders: boolean;
  revisionReminders: boolean;
  examAnnouncements: boolean;
  testNotifications: boolean;
  membershipAlerts: boolean;
  promotionalOffers: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
  timezone: string;
  maxPerDay: number;
  optedOutAll: boolean;
  updatedAt?: string;
}

export type DeliveryStatus =
  | 'QUEUED'
  | 'PROCESSING'
  | 'ACCEPTED_BY_PROVIDER'
  | 'DELIVERED'
  | 'FAILED'
  | 'SUPPRESSED_QUIET_HOURS'
  | 'SUPPRESSED_FREQ_CAP'
  | 'SUPPRESSED_OPT_OUT'
  | 'EXPIRED';

export interface NotificationQueueItem {
  id: string;
  campaignId?: string;
  automationRuleKey?: string;
  userId: string;
  channel: NotificationChannel;
  variantKey: 'A' | 'B';
  idempotencyKey: string;
  status: DeliveryStatus;
  payload: Record<string, any>;
  attemptCount: number;
  nextRetryAt?: string;
  errorMessage?: string;
  createdAt: string;
}

export interface ChannelCapabilityStatus {
  configured: boolean;
  label: string;
}

export interface NotificationAnalyticsSummary {
  totalSent: number;
  totalDelivered: number;
  totalFailed: number;
  totalRead: number;
  totalUnread: number;
  totalClicked: number;
  ctrPercent: number;
  activeScheduledCount: number;
  pendingCampaignsCount: number;
  dailyTrend: Array<{
    date: string;
    sent: number;
    delivered: number;
    read: number;
    clicked: number;
  }>;
  channelStats: Record<
    NotificationChannel,
    { sent: number; delivered: number; failed: number }
  >;
}

export interface NotificationAIRecommendation {
  id: string;
  type: 'timing' | 'segment' | 'content' | 'repetition' | 'low_engagement';
  severity: 'info' | 'warning' | 'opportunity';
  title: string;
  description: string;
  suggestedAction?: {
    campaignName?: string;
    hindiTitle?: string;
    hindiMessage?: string;
    segmentType?: StudentSegmentType;
    deepLinkScreen?: DeepLinkScreen;
  };
  requiresAdminApproval: true; // Always human-in-the-loop
}

export type NotificationAdminRole =
  | 'super_admin'
  | 'admin'
  | 'content_manager'
  | 'support';
