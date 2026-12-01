import React, { useState } from 'react';
import { Users, LifeBuoy, Target, ShieldCheck } from 'lucide-react';
import { UserProfile } from '../../../types';
import { resolveCrmRole } from '../../../services/admin/studentCrmService';
import { StudentDirectoryTab } from './StudentDirectoryTab';
import { StudentProfile360View } from './StudentProfile360View';
import { SupportDeskTab } from './SupportDeskTab';
import { SegmentsAutomationTab } from './SegmentsAutomationTab';
import { CrmGovernanceTab } from './CrmGovernanceTab';

interface Props {
  userProfile?: UserProfile | null;
  adminEmail?: string;
}

export const StudentCrmHub: React.FC<Props> = ({ userProfile, adminEmail = 'admin' }) => {
  const role = resolveCrmRole(userProfile);
  const [activeTab, setActiveTab] = useState<'directory' | 'support' | 'segments' | 'governance'>('directory');
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-white dark:bg-[#1B1536] border border-slate-200 dark:border-[#31275E] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-black text-slate-900 dark:text-white">
            Student Relationship Manager (CRM)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            360° Student Profiles, Audited Membership Grants, Support Desk &amp; Engagement Automation
          </p>
        </div>
        <span className="px-3 py-1 rounded-full bg-[#7045D8]/10 text-[#7045D8] text-[11px] font-black uppercase self-start sm:self-center">
          Role: {role}
        </span>
      </div>

      {/* Navigation Tabs */}
      {!selectedStudentId && (
        <div className="flex items-center gap-1.5 p-1 bg-white dark:bg-[#1B1536] rounded-2xl border border-slate-200 dark:border-[#31275E] overflow-x-auto no-scrollbar">
          {[
            { id: 'directory', label: 'Student Directory', icon: Users },
            { id: 'support', label: 'Support Desk & Tickets', icon: LifeBuoy },
            { id: 'segments', label: 'Segments & Automation', icon: Target },
            { id: 'governance', label: 'RBAC & Audit Logs', icon: ShieldCheck },
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as any)}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer transition-all ${
                  activeTab === tab.id
                    ? 'bg-[#7045D8] text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#241D48]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Body */}
      {selectedStudentId ? (
        <StudentProfile360View
          studentId={selectedStudentId}
          role={role}
          adminEmail={adminEmail}
          onBack={() => setSelectedStudentId(null)}
        />
      ) : (
        <>
          {activeTab === 'directory' && (
            <StudentDirectoryTab role={role} onSelectStudent={setSelectedStudentId} />
          )}
          {activeTab === 'support' && <SupportDeskTab role={role} />}
          {activeTab === 'segments' && (
            <SegmentsAutomationTab role={role} onSelectStudent={setSelectedStudentId} />
          )}
          {activeTab === 'governance' && <CrmGovernanceTab activeRole={role} />}
        </>
      )}
    </div>
  );
};
