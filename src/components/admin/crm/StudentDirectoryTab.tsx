import React, { useState, useEffect } from 'react';
import {
  Search,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Crown,
  ShieldAlert,
  Eye,
  Lock,
  ArrowUpDown,
} from 'lucide-react';
import {
  CrmAdminRole,
  StudentDirectoryQuery,
  StudentDirectoryRow,
} from '../../../types/studentCrm';
import { searchStudentDirectory } from '../../../services/admin/studentCrmService';

interface Props {
  role: CrmAdminRole;
  onSelectStudent: (studentId: string) => void;
}

export const StudentDirectoryTab: React.FC<Props> = ({ role, onSelectStudent }) => {
  const [query, setQuery] = useState<StudentDirectoryQuery>({
    search: '',
    status: 'all',
    membership: 'all',
    exam: 'all',
    sortBy: 'created_at',
    sortDir: 'desc',
    page: 1,
    pageSize: 20,
  });

  const [rows, setRows] = useState<StudentDirectoryRow[]>([]);
  const [total, setTotal] = useState(0);
  const [piiMasked, setPiiMasked] = useState(false);
  const [loading, setLoading] = useState(true);

  const loadDirectory = async (q: StudentDirectoryQuery) => {
    setLoading(true);
    try {
      const res = await searchStudentDirectory(q, role);
      setRows(res.students);
      setTotal(res.total);
      setPiiMasked(res.piiMasked);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      loadDirectory(query);
    }, 200);
    return () => clearTimeout(timer);
  }, [query, role]);

  const totalPages = Math.max(1, Math.ceil(total / query.pageSize));

  return (
    <div className="space-y-4">
      {/* Filter Toolbar */}
      <div className="bg-white dark:bg-[#1B1536] border border-slate-200 dark:border-[#31275E] rounded-2xl p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-4 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query.search}
              onChange={(e) => setQuery((p) => ({ ...p, search: e.target.value, page: 1 }))}
              placeholder="Search name, email, phone, ID, exam..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-[#31275E] bg-slate-50 dark:bg-[#130E26] text-xs"
            />
          </div>

          <select
            value={query.status}
            onChange={(e) => setQuery((p) => ({ ...p, status: e.target.value as any, page: 1 }))}
            className="md:col-span-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-[#31275E] bg-slate-50 dark:bg-[#130E26] text-xs font-bold"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="blocked">Blocked</option>
            <option value="restricted">Restricted</option>
            <option value="suspicious">Suspicious Flagged</option>
            <option value="deletion_requested">Deletion Requested</option>
          </select>

          <select
            value={query.membership}
            onChange={(e) => setQuery((p) => ({ ...p, membership: e.target.value as any, page: 1 }))}
            className="md:col-span-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-[#31275E] bg-slate-50 dark:bg-[#130E26] text-xs font-bold"
          >
            <option value="all">All Memberships</option>
            <option value="premium">Active VIP</option>
            <option value="expiring_7d">Expiring in 7d</option>
            <option value="expired">Expired VIP</option>
            <option value="free">Free Tier</option>
          </select>

          <select
            value={query.exam}
            onChange={(e) => setQuery((p) => ({ ...p, exam: e.target.value, page: 1 }))}
            className="md:col-span-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-[#31275E] bg-slate-50 dark:bg-[#130E26] text-xs font-bold"
          >
            <option value="all">All Target Exams</option>
            <option value="RPSC RAS">RPSC RAS</option>
            <option value="CET">CET</option>
            <option value="REET">REET</option>
            <option value="Patwar">Patwar</option>
            <option value="Police SI">Police SI</option>
          </select>

          <button
            type="button"
            onClick={() =>
              setQuery((p) => ({ ...p, sortDir: p.sortDir === 'desc' ? 'asc' : 'desc', page: 1 }))
            }
            className="md:col-span-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-[#31275E] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <ArrowUpDown className="w-3.5 h-3.5" />
            <span>{query.sortDir === 'desc' ? 'Newest' : 'Oldest'}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <span>
            Showing <strong>{rows.length}</strong> of <strong>{total}</strong> student records (Page {query.page}/{totalPages})
          </span>
          {piiMasked && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 font-bold">
              <Lock className="w-3 h-3" /> PII Masked for Role ({role})
            </span>
          )}
        </div>
      </div>

      {/* Directory Table */}
      <div className="bg-white dark:bg-[#1B1536] border border-slate-200 dark:border-[#31275E] rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 dark:border-[#31275E] bg-slate-50 dark:bg-[#130E26] text-[10px] font-black uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Student</th>
                <th className="py-3 px-4">Contact (RBAC)</th>
                <th className="py-3 px-4">Exam</th>
                <th className="py-3 px-4">Membership</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Registered / Active</th>
                <th className="py-3 px-4 text-right">Profile</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#31275E] text-xs">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    <RefreshCw className="w-4 h-4 animate-spin inline mr-2" />
                    Loading Student Directory...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    No student records match your current search/filter criteria.
                  </td>
                </tr>
              ) : (
                rows.map((st) => (
                  <tr key={st.id} className="hover:bg-slate-50/70 dark:hover:bg-[#241D48]/40 transition-colors">
                    <td className="py-3 px-4">
                      <p className="font-bold text-slate-900 dark:text-white">{st.displayName}</p>
                      <p className="text-[10px] font-mono text-slate-400">{st.id.slice(0, 12)}...</p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="text-slate-700 dark:text-slate-200">{st.email || '—'}</p>
                      {st.phone && <p className="text-[10px] text-slate-400">{st.phone}</p>}
                    </td>
                    <td className="py-3 px-4">
                      <span className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-[#130E26] text-[11px] font-bold">
                        {st.targetExam}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      {st.isPremium ? (
                        <div>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 text-[10px] font-black">
                            <Crown className="w-3 h-3" /> {st.premiumPlan || 'VIP'}
                          </span>
                          {st.subscriptionExpiry && (
                            <p className="text-[10px] text-slate-400 mt-0.5">
                              Exp: {new Date(st.subscriptionExpiry).toLocaleDateString()}
                            </p>
                          )}
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-500 font-bold">Free</span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                            st.accountStatus === 'blocked'
                              ? 'bg-rose-500/15 text-rose-600'
                              : st.accountStatus === 'restricted'
                                ? 'bg-amber-500/15 text-amber-600'
                                : 'bg-emerald-500/15 text-emerald-600'
                          }`}
                        >
                          {st.accountStatus}
                        </span>
                        {st.suspiciousFlag && (
                          <span title="Suspicious activity flagged" className="text-rose-500">
                            <ShieldAlert className="w-3.5 h-3.5" />
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-[11px] text-slate-500">
                      <div>Reg: {new Date(st.registrationDate).toLocaleDateString()}</div>
                      <div>Act: {new Date(st.lastActiveAt).toLocaleDateString()}</div>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onSelectStudent(st.id)}
                        className="px-3 py-1.5 rounded-xl bg-[#7045D8]/10 hover:bg-[#7045D8] text-[#7045D8] hover:text-white text-xs font-bold inline-flex items-center gap-1 transition-all cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" /> 360°
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="px-4 py-3 border-t border-slate-100 dark:border-[#31275E] flex items-center justify-between">
          <button
            type="button"
            disabled={query.page <= 1}
            onClick={() => setQuery((p) => ({ ...p, page: Math.max(1, p.page - 1) }))}
            className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-[#31275E] text-xs font-bold flex items-center gap-1 disabled:opacity-40 cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" /> Prev
          </button>
          <span className="text-xs font-bold text-slate-500">
            Page {query.page} of {totalPages}
          </span>
          <button
            type="button"
            disabled={query.page >= totalPages}
            onClick={() => setQuery((p) => ({ ...p, page: p.page + 1 }))}
            className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-[#31275E] text-xs font-bold flex items-center gap-1 disabled:opacity-40 cursor-pointer"
          >
            Next <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
