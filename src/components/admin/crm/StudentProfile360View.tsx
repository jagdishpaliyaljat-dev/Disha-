import React, { useState, useEffect } from 'react';
import {
  ArrowLeft,
  User,
  Crown,
  CreditCard,
  ShieldAlert,
  Download,
  RefreshCw,
  LogOut,
  Ban,
  CheckCircle2,
  Bookmark,
  Bell,
  FileWarning,
  StickyNote,
  Key,
} from 'lucide-react';
import { CrmAdminRole, Student360Profile, StudentAdminNote } from '../../../types/studentCrm';
import { FeatureControlItem } from '../../../types/appConfigCenter';
import {
  fetchStudent360Profile,
  manageStudentMembership,
  executeStudentAccountControl,
  addStudentAdminNote,
  saveStudentEntitlementOverride,
  exportStudentDataBundle,
  hasCrmPermission,
} from '../../../services/admin/studentCrmService';
import { fetchFeatureControlList } from '../../../services/admin/appConfigCenterService';
import { triggerAdminToast } from '../../../utils/adminToast';

interface Props {
  studentId: string;
  role: CrmAdminRole;
  adminEmail: string;
  onBack: () => void;
}

export const StudentProfile360View: React.FC<Props> = ({ studentId, role, adminEmail, onBack }) => {
  const [data, setData] = useState<Student360Profile | null>(null);
  const [features, setFeatures] = useState<FeatureControlItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  // Membership form state
  const [planId, setPlanId] = useState('monthly');
  const [days, setDays] = useState(30);
  const [memberReason, setMemberReason] = useState('');

  // Account Control state
  const [controlReason, setControlReason] = useState('');
  const [tempHours, setTempHours] = useState(24);

  // Override state
  const [overrideFeatureKey, setOverrideFeatureKey] = useState('');
  const [overrideType, setOverrideType] = useState<'grant' | 'revoke'>('grant');
  const [overrideReason, setOverrideReason] = useState('');

  // Admin Note state
  const [noteText, setNoteText] = useState('');
  const [noteCategory, setNoteCategory] = useState<StudentAdminNote['category']>('general');

  const canManageMembership = hasCrmPermission(role, 'manage_memberships');
  const canRestrict = hasCrmPermission(role, 'restrict_accounts');
  const canExport = hasCrmPermission(role, 'export_sensitive_data');
  const canViewPayments = hasCrmPermission(role, 'view_payment_details');

  const load360 = async () => {
    setLoading(true);
    try {
      const [profile360, featList] = await Promise.all([
        fetchStudent360Profile(studentId, role),
        fetchFeatureControlList(),
      ]);
      setData(profile360);
      setFeatures(featList);
      if (featList.length > 0 && !overrideFeatureKey) {
        setOverrideFeatureKey(featList[0].featureKey);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load360();
  }, [studentId, role]);

  const handleMembershipAction = async (operation: 'grant' | 'extend' | 'revoke') => {
    if (!memberReason.trim()) {
      triggerAdminToast('Please enter an audit reason before modifying membership.', 'error');
      return;
    }
    setBusy(true);
    const res = await manageStudentMembership({
      operation,
      targetUserId: studentId,
      planId,
      days,
      reason: memberReason,
      role,
    });
    setBusy(false);
    if (res.success) {
      setMemberReason('');
      await load360();
      triggerAdminToast(`Membership ${operation} completed & audited.`, 'success');
    } else {
      triggerAdminToast(res.error || 'Membership update failed', 'error');
    }
  };

  const handleAccountControl = async (
    operation:
      | 'activate'
      | 'deactivate'
      | 'restrict_temp'
      | 'flag_suspicious'
      | 'clear_suspicious'
      | 'force_logout'
      | 'mark_deletion_requested'
  ) => {
    if (!controlReason.trim()) {
      triggerAdminToast('Enter an audit reason for account controls.', 'error');
      return;
    }
    setBusy(true);
    const res = await executeStudentAccountControl({
      operation,
      targetUserId: studentId,
      reason: controlReason,
      hours: tempHours,
      role,
    });
    setBusy(false);
    if (res.success) {
      setControlReason('');
      await load360();
      triggerAdminToast(`Account action '${operation}' recorded.`, 'success');
    } else {
      triggerAdminToast(res.error || 'Account control failed', 'error');
    }
  };

  const handleOverride = async () => {
    const feat = features.find((f) => f.featureKey === overrideFeatureKey);
    if (!feat || !overrideReason.trim()) {
      triggerAdminToast('Select feature and enter override reason.', 'error');
      return;
    }
    setBusy(true);
    const res = await saveStudentEntitlementOverride({
      targetUserId: studentId,
      feature: feat,
      overrideType,
      reason: overrideReason,
      role,
    });
    setBusy(false);
    if (res.success) {
      setOverrideReason('');
      await load360();
      triggerAdminToast('Individual entitlement override updated.', 'success');
    } else {
      triggerAdminToast(res.error || 'Override blocked', 'error');
    }
  };

  const handleAddNote = async () => {
    if (!noteText.trim()) return;
    setBusy(true);
    const res = await addStudentAdminNote(studentId, noteText, noteCategory, adminEmail);
    setBusy(false);
    if (res.success) {
      setNoteText('');
      await load360();
      triggerAdminToast('Admin note added to student timeline.', 'success');
    } else {
      triggerAdminToast(res.error || 'Failed to add note', 'error');
    }
  };

  const handleExport = async () => {
    setBusy(true);
    const res = await exportStudentDataBundle(studentId, 'Admin CRM authorized data export', role);
    setBusy(false);
    if (res.success && res.bundle) {
      const blob = new Blob([JSON.stringify(res.bundle, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `disha_student_${studentId.slice(0, 8)}_export.json`;
      a.click();
      URL.revokeObjectURL(url);
      triggerAdminToast('Sanitized student export downloaded & audited.', 'success');
    } else {
      triggerAdminToast(res.error || 'Export denied', 'error');
    }
  };

  if (loading) {
    return (
      <div className="py-16 text-center text-xs text-slate-400">
        <RefreshCw className="w-5 h-5 animate-spin inline mr-2" /> Loading 360° Student Record...
      </div>
    );
  }

  if (!data) {
    return (
      <div className="py-12 text-center space-y-3">
        <p className="text-xs text-rose-500 font-bold">Student profile could not be loaded or unauthorized.</p>
        <button type="button" onClick={onBack} className="px-4 py-2 rounded-xl bg-slate-200 text-xs font-bold cursor-pointer">
          Back to Directory
        </button>
      </div>
    );
  }

  const p = data.profile;

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="bg-white dark:bg-[#1B1536] border border-slate-200 dark:border-[#31275E] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to student directory"
            className="w-9 h-9 rounded-xl border border-slate-200 dark:border-[#31275E] hover:bg-slate-100 dark:hover:bg-[#241D48] flex items-center justify-center shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="w-10 h-10 rounded-xl bg-[#7045D8]/15 text-[#7045D8] flex items-center justify-center font-black text-sm shrink-0">
            {p.display_name.slice(0, 1).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate">{p.display_name}</h3>
              {p.is_premium && (
                <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 text-[10px] font-black shrink-0">
                  VIP ({p.premium_plan})
                </span>
              )}
              {p.suspicious_flag && (
                <span className="px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-600 text-[10px] font-black shrink-0">
                  SUSPICIOUS
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500 truncate">
              {p.email || 'No email'} {p.phone ? `• ${p.phone}` : ''} • <span className="font-mono">{p.id.slice(0, 8)}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
          {canExport && (
            <button
              type="button"
              disabled={busy}
              onClick={handleExport}
              className="h-9 px-3 rounded-xl border border-slate-200 dark:border-[#31275E] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Export
            </button>
          )}
          <button
            type="button"
            onClick={load360}
            className="h-9 px-3 rounded-xl bg-[#7045D8]/10 text-[#7045D8] text-xs font-bold flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>
      </div>

      {/* KPI Strip: Real Activity Data Only */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-[#1B1536] border border-slate-200 dark:border-[#31275E] rounded-2xl p-4">
          <p className="text-[10px] font-bold text-slate-400 uppercase">Target Exam</p>
          <p className="text-sm font-black mt-1">{p.target_exam}</p>
          <p className="text-[10px] text-slate-500 mt-0.5">Daily Goal: {p.daily_goal_questions} Qs</p>
        </div>
        <div className="bg-white dark:bg-[#1B1536] border border-slate-200 dark:border-[#31275E] rounded-2xl p-4">
          <p className="text-[10px] font-bold text-slate-400 uppercase">Practice Attempts</p>
          <p className="text-sm font-black mt-1 tabular-nums">{data.attempt_summary.total_attempts}</p>
          <p className="text-[10px] text-slate-500 mt-0.5">
            Accuracy: {data.attempt_summary.accuracy_pct}% ({data.attempt_summary.total_correct}/{data.attempt_summary.total_questions})
          </p>
        </div>
        <div className="bg-white dark:bg-[#1B1536] border border-slate-200 dark:border-[#31275E] rounded-2xl p-4">
          <p className="text-[10px] font-bold text-slate-400 uppercase">Mock Tests / Bookmarks</p>
          <p className="text-sm font-black mt-1 tabular-nums">
            {data.mock_tests.length} Tests • {data.bookmarks.length} Saved
          </p>
          <p className="text-[10px] text-slate-500 mt-0.5">Streak: {p.streak_days} days</p>
        </div>
        <div className="bg-white dark:bg-[#1B1536] border border-slate-200 dark:border-[#31275E] rounded-2xl p-4">
          <p className="text-[10px] font-bold text-slate-400 uppercase">Tickets / Reports</p>
          <p className="text-sm font-black mt-1 tabular-nums">
            {data.support_tickets.length} Tickets • {data.question_reports.length} Objections
          </p>
          <p className="text-[10px] text-slate-500 mt-0.5">Last Active: {new Date(p.last_active_at).toLocaleDateString()}</p>
        </div>
      </div>

      {/* Membership + Entitlement Overrides + Account Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Manual Membership Management */}
        <div className="bg-white dark:bg-[#1B1536] border border-slate-200 dark:border-[#31275E] rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-[#31275E] pb-2.5">
            <h4 className="text-xs font-black uppercase tracking-wider flex items-center gap-1.5">
              <Crown className="w-4 h-4 text-amber-500" /> Membership Governance (Audit-Logged)
            </h4>
            <span className="text-[10px] font-bold text-slate-400">
              {p.premium_until ? `Exp: ${new Date(p.premium_until).toLocaleDateString()}` : 'No active expiry'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <select
              disabled={!canManageMembership || busy}
              value={planId}
              onChange={(e) => setPlanId(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-[#31275E] bg-slate-50 dark:bg-[#130E26] text-xs font-bold"
            >
              <option value="trial_weekly">Trial Weekly (7d)</option>
              <option value="monthly">Monthly Pass</option>
              <option value="quarterly">Quarterly Pass</option>
              <option value="yearly">Yearly Super Pass</option>
              <option value="lifetime">Lifetime VIP</option>
            </select>
            <input
              type="number"
              min={1}
              max={3650}
              disabled={!canManageMembership || busy}
              value={days}
              onChange={(e) => setDays(Number(e.target.value) || 30)}
              placeholder="Days"
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-[#31275E] bg-slate-50 dark:bg-[#130E26] text-xs font-mono"
            />
          </div>
          <input
            type="text"
            disabled={!canManageMembership || busy}
            value={memberReason}
            onChange={(e) => setMemberReason(e.target.value)}
            placeholder="Mandatory reason (e.g. Scholarship grant, Support compensation)..."
            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#31275E] bg-slate-50 dark:bg-[#130E26] text-xs"
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!canManageMembership || busy}
              onClick={() => handleMembershipAction('grant')}
              className="px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer disabled:opacity-40"
            >
              Grant VIP
            </button>
            <button
              type="button"
              disabled={!canManageMembership || busy}
              onClick={() => handleMembershipAction('extend')}
              className="px-3 py-2 rounded-xl bg-[#7045D8] text-white text-xs font-bold cursor-pointer disabled:opacity-40"
            >
              Extend +{days}d
            </button>
            <button
              type="button"
              disabled={!canManageMembership || busy}
              onClick={() => handleMembershipAction('revoke')}
              className="px-3 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer disabled:opacity-40"
            >
              Revoke VIP
            </button>
          </div>
          <p className="text-[10px] text-slate-400">
            Note: Manual grants create complimentary subscription entitlements and NEVER fabricate Cashfree payment records.
          </p>

          {/* Per-student Feature Override */}
          <div className="pt-3 border-t border-slate-100 dark:border-[#31275E] space-y-2.5">
            <h5 className="text-[11px] font-black uppercase text-slate-500 flex items-center gap-1">
              <Key className="w-3.5 h-3.5" /> Feature Entitlement Override
            </h5>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={overrideFeatureKey}
                onChange={(e) => setOverrideFeatureKey(e.target.value)}
                className="px-2.5 py-2 rounded-xl border border-slate-200 dark:border-[#31275E] bg-slate-50 dark:bg-[#130E26] text-xs font-bold"
              >
                {features.map((f) => (
                  <option key={f.featureKey} value={f.featureKey}>
                    {f.titleEn} {!f.isEnabled ? '(Globally OFF)' : ''}
                  </option>
                ))}
              </select>
              <select
                value={overrideType}
                onChange={(e) => setOverrideType(e.target.value as any)}
                className="px-2.5 py-2 rounded-xl border border-slate-200 dark:border-[#31275E] bg-slate-50 dark:bg-[#130E26] text-xs font-bold"
              >
                <option value="grant">Grant Exception</option>
                <option value="revoke">Revoke / Lock</option>
              </select>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder="Override reason..."
                className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-[#31275E] bg-slate-50 dark:bg-[#130E26] text-xs"
              />
              <button
                type="button"
                disabled={!canManageMembership || busy}
                onClick={handleOverride}
                className="px-3 py-2 rounded-xl bg-slate-900 dark:bg-[#7045D8] text-white text-xs font-bold cursor-pointer disabled:opacity-40"
              >
                Apply
              </button>
            </div>
          </div>
        </div>

        {/* Account Security Controls */}
        <div className="bg-white dark:bg-[#1B1536] border border-slate-200 dark:border-[#31275E] rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-[#31275E] pb-2.5">
            <h4 className="text-xs font-black uppercase tracking-wider flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 text-rose-500" /> Account Controls &amp; Session Safety
            </h4>
            <span className="text-[10px] font-bold uppercase text-slate-500">Status: {p.blocked ? 'BLOCKED' : p.status}</span>
          </div>

          <input
            type="text"
            disabled={!canRestrict || busy}
            value={controlReason}
            onChange={(e) => setControlReason(e.target.value)}
            placeholder="Mandatory audit reason (e.g. Verified spam, User requested logout)..."
            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#31275E] bg-slate-50 dark:bg-[#130E26] text-xs"
          />

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={!canRestrict || busy}
              onClick={() => handleAccountControl(p.blocked ? 'activate' : 'deactivate')}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-[#31275E] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              {p.blocked ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" /> : <Ban className="w-3.5 h-3.5 text-rose-500" />}
              <span>{p.blocked ? 'Reactivate Account' : 'Deactivate / Block'}</span>
            </button>

            <button
              type="button"
              disabled={!canRestrict || busy}
              onClick={() => handleAccountControl('force_logout')}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-[#31275E] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              <LogOut className="w-3.5 h-3.5 text-amber-500" /> Revoke Sessions
            </button>

            <div className="col-span-2 flex gap-2">
              <input
                type="number"
                min={1}
                max={720}
                value={tempHours}
                onChange={(e) => setTempHours(Number(e.target.value) || 24)}
                className="w-24 px-2.5 py-2 rounded-xl border border-slate-200 dark:border-[#31275E] bg-slate-50 dark:bg-[#130E26] text-xs font-mono"
              />
              <button
                type="button"
                disabled={!canRestrict || busy}
                onClick={() => handleAccountControl('restrict_temp')}
                className="flex-1 px-3 py-2 rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300 text-xs font-bold cursor-pointer disabled:opacity-40"
              >
                Temp Restrict ({tempHours}h)
              </button>
              <button
                type="button"
                disabled={!canRestrict || busy}
                onClick={() => handleAccountControl(p.suspicious_flag ? 'clear_suspicious' : 'flag_suspicious')}
                className="px-3 py-2 rounded-xl bg-rose-500/15 text-rose-600 text-xs font-bold cursor-pointer disabled:opacity-40"
              >
                {p.suspicious_flag ? 'Clear Flag' : 'Flag Suspicious'}
              </button>
            </div>

            <button
              type="button"
              disabled={!canRestrict || busy}
              onClick={() => handleAccountControl('mark_deletion_requested')}
              className="col-span-2 px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-900/50 text-rose-600 text-xs font-bold cursor-pointer disabled:opacity-40"
            >
              Log Retention / Deletion Request ({p.deletion_status})
            </button>
          </div>
        </div>
      </div>

      {/* Verified Payments + Activity + Admin Notes & Audit Trail */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Verified Cashfree Payments & Subscriptions */}
        <div className="bg-white dark:bg-[#1B1536] border border-slate-200 dark:border-[#31275E] rounded-2xl p-5 space-y-3">
          <h4 className="text-xs font-black uppercase tracking-wider flex items-center gap-1.5">
            <CreditCard className="w-4 h-4 text-[#7045D8]" /> Verified Cashfree Payment &amp; Subscription Ledger
          </h4>
          {!canViewPayments ? (
            <p className="text-xs text-slate-400 italic py-4">Payment details hidden for role ({role}).</p>
          ) : data.payments.length === 0 ? (
            <p className="text-xs text-slate-400 py-4">No Cashfree/UPI orders recorded for this student.</p>
          ) : (
            <div className="space-y-2 max-h-52 overflow-y-auto">
              {data.payments.map((pay) => (
                <div key={pay.order_id} className="p-3 rounded-xl bg-slate-50 dark:bg-[#130E26] border border-slate-200 dark:border-[#31275E] flex items-center justify-between text-xs">
                  <div>
                    <p className="font-bold font-mono">{pay.order_id}</p>
                    <p className="text-[10px] text-slate-500">
                      Plan: {pay.plan_id} • {pay.payment_method || 'Cashfree'} • {new Date(pay.created_at).toLocaleDateString()}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-black">₹{pay.amount}</p>
                    <span className={`text-[10px] font-black ${pay.status === 'PAID' ? 'text-emerald-600' : 'text-amber-600'}`}>
                      {pay.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Admin Notes + Immutable Action History */}
        <div className="bg-white dark:bg-[#1B1536] border border-slate-200 dark:border-[#31275E] rounded-2xl p-5 space-y-3">
          <h4 className="text-xs font-black uppercase tracking-wider flex items-center gap-1.5">
            <StickyNote className="w-4 h-4 text-amber-500" /> Staff Notes &amp; Admin Audit History
          </h4>
          <div className="flex gap-2">
            <select
              value={noteCategory}
              onChange={(e) => setNoteCategory(e.target.value as any)}
              className="px-2.5 py-2 rounded-xl border border-slate-200 dark:border-[#31275E] bg-slate-50 dark:bg-[#130E26] text-xs font-bold"
            >
              <option value="general">General</option>
              <option value="billing">Billing</option>
              <option value="support">Support</option>
              <option value="risk">Risk</option>
              <option value="academic">Academic</option>
            </select>
            <input
              type="text"
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              placeholder="Add internal staff CRM note..."
              className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-[#31275E] bg-slate-50 dark:bg-[#130E26] text-xs"
            />
            <button
              type="button"
              disabled={busy}
              onClick={handleAddNote}
              className="px-3 py-2 rounded-xl bg-[#7045D8] text-white text-xs font-bold cursor-pointer"
            >
              Add
            </button>
          </div>

          <div className="space-y-2 max-h-48 overflow-y-auto">
            {data.admin_notes.map((n) => (
              <div key={n.id} className="p-2.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/40 text-xs">
                <span className="text-[10px] font-black uppercase text-amber-600">[{n.category}]</span> {n.note}
                <p className="text-[10px] text-slate-400 mt-0.5">{n.authorEmail} • {new Date(n.createdAt).toLocaleString()}</p>
              </div>
            ))}
            {data.admin_actions.map((a) => (
              <div key={a.id} className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#130E26] border border-slate-200 dark:border-[#31275E] text-xs">
                <p className="font-bold">{a.action} ({a.module})</p>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">{a.reason}</p>
                <p className="text-[10px] text-slate-400">{a.actorEmail} • {new Date(a.createdAt).toLocaleString()}</p>
              </div>
            ))}
            {data.admin_notes.length === 0 && data.admin_actions.length === 0 && (
              <p className="text-xs text-slate-400 py-3 text-center">No staff notes or audit actions logged yet.</p>
            )}
          </div>
        </div>
      </div>

      {/* Practice Activity + Sessions + Bookmarks + Objections + Notifications */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="bg-white dark:bg-[#1B1536] border border-slate-200 dark:border-[#31275E] rounded-2xl p-4 space-y-2">
          <h5 className="text-xs font-black uppercase text-slate-500 flex items-center gap-1.5">
            <User className="w-3.5 h-3.5" /> Recent Practice &amp; Sessions ({data.practice_attempts.length})
          </h5>
          <div className="max-h-44 overflow-y-auto space-y-1.5 text-xs">
            {data.practice_attempts.length === 0 ? (
              <p className="text-slate-400 text-[11px]">No practice attempts recorded.</p>
            ) : (
              data.practice_attempts.slice(0, 15).map((a) => (
                <div key={a.id} className="p-2 rounded-lg bg-slate-50 dark:bg-[#130E26] flex justify-between">
                  <span className="truncate font-medium pr-2">{a.title}</span>
                  <span className="font-mono font-bold text-[#7045D8] shrink-0">{a.score_pct}%</span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-white dark:bg-[#1B1536] border border-slate-200 dark:border-[#31275E] rounded-2xl p-4 space-y-2">
          <h5 className="text-xs font-black uppercase text-slate-500 flex items-center gap-1.5">
            <FileWarning className="w-3.5 h-3.5" /> Question Objections ({data.question_reports.length})
          </h5>
          <div className="max-h-44 overflow-y-auto space-y-1.5 text-xs">
            {data.question_reports.length === 0 ? (
              <p className="text-slate-400 text-[11px]">No question objections submitted.</p>
            ) : (
              data.question_reports.map((r) => (
                <div key={r.id} className="p-2 rounded-lg bg-slate-50 dark:bg-[#130E26]">
                  <p className="font-bold truncate">{r.reason}</p>
                  <p className="text-[10px] text-slate-400">{r.status} • {new Date(r.created_at).toLocaleDateString()}</p>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-white dark:bg-[#1B1536] border border-slate-200 dark:border-[#31275E] rounded-2xl p-4 space-y-2">
          <h5 className="text-xs font-black uppercase text-slate-500 flex items-center gap-1.5">
            <Bell className="w-3.5 h-3.5" /> Notifications &amp; Bookmarks ({data.notifications.length} / {data.bookmarks.length})
          </h5>
          <div className="max-h-44 overflow-y-auto space-y-1.5 text-xs">
            {data.notifications.length === 0 && data.bookmarks.length === 0 ? (
              <p className="text-slate-400 text-[11px]">No direct notifications or saved bookmarks.</p>
            ) : (
              data.notifications.slice(0, 10).map((n) => (
                <div key={n.id} className="p-2 rounded-lg bg-slate-50 dark:bg-[#130E26]">
                  <p className="font-bold truncate">{n.title}</p>
                  <p className="text-[10px] text-slate-400">{n.is_read ? 'Read' : 'Unread'} • {new Date(n.created_at).toLocaleDateString()}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
