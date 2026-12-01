import { describe, it, expect, beforeEach } from 'vitest';
import {
  DEFAULT_APP_CONFIGURATION,
  validateAppConfiguration,
  saveOrPublishAppConfiguration,
  rollbackAppConfigurationVersion,
  toggleEmergencyKillSwitch,
  fetchConfigurationVersions,
  evaluateEffectiveFeatureAccess,
  getLocalLiveConfiguration,
  invalidateConfigCache,
} from '../src/services/admin/appConfigCenterService';
import {
  hasCrmPermission,
  maskEmail,
  maskPhone,
  manageStudentMembership,
  executeStudentAccountControl,
  saveStudentEntitlementOverride,
  exportStudentDataBundle,
  createSupportTicket,
  replyToSupportTicket,
  fetchTicketMessages,
  computeResolutionMinutes,
  triggerCrmEngagementReminder,
} from '../src/services/admin/studentCrmService';
import { checkAppUpdateStatus } from '../src/utils/versionUtils';
import { saveStudentNotificationPreferences } from '../src/services/notifications/smartNotificationService';
import type { FeatureControlItem } from '../src/types/appConfigCenter';

describe('DISHA PYQ — App Configuration Center + Student CRM Suite', () => {
  beforeEach(() => {
    invalidateConfigCache(DEFAULT_APP_CONFIGURATION);
  });

  it('1. validates configuration URLs and semver versions strictly (blocks XSS schemes)', () => {
    const validRes = validateAppConfiguration(DEFAULT_APP_CONFIGURATION);
    expect(validRes.valid).toBe(true);

    const invalid = {
      ...DEFAULT_APP_CONFIGURATION,
      branding: {
        ...DEFAULT_APP_CONFIGURATION.branding,
        privacyPolicyUrl: 'javascript:alert(1)',
      },
      versions: {
        ...DEFAULT_APP_CONFIGURATION.versions,
        android: {
          ...DEFAULT_APP_CONFIGURATION.versions.android,
          minSupportedVersion: 'bad-ver',
        },
      },
    };
    const badRes = validateAppConfiguration(invalid);
    expect(badRes.valid).toBe(false);
    expect(badRes.errors.length).toBeGreaterThanOrEqual(2);
  });

  it('2. supports Draft -> Publish -> Version History -> Rollback with cache invalidation', async () => {
    const v2Draft = {
      ...DEFAULT_APP_CONFIGURATION,
      branding: { ...DEFAULT_APP_CONFIGURATION.branding, appName: 'Disha PYQ v2 Beta' },
    };
    const pub1 = await saveOrPublishAppConfiguration({
      mode: 'publish',
      config: v2Draft,
      releaseNotes: 'Published v2',
      actorEmail: 'superadmin@disha.app',
    });
    expect(pub1.success).toBe(true);
    expect(getLocalLiveConfiguration().branding.appName).toBe('Disha PYQ v2 Beta');

    const v3Draft = {
      ...pub1.config!,
      branding: { ...pub1.config!.branding, appName: 'Disha PYQ v3' },
    };
    const pub2 = await saveOrPublishAppConfiguration({
      mode: 'publish',
      config: v3Draft,
      releaseNotes: 'Published v3',
      actorEmail: 'superadmin@disha.app',
    });
    expect(pub2.success).toBe(true);
    expect(getLocalLiveConfiguration().branding.appName).toBe('Disha PYQ v3');

    const versions = await fetchConfigurationVersions();
    const targetV2 = versions.find((v) => v.configPayload.branding.appName === 'Disha PYQ v2 Beta');
    expect(targetV2).toBeDefined();

    const rb = await rollbackAppConfigurationVersion(targetV2!.id, 'Reverting v3 test regression', 'superadmin@disha.app');
    expect(rb.success).toBe(true);
    expect(getLocalLiveConfiguration().branding.appName).toBe('Disha PYQ v2 Beta');
  });

  it('3. enforces separate Android & Web version policies and emergency kill switches', async () => {
    const centerVersions = {
      android: { ...DEFAULT_APP_CONFIGURATION.versions.android, minSupportedVersion: '2.0.0', latestVersion: '2.1.0', forceUpdate: true },
      web: { ...DEFAULT_APP_CONFIGURATION.versions.web, minSupportedVersion: '1.0.0', latestVersion: '1.0.102', forceUpdate: false },
    };
    const androidCheck = checkAppUpdateStatus('1.0.102', undefined, 'android', centerVersions);
    const webCheck = checkAppUpdateStatus('1.0.102', undefined, 'web', centerVersions);

    expect(androidCheck.status).toBe('FORCE_UPDATE_REQUIRED');
    expect(androidCheck.isHardLock).toBe(true);
    expect(webCheck.status).toBe('UP_TO_DATE');

    const ks = await toggleEmergencyKillSwitch('maintenance_mode', true, 'DB Upgrade', 'Scheduled upgrade window');
    expect(ks.success).toBe(true);
    expect(getLocalLiveConfiguration().maintenance.enabled).toBe(true);
  });

  it('4. enforces Shared Rule: globally disabled feature CANNOT be bypassed by VIP or individual grant override', () => {
    const disabledFeature: FeatureControlItem = {
      featureKey: 'mock_tests',
      category: 'tests',
      titleHi: 'मॉक टेस्ट',
      titleEn: 'Mock Test',
      isEnabled: false,
      accessLevel: 'premium',
      dailyLimit: 0,
      monthlyLimit: 0,
      upgradeRequired: true,
      customLockMessage: null,
      allowedExams: [],
      scheduledEnableAt: null,
      scheduledDisableAt: null,
      maintenanceMessage: 'Mock engine paused globally',
      featureConfig: {},
      sortOrder: 3,
    };

    const vipWithOverride = evaluateEffectiveFeatureAccess(disabledFeature, {
      userProfile: { id: 'stu1', name: 'VIP Student', email: 'vip@student.in', role: 'student', isPremium: true, createdAt: '' },
      studentOverride: {
        id: 'ov1',
        featureKey: 'mock_tests',
        overrideType: 'grant',
        customDailyLimit: null,
        customMonthlyLimit: null,
        expiresAt: null,
        reason: 'Manual VIP override',
        grantedByEmail: 'admin@disha.app',
        isActive: true,
        createdAt: '',
      },
    });

    expect(vipWithOverride.allowed).toBe(false);
    expect(vipWithOverride.reason).toBe('globally_disabled');

    // Exam-wise & scheduled & revoke override checks when enabled
    const rasOnlyFeature: FeatureControlItem = {
      ...disabledFeature,
      featureKey: 'pyq_practice',
      isEnabled: true,
      accessLevel: 'free',
      allowedExams: ['RPSC RAS'],
    };
    expect(evaluateEffectiveFeatureAccess(rasOnlyFeature, { examName: 'RPSC RAS' }).allowed).toBe(true);
    expect(evaluateEffectiveFeatureAccess(rasOnlyFeature, { examName: 'CET' }).allowed).toBe(false);

    const revokedAccess = evaluateEffectiveFeatureAccess(rasOnlyFeature, {
      examName: 'RPSC RAS',
      studentOverride: {
        id: 'ov2',
        featureKey: 'mock_tests',
        overrideType: 'revoke',
        customDailyLimit: null,
        customMonthlyLimit: null,
        expiresAt: null,
        reason: 'Suspicious activity lock',
        grantedByEmail: 'admin@disha.app',
        isActive: true,
        createdAt: '',
      },
    });
    expect(revokedAccess.allowed).toBe(false);
    expect(revokedAccess.reason).toBe('admin_override_revoked');
  });

  it('5. masks PII cleanly and enforces multi-role RBAC matrix on CRM & Config operations', async () => {
    expect(maskEmail('rahulsharma@gmail.com')).toBe('ra***@gmail.com');
    expect(maskPhone('+919876543210')).toBe('*********3210');

    expect(hasCrmPermission('readonly_analyst', 'view_student_data')).toBe(true);
    expect(hasCrmPermission('readonly_analyst', 'view_pii')).toBe(false);
    expect(hasCrmPermission('readonly_analyst', 'export_sensitive_data')).toBe(false);
    expect(hasCrmPermission('student_support', 'manage_support_tickets')).toBe(true);
    expect(hasCrmPermission('student_support', 'manage_memberships')).toBe(false);
    expect(hasCrmPermission('finance_manager', 'manage_memberships')).toBe(true);
    expect(hasCrmPermission('finance_manager', 'publish_global_changes')).toBe(false);
    expect(hasCrmPermission('content_manager', 'manage_configurations')).toBe(true);
    expect(hasCrmPermission('content_manager', 'publish_global_changes')).toBe(false);

    const unauthExport = await exportStudentDataBundle('stu1', 'Test', 'readonly_analyst');
    expect(unauthExport.success).toBe(false);

    const unauthControl = await executeStudentAccountControl({
      operation: 'deactivate',
      targetUserId: 'stu1',
      reason: 'Testing block',
      role: 'finance_manager',
    });
    expect(unauthControl.success).toBe(false);

    const noReasonMembership = await manageStudentMembership({
      operation: 'grant',
      targetUserId: 'stu1',
      planId: 'monthly',
      days: 30,
      reason: '',
      role: 'finance_manager',
    });
    expect(noReasonMembership.success).toBe(false);

    const validMembership = await manageStudentMembership({
      operation: 'grant',
      targetUserId: 'stu1',
      planId: 'monthly',
      days: 30,
      reason: 'Scholarship winner grant',
      role: 'finance_manager',
    });
    expect(validMembership.success).toBe(true);
  });

  it('6. prevents enabling per-student grant override for globally disabled feature via CRM helper', async () => {
    const blockedRes = await saveStudentEntitlementOverride({
      targetUserId: 'stu1',
      feature: {
        featureKey: 'live_battle',
        category: 'battle',
        titleHi: 'लाइव बैटल',
        titleEn: 'Live Battle',
        isEnabled: false,
        accessLevel: 'disabled',
        dailyLimit: 0,
        monthlyLimit: 0,
        upgradeRequired: false,
        customLockMessage: null,
        allowedExams: [],
        scheduledEnableAt: null,
        scheduledDisableAt: null,
        maintenanceMessage: null,
        featureConfig: {},
        sortOrder: 5,
      },
      overrideType: 'grant',
      reason: 'Try to bypass global disable',
      role: 'super_admin',
    });
    expect(blockedRes.success).toBe(false);
    expect(blockedRes.error).toContain('Global policy block');
  });

  it('7. manages Support Desk tickets, internal notes, student replies and resolution SLA', async () => {
    const created = await createSupportTicket({
      userId: 'stu1',
      userEmail: 'aspirant@example.com',
      category: 'payment',
      priority: 'high',
      subject: 'Cashfree order status inquiry',
      description: 'Paid via UPI app, checking sync',
      role: 'student_support',
    });
    expect(created.success).toBe(true);
    const ticketId = created.ticket!.id;

    const noteRes = await replyToSupportTicket({
      ticketId,
      message: 'Verified Cashfree webhook pending retry',
      isInternalNote: true,
      role: 'student_support',
    });
    expect(noteRes.success).toBe(true);

    const replyRes = await replyToSupportTicket({
      ticketId,
      message: 'Your verified payment has been reconciled.',
      isInternalNote: false,
      nextStatus: 'resolved',
      role: 'student_support',
    });
    expect(replyRes.success).toBe(true);

    const msgs = await fetchTicketMessages(ticketId);
    expect(msgs.length).toBe(2);
    expect(msgs[0].isInternalNote).toBe(true);
    expect(msgs[1].isInternalNote).toBe(false);

    expect(computeResolutionMinutes('2026-12-01T10:00:00Z', '2026-12-01T10:45:00Z')).toBe(45);
  });

  it('8. enforces quiet hours and opt-out rules on CRM Engagement Automation triggers', async () => {
    await saveStudentNotificationPreferences('stu_opt', {
      studyReminders: true,
      revisionReminders: true,
      examAnnouncements: true,
      testNotifications: true,
      membershipAlerts: true,
      promotionalOffers: false,
      quietHoursStart: '22:00',
      quietHoursEnd: '06:30',
      timezone: 'Asia/Kolkata',
      maxPerDay: 4,
      optedOutAll: true,
    });

    const suppressedOptOut = await triggerCrmEngagementReminder({
      studentId: 'stu_opt',
      triggerType: 'inactive_reminder',
      title: 'Come back',
      message: 'Practice today',
      now: new Date('2026-12-01T05:00:00Z'), // 10:30 IST daytime
    });
    expect(suppressedOptOut.delivered).toBe(false);

    // Reset opt-out and verify Quiet Hours (23:30 IST = 18:00 UTC)
    await saveStudentNotificationPreferences('stu_opt', {
      studyReminders: true,
      revisionReminders: true,
      examAnnouncements: true,
      testNotifications: true,
      membershipAlerts: true,
      promotionalOffers: true,
      quietHoursStart: '22:00',
      quietHoursEnd: '06:30',
      timezone: 'Asia/Kolkata',
      maxPerDay: 4,
      optedOutAll: false,
    });

    const suppressedQuiet = await triggerCrmEngagementReminder({
      studentId: 'stu_opt',
      triggerType: 'daily_practice_reminder',
      title: 'Night reminder',
      message: 'Should be blocked during quiet hours',
      now: new Date('2026-12-01T18:00:00Z'), // 23:30 IST
    });
    expect(suppressedQuiet.delivered).toBe(false);
  });
});
