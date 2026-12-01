import React, { useState } from 'react';
import {
  BellRing,
  BarChart3,
  Send,
  Users,
  Zap,
  Brain,
  FileText,
  Activity,
  Sliders,
} from 'lucide-react';
import {
  NotificationCampaign,
  NotificationAdminRole,
} from '../../../types/smartNotifications';
import { getNotificationAdminPermissions } from '../../../services/notifications/smartNotificationService';
import { triggerHaptic } from '../../../utils/audioFeedback';

import { NotificationDashboardTab } from './NotificationDashboardTab';
import { CampaignManagerTab } from './CampaignManagerTab';
import { StudentSegmentationTab } from './StudentSegmentationTab';
import { AutomationRulesTab } from './AutomationRulesTab';
import { NotificationAITab } from './NotificationAITab';
import { TemplateLibraryTab } from './TemplateLibraryTab';
import { DeliveryMonitorTab } from './DeliveryMonitorTab';
import { NotificationGovernanceTab } from './NotificationGovernanceTab';

interface SmartNotificationHubProps {
  adminEmail?: string;
  adminRole?: NotificationAdminRole;
}

type HubTab =
  | 'dashboard'
  | 'campaigns'
  | 'segmentation'
  | 'automation'
  | 'ai_advisor'
  | 'templates'
  | 'delivery'
  | 'governance';

export const SmartNotificationHub: React.FC<SmartNotificationHubProps> = ({
  adminEmail = 'Admin',
  adminRole: initialRole = 'super_admin',
}) => {
  const [activeTab, setActiveTab] = useState<HubTab>('dashboard');
  const [adminRole, setAdminRole] = useState<NotificationAdminRole>(initialRole);
  const [campaignDraft, setCampaignDraft] = useState<Partial<NotificationCampaign> | null>(null);

  const perms = getNotificationAdminPermissions(adminRole);

  const handleMoveToCampaign = (draft: Partial<NotificationCampaign>) => {
    setCampaignDraft(draft);
    setActiveTab('campaigns');
  };

  const TABS = [
    { id: 'dashboard' as HubTab, label: 'डैशबोर्ड व रिपोर्ट', icon: BarChart3 },
    { id: 'campaigns' as HubTab, label: 'अभियान प्रबंधक', icon: Send },
    { id: 'segmentation' as HubTab, label: 'स्मार्ट सेगमेंटेशन', icon: Users },
    { id: 'automation' as HubTab, label: 'स्वचालित नियम (Rules)', icon: Zap },
    { id: 'ai_advisor' as HubTab, label: 'AI इंटेलिजेंस', icon: Brain },
    { id: 'templates' as HubTab, label: 'टेम्पलेट लाइब्रेरी', icon: FileText },
    { id: 'delivery' as HubTab, label: 'डिलीवरी व विफलता लॉग', icon: Activity },
    { id: 'governance' as HubTab, label: 'नियम, Quiet Hours व RBAC', icon: Sliders },
  ];

  return (
    <div className="space-y-6">
      {/* HEADER BAR */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-3xl bg-gradient-to-r from-[#7045D8]/15 via-purple-500/10 to-indigo-500/10 border border-[#7045D8]/20 shadow-xs">
        <div className="flex items-center gap-3.5">
          <div className="p-3.5 rounded-2xl bg-gradient-to-br from-[#7045D8] to-purple-700 text-white shadow-lg shadow-[#7045D8]/25">
            <BellRing className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center flex-wrap gap-2">
              <h2 className="text-lg font-black text-slate-900 dark:text-white">
                DISHA PYQ — Smart Notification Manager
              </h2>
              <span className="px-2 py-0.5 text-[10px] font-black rounded-full bg-[#7045D8] text-white uppercase">
                {adminRole.replace('_', ' ')}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              लक्षित छात्र सेगमेंटेशन, स्वचालित अध्ययन रिमाइंडर, A/B टेस्ट, AI सुझाव, Quiet Hours और डिलीवरी एनालिटिक्स।
            </p>
          </div>
        </div>
      </div>

      {/* NAVIGATION TABS */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-2 scrollbar-none">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => {
                triggerHaptic('light');
                setActiveTab(t.id);
              }}
              className={`px-3.5 py-2 rounded-xl text-xs font-black shrink-0 transition-all cursor-pointer flex items-center gap-2 ${
                active
                  ? 'bg-[#7045D8] text-white shadow-md shadow-[#7045D8]/20'
                  : 'bg-white dark:bg-[#1B1536] text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-[#31275E] hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB CONTENT */}
      {activeTab === 'dashboard' && <NotificationDashboardTab />}

      {activeTab === 'campaigns' && (
        <CampaignManagerTab
          adminEmail={adminEmail}
          adminRole={adminRole}
          readOnly={!perms.canCreateEditCampaign}
          canDispatch={perms.canDispatchCampaign}
          initialDraft={campaignDraft}
          onClearDraft={() => setCampaignDraft(null)}
        />
      )}

      {activeTab === 'segmentation' && (
        <StudentSegmentationTab onCreateCampaignWithSegment={handleMoveToCampaign} />
      )}

      {activeTab === 'automation' && (
        <AutomationRulesTab
          adminEmail={adminEmail}
          adminRole={adminRole}
          readOnly={!perms.canManageAutomation}
        />
      )}

      {activeTab === 'ai_advisor' && (
        <NotificationAITab
          canApprove={perms.canApproveAI}
          onDraftSuggestedCampaign={handleMoveToCampaign}
        />
      )}

      {activeTab === 'templates' && (
        <TemplateLibraryTab
          adminEmail={adminEmail}
          adminRole={adminRole}
          readOnly={!perms.canManageTemplates}
          onUseTemplate={handleMoveToCampaign}
        />
      )}

      {activeTab === 'delivery' && <DeliveryMonitorTab />}

      {activeTab === 'governance' && (
        <NotificationGovernanceTab
          adminEmail={adminEmail}
          adminRole={adminRole}
          onRoleChange={setAdminRole}
        />
      )}
    </div>
  );
};

export default SmartNotificationHub;
