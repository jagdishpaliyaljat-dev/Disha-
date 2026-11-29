/**
 * Centralized Google AdMob Service & Remote Control System
 *
 * Manages Google AdMob initialization, banner ads, interstitial frequency capping,
 * rewarded video ads, VIP/Pro ad exemptions, and 2-way cloud sync with Supabase.
 */

import { Capacitor } from '@capacitor/core';
import {
  AdMob,
  BannerAdPosition,
  BannerAdSize,
  BannerAdPluginEvents,
  InterstitialAdPluginEvents,
  RewardAdPluginEvents,
  AdMobRewardItem,
} from '@capacitor-community/admob';
import { supabase } from '../lib/supabase';

export interface BannerConfig {
  enabled: boolean;
  adUnitId: string;
  position: 'BOTTOM_CENTER' | 'TOP_CENTER';
  showOnHome: boolean;
  showOnResults: boolean;
}

export interface InterstitialConfig {
  enabled: boolean;
  adUnitId: string;
  frequencyEveryNQuizzes: number;
  cooldownSeconds: number;
}

export interface RewardedConfig {
  enabled: boolean;
  adUnitId: string;
  rewardDoubtsCount: number;
}

export interface AppOpenConfig {
  enabled: boolean;
  adUnitId: string;
  cooldownHours: number;
  showOnColdStart?: boolean;
  showOnResume?: boolean;
}

export interface PdfRewardedConfig {
  enabled: boolean;
  adUnitId: string;
}

export interface NativeInFeedConfig {
  enabled: boolean;
  adUnitId: string;
  feedInterval: number;
  showInTopics: boolean;
  showInChapters: boolean;
}

export interface AdMobConfig {
  enabled: boolean;
  testMode: boolean;
  appId: string;
  targetAudience: 'free_only' | 'all';
  banner: BannerConfig;
  interstitial: InterstitialConfig;
  rewarded: RewardedConfig;
  appOpen: AppOpenConfig;
  pdfRewarded: PdfRewardedConfig;
  nativeInFeed: NativeInFeedConfig;
  lastUpdated: string;
  updatedBy?: string;
}

/**
 * Official Google Sample / Test Ad Unit IDs (Android)
 * Guaranteed to never cause policy violations or account bans during development.
 */
export const GOOGLE_TEST_AD_UNITS = {
  appId: 'ca-app-pub-3940256099942544~3347511713',
  banner: 'ca-app-pub-3940256099942544/6300978111',
  interstitial: 'ca-app-pub-3940256099942544/1033173712',
  rewarded: 'ca-app-pub-3940256099942544/5224354917',
  appOpen: 'ca-app-pub-3940256099942544/9257395921',
  native: 'ca-app-pub-3940256099942544/2247696110',
} as const;

export const DEFAULT_ADMOB_CONFIG: AdMobConfig = {
  enabled: true,
  testMode: true,
  appId: GOOGLE_TEST_AD_UNITS.appId,
  targetAudience: 'free_only',
  banner: {
    enabled: true,
    adUnitId: GOOGLE_TEST_AD_UNITS.banner,
    position: 'BOTTOM_CENTER',
    showOnHome: true,
    showOnResults: true,
  },
  interstitial: {
    enabled: true,
    adUnitId: GOOGLE_TEST_AD_UNITS.interstitial,
    frequencyEveryNQuizzes: 2,
    cooldownSeconds: 180,
  },
  rewarded: {
    enabled: true,
    adUnitId: GOOGLE_TEST_AD_UNITS.rewarded,
    rewardDoubtsCount: 5,
  },
  appOpen: {
    enabled: true,
    adUnitId: GOOGLE_TEST_AD_UNITS.appOpen,
    cooldownHours: 4,
    showOnColdStart: true,
    showOnResume: true,
  },
  pdfRewarded: {
    enabled: true,
    adUnitId: GOOGLE_TEST_AD_UNITS.rewarded,
  },
  nativeInFeed: {
    enabled: true,
    adUnitId: GOOGLE_TEST_AD_UNITS.native,
    feedInterval: 6,
    showInTopics: true,
    showInChapters: true,
  },
  lastUpdated: '2026-11-29T00:00:00.000Z',
  updatedBy: 'System Default',
};

const ADMOB_STORAGE_KEY = 'disha_admob_config_v1';
const ADMOB_EVENT_KEY = 'disha_admob_config_changed';

// In-memory runtime state
let currentConfig: AdMobConfig = { ...DEFAULT_ADMOB_CONFIG };
let isInitialized = false;
let isBannerActive = false;
let completedQuizCounter = 0;
let lastInterstitialShownAt = 0;
let lastAppOpenShownAt = 0;
const subscribers = new Set<(cfg: AdMobConfig) => void>();

/**
 * Determines whether a user is exempt from seeing ads (e.g. VIP/Pro subscribers or global ad toggle OFF).
 */
export function isUserExemptFromAds(isProOrVipUser: boolean, config: AdMobConfig = currentConfig): boolean {
  if (!config.enabled) return true;
  if (config.targetAudience === 'free_only' && isProOrVipUser) return true;
  return false;
}

/**
 * Returns the effective Ad Unit ID based on whether Test Mode is active.
 */
export function getEffectiveAdUnitId(
  format: 'banner' | 'interstitial' | 'rewarded' | 'appOpen' | 'native',
  config: AdMobConfig = currentConfig
): string {
  if (config.testMode) {
    return GOOGLE_TEST_AD_UNITS[format];
  }
  if (format === 'appOpen') return config.appOpen?.adUnitId || GOOGLE_TEST_AD_UNITS.appOpen;
  if (format === 'native') return config.nativeInFeed?.adUnitId || GOOGLE_TEST_AD_UNITS.native;
  return config[format]?.adUnitId || GOOGLE_TEST_AD_UNITS[format];
}

/**
 * Checks whether an App Open ad can be shown based on cooldown hours.
 */
export function checkCanShowAppOpen(
  lastAppOpenTime: number = lastAppOpenShownAt,
  config: AdMobConfig = currentConfig
): boolean {
  if (!config.enabled || !config.appOpen?.enabled) return false;
  if (lastAppOpenTime === 0) return true;
  const cooldownMs = (config.appOpen.cooldownHours || 4) * 60 * 60 * 1000;
  return Date.now() - lastAppOpenTime >= cooldownMs;
}

/**
 * Checks whether an interstitial ad is eligible to be shown.
 */
export function checkCanShowInterstitial(
  quizCounter: number,
  lastAdTimestamp: number,
  config: AdMobConfig = currentConfig
): boolean {
  if (!config.enabled || !config.interstitial.enabled) return false;
  const freq = Math.max(1, config.interstitial.frequencyEveryNQuizzes);
  if (quizCounter % freq !== 0) return false;

  const elapsedSeconds = (Date.now() - lastAdTimestamp) / 1000;
  return elapsedSeconds >= config.interstitial.cooldownSeconds;
}

/**
 * Loads AdMob configuration from persistent local storage.
 */
export function loadAdMobConfig(): AdMobConfig {
  if (typeof localStorage === 'undefined') return { ...DEFAULT_ADMOB_CONFIG };
  try {
    const raw = localStorage.getItem(ADMOB_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      currentConfig = {
        ...DEFAULT_ADMOB_CONFIG,
        ...parsed,
        banner: { ...DEFAULT_ADMOB_CONFIG.banner, ...(parsed.banner || {}) },
        interstitial: { ...DEFAULT_ADMOB_CONFIG.interstitial, ...(parsed.interstitial || {}) },
        rewarded: { ...DEFAULT_ADMOB_CONFIG.rewarded, ...(parsed.rewarded || {}) },
        appOpen: { ...DEFAULT_ADMOB_CONFIG.appOpen, ...(parsed.appOpen || {}) },
        pdfRewarded: { ...DEFAULT_ADMOB_CONFIG.pdfRewarded, ...(parsed.pdfRewarded || {}) },
        nativeInFeed: { ...DEFAULT_ADMOB_CONFIG.nativeInFeed, ...(parsed.nativeInFeed || {}) },
      };
      return currentConfig;
    }
  } catch (err) {
    console.warn('Failed to parse cached AdMob config:', err);
  }
  currentConfig = { ...DEFAULT_ADMOB_CONFIG };
  return currentConfig;
}

/**
 * Saves AdMob configuration locally and broadcasts change event.
 */
export function saveAdMobConfig(newConfig: AdMobConfig): void {
  currentConfig = {
    ...newConfig,
    lastUpdated: new Date().toISOString(),
  };

  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(ADMOB_STORAGE_KEY, JSON.stringify(currentConfig));
    } catch (err) {
      console.warn('Failed to persist AdMob config:', err);
    }
  }

  notifySubscribers();

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(ADMOB_EVENT_KEY, { detail: currentConfig }));
  }
}

/**
 * Subscribes to runtime AdMob config updates.
 */
export function subscribeToAdMobConfig(listener: (cfg: AdMobConfig) => void): () => void {
  subscribers.add(listener);
  listener(currentConfig);
  return () => {
    subscribers.delete(listener);
  };
}

function notifySubscribers() {
  for (const sub of subscribers) {
    try {
      sub(currentConfig);
    } catch (e) {
      console.error('Error in AdMob config listener:', e);
    }
  }
}

/**
 * Fetches authoritative AdMob configuration from Supabase cloud.
 */
export async function fetchAdMobConfigFromCloud(): Promise<AdMobConfig> {
  try {
    if (!supabase) return currentConfig;
    const { data, error } = await supabase
      .from('app_system_configs')
      .select('config')
      .eq('id', 'admob')
      .single();

    if (!error && data?.config) {
      const cloudCfg = data.config as AdMobConfig;
      saveAdMobConfig(cloudCfg);
      return cloudCfg;
    }
  } catch (err) {
    console.warn('Could not fetch cloud AdMob config, using local cache:', err);
  }
  return loadAdMobConfig();
}

/**
 * Persists AdMob configuration to Supabase cloud.
 */
export async function syncAdMobConfigToCloud(config: AdMobConfig, adminEmail: string = 'Admin'): Promise<boolean> {
  const toSave: AdMobConfig = {
    ...config,
    lastUpdated: new Date().toISOString(),
    updatedBy: adminEmail,
  };
  saveAdMobConfig(toSave);

  try {
    if (!supabase) return false;
    const { error } = await supabase.from('app_system_configs').upsert({
      id: 'admob',
      config: toSave,
      updated_at: new Date().toISOString(),
    });
    if (error) {
      console.warn('Supabase AdMob sync error:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('Failed to sync AdMob config to Supabase:', err);
    return false;
  }
}

/**
 * Initializes the Google Mobile Ads SDK (Native Android / iOS only).
 */
export async function initializeAdMob(isProUser: boolean = false): Promise<boolean> {
  loadAdMobConfig();

  if (isUserExemptFromAds(isProUser, currentConfig)) {
    console.log('[AdMob] User is exempt or AdMob is disabled globally.');
    return false;
  }

  if (!Capacitor.isNativePlatform()) {
    console.log('[AdMob] Running on web/desktop. Native AdMob calls bypassed gracefully.');
    isInitialized = true;
    return true;
  }

  try {
    await AdMob.initialize({
      testingDevices: ['EMULATOR'],
      initializeForTesting: currentConfig.testMode,
    });
    isInitialized = true;
    console.log('[AdMob] Native Google Mobile Ads SDK initialized successfully.');
    return true;
  } catch (err) {
    console.warn('[AdMob] Failed to initialize native AdMob:', err);
    return false;
  }
}

/**
 * Displays a bottom banner ad if enabled and eligible.
 */
export async function showBannerAd(isProUser: boolean = false): Promise<boolean> {
  if (isUserExemptFromAds(isProUser, currentConfig)) return false;
  if (!currentConfig.banner.enabled) return false;

  if (!Capacitor.isNativePlatform()) {
    console.log('[AdMob Mock] Banner ad displayed (web preview).');
    isBannerActive = true;
    return true;
  }

  try {
    if (!isInitialized) {
      await initializeAdMob(isProUser);
    }

    const adUnitId = getEffectiveAdUnitId('banner', currentConfig);
    const position =
      currentConfig.banner.position === 'TOP_CENTER'
        ? BannerAdPosition.TOP_CENTER
        : BannerAdPosition.BOTTOM_CENTER;

    await AdMob.showBanner({
      adId: adUnitId,
      adSize: BannerAdSize.ADAPTIVE_BANNER,
      position: position,
      margin: 0,
      isTesting: currentConfig.testMode,
    });

    isBannerActive = true;
    return true;
  } catch (err) {
    console.warn('[AdMob] Failed to show banner ad:', err);
    return false;
  }
}

/**
 * Hides the active banner ad.
 */
export async function hideBannerAd(): Promise<void> {
  if (!isBannerActive) return;

  if (!Capacitor.isNativePlatform()) {
    console.log('[AdMob Mock] Banner ad hidden (web preview).');
    isBannerActive = false;
    return;
  }

  try {
    await AdMob.hideBanner();
    isBannerActive = false;
  } catch (err) {
    console.warn('[AdMob] Failed to hide banner ad:', err);
  }
}

/**
 * Increments completed quiz count and triggers interstitial if frequency criteria are met.
 */
export async function recordQuizCompletionAndMaybeShowAd(isProUser: boolean = false): Promise<boolean> {
  completedQuizCounter++;

  if (isUserExemptFromAds(isProUser, currentConfig)) return false;

  const canShow = checkCanShowInterstitial(
    completedQuizCounter,
    lastInterstitialShownAt,
    currentConfig
  );

  if (!canShow) return false;

  return triggerInterstitialAd(isProUser);
}

/**
 * Triggers a full-screen Interstitial Ad directly.
 */
export async function triggerInterstitialAd(isProUser: boolean = false): Promise<boolean> {
  if (isUserExemptFromAds(isProUser, currentConfig)) return false;

  if (!Capacitor.isNativePlatform()) {
    console.log('[AdMob Mock] Interstitial ad shown (web preview).');
    lastInterstitialShownAt = Date.now();
    return true;
  }

  try {
    if (!isInitialized) {
      await initializeAdMob(isProUser);
    }

    const adUnitId = getEffectiveAdUnitId('interstitial', currentConfig);

    await AdMob.prepareInterstitial({
      adId: adUnitId,
      isTesting: currentConfig.testMode,
    });

    await AdMob.showInterstitial();
    lastInterstitialShownAt = Date.now();
    return true;
  } catch (err) {
    console.warn('[AdMob] Failed to display interstitial ad:', err);
    return false;
  }
}

/**
 * Presents a Rewarded Video Ad and fires callback upon successful completion.
 */
export async function triggerRewardedAd(
  onRewardEarned: (rewardAmount: number) => void,
  isProUser: boolean = false
): Promise<boolean> {
  if (!currentConfig.enabled || !currentConfig.rewarded.enabled) {
    console.warn('[AdMob] Rewarded ads are currently disabled.');
    return false;
  }

  const rewardAmount = currentConfig.rewarded.rewardDoubtsCount || 5;

  if (!Capacitor.isNativePlatform()) {
    console.log(`[AdMob Mock] Rewarded video completed (web preview). Awarding ${rewardAmount} credits.`);
    onRewardEarned(rewardAmount);
    return true;
  }

  try {
    if (!isInitialized) {
      await initializeAdMob(isProUser);
    }

    const adUnitId = getEffectiveAdUnitId('rewarded', currentConfig);

    const rewardListener = await AdMob.addListener(
      RewardAdPluginEvents.Rewarded,
      (reward: AdMobRewardItem) => {
        console.log('[AdMob] Reward event received from native ad:', reward);
        onRewardEarned(reward.amount || rewardAmount);
        rewardListener.remove();
      }
    );

    await AdMob.prepareRewardVideoAd({
      adId: adUnitId,
      isTesting: currentConfig.testMode,
    });

    await AdMob.showRewardVideoAd();
    return true;
  } catch (err) {
    console.warn('[AdMob] Failed to show rewarded video ad:', err);
    return false;
  }
}

/**
 * Triggers an App Open ad on cold start or app resume from background.
 */
export async function showAppOpenAd(isProUser: boolean = false): Promise<boolean> {
  if (isUserExemptFromAds(isProUser, currentConfig)) return false;
  if (!checkCanShowAppOpen(lastAppOpenShownAt, currentConfig)) return false;

  if (!Capacitor.isNativePlatform()) {
    console.log('[AdMob Mock] App Open ad displayed (web preview).');
    lastAppOpenShownAt = Date.now();
    return true;
  }

  try {
    if (!isInitialized) {
      await initializeAdMob(isProUser);
    }

    const adUnitId = getEffectiveAdUnitId('appOpen', currentConfig);

    await AdMob.loadAppOpen({
      adId: adUnitId,
    });

    await AdMob.showAppOpen();
    lastAppOpenShownAt = Date.now();
    return true;
  } catch (err) {
    console.warn('[AdMob] Failed to display App Open ad:', err);
    return false;
  }
}

/**
 * Unlocks PDF download via Rewarded Ad.
 * If user is VIP, invokes onCompleted immediately with zero ads.
 */
export async function triggerPdfDownloadRewardedAd(
  onCompleted: () => void,
  isProUser: boolean = false
): Promise<boolean> {
  // If VIP or PDF rewarded ads are disabled, proceed directly
  if (isUserExemptFromAds(isProUser, currentConfig) || !currentConfig.pdfRewarded?.enabled) {
    onCompleted();
    return true;
  }

  if (!Capacitor.isNativePlatform()) {
    console.log('[AdMob Mock] PDF Rewarded ad watched (web preview). Unlocking download.');
    onCompleted();
    return true;
  }

  try {
    if (!isInitialized) {
      await initializeAdMob(isProUser);
    }

    const adUnitId = currentConfig.pdfRewarded?.adUnitId || getEffectiveAdUnitId('rewarded', currentConfig);

    const rewardListener = await AdMob.addListener(
      RewardAdPluginEvents.Rewarded,
      () => {
        console.log('[AdMob] PDF download rewarded video completed.');
        onCompleted();
        rewardListener.remove();
      }
    );

    await AdMob.prepareRewardVideoAd({
      adId: adUnitId,
      isTesting: currentConfig.testMode,
    });

    await AdMob.showRewardVideoAd();
    return true;
  } catch (err) {
    console.warn('[AdMob] Failed to show PDF rewarded ad, falling back to direct download:', err);
    onCompleted();
    return false;
  }
}
