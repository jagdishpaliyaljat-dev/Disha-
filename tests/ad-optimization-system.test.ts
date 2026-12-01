import { describe, it, expect, beforeEach } from 'vitest';
import {
  getAdminAdMobPermissions,
  shouldSuppressAdsForStudentContext,
  fetchAdMobConfigVersions,
  saveVersionedAdMobConfig,
  rollbackAdMobConfigVersion,
  fetchAdMobExperiments,
  saveAdMobExperiment,
  approveExperimentWinner,
  rollbackExperiment,
  assignStudentExperimentVariant,
  evaluateAndFetchSmartAlerts,
  updateSmartAlertStatus,
  fetchAdvancedAdOptimizationAnalytics,
  resetAdOptimizationStateForTesting,
} from '../src/services/payment/adOptimizationService';
import {
  loadAdMobConfig,
  canShowAdOnScreen,
  resetAdMobStateForTesting,
  GOOGLE_TEST_AD_UNITS,
} from '../src/utils/admobService';

describe('DISHA PYQ – Advanced Ad Monetization Optimization System', () => {
  beforeEach(() => {
    if (typeof localStorage !== 'undefined') {
      localStorage.clear();
    }
    resetAdMobStateForTesting();
    resetAdOptimizationStateForTesting();
  });

  // ==========================================================================
  // 1. Admin RBAC Permissions
  // ==========================================================================
  describe('1. Role-Based Access Control (RBAC)', () => {
    it('should grant full permissions to super_admin', () => {
      const p = getAdminAdMobPermissions('super_admin');
      expect(p.canViewAnalytics).toBe(true);
      expect(p.canEditPlacements).toBe(true);
      expect(p.canEditUnitIds).toBe(true);
      expect(p.canTriggerKillSwitch).toBe(true);
      expect(p.canRollbackConfig).toBe(true);
    });

    it('should restrict ad unit modifications for monetization_manager while allowing optimization', () => {
      const p = getAdminAdMobPermissions('monetization_manager');
      expect(p.canViewAnalytics).toBe(true);
      expect(p.canEditPlacements).toBe(true);
      expect(p.canEditFrequency).toBe(true);
      expect(p.canManageExperiments).toBe(true);
      expect(p.canEditUnitIds).toBe(false);
    });

    it('should give read-only analytics access to analyst and block all edits', () => {
      const p = getAdminAdMobPermissions('analyst');
      expect(p.canViewAnalytics).toBe(true);
      expect(p.canEditPlacements).toBe(false);
      expect(p.canManageExperiments).toBe(false);
    });

    it('should block support role from viewing financials or editing ads', () => {
      const p = getAdminAdMobPermissions('support');
      expect(p.canViewAnalytics).toBe(false);
      expect(p.canEditUnitIds).toBe(false);
      expect(p.canTriggerKillSwitch).toBe(false);
    });
  });

  // ==========================================================================
  // 2. Student Experience Protection Guardrails
  // ==========================================================================
  describe('2. Student Experience & Exam Integrity Protection', () => {
    it('should suppress ads during active tests, submissions, result processing, or checkout', () => {
      expect(shouldSuppressAdsForStudentContext({ isInActiveTest: true })).toBe(true);
      expect(shouldSuppressAdsForStudentContext({ isSubmittingTest: true })).toBe(true);
      expect(shouldSuppressAdsForStudentContext({ isProcessingResult: true })).toBe(true);
      expect(shouldSuppressAdsForStudentContext({ isOnCheckoutOrPayment: true })).toBe(true);
      expect(shouldSuppressAdsForStudentContext({ isLowMemoryDevice: true })).toBe(true);
      expect(shouldSuppressAdsForStudentContext({})).toBe(false);

      // Verify runtime canShowAdOnScreen strictly respects checkout & submission
      expect(canShowAdOnScreen('home', 'banner', false, { isOnCheckout: true })).toBe(false);
      expect(canShowAdOnScreen('test_result', 'interstitial', false, { isSubmittingTest: true })).toBe(false);
      expect(canShowAdOnScreen('test_result', 'interstitial', false, { isProcessingResult: true })).toBe(false);
    });
  });

  // ==========================================================================
  // 3. Configuration Versioning & Instant Rollback
  // ==========================================================================
  describe('3. Configuration Versioning & Rollback', () => {
    it('should save versioned snapshots, reject unauthorized edits, and support rollback', async () => {
      const baseCfg = loadAdMobConfig();

      // Unauthorized role rejection
      const denyRes = await saveVersionedAdMobConfig(baseCfg, 'Try unauthorized edit', 'analyst@disha.com', 'analyst');
      expect(denyRes.success).toBe(false);

      // Authorized save v2
      const updatedCfg = {
        ...baseCfg,
        frequencyControl: {
          ...baseCfg.frequencyControl,
          minInterstitialIntervalSeconds: 240,
        },
      };
      const saveV2 = await saveVersionedAdMobConfig(updatedCfg, 'Increase cooldown to 240s', 'admin@disha.com', 'super_admin');
      expect(saveV2.success).toBe(true);
      expect(saveV2.versionNumber).toBeGreaterThanOrEqual(1);

      // Authorized save v3
      const updatedCfg3 = {
        ...updatedCfg,
        frequencyControl: {
          ...updatedCfg.frequencyControl,
          minInterstitialIntervalSeconds: 300,
        },
      };
      const saveV3 = await saveVersionedAdMobConfig(updatedCfg3, 'Increase cooldown to 300s', 'admin@disha.com', 'super_admin');
      expect(saveV3.success).toBe(true);

      const versions = await fetchAdMobConfigVersions();
      expect(versions.length).toBeGreaterThanOrEqual(2);

      // Rollback to prior version (240s)
      const targetV2 = versions.find((v) => v.configSnapshot.frequencyControl.minInterstitialIntervalSeconds === 240);
      expect(targetV2).toBeDefined();
      const rb = await rollbackAdMobConfigVersion(targetV2!.id, 'admin@disha.com', 'super_admin');
      expect(rb.success).toBe(true);

      const reloaded = loadAdMobConfig();
      expect(reloaded.frequencyControl.minInterstitialIntervalSeconds).toBe(240);
    });
  });

  // ==========================================================================
  // 4. Ad Performance A/B Experiments
  // ==========================================================================
  describe('4. A/B Performance Experiments Engine', () => {
    it('should create experiments, deterministically bucket students, promote winners, and allow rollback', async () => {
      const createRes = await saveAdMobExperiment(
        {
          name: 'Result Cooldown Optimization',
          hypothesis: '150s improves fill rate without student dropoff',
          experimentType: 'frequency',
          trafficSplitPercent: 50,
          variantAConfig: { frequencyControl: { minInterstitialIntervalSeconds: 180 } },
          variantBConfig: { frequencyControl: { minInterstitialIntervalSeconds: 150 } },
        },
        'manager@disha.com',
        'monetization_manager'
      );

      expect(createRes.success).toBe(true);
      expect(createRes.experiment).toBeDefined();
      const exp = createRes.experiment!;

      // Deterministic bucketing: same userId gets same variant every time
      const b1 = assignStudentExperimentVariant('student_alpha_99', exp);
      const b2 = assignStudentExperimentVariant('student_alpha_99', exp);
      expect(b1).toBe(b2);
      expect(['A', 'B']).toContain(b1);

      // Promote Winner B
      const promoteRes = await approveExperimentWinner(exp.id, 'B', 'manager@disha.com', 'monetization_manager');
      expect(promoteRes.success).toBe(true);

      // Verify live config now reflects Variant B (150s)
      const activeCfg = loadAdMobConfig();
      expect(activeCfg.frequencyControl.minInterstitialIntervalSeconds).toBe(150);

      // Test Rollback on separate experiment
      const exp2 = await saveAdMobExperiment(
        {
          name: 'Native Spacing Test',
          hypothesis: 'Test rollback flow',
          experimentType: 'format',
        },
        'super@disha.com',
        'super_admin'
      );
      const rbRes = await rollbackExperiment(exp2.experiment!.id, 'super@disha.com', 'super_admin');
      expect(rbRes.success).toBe(true);

      const allExps = await fetchAdMobExperiments();
      const rolled = allExps.find((e) => e.id === exp2.experiment!.id);
      expect(rolled?.status).toBe('ROLLED_BACK');
    });
  });

  // ==========================================================================
  // 5. Smart Anomaly Alerts Sentinel
  // ==========================================================================
  describe('5. Smart Ad Anomaly Alerts', () => {
    it('should detect Production Mode with Test Ad Units and policy misconfigurations', async () => {
      const brokenCfg = {
        ...loadAdMobConfig(),
        testMode: false, // Production mode enabled
        appId: GOOGLE_TEST_AD_UNITS.appId, // Still using Google Sample ID!
        frequencyControl: {
          ...loadAdMobConfig().frequencyControl,
          suppressOnCheckout: false, // Unsafe checkout ad rule
        },
      };

      const alerts = await evaluateAndFetchSmartAlerts(brokenCfg);
      expect(alerts.length).toBeGreaterThanOrEqual(2);

      const cfgErr = alerts.find((a) => a.alertType === 'CONFIG_ERROR');
      expect(cfgErr).toBeDefined();
      expect(cfgErr?.severity).toBe('CRITICAL');

      const policyErr = alerts.find((a) => a.alertType === 'POLICY_WARNING');
      expect(policyErr).toBeDefined();

      // Acknowledge & Resolve alert
      await updateSmartAlertStatus(cfgErr!.id, 'RESOLVED', 'admin@disha.com');
      const rechecked = await evaluateAndFetchSmartAlerts(brokenCfg);
      const updated = rechecked.find((a) => a.id === cfgErr!.id);
      expect(updated?.status).toBe('RESOLVED');
    });
  });

  // ==========================================================================
  // 6. Advanced Analytics & Revenue Forecast
  // ==========================================================================
  describe('6. Advanced Optimization Analytics & Forecasting', () => {
    it('should return clean non-fabricated metrics structure and labeled forecast', async () => {
      const summary = await fetchAdvancedAdOptimizationAnalytics(7);
      expect(Array.isArray(summary.placementBreakdown)).toBe(true);
      expect(summary.telemetryTotals.totalRequests).toBeGreaterThanOrEqual(0);
      expect(summary.telemetryTotals.fillRatePercent).toBeGreaterThanOrEqual(0);
      expect(summary.userDistribution.freeRatioPercent).toBeGreaterThanOrEqual(0);
      expect(summary.userDistribution.estimatedArpuFreeInr).toBeGreaterThanOrEqual(0);
      expect(summary.forecast.next7DaysEstimatedInr).toBeGreaterThanOrEqual(0);
      expect(summary.forecast.next30DaysEstimatedInr).toBeGreaterThanOrEqual(0);
      expect(summary.forecast.methodologyLabel.length).toBeGreaterThan(0);
    });
  });
});
