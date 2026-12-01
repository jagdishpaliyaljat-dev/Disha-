// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => false,
  },
}));

vi.mock('@capacitor-community/admob', () => ({
  AdMob: {
    initialize: vi.fn().mockResolvedValue(undefined),
    showBanner: vi.fn().mockResolvedValue(undefined),
    hideBanner: vi.fn().mockResolvedValue(undefined),
    prepareInterstitial: vi.fn().mockResolvedValue({ adUnitId: 'test' }),
    showInterstitial: vi.fn().mockResolvedValue(undefined),
    prepareRewardVideoAd: vi.fn().mockResolvedValue({ adUnitId: 'test' }),
    showRewardVideoAd: vi.fn().mockResolvedValue(undefined),
    addListener: vi.fn().mockResolvedValue({ remove: vi.fn() }),
  },
  BannerAdPosition: {
    BOTTOM_CENTER: 'BOTTOM_CENTER',
    TOP_CENTER: 'TOP_CENTER',
  },
  BannerAdSize: {
    ADAPTIVE_BANNER: 'ADAPTIVE_BANNER',
  },
  RewardAdPluginEvents: {
    Rewarded: 'onRewarded',
  },
  MaxAdContentRating: {
    General: 'G',
    ParentalGuidance: 'PG',
    Teen: 'T',
    MatureAudience: 'MA',
  },
}));

vi.mock('../src/lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({
          single: async () => ({ data: null, error: null }),
        }),
      }),
      upsert: async () => ({ error: null }),
    }),
  },
}));

import {
  DEFAULT_ADMOB_CONFIG,
  GOOGLE_TEST_AD_UNITS,
  isUserExemptFromAds,
  getEffectiveAdUnitId,
  checkCanShowInterstitial,
  loadAdMobConfig,
  saveAdMobConfig,
  AdMobConfig,
} from '../src/utils/admobService';

describe('AdMob Service & Logic Suite', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('provides safe Google test defaults out of the box', () => {
    const config = loadAdMobConfig();
    expect(config.enabled).toBe(true);
    expect(config.testMode).toBe(true);
    expect(config.targetAudience).toBe('free_only');
    expect(config.appId).toBe(GOOGLE_TEST_AD_UNITS.appId);
    expect(config.banner.enabled).toBe(true);
    expect(config.interstitial.enabled).toBe(true);
    expect(config.rewarded.enabled).toBe(true);
  });

  it('correctly exempts VIP / Pro subscribers when targetAudience is free_only', () => {
    const config: AdMobConfig = {
      ...DEFAULT_ADMOB_CONFIG,
      targetAudience: 'free_only',
    };

    // Free user should NOT be exempt (ads show)
    expect(isUserExemptFromAds(false, config)).toBe(false);

    // VIP/Pro subscriber SHOULD be exempt (ads hidden)
    expect(isUserExemptFromAds(true, config)).toBe(true);

    // If master switch disabled, everyone is exempt (ads off)
    expect(isUserExemptFromAds(false, { ...config, enabled: false })).toBe(true);

    // If targetAudience is 'all', even VIP users are not exempt
    expect(isUserExemptFromAds(true, { ...config, targetAudience: 'all' })).toBe(false);
  });

  it('returns Google Test Ad IDs in test mode and custom IDs in production mode', () => {
    const customConfig: AdMobConfig = {
      ...DEFAULT_ADMOB_CONFIG,
      testMode: true,
      banner: {
        ...DEFAULT_ADMOB_CONFIG.banner,
        adUnitId: 'ca-app-pub-9999999999999999/1111111111',
      },
      interstitial: {
        ...DEFAULT_ADMOB_CONFIG.interstitial,
        adUnitId: 'ca-app-pub-9999999999999999/2222222222',
      },
      rewarded: {
        ...DEFAULT_ADMOB_CONFIG.rewarded,
        adUnitId: 'ca-app-pub-9999999999999999/3333333333',
      },
    };

    // Test mode MUST return Google Test IDs to prevent policy violations
    expect(getEffectiveAdUnitId('banner', customConfig)).toBe(GOOGLE_TEST_AD_UNITS.banner);
    expect(getEffectiveAdUnitId('interstitial', customConfig)).toBe(GOOGLE_TEST_AD_UNITS.interstitial);
    expect(getEffectiveAdUnitId('rewarded', customConfig)).toBe(GOOGLE_TEST_AD_UNITS.rewarded);

    // Production mode returns custom IDs
    const prodConfig: AdMobConfig = { ...customConfig, testMode: false };
    expect(getEffectiveAdUnitId('banner', prodConfig)).toBe('ca-app-pub-9999999999999999/1111111111');
    expect(getEffectiveAdUnitId('interstitial', prodConfig)).toBe('ca-app-pub-9999999999999999/2222222222');
    expect(getEffectiveAdUnitId('rewarded', prodConfig)).toBe('ca-app-pub-9999999999999999/3333333333');
  });

  it('regulates interstitial frequency and enforces cooldown periods', () => {
    const config: AdMobConfig = {
      ...DEFAULT_ADMOB_CONFIG,
      interstitial: {
        ...DEFAULT_ADMOB_CONFIG.interstitial,
        frequencyEveryNQuizzes: 2,
        cooldownSeconds: 60,
      },
    };

    const now = Date.now();
    const recentAdTime = now - 10000; // 10 seconds ago (within 60s cooldown)
    const oldAdTime = now - 70000; // 70 seconds ago (exceeded 60s cooldown)

    // Quiz count 1 (not multiple of 2) -> false
    expect(checkCanShowInterstitial(1, oldAdTime, config)).toBe(false);

    // Quiz count 2, but recent ad shown within cooldown -> false
    expect(checkCanShowInterstitial(2, recentAdTime, config)).toBe(false);

    // Quiz count 2, and cooldown expired -> true
    expect(checkCanShowInterstitial(2, oldAdTime, config)).toBe(true);

    // Quiz count 4, first time ever (lastAdTimestamp 0) -> true
    expect(checkCanShowInterstitial(4, 0, config)).toBe(true);

    // If interstitial disabled -> false
    expect(
      checkCanShowInterstitial(2, oldAdTime, {
        ...config,
        interstitial: { ...config.interstitial, enabled: false },
      })
    ).toBe(false);
  });

  it('persists and retrieves configuration in local storage', () => {
    const initial = loadAdMobConfig();
    expect(initial.testMode).toBe(true);

    const updated: AdMobConfig = {
      ...initial,
      testMode: false,
      appId: 'ca-app-pub-1234567890123456~7890123456',
    };

    saveAdMobConfig(updated);
    const loaded = loadAdMobConfig();
    expect(loaded.testMode).toBe(false);
    expect(loaded.appId).toBe('ca-app-pub-1234567890123456~7890123456');
  });
});
