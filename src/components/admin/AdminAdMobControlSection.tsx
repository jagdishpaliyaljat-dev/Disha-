import React, { useState, useEffect } from 'react';
import {
  Megaphone,
  Layers,
  Clock,
  KeyRound,
  Gift,
  Shield,
  TrendingUp,
  Terminal,
  Save,
  RefreshCw,
  FlaskConical,
  BellRing,
  Activity,
  UserCog,
  Lock,
} from 'lucide-react';
import {
  AdMobConfig,
  AdminAdMobRole,
} from '../../types/admob';
import {
  loadAdMobConfig,
  saveAdMobConfig,
  fetchAdMobConfigFromCloud,
  setEmergencyKillSwitch,
} from '../../utils/admobService';
import {
  getAdminAdMobPermissions,
  saveVersionedAdMobConfig,
  evaluateAndFetchSmartAlerts,
} from '../../services/payment/adOptimizationService';
import { triggerHaptic } from '../../utils/audioFeedback';
import { triggerAdminToast } from '../../utils/adminToast';

// Sub-tabs
import { AdMobOverviewTab } from './admob/AdMobOverviewTab';
import { AdMobScreenPlacementsTab } from './admob/AdMobScreenPlacementsTab';
import { AdMobFrequencyLimitsTab } from './admob/AdMobFrequencyLimitsTab';
import { AdMobUnitIdsTab } from './admob/AdMobUnitIdsTab';
import { AdMobRewardedEconomyTab } from './admob/AdMobRewardedEconomyTab';
import { AdMobPrivacyComplianceTab } from './admob/AdMobPrivacyComplianceTab';
import { AdMobAnalyticsTab } from './admob/AdMobAnalyticsTab';
import { AdMobTestConsoleTab } from './admob/AdMobTestConsoleTab';
import { AdMobOptimizationSuiteTab } from './admob/AdMobOptimizationSuiteTab';
import { AdMobExperimentsTab } from './admob/AdMobExperimentsTab';
import { AdMobSmartAlertsTab } from './admob/AdMobSmartAlertsTab';
import { AdMobGovernanceTab } from './admob/AdMobGovernanceTab';

interface AdminAdMobControlSectionProps {
  adminEmail?: string;
  adminRole?: AdminAdMobRole;
}

type AdMobSubTab =
  | 'overview'
  | 'optimization'
  | 'screens'
  | 'frequency'
  | 'experiments'
  | 'alerts'
  | 'units'
  | 'rewards'
  | 'privacy'
  | 'analytics'
  | 'governance'
  | 'console';

export const AdminAdMobControlSection: React.FC<AdminAdMobControlSectionProps> = ({
  adminEmail = 'Admin',
  adminRole: initialRole = 'super_admin',
}) => {
  const [config, setConfig] = useState<AdMobConfig>(() => loadAdMobConfig());
  const [activeTab, setActiveTab] = useState<AdMobSubTab>('overview');
  const [adminRole, setAdminRole] = useState<AdminAdMobRole>(initialRole);
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [openAlertsCount, setOpenAlertsCount] = useState(0);

  const perms = getAdminAdMobPermissions(adminRole);

  useEffect(() => {
    fetchAdMobConfigFromCloud().then((cloudCfg) => {
      setConfig(cloudCfg);
      evaluateAndFetchSmartAlerts(cloudCfg).then((alerts) => {
        setOpenAlertsCount(alerts.filter((a) => a.status === 'OPEN').length);
      });
    });
  }, []);

  const handleConfigChange = (updated: AdMobConfig) => {
    if (!perms.canEditPlacements && !perms.canEditFrequency) {
      triggerAdminToast('आपके रोल को कॉन्फ़िगरेशन बदलने की अनुमति नहीं है', 'error');
      return;
    }
    setConfig(updated);
    saveAdMobConfig(updated);
  };

  const handleCloudSave = async () => {
    if (!perms.canEditPlacements && !perms.canEditFrequency) {
      triggerAdminToast(`Role '${adminRole}' is read-only for AdMob configs.`, 'error');
      return;
    }
    setSaving(true);
    triggerHaptic('medium');
    const res = await saveVersionedAdMobConfig(
      config,
      `Admin optimization update (${activeTab})`,
      adminEmail,
      adminRole
    );
    setSaving(false);
    if (res.success) {
      triggerAdminToast(
        `AdMob विन्यास v${res.versionNumber || ''} क्लाउड पर सेव और सिंक हो गया!`,
        'success'
      );
      evaluateAndFetchSmartAlerts(config).then((alerts) => {
        setOpenAlertsCount(alerts.filter((a) => a.status === 'OPEN').length);
      });
    } else {
      triggerAdminToast(res.error || 'लोकल मेमोरी में सेव हुआ। Supabase ऑफ़लाइन है।', 'warning');
    }
  };

  const handleCloudRefresh = async () => {
    setRefreshing(true);
    triggerHaptic('light');
    const latest = await fetchAdMobConfigFromCloud();
    setConfig(latest);
    setRefreshing(false);
    triggerAdminToast('Supabase से नवीनतम AdMob विन्यास लोड किया गया', 'info');
  };

  const handleKillSwitch = async (killed: boolean) => {
    if (!perms.canTriggerKillSwitch) {
      triggerAdminToast('केवल Super Admin / Monetization Manager किल-स्विच चला सकते हैं', 'error');
      return;
    }
    triggerHaptic('medium');
    await setEmergencyKillSwitch(killed, adminEmail);
    const updated = loadAdMobConfig();
    setConfig(updated);
    if (killed) {
      triggerAdminToast('🚨 इमरजेंसी Ad किल-स्विच सक्रिय कर दिया गया है!', 'error');
    } else {
      triggerAdminToast('इमरजेंसी किल-स्विच हटा दिया गया है। विज्ञापन पुनः सक्रिय हैं।', 'success');
    }
  };

  const TABS = [
    { id: 'overview' as AdMobSubTab, label: 'अवलोकन व मास्टर', icon: Megaphone },
    { id: 'optimization' as AdMobSubTab, label: 'रेवेन्यू ऑप्टिमाइजेशन', icon: Activity },
    { id: 'screens' as AdMobSubTab, label: 'स्क्रीन प्लेसमेंट', icon: Layers },
    { id: 'frequency' as AdMobSubTab, label: 'फ्रीक्वेंसी लिमिट्स', icon: Clock },
    { id: 'experiments' as AdMobSubTab, label: 'A/B प्रयोग', icon: FlaskConical },
    {
      id: 'alerts' as AdMobSubTab,
      label: openAlertsCount > 0 ? `स्मार्ट अलर्ट्स (${openAlertsCount})` : 'स्मार्ट अलर्ट्स',
      icon: BellRing,
    },
    { id: 'analytics' as AdMobSubTab, label: 'कमाई व एनालिटिक्स', icon: TrendingUp },
    { id: 'rewards' as AdMobSubTab, label: 'रिवार्ड अर्थव्यवस्था', icon: Gift },
    { id: 'units' as AdMobSubTab, label: 'Ad Unit IDs', icon: KeyRound },
    { id: 'privacy' as AdMobSubTab, label: 'गोपनीयता व UMP', icon: Shield },
    { id: 'governance' as AdMobSubTab, label: 'अनुमति व वर्जन', icon: UserCog },
    { id: 'console' as AdMobSubTab, label: 'लाइव टेस्ट कंसोल', icon: Terminal },
  ];

  // Support role restriction: zero financial or ad unit visibility
  if (adminRole === 'support') {
    return (
      <div className="space-y-6">
        <div className="p-8 rounded-3xl bg-rose-500/10 border border-rose-500/30 text-center space-y-3">
          <Lock className="w-10 h-10 text-rose-500 mx-auto" />
          <h3 className="text-base font-black text-rose-900 dark:text-rose-200">
            पहुंच अवरुद्ध (Restricted Access for Support Role)
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-300 max-w-md mx-auto">
            Support भूमिका को AdMob वित्तीय डेटा, राजस्व आंकड़ों और Ad Unit IDs में परिवर्तन करने की अनुमति नहीं है।
          </p>
          <button
            onClick={() => setAdminRole('super_admin')}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 cursor-pointer"
          >
            Role Switch: Back to Super Admin Preview
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* 1. TOP HEADER & REMOTE SYNC BAR */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-3xl bg-gradient-to-r from-amber-500/10 via-purple-500/10 to-indigo-500/10 border border-amber-500/20 dark:border-amber-500/10 shadow-xs">
        <div className="flex items-center gap-3.5">
          <div className="p-3.5 rounded-2xl bg-gradient-to-br from-amber-500 to-amber-600 text-white shadow-lg shadow-amber-500/20">
            <Megaphone className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center flex-wrap gap-2">
              <h2 className="text-lg font-black text-slate-900 dark:text-white">
                Google AdMob स्मार्ट ऑप्टिमाइजेशन एवं मोनेटाइजेशन डेस्क
              </h2>
              {config.testMode && (
                <span className="px-2 py-0.5 text-[10px] font-black rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-300">
                  Test Mode Active
                </span>
              )}
              <span className="px-2 py-0.5 text-[10px] font-black rounded-full bg-purple-100 text-purple-800 dark:bg-purple-900/60 dark:text-purple-300 uppercase">
                {adminRole.replace('_', ' ')}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              स्मार्ट प्लेसमेंट, A/B प्रयोग, अनोमली अलर्ट्स, फ्रीक्वेंसी थ्रॉटलिंग, वर्जनिंग और रियल-टाइम एनालिटिक्स।
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-end sm:self-auto">
          <button
            onClick={handleCloudRefresh}
            disabled={refreshing}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-[#1B1536] border border-slate-200 dark:border-[#31275E] text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 transition-all cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            रिफ्रेश
          </button>

          {(perms.canEditPlacements || perms.canEditFrequency) && (
            <button
              onClick={handleCloudSave}
              disabled={saving}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-[#7045D8] hover:bg-[#5E35C5] text-white flex items-center gap-1.5 shadow-md shadow-[#7045D8]/20 transition-all cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'सिंक हो रहा है...' : 'वर्जन सेव व क्लाउड सिंक'}
            </button>
          )}
        </div>
      </div>

      {/* 2. SUB-TAB NAVIGATION PILLS */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-2 scrollbar-none">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => {
                triggerHaptic('light');
                setActiveTab(tab.id);
              }}
              className={`px-3.5 py-2 rounded-xl text-xs font-black shrink-0 transition-all cursor-pointer flex items-center gap-2 ${
                isActive
                  ? 'bg-[#7045D8] text-white shadow-md shadow-[#7045D8]/20'
                  : 'bg-white dark:bg-[#1B1536] text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-[#31275E] hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* 3. SUB-TAB VIEW RENDER */}
      {activeTab === 'overview' && (
        <AdMobOverviewTab
          config={config}
          onChange={handleConfigChange}
          onKillSwitch={handleKillSwitch}
        />
      )}

      {activeTab === 'optimization' && (
        <AdMobOptimizationSuiteTab
          config={config}
          onChange={handleConfigChange}
          readOnly={!perms.canEditFrequency}
        />
      )}

      {activeTab === 'screens' && (
        <AdMobScreenPlacementsTab
          config={config}
          onChange={handleConfigChange}
          readOnly={!perms.canEditPlacements}
        />
      )}

      {activeTab === 'frequency' && (
        <AdMobFrequencyLimitsTab
          config={config}
          onChange={handleConfigChange}
        />
      )}

      {activeTab === 'experiments' && (
        <AdMobExperimentsTab
          adminEmail={adminEmail}
          adminRole={adminRole}
          readOnly={!perms.canManageExperiments}
          onConfigPromoted={handleCloudRefresh}
        />
      )}

      {activeTab === 'alerts' && (
        <AdMobSmartAlertsTab
          config={config}
          adminEmail={adminEmail}
          readOnly={!perms.canManageAlerts}
        />
      )}

      {activeTab === 'units' && (
        perms.canEditUnitIds ? (
          <AdMobUnitIdsTab config={config} onChange={handleConfigChange} />
        ) : (
          <div className="p-6 rounded-3xl bg-amber-500/10 border border-amber-500/20 text-xs font-bold text-amber-800 dark:text-amber-300">
            🔒 Ad Unit IDs में परिवर्तन केवल Super Admin भूमिका के लिए सुरक्षित है।
          </div>
        )
      )}

      {activeTab === 'rewards' && (
        <AdMobRewardedEconomyTab
          config={config}
          onChange={handleConfigChange}
        />
      )}

      {activeTab === 'privacy' && (
        <AdMobPrivacyComplianceTab
          config={config}
          onChange={handleConfigChange}
        />
      )}

      {activeTab === 'analytics' && <AdMobAnalyticsTab />}

      {activeTab === 'governance' && (
        <AdMobGovernanceTab
          adminEmail={adminEmail}
          adminRole={adminRole}
          onRoleChange={setAdminRole}
          onRollbackApplied={handleCloudRefresh}
        />
      )}

      {activeTab === 'console' && <AdMobTestConsoleTab />}
    </div>
  );
};

export default AdminAdMobControlSection;
