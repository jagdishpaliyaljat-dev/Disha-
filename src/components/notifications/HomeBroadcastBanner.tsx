import React, { useState, useEffect } from 'react';
import { Megaphone, X, ArrowRight, ExternalLink, Sparkles, AlertCircle } from 'lucide-react';
import { AppNotification, ActiveTab } from '../../types';

interface HomeBroadcastBannerProps {
  notifications: AppNotification[];
  onNavigateTab: (tab: ActiveTab) => void;
  onOpenNotifications: () => void;
}

const DISMISSED_BROADCASTS_KEY = 'disha_dismissed_home_broadcasts_v1';

export const HomeBroadcastBanner: React.FC<HomeBroadcastBannerProps> = ({
  notifications,
  onNavigateTab,
  onOpenNotifications,
}) => {
  const [dismissedIds, setDismissedIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(DISMISSED_BROADCASTS_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  // Find latest active broadcast notification that isn't dismissed
  const activeBroadcast = React.useMemo(() => {
    return notifications.find((n) => {
      // Must be a broadcast notification or high priority notice
      const isBroadcast = n.id.startsWith('bcast_') || (n.priority as any) === 'urgent' || n.priority === 'high';
      return isBroadcast && !dismissedIds.includes(n.id);
    });
  }, [notifications, dismissedIds]);

  if (!activeBroadcast) return null;

  const handleDismiss = (e: React.MouseEvent) => {
    e.stopPropagation();
    const next = [...dismissedIds, activeBroadcast.id].slice(-100);
    setDismissedIds(next);
    try {
      localStorage.setItem(DISMISSED_BROADCASTS_KEY, JSON.stringify(next));
    } catch {}
  };

  const handleAction = () => {
    if (activeBroadcast.actionType === 'open_link' && activeBroadcast.actionData?.url) {
      window.open(activeBroadcast.actionData.url, '_blank', 'noopener,noreferrer');
      return;
    }
    if (activeBroadcast.actionType === 'start_test' || activeBroadcast.actionType === 'open_tab') {
      const tab = activeBroadcast.actionData?.tab || 'live_tests';
      onNavigateTab(tab as ActiveTab);
      return;
    }
    if (activeBroadcast.actionType === 'open_practice') {
      onNavigateTab('topics');
      return;
    }
    // Default: open notifications page to read details
    onOpenNotifications();
  };

  const isUrgent = (activeBroadcast.priority as any) === 'urgent' || activeBroadcast.priority === 'high';

  return (
    <div
      onClick={handleAction}
      className={`relative w-full rounded-2xl p-4 transition-all cursor-pointer shadow-md overflow-hidden ${
        isUrgent
          ? 'bg-gradient-to-r from-rose-500/15 via-rose-500/10 to-amber-500/10 border border-rose-500/30 dark:border-rose-500/20'
          : 'bg-gradient-to-r from-[#7045D8]/15 via-purple-500/10 to-indigo-500/10 border border-[#7045D8]/30 dark:border-[#7045D8]/20'
      }`}
    >
      <div className="flex items-start gap-3">
        <div
          className={`p-2 rounded-xl shrink-0 mt-0.5 ${
            isUrgent
              ? 'bg-rose-500 text-white shadow-md shadow-rose-500/20'
              : 'bg-[#7045D8] text-white shadow-md shadow-[#7045D8]/20'
          }`}
        >
          {isUrgent ? <AlertCircle className="w-4 h-4" /> : <Megaphone className="w-4 h-4" />}
        </div>

        <div className="flex-1 min-w-0 pr-6">
          <div className="flex items-center gap-2">
            <span
              className={`text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full ${
                isUrgent
                  ? 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300'
                  : 'bg-[#7045D8]/10 text-[#7045D8] dark:bg-[#7045D8]/20 dark:text-[#A78BFA]'
              }`}
            >
              {isUrgent ? 'ज़रूरी सूचना • Urgent' : 'घोषणा • Broadcast'}
            </span>
          </div>
          <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white mt-1 leading-snug">
            {activeBroadcast.title || activeBroadcast.hindiTitle}
          </h4>
          <p className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-300 mt-0.5 line-clamp-2">
            {activeBroadcast.message || activeBroadcast.hindiMessage}
          </p>

          <div className="flex items-center gap-1 text-[11px] font-bold text-[#7045D8] dark:text-[#A78BFA] mt-2">
            <span>विवरण देखें (Tap to View)</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </div>
        </div>

        <button
          onClick={handleDismiss}
          className="absolute top-3 right-3 p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
          title="Dismiss"
          aria-label="Dismiss banner"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
