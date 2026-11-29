import React, { useState, useEffect } from 'react';
import {
  Megaphone,
  Sliders,
  ShieldCheck,
  Save,
  RefreshCw,
  Play,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  Eye,
  EyeOff,
  Sparkles,
  Smartphone,
  Crown,
  HelpCircle,
  Clock,
  Layers,
} from 'lucide-react';
import {
  AdMobConfig,
  DEFAULT_ADMOB_CONFIG,
  GOOGLE_TEST_AD_UNITS,
  loadAdMobConfig,
  saveAdMobConfig,
  syncAdMobConfigToCloud,
  fetchAdMobConfigFromCloud,
  showBannerAd,
  hideBannerAd,
  triggerInterstitialAd,
  triggerRewardedAd,
  showAppOpenAd,
  triggerPdfDownloadRewardedAd,
} from '../../utils/admobService';
import { triggerHaptic } from '../../utils/audioFeedback';
import { triggerAdminToast } from '../../utils/adminToast';
import { Capacitor } from '@capacitor/core';

interface AdminAdMobControlSectionProps {
  adminEmail?: string;
}

export const AdminAdMobControlSection: React.FC<AdminAdMobControlSectionProps> = ({
  adminEmail = 'Admin',
}) => {
  const [config, setConfig] = useState<AdMobConfig>(() => loadAdMobConfig());
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [testBannerActive, setTestBannerActive] = useState(false);
  const [testingAd, setTestingAd] = useState<string | null>(null);
  const [testFeedback, setTestFeedback] = useState<{ text: string; type: 'success' | 'info' | 'error' } | null>(null);

  const isNative = Capacitor.isNativePlatform();

  useEffect(() => {
    // Sync latest from cloud on mount
    fetchAdMobConfigFromCloud().then((cloudCfg) => {
      setConfig(cloudCfg);
    });
  }, []);

  const handleToggleMaster = () => {
    triggerHaptic('medium');
    const updated = { ...config, enabled: !config.enabled };
    setConfig(updated);
    saveAdMobConfig(updated);
  };

  const handleToggleTestMode = () => {
    triggerHaptic('light');
    const updated = { ...config, testMode: !config.testMode };
    setConfig(updated);
    saveAdMobConfig(updated);
  };

  const handleResetToTestIds = () => {
    triggerHaptic('medium');
    const updated: AdMobConfig = {
      ...config,
      testMode: true,
      appId: GOOGLE_TEST_AD_UNITS.appId,
      banner: { ...config.banner, adUnitId: GOOGLE_TEST_AD_UNITS.banner },
      interstitial: { ...config.interstitial, adUnitId: GOOGLE_TEST_AD_UNITS.interstitial },
      rewarded: { ...config.rewarded, adUnitId: GOOGLE_TEST_AD_UNITS.rewarded },
      appOpen: { ...config.appOpen, adUnitId: GOOGLE_TEST_AD_UNITS.appOpen },
      pdfRewarded: { ...config.pdfRewarded, adUnitId: GOOGLE_TEST_AD_UNITS.rewarded },
      nativeInFeed: { ...config.nativeInFeed, adUnitId: GOOGLE_TEST_AD_UNITS.native },
    };
    setConfig(updated);
    saveAdMobConfig(updated);
    triggerAdminToast('Reset to official Google Sample Ad IDs', 'info');
  };

  const handleCloudSave = async () => {
    setSaving(true);
    triggerHaptic('medium');
    const ok = await syncAdMobConfigToCloud(config, adminEmail);
    setSaving(false);
    if (ok) {
      triggerAdminToast('AdMob configuration saved & synced across all student apps!', 'success');
    } else {
      triggerAdminToast('Saved locally. Cloud sync failed or Supabase offline.', 'warning');
    }
  };

  const handleCloudRefresh = async () => {
    setRefreshing(true);
    triggerHaptic('light');
    const latest = await fetchAdMobConfigFromCloud();
    setConfig(latest);
    setRefreshing(false);
    triggerAdminToast('Fetched latest AdMob configuration from Supabase', 'info');
  };

  // Test Actions
  const handleTestBannerToggle = async () => {
    triggerHaptic('light');
    if (testBannerActive) {
      await hideBannerAd();
      setTestBannerActive(false);
      setTestFeedback({ text: 'Banner ad removed.', type: 'info' });
    } else {
      setTestingAd('banner');
      const res = await showBannerAd(false);
      setTestingAd(null);
      if (res) {
        setTestBannerActive(true);
        setTestFeedback({
          text: isNative ? 'Native Banner Ad active at bottom of screen!' : 'Web preview simulated banner active.',
          type: 'success',
        });
      } else {
        setTestFeedback({ text: 'Banner ad did not display. Verify network or test ID.', type: 'error' });
      }
    }
  };

  const handleTestInterstitial = async () => {
    setTestingAd('interstitial');
    triggerHaptic('light');
    const res = await triggerInterstitialAd(false);
    setTestingAd(null);
    if (res) {
      setTestFeedback({
        text: isNative ? 'Native Interstitial Ad presented!' : 'Web preview simulated interstitial successful.',
        type: 'success',
      });
    } else {
      setTestFeedback({ text: 'Interstitial ad failed to trigger. Check configuration.', type: 'error' });
    }
  };

  const handleTestRewarded = async () => {
    setTestingAd('rewarded');
    triggerHaptic('light');
    const res = await triggerRewardedAd((amount) => {
      setTestFeedback({
        text: `Reward successfully unlocked! Awarded ${amount} AI Doubt credits.`,
        type: 'success',
      });
    }, false);
    setTestingAd(null);
    if (!res) {
      setTestFeedback({ text: 'Rewarded ad failed to trigger.', type: 'error' });
    }
  };

  const handleTestAppOpen = async () => {
    setTestingAd('appOpen');
    triggerHaptic('light');
    const res = await showAppOpenAd(false);
    setTestingAd(null);
    if (res) {
      setTestFeedback({
        text: isNative ? 'Native App Open Ad presented!' : 'Web preview simulated App Open ad successful.',
        type: 'success',
      });
    } else {
      setTestFeedback({ text: 'App Open ad skipped (cooldown active or disabled).', type: 'info' });
    }
  };

  const handleTestPdfRewarded = async () => {
    setTestingAd('pdfRewarded');
    triggerHaptic('light');
    const res = await triggerPdfDownloadRewardedAd(() => {
      setTestFeedback({
        text: 'PDF Download Reward granted! Download unlocked successfully.',
        type: 'success',
      });
    }, false);
    setTestingAd(null);
    if (!res) {
      setTestFeedback({ text: 'PDF Rewarded ad failed or skipped.', type: 'info' });
    }
  };

  return (
    <div className="space-y-6">
      {/* HEADER BAR */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-3xl bg-gradient-to-r from-amber-500/10 via-purple-500/10 to-indigo-500/10 border border-amber-500/20 dark:border-amber-500/10 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="p-3 rounded-2xl bg-amber-500 text-white shadow-lg shadow-amber-500/20">
            <Megaphone className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
              Google AdMob Monetization Desk
              <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                Remote Live Control
              </span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Manage in-app banner ads, quiz interstitials, and rewarded videos with real-time cloud sync.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleCloudRefresh}
            disabled={refreshing}
            className="px-3 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/60 flex items-center gap-1.5 transition-all cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            onClick={handleCloudSave}
            disabled={saving}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-[#7045D8] hover:bg-[#5E35C5] text-white flex items-center gap-1.5 shadow-md shadow-[#7045D8]/20 transition-all cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Syncing...' : 'Save & Sync Cloud'}
          </button>
        </div>
      </div>

      {/* 1. MASTER KILL-SWITCH CARD */}
      <div className={`p-5 rounded-3xl border transition-all ${
        config.enabled
          ? 'bg-emerald-500/5 border-emerald-500/30'
          : 'bg-rose-500/5 border-rose-500/30'
      }`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className={`p-3 rounded-2xl ${
              config.enabled
                ? 'bg-emerald-500 text-white shadow-emerald-500/20'
                : 'bg-rose-500 text-white shadow-rose-500/20'
            } shadow-lg`}>
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-slate-900 dark:text-white">Master AdMob Kill-Switch</h3>
                <span className={`px-2.5 py-0.5 text-xs font-black rounded-full ${
                  config.enabled
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                    : 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300'
                }`}>
                  {config.enabled ? 'ACTIVE & SERVING' : 'GLOBAL ADS PAUSED'}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {config.enabled
                  ? 'Google ads are actively delivered to eligible students based on placement rules.'
                  : 'All ads across the entire application are completely stopped with 1 click.'}
              </p>
            </div>
          </div>

          <button
            onClick={handleToggleMaster}
            className={`px-5 py-2.5 rounded-2xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
              config.enabled
                ? 'bg-rose-600 hover:bg-rose-700 text-white shadow-lg shadow-rose-600/20'
                : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-lg shadow-emerald-600/20'
            }`}
          >
            {config.enabled ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            {config.enabled ? 'Pause All Ads Now' : 'Enable AdMob Serving'}
          </button>
        </div>
      </div>

      {/* 2. ENVIRONMENT MODE & MONETIZATION TARGETING */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Test Mode Card */}
        <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-xl bg-amber-500/10 text-amber-500">
                <Smartphone className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-bold text-sm text-slate-900 dark:text-white">Environment Mode</h4>
                <p className="text-xs text-slate-500 dark:text-slate-400">Google Test Mode vs Production</p>
              </div>
            </div>
            <button
              onClick={handleToggleTestMode}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                config.testMode
                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 border border-amber-300 dark:border-amber-700'
                  : 'bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300 border border-purple-300 dark:border-purple-700'
              }`}
            >
              {config.testMode ? '🛡️ Google Test Mode' : '🚀 Live Production Mode'}
            </button>
          </div>

          <p className="text-xs text-slate-600 dark:text-slate-300">
            {config.testMode
              ? 'Currently serving Google official sample test ads. 100% safe for testing without risk of account suspension.'
              : 'Serving live AdMob units. Ensure real traffic complies with Google AdMob Ad Placement Policies.'}
          </p>

          <div className="pt-2 flex justify-end">
            <button
              onClick={handleResetToTestIds}
              className="text-xs text-amber-600 dark:text-amber-400 hover:underline flex items-center gap-1 font-semibold cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Unit IDs to Google Test IDs
            </button>
          </div>
        </div>

        {/* Audience Targeting Card */}
        <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-purple-500/10 text-purple-500">
              <Crown className="w-5 h-5" />
            </div>
            <div>
              <h4 className="font-bold text-sm text-slate-900 dark:text-white">VIP / Pro Subscriber Filter</h4>
              <p className="text-xs text-slate-500 dark:text-slate-400">Automatic Ad-Free experience for paid members</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              onClick={() => {
                const updated = { ...config, targetAudience: 'free_only' as const };
                setConfig(updated);
                saveAdMobConfig(updated);
              }}
              className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                config.targetAudience === 'free_only'
                  ? 'bg-[#7045D8]/10 border-[#7045D8] text-[#7045D8] dark:text-[#A78BFA]'
                  : 'bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
              }`}
            >
              <div className="font-bold text-xs flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Free Users Only
              </div>
              <p className="text-[11px] mt-1 opacity-80">VIP / Pro members get 0 ads (Boosts subscriptions!)</p>
            </button>

            <button
              onClick={() => {
                const updated = { ...config, targetAudience: 'all' as const };
                setConfig(updated);
                saveAdMobConfig(updated);
              }}
              className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                config.targetAudience === 'all'
                  ? 'bg-[#7045D8]/10 border-[#7045D8] text-[#7045D8] dark:text-[#A78BFA]'
                  : 'bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
              }`}
            >
              <div className="font-bold text-xs flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5" />
                All Users
              </div>
              <p className="text-[11px] mt-1 opacity-80">Display ads to everyone regardless of plan</p>
            </button>
          </div>
        </div>
      </div>

      {/* 3. AD UNIT IDS CONFIGURATION */}
      <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Sliders className="w-5 h-5 text-[#7045D8]" />
            <h4 className="font-bold text-sm text-slate-900 dark:text-white">Google AdMob Unit IDs</h4>
          </div>
          <span className="text-xs text-slate-400">
            {config.testMode ? 'Showing active test units' : 'Using live production units'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              AdMob Application ID
            </label>
            <input
              type="text"
              value={config.appId}
              onChange={(e) => setConfig({ ...config, appId: e.target.value })}
              placeholder="ca-app-pub-xxxxxxxxxxxxxxxx~yyyyyyyyyy"
              className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#7045D8]"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Banner Ad Unit ID
            </label>
            <input
              type="text"
              value={config.banner.adUnitId}
              onChange={(e) =>
                setConfig({
                  ...config,
                  banner: { ...config.banner, adUnitId: e.target.value },
                })
              }
              placeholder="ca-app-pub-xxxxxxxxxxxxxxxx/yyyyyyyyyy"
              className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#7045D8]"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Interstitial Ad Unit ID (Full Screen)
            </label>
            <input
              type="text"
              value={config.interstitial.adUnitId}
              onChange={(e) =>
                setConfig({
                  ...config,
                  interstitial: { ...config.interstitial, adUnitId: e.target.value },
                })
              }
              placeholder="ca-app-pub-xxxxxxxxxxxxxxxx/yyyyyyyyyy"
              className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#7045D8]"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Rewarded Video Ad Unit ID
            </label>
            <input
              type="text"
              value={config.rewarded.adUnitId}
              onChange={(e) =>
                setConfig({
                  ...config,
                  rewarded: { ...config.rewarded, adUnitId: e.target.value },
                })
              }
              placeholder="ca-app-pub-xxxxxxxxxxxxxxxx/yyyyyyyyyy"
              className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#7045D8]"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              App Open Ad Unit ID (Launch & Resume)
            </label>
            <input
              type="text"
              value={config.appOpen?.adUnitId || ''}
              onChange={(e) =>
                setConfig({
                  ...config,
                  appOpen: { ...config.appOpen, adUnitId: e.target.value },
                })
              }
              placeholder="ca-app-pub-xxxxxxxxxxxxxxxx/yyyyyyyyyy"
              className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#7045D8]"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Native In-Feed Ad Unit ID (Topic Lists)
            </label>
            <input
              type="text"
              value={config.nativeInFeed?.adUnitId || ''}
              onChange={(e) =>
                setConfig({
                  ...config,
                  nativeInFeed: { ...config.nativeInFeed, adUnitId: e.target.value },
                })
              }
              placeholder="ca-app-pub-xxxxxxxxxxxxxxxx/yyyyyyyyyy"
              className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#7045D8]"
            />
          </div>
        </div>
      </div>

      {/* 4. PLACEMENT & FREQUENCY POLICIES */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Banner Placement */}
        <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="font-bold text-xs uppercase tracking-wider text-slate-500">Banner Ads</h4>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={config.banner.enabled}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    banner: { ...config.banner, enabled: e.target.checked },
                  })
                }
                className="sr-only peer"
              />
              <div className="w-9 h-5 bg-slate-300 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#7045D8]"></div>
            </label>
          </div>

          <div className="space-y-2 text-xs">
            <label className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={config.banner.showOnHome}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    banner: { ...config.banner, showOnHome: e.target.checked },
                  })
                }
                className="rounded text-[#7045D8]"
              />
              Show at bottom of Home feed
            </label>
            <label className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={config.banner.showOnResults}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    banner: { ...config.banner, showOnResults: e.target.checked },
                  })
                }
                className="rounded text-[#7045D8]"
              />
              Show on Quiz Result Screen
            </label>
          </div>
        </div>

        {/* Interstitial Frequency */}
        <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="font-bold text-xs uppercase tracking-wider text-slate-500">Quiz Interstitials</h4>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={config.interstitial.enabled}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    interstitial: { ...config.interstitial, enabled: e.target.checked },
                  })
                }
                className="sr-only peer"
              />
              <div className="w-9 h-5 bg-slate-300 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#7045D8]"></div>
            </label>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-600 dark:text-slate-400">Frequency:</span>
              <span className="font-bold text-slate-900 dark:text-white">
                Every {config.interstitial.frequencyEveryNQuizzes} Quizzes
              </span>
            </div>
            <select
              value={config.interstitial.frequencyEveryNQuizzes}
              onChange={(e) =>
                setConfig({
                  ...config,
                  interstitial: {
                    ...config.interstitial,
                    frequencyEveryNQuizzes: Number(e.target.value),
                  },
                })
              }
              className="w-full px-2.5 py-1.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200"
            >
              <option value="1">After every 1 quiz</option>
              <option value="2">After every 2 quizzes (Recommended)</option>
              <option value="3">After every 3 quizzes</option>
              <option value="5">After every 5 quizzes</option>
            </select>

            <div className="flex items-center justify-between text-xs pt-1">
              <span className="text-slate-600 dark:text-slate-400">Cooldown:</span>
              <span className="font-bold text-slate-900 dark:text-white">
                {config.interstitial.cooldownSeconds}s
              </span>
            </div>
            <input
              type="range"
              min="60"
              max="600"
              step="30"
              value={config.interstitial.cooldownSeconds}
              onChange={(e) =>
                setConfig({
                  ...config,
                  interstitial: {
                    ...config.interstitial,
                    cooldownSeconds: Number(e.target.value),
                  },
                })
              }
              className="w-full accent-[#7045D8]"
            />
          </div>
        </div>

        {/* Rewarded Video Doubts */}
        <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="font-bold text-xs uppercase tracking-wider text-slate-500">Rewarded Video</h4>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={config.rewarded.enabled}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    rewarded: { ...config.rewarded, enabled: e.target.checked },
                  })
                }
                className="sr-only peer"
              />
              <div className="w-9 h-5 bg-slate-300 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#7045D8]"></div>
            </label>
          </div>

          <div className="space-y-2">
            <label className="block text-xs text-slate-600 dark:text-slate-400">
              Reward per video watched:
            </label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min="1"
                max="20"
                value={config.rewarded.rewardDoubtsCount}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    rewarded: {
                      ...config.rewarded,
                      rewardDoubtsCount: Math.max(1, Number(e.target.value)),
                    },
                  })
                }
                className="w-20 px-3 py-1.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold text-center text-slate-800 dark:text-slate-200"
              />
              <span className="text-xs text-slate-700 dark:text-slate-300 font-semibold">
                Free AI Doubts
              </span>
            </div>
            <p className="text-[11px] text-slate-400 pt-1">
              Encourages voluntary ad views when a student runs out of daily AI credits.
            </p>
          </div>
        </div>

        {/* 4. App Open Ads */}
        <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="font-bold text-xs uppercase tracking-wider text-slate-500">App Open Ads</h4>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={config.appOpen?.enabled ?? true}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    appOpen: { ...config.appOpen, enabled: e.target.checked },
                  })
                }
                className="sr-only peer"
              />
              <div className="w-9 h-5 bg-slate-300 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#7045D8]"></div>
            </label>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-600 dark:text-slate-400">Cooldown Hours:</span>
              <span className="font-bold text-slate-900 dark:text-white">
                {config.appOpen?.cooldownHours || 4}h
              </span>
            </div>
            <select
              value={config.appOpen?.cooldownHours || 4}
              onChange={(e) =>
                setConfig({
                  ...config,
                  appOpen: {
                    ...config.appOpen,
                    cooldownHours: Number(e.target.value),
                  },
                })
              }
              className="w-full px-2.5 py-1.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200"
            >
              <option value="1">1 hour cooldown</option>
              <option value="2">2 hours cooldown</option>
              <option value="4">4 hours (Recommended)</option>
              <option value="8">8 hours cooldown</option>
              <option value="12">12 hours cooldown</option>
              <option value="24">24 hours cooldown</option>
            </select>

            <div className="pt-2 space-y-1 text-xs">
              <label className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={config.appOpen?.showOnColdStart ?? true}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      appOpen: { ...config.appOpen, showOnColdStart: e.target.checked },
                    })
                  }
                  className="rounded text-[#7045D8]"
                />
                Show on Cold App Launch
              </label>
              <label className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={config.appOpen?.showOnResume ?? true}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      appOpen: { ...config.appOpen, showOnResume: e.target.checked },
                    })
                  }
                  className="rounded text-[#7045D8]"
                />
                Show on Resume from Background
              </label>
            </div>
          </div>
        </div>

        {/* 5. PDF Download Rewarded Ad */}
        <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="font-bold text-xs uppercase tracking-wider text-slate-500">PDF Rewarded Unlock</h4>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={config.pdfRewarded?.enabled ?? true}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    pdfRewarded: { ...config.pdfRewarded, enabled: e.target.checked },
                  })
                }
                className="sr-only peer"
              />
              <div className="w-9 h-5 bg-slate-300 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#7045D8]"></div>
            </label>
          </div>

          <div className="space-y-2 text-xs">
            <p className="text-slate-600 dark:text-slate-300">
              Free users watch 1 short rewarded video to download question bank PDFs with answers.
            </p>
            <div className="p-2.5 rounded-xl bg-purple-500/10 border border-purple-500/20 text-[11px] text-[#7045D8] dark:text-[#A78BFA] font-medium flex items-center gap-2">
              <Crown className="w-4 h-4 shrink-0" />
              <span>VIP Members automatically bypass and download instantly with 0 ads.</span>
            </div>
          </div>
        </div>

        {/* 6. Native In-Feed Ads */}
        <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="font-bold text-xs uppercase tracking-wider text-slate-500">Native In-Feed Ads</h4>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={config.nativeInFeed?.enabled ?? true}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    nativeInFeed: { ...config.nativeInFeed, enabled: e.target.checked },
                  })
                }
                className="sr-only peer"
              />
              <div className="w-9 h-5 bg-slate-300 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#7045D8]"></div>
            </label>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-600 dark:text-slate-400">Feed Interval:</span>
              <span className="font-bold text-slate-900 dark:text-white">
                Every {config.nativeInFeed?.feedInterval || 6} items
              </span>
            </div>
            <select
              value={config.nativeInFeed?.feedInterval || 6}
              onChange={(e) =>
                setConfig({
                  ...config,
                  nativeInFeed: {
                    ...config.nativeInFeed,
                    feedInterval: Number(e.target.value),
                  },
                })
              }
              className="w-full px-2.5 py-1.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200"
            >
              <option value="4">Every 4th item</option>
              <option value="6">Every 6th item (Recommended)</option>
              <option value="8">Every 8th item</option>
              <option value="10">Every 10th item</option>
            </select>

            <div className="pt-2 space-y-1 text-xs">
              <label className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={config.nativeInFeed?.showInTopics ?? true}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      nativeInFeed: { ...config.nativeInFeed, showInTopics: e.target.checked },
                    })
                  }
                  className="rounded text-[#7045D8]"
                />
                Show inside Topics Feed
              </label>
              <label className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={config.nativeInFeed?.showInChapters ?? true}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      nativeInFeed: { ...config.nativeInFeed, showInChapters: e.target.checked },
                    })
                  }
                  className="rounded text-[#7045D8]"
                />
                Show inside Chapters Feed
              </label>
            </div>
          </div>
        </div>
      </div>

      {/* 5. IN-DESK LIVE TESTING WORKBENCH */}
      <div className="p-5 rounded-3xl bg-slate-900 text-white space-y-4 shadow-xl border border-slate-800">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-amber-400" />
            <h4 className="font-bold text-sm">In-Desk Live Ad Testing</h4>
          </div>
          <span className="text-xs text-slate-400">
            Platform: {isNative ? 'Android Native' : 'Browser Preview Mode'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 md:grid-cols-5 gap-3">
          <button
            onClick={handleTestBannerToggle}
            disabled={testingAd === 'banner'}
            className="p-3 rounded-2xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-left transition-all cursor-pointer"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold">1. Banner Ad</span>
              <Play className="w-3.5 h-3.5 text-emerald-400" />
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              {testBannerActive ? 'Tap to Hide Banner' : 'Show bottom adaptive'}
            </p>
          </button>

          <button
            onClick={handleTestInterstitial}
            disabled={testingAd === 'interstitial'}
            className="p-3 rounded-2xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-left transition-all cursor-pointer"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold">2. Interstitial Ad</span>
              <Play className="w-3.5 h-3.5 text-purple-400" />
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              {testingAd === 'interstitial' ? 'Loading ad...' : 'Simulate quiz complete'}
            </p>
          </button>

          <button
            onClick={handleTestRewarded}
            disabled={testingAd === 'rewarded'}
            className="p-3 rounded-2xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-left transition-all cursor-pointer"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold">3. Rewarded Video</span>
              <Play className="w-3.5 h-3.5 text-amber-400" />
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              {testingAd === 'rewarded' ? 'Presenting...' : 'Watch for AI Doubt credits'}
            </p>
          </button>

          <button
            onClick={handleTestAppOpen}
            disabled={testingAd === 'appOpen'}
            className="p-3 rounded-2xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-left transition-all cursor-pointer"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold">4. App Open Ad</span>
              <Play className="w-3.5 h-3.5 text-cyan-400" />
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              {testingAd === 'appOpen' ? 'Presenting...' : 'Launch / resume ad'}
            </p>
          </button>

          <button
            onClick={handleTestPdfRewarded}
            disabled={testingAd === 'pdfRewarded'}
            className="p-3 rounded-2xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-left transition-all cursor-pointer"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold">5. PDF Rewarded</span>
              <Play className="w-3.5 h-3.5 text-rose-400" />
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              {testingAd === 'pdfRewarded' ? 'Presenting...' : 'Unlock PDF download'}
            </p>
          </button>
        </div>

        {testFeedback && (
          <div className={`p-3 rounded-2xl text-xs flex items-center gap-2 ${
            testFeedback.type === 'success'
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
              : testFeedback.type === 'error'
              ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
              : 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
          }`}>
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{testFeedback.text}</span>
          </div>
        )}
      </div>
    </div>
  );
};
