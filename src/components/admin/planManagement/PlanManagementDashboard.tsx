import React, { useState, useEffect } from "react";
import {
  Layers,
  Crown,
  Sliders,
  Shield,
  Clock,
  UserCheck,
  TrendingUp,
  History,
  Eye,
  RotateCw,
  Plus,
  Sparkles,
} from "lucide-react";
import {
  SubscriptionPlan,
  FreePlanConfig,
  FeatureMatrixRule,
} from "../../../types/planManagement";
import {
  fetchSubscriptionPlans,
  saveSubscriptionPlan,
  duplicateSubscriptionPlan,
  archiveSubscriptionPlan,
  togglePlanStatus,
  reorderPlans,
  fetchFreePlanConfig,
  saveFreePlanConfig,
  fetchFeatureMatrix,
  saveAllFeatureMatrix,
  getLocalSubscriptionPlans,
  getLocalFreePlanConfig,
  getLocalFeatureMatrix,
} from "../../../services/payment/planManagementService";
import { PlanOverviewTab } from "./PlanOverviewTab";
import { PlanEditorModal } from "./PlanEditorModal";
import { FreePlanEditorTab } from "./FreePlanEditorTab";
import { FeaturePermissionMatrixTab } from "./FeaturePermissionMatrixTab";
import { UsageLimitConfigTab } from "./UsageLimitConfigTab";
import { StudentPlanAssignmentTab } from "./StudentPlanAssignmentTab";
import { SubscriptionAnalyticsTab } from "./SubscriptionAnalyticsTab";
import { PlanChangeHistoryTab } from "./PlanChangeHistoryTab";
import { PreviewStudentExperienceTab } from "./PreviewStudentExperienceTab";
import { triggerHaptic, playClickSound } from "../../../utils/audioFeedback";

export type PlanManagementTab =
  | "overview"
  | "free"
  | "matrix"
  | "limits"
  | "assignment"
  | "analytics"
  | "history"
  | "preview";

interface PlanManagementDashboardProps {
  adminEmail?: string;
}

export const PlanManagementDashboard: React.FC<PlanManagementDashboardProps> = ({
  adminEmail = "admin",
}) => {
  const [activeTab, setActiveTab] = useState<PlanManagementTab>("overview");
  const [plans, setPlans] = useState<SubscriptionPlan[]>(() => getLocalSubscriptionPlans());
  const [freeConfig, setFreeConfig] = useState<FreePlanConfig>(() => getLocalFreePlanConfig());
  const [matrix, setMatrix] = useState<FeatureMatrixRule[]>(() => getLocalFeatureMatrix());
  const [isLoading, setIsLoading] = useState(false);

  // Modal State
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<SubscriptionPlan | null>(null);

  // Load cloud data on mount
  const loadAll = async () => {
    setIsLoading(true);
    try {
      const [loadedPlans, loadedFree, loadedMatrix] = await Promise.all([
        fetchSubscriptionPlans(),
        fetchFreePlanConfig(),
        fetchFeatureMatrix(),
      ]);
      setPlans(loadedPlans);
      setFreeConfig(loadedFree);
      setMatrix(loadedMatrix);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadAll();

    const handlePlansUpdated = (e: any) => {
      if (e.detail) setPlans(e.detail);
    };
    const handleFreeUpdated = (e: any) => {
      if (e.detail) setFreeConfig(e.detail);
    };
    const handleFeaturesUpdated = (e: any) => {
      if (e.detail && Array.isArray(e.detail)) setMatrix(e.detail);
    };

    window.addEventListener("disha_plans_updated", handlePlansUpdated);
    window.addEventListener("disha_free_config_updated", handleFreeUpdated);
    window.addEventListener("disha_features_updated", handleFeaturesUpdated);

    return () => {
      window.removeEventListener("disha_plans_updated", handlePlansUpdated);
      window.removeEventListener("disha_free_config_updated", handleFreeUpdated);
      window.removeEventListener("disha_features_updated", handleFeaturesUpdated);
    };
  }, []);

  // Plan Handlers
  const handleOpenCreate = () => {
    setEditingPlan(null);
    setIsEditorOpen(true);
  };

  const handleOpenEdit = (plan: SubscriptionPlan) => {
    setEditingPlan(plan);
    setIsEditorOpen(true);
  };

  const handleSavePlan = async (plan: SubscriptionPlan): Promise<boolean> => {
    const res = await saveSubscriptionPlan(plan, adminEmail);
    if (res.success) {
      loadAll();
      return true;
    }
    return false;
  };

  const handleDuplicatePlan = async (planId: string) => {
    await duplicateSubscriptionPlan(planId, adminEmail);
    loadAll();
  };

  const handleTogglePlanActive = async (planId: string, currentActive: boolean) => {
    await togglePlanStatus(planId, !currentActive, adminEmail);
    loadAll();
  };

  const handleArchivePlan = async (planId: string) => {
    await archiveSubscriptionPlan(planId, adminEmail);
    loadAll();
  };

  const handleReorderPlans = async (orderedIds: string[]) => {
    await reorderPlans(orderedIds, adminEmail);
    loadAll();
  };

  const handleSaveFreePlan = async (
    config: FreePlanConfig,
    options?: { publish?: boolean; releaseNotes?: string }
  ): Promise<boolean> => {
    const res = await saveFreePlanConfig(config, adminEmail, options);
    if (res.success && res.config) {
      setFreeConfig(res.config);
      loadAll();
      return true;
    }
    return false;
  };

  const handleSaveMatrix = async (rules: FeatureMatrixRule[]): Promise<boolean> => {
    const res = await saveAllFeatureMatrix(rules, adminEmail);
    if (res.success) {
      setMatrix(rules);
      return true;
    }
    return false;
  };

  const NAV_ITEMS: { id: PlanManagementTab; label: string; icon: any }[] = [
    { id: "overview", label: "प्लान सूची (Overview)", icon: Layers },
    { id: "free", label: "मुफ़्त प्लान (Free Plan)", icon: Shield },
    { id: "matrix", label: "परमिशन मैट्रिक्स (Matrix)", icon: Sliders },
    { id: "limits", label: "यूसेज लिमिट्स (Limits)", icon: Clock },
    { id: "assignment", label: "छात्र असाइनमेंट (Students)", icon: UserCheck },
    { id: "analytics", label: "एनालिटिक्स व ऑर्डर्स (Revenue)", icon: TrendingUp },
    { id: "history", label: "बदलाव इतिहास (Audit Log)", icon: History },
    { id: "preview", label: "छात्र अनुभव (Preview)", icon: Eye },
  ];

  return (
    <div className="space-y-6">
      {/* Top Header Card */}
      <div className="p-6 rounded-3xl bg-gradient-to-r from-violet-600 via-[#7045D8] to-indigo-700 text-white shadow-xl shadow-violet-500/10 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-white/20 text-white uppercase tracking-wider backdrop-blur-md">
              COMMAND CENTER
            </span>
            <span className="text-xs text-white/70">DISHA PYQ 20-20</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight">
            प्लान व फ़ीचर एक्सेस मैनेजमेंट सिस्टम
          </h1>
          <p className="text-xs text-white/80 max-w-2xl">
            मुफ़्त व VIP प्लान्स, फ़ीचर परमिशन मैट्रिक्स, दैनिक व मासिक सीमाएं और लाइव छात्र एक्सेस कंट्रोल।
          </p>
        </div>

        <div className="flex items-center gap-2 self-stretch sm:self-auto shrink-0">
          <button
            onClick={() => {
              triggerHaptic("light");
              loadAll();
            }}
            disabled={isLoading}
            className="p-2.5 rounded-2xl bg-white/10 hover:bg-white/20 backdrop-blur-md text-white transition-all cursor-pointer"
            title="Reload from Cloud"
          >
            <RotateCw className={`w-4 h-4 ${isLoading ? "animate-spin" : ""}`} />
          </button>

          <button
            onClick={handleOpenCreate}
            className="flex-1 sm:flex-initial px-4 py-2.5 rounded-2xl bg-white text-violet-700 hover:bg-white/95 text-xs font-bold shadow-lg flex items-center justify-center gap-2 cursor-pointer transition-all"
          >
            <Plus className="w-4 h-4" />
            <span>नया प्लान बनाएं</span>
          </button>
        </div>
      </div>

      {/* Sub-Tabs Navigation Bar */}
      <div className="flex items-center gap-1.5 p-1.5 bg-white dark:bg-[#1B1536] rounded-2xl border border-slate-200 dark:border-[#31275E] shadow-xs overflow-x-auto no-scrollbar">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => {
                triggerHaptic("light");
                setActiveTab(item.id);
              }}
              className={`flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer shrink-0 ${
                isActive
                  ? "bg-violet-600 text-white shadow-md shadow-violet-500/20"
                  : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5"
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Main Tab Content */}
      {activeTab === "overview" && (
        <PlanOverviewTab
          plans={plans}
          onOpenCreate={handleOpenCreate}
          onOpenEdit={handleOpenEdit}
          onDuplicate={handleDuplicatePlan}
          onToggleActive={handleTogglePlanActive}
          onArchive={handleArchivePlan}
          onReorder={handleReorderPlans}
        />
      )}

      {activeTab === "free" && (
        <FreePlanEditorTab
          config={freeConfig}
          adminEmail={adminEmail}
          onSave={handleSaveFreePlan}
          onReload={loadAll}
        />
      )}

      {activeTab === "matrix" && (
        <FeaturePermissionMatrixTab
          matrix={matrix}
          onSave={handleSaveMatrix}
        />
      )}

      {activeTab === "limits" && (
        <UsageLimitConfigTab
          adminEmail={adminEmail}
        />
      )}

      {activeTab === "assignment" && (
        <StudentPlanAssignmentTab
          plans={plans}
          adminEmail={adminEmail}
        />
      )}

      {activeTab === "analytics" && (
        <SubscriptionAnalyticsTab
          plans={plans}
          adminEmail={adminEmail}
        />
      )}

      {activeTab === "history" && (
        <PlanChangeHistoryTab />
      )}

      {activeTab === "preview" && (
        <PreviewStudentExperienceTab />
      )}

      {/* Plan Create / Edit Modal */}
      <PlanEditorModal
        isOpen={isEditorOpen}
        onClose={() => setIsEditorOpen(false)}
        plan={editingPlan}
        onSave={handleSavePlan}
      />
    </div>
  );
};

export default PlanManagementDashboard;
