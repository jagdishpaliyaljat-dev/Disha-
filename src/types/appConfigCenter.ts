/**
 * DISHA PYQ — App Configuration Center Types
 */

export type ConfigVersionStatus = 'draft' | 'scheduled' | 'published' | 'archived' | 'rolled_back';

export interface BrandingIdentityConfig {
  appName: string;
  appTagline: string;
  logoUrl: string;
  bannerFallbackUrl: string;
  supportEmail: string;
  supportPhone: string;
  whatsappUrl: string;
  privacyPolicyUrl: string;
  termsUrl: string;
  defaultLanguage: 'hi' | 'en';
  defaultTheme: 'light' | 'dark' | 'system';
}

export interface GlobalAnnouncementConfig {
  enabled: boolean;
  type: 'info' | 'warning' | 'critical' | 'success';
  title: string;
  message: string;
  actionText?: string;
  actionTab?: string;
}

export interface MaintenanceConfig {
  enabled: boolean;
  title: string;
  message: string;
  allowAdminBypass: boolean;
  allowedEmails: string[];
  estimatedEndTime?: string | null;
  contactSupportUrl?: string;
}

export interface HomeSectionItem {
  id: 'announcement_bar' | 'hero_banners' | 'vip_strip' | 'prep_overview' | 'smart_lab' | 'featured_exams' | string;
  label: string;
  enabled: boolean;
  order: number;
}

export interface HomeQuickActionItem {
  id: 'live_tests' | 'pyq_vault' | 'custom_test' | 'mistake_bank' | string;
  label: string;
  enabled: boolean;
  order: number;
}

export interface HomeScreenConfig {
  featuredExams: string[];
  sections: HomeSectionItem[];
  quickActions: HomeQuickActionItem[];
}

export interface PlatformVersionConfig {
  minSupportedVersion: string;
  latestVersion: string;
  forceUpdate: boolean;
  updateTitle: string;
  updateMessage: string;
  releaseNotes: string;
  downloadUrl: string;
}

export interface VersionControlMatrix {
  android: PlatformVersionConfig;
  web: PlatformVersionConfig;
}

export interface EmergencyKillSwitches {
  globalReadOnlyMode: boolean;
  disablePayments: boolean;
  disableAllAds: boolean;
  disableAITutor: boolean;
  disableLiveBattles: boolean;
}

export interface AppConfigurationPayload {
  versionNumber: number;
  cacheVersion: string;
  branding: BrandingIdentityConfig;
  announcement: GlobalAnnouncementConfig;
  maintenance: MaintenanceConfig;
  homeScreen: HomeScreenConfig;
  versions: VersionControlMatrix;
  killSwitches: EmergencyKillSwitches;
  updatedAt?: string;
  updatedBy?: string;
}

export interface AppConfigurationVersionRecord {
  id: string;
  versionNumber: number;
  status: ConfigVersionStatus;
  configPayload: AppConfigurationPayload;
  releaseNotes: string;
  scheduledFor?: string | null;
  isEmergencyKillSwitch: boolean;
  createdByEmail?: string | null;
  publishedByEmail?: string | null;
  publishedAt?: string | null;
  createdAt: string;
}

export interface FeatureControlItem {
  featureKey: string;
  category: string;
  titleHi: string;
  titleEn: string;
  isEnabled: boolean;
  accessLevel: 'free' | 'premium' | 'both' | 'disabled';
  dailyLimit: number | null;
  monthlyLimit: number | null;
  upgradeRequired: boolean;
  customLockMessage: string | null;
  allowedExams: string[];
  scheduledEnableAt: string | null;
  scheduledDisableAt: string | null;
  maintenanceMessage: string | null;
  featureConfig: Record<string, any>;
  sortOrder: number;
}
