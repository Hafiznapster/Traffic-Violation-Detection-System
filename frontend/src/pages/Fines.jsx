import React, { useState, useEffect, useCallback } from 'react';
import { CheckCircle, AlertCircle, Clock, ChevronLeft, ChevronRight, Download, MessageSquare, UserPlus, Sparkles } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { SkeletonTable } from '../components/SkeletonRow';
import FilterChip from '../components/FilterChip';

const StatusBadge = ({ status }) => {
    const styles = {
        paid: 'bg-emerald-100 text-emerald-800',
        unpaid: 'bg-amber-100 text-amber-800',
        overdue: 'bg-red-100 text-red-800',
        waived: 'bg-blue-100 text-blue-800',
    };
    const icons = {
        paid: <CheckCircle className="w-3.5 h-3.5" />,
        unpaid: <AlertCircle className="w-3.5 h-3.5" />,
        overdue: <Clock className="w-3.5 h-3.5" />,
        waived: <CheckCircle className="w-3.5 h-3.5" />,
    };
    return (
        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${styles[status] || 'bg-slate-100 text-slate-700'}`}>
            {icons[status]} {status?.charAt(0).toUpperCase() + status?.slice(1)}
        </span>
    );
};

const Fines = () => {
    const { user } = useAuth();
    const { showToast } = useToast();
    const isPolice = user?.role === 'police';

    const [fines, setFines] = useState([]);
    const [loading, setLoading] = useState(true);
    const [page, setPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);
    const [total, setTotal] = useState(0);

    const [filters, setFilters] = useState({ payment_status: '', date_from: '', date_to: '' });

    // NL search
    const [nlQuery, setNlQuery] = useState('');
    const [nlSearching, setNlSearching] = useState(false);
    const [nlFilters, setNlFilters] = useState(null);
    const [nlMode, setNlMode] = useState(false);

    // Dispute modal
    const [disputeId, setDisputeId] = useState(null);
    const [disputeReason, setDisputeReason] = useState('');
    const [submitting, setSubmitting] = useState(false);

    // Assign modal
    const [assignFineId, setAssignFineId] = useState(null);
    const [assignMode, setAssignMode] = useState('user'); // 'user' | 'plate'
    const [assignOptions, setAssignOptions] = useState([]);
    const [assignSearch, setAssignSearch] = useState('');
    const [assignDropdownOpen, setAssignDropdownOpen] = useState(false);
    const [assignSelectedPlate, setAssignSelectedPlate] = useState('');
    const [assignPlate, setAssignPlate] = useState('');
    const [assigning, setAssigning] = useState(false);

    const fetchFines = useCallback(async () => {
        if (nlMode) return;
        setLoading(true);
        try {
            const params = new URLSearchParams({ page, page_size: 20 });
            Object.entries(filters).forEach(([k, v]) => { if (v) params.append(k, v); });
            const res = await api.get(`/fines?${params}`);
            setFines(res.data.items);
            setTotal(res.data.total);
            setTotalPages(res.data.total_pages);
        } catch (err) {
            showToast(err.response?.data?.detail || "Failed to fetch fines", 'error');
        } finally {
            setLoading(false);
        }
    }, [page, filters]);

    useEffect(() => { fetchFines(); }, [fetchFines]);

    useEffect(() => {
        if (isPolice) {
            api.get('/admin/resolve-options').then(res => setAssignOptions(res.data)).catch(() => {});
        }
    }, [isPolice]);

    const handleFilterChange = (e) => {
        setFilters(prev => ({ ...prev, [e.target.name]: e.target.value }));
        setPage(1);
        setNlMode(false);
        setNlFilters(null);
    };

    const handleNlSearch = async (e) => {
        e.preventDefault();
        if (!nlQuery.trim()) return;
        setNlSearching(true);
        setNlMode(true);
        setLoading(true);
        try {
            const res = await api.post('/fines/search', { query: nlQuery });
            setFines(res.data.items);
            setTotal(res.data.total);
            setTotalPages(res.data.total_pages);
            setNlFilters(res.data.parsed_filters || {});
        } catch (err) {
            showToast(err.response?.data?.detail || 'AI search failed', 'error');
            setNlMode(false);
        } finally {
            setNlSearching(false);
            setLoading(false);
        }
    };

    const handleClearNl = () => {
        setNlMode(false);
        setNlFilters(null);
        setNlQuery('');
        fetchFines();
    };

    const handleRemoveChip = (key) => {
        const updated = { ...nlFilters };
        delete updated[key];
        setNlFilters(updated);
    };

    const openAssign = (fineId) => {
        setAssignFineId(fineId);
        setAssignMode('user');
        setAssignSearch('');
        setAssignSelectedPlate('');
        setAssignPlate('');
        setAssignDropdownOpen(false);
    };

    const handleAssign = async () => {
        const plate = assignMode === 'user' ? assignSelectedPlate : assignPlate.trim().toUpperCase();
        if (!plate) { showToast(assignMode === 'user' ? 'Please select a user' : 'Please enter a plate', 'error'); return; }
        setAssigning(true);
        try {
            await api.put(`/fines/${assignFineId}/assign`, { license_plate: plate });
            showToast('Fine assigned successfully', 'success');
            setAssignFineId(null);
            fetchFines();
        } catch (err) {
            showToast(err.response?.data?.detail || 'Failed to assign fine', 'error');
        } finally {
            setAssigning(false);
        }
    };

    const handlePay = async (id) => {
        try {
            await api.put(`/fines/${id}/pay`);
            showToast("Fine paid successfully", 'success');
            fetchFines();
        } catch (err) {
            showToast(err.response?.data?.detail || "Failed to process payment", 'error');
        }
    };

    const handleDisputeSubmit = async () => {
        setSubmitting(true);
        try {
            await api.post(`/fines/${disputeId}/dispute`, { dispute_reason: disputeReason });
            showToast("Dispute submitted successfully", 'success');
            setDisputeId(null);
            setDisputeReason('');
            fetchFines();
        } catch (err) {
            showToast(err.response?.data?.detail || "Failed to submit dispute", 'error');
        } finally {
            setSubmitting(false);
        }
    };

    const handleDisputeAction = async (id, action) => {
        try {
            await api.put(`/fines/${id}/dispute/${action}`);
            showToast(`Dispute ${action}ed`, 'success');
            fetchFines();
        } catch (err) {
            showToast(err.response?.data?.detail || `Failed to ${action} dispute`, 'error');
        }
    };

    const handleDownloadReceipt = async (id) => {
        try {
            const res = await api.get(`/fines/${id}/receipt`, { responseType: 'blob' });
            const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
            const a = document.createElement('a');
            a.href = url;
            a.download = `receipt_${id}.pdf`;
            a.click();
            window.URL.revokeObjectURL(url);
        } catch (err) {
            showToast("Failed to download receipt", 'error');
        }
    };

    return (
        <div className="p-8">
            <div className="mb-6">
                <h2 className="text-2xl font-bold text-slate-800">Fines & Penalties</h2>
                <p className="text-slate-500 mt-1">Manage generated fines and track payment status.</p>
            </div>

            {/* NL Search bar — police only */}
            {isPolice && (
                <form onSubmit={handleNlSearch} className="mb-4">
                    <div className="flex gap-2">
                        <div className="relative flex-1">
                            <Sparkles className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-violet-400" />
                            <input
                                value={nlQuery}
                                onChange={e => setNlQuery(e.target.value)}
                                placeholder='AI search: "overdue fines above 2000 rupees"'
                                className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-violet-400 bg-white"
                            />
                        </div>
                        <button
                            type="submit"
                            disabled={nlSearching || !nlQuery.trim()}
                            className="bg-violet-600 hover:bg-violet-700 text-white px-4 py-2 rounded-xl text-sm font-medium transition disabled:opacity-60"
                        >
                            {nlSearching ? 'Searching...' : 'Search'}
                        </button>
                        {nlMode && (
                            <button type="button" onClick={handleClearNl} className="text-sm text-slate-500 hover:text-slate-700 px-2">
                                Clear
                            </button>
                        )}
                    </div>
                    {nlMode && nlFilters && (
                        <FilterChip filters={nlFilters} onRemove={handleRemoveChip} />
                    )}
                </form>
            )}

            {/* Filter bar */}
            <div className="bg-white rounded-xl border border-slate-200 p-4 mb-4 flex flex-wrap gap-3">
                <select name="payment_status" value={filters.payment_status} onChange={handleFilterChange} className="text-sm border border-slate-200 rounded-lg px-3 py-1.5">
                    <option value="">All Status</option>
                    <option value="unpaid">Unpaid</option>
                    <option value="paid">Paid</option>
                    <option value="waived">Waived</option>
                </select>
                <input type="date" name="date_from" value={filters.date_from} onChange={handleFilterChange} className="text-sm border border-slate-200 rounded-lg px-3 py-1.5" />
                <input type="date" name="date_to" value={filters.date_to} onChange={handleFilterChange} className="text-sm border border-slate-200 rounded-lg px-3 py-1.5" />
            </div>

            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium text-sm">
                                <th className="p-4 pl-6">Fine ID</th>
                                <th className="p-4">Violation</th>
                                <th className="p-4">Plate / Owner</th>
                                <th className="p-4">Amount</th>
                                <th className="p-4">Due Date</th>
                                <th className="p-4">Status</th>
                                <th className="p-4">Dispute</th>
                                <th className="p-4 text-right pr-6">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-sm">
                            {loading ? (
                                <SkeletonTable rows={5} cols={7} />
                            ) : fines.length === 0 ? (
                                <tr>
                                    <td colSpan="7" className="p-8 text-center text-slate-500">No fines generated yet.</td>
                                </tr>
                            ) : (
                                fines.map(f => (
                                    <tr key={f.id} className="hover:bg-slate-50 transition">
                                        <td className="p-4 pl-6 font-medium text-slate-900">#{f.id}</td>
                                        <td className="p-4 text-slate-500">#{f.violation_id}</td>
                                        <td className="p-4">
                                            {f.license_plate ? (
                                                <div>
                                                    <span className="font-mono text-slate-700 text-xs">{f.license_plate}</span>
                                                    {f.owner_name && <div className="text-xs text-slate-400 mt-0.5">{f.owner_name}</div>}
                                                </div>
                                            ) : (
                                                <span className="text-slate-300 text-xs">Unassigned</span>
                                            )}
                                        </td>
                                        <td className="p-4 font-semibold text-slate-700">₹{f.amount}</td>
                                        <td className="p-4 text-slate-500 text-xs">
                                            {f.due_date ? new Date(f.due_date).toLocaleDateString() : '-'}
                                        </td>
                                        <td className="p-4"><StatusBadge status={f.payment_status} /></td>
                                        <td className="p-4">
                                            {f.dispute_status ? (
                                                <div>
                                                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${f.dispute_status === 'pending' ? 'bg-yellow-100 text-yellow-700' : f.dispute_status === 'accepted' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                                                        {f.dispute_status}
                                                    </span>
                                                    {isPolice && f.ai_recommendation && (
                                                        <div className="mt-1 flex items-center gap-1.5">
                                                            <span className={`text-xs px-1.5 py-0.5 rounded font-semibold ${f.ai_recommendation === 'accept' ? 'bg-green-100 text-green-700' : f.ai_recommendation === 'reject' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'}`}>
                                                                AI: {f.ai_recommendation}
                                                            </span>
                                                            {f.ai_reasoning && (
                                                                <span className="text-xs text-slate-400 italic truncate max-w-[160px]" title={f.ai_reasoning}>
                                                                    {f.ai_reasoning}
                                                                </span>
                                                            )}
                                                        </div>
                                                    )}
                                                </div>
                                            ) : '-'}
                                        </td>
                                        <td className="p-4 text-right pr-6">
                                            <div className="flex items-center justify-end gap-2 flex-wrap">
                                                {/* Assign button for police on unassigned fines */}
                                                {isPolice && !f.license_plate && (
                                                    <button
                                                        onClick={() => openAssign(f.id)}
                                                        className="bg-violet-600 hover:bg-violet-700 text-white px-3 py-1.5 rounded text-xs font-medium transition flex items-center gap-1"
                                                    >
                                                        <UserPlus className="w-3 h-3" /> Assign
                                                    </button>
                                                )}
                                                {/* Reassign button for police on already-assigned fines */}
                                                {isPolice && f.license_plate && (f.payment_status === 'unpaid' || f.payment_status === 'overdue') && (
                                                    <button
                                                        onClick={() => openAssign(f.id)}
                                                        className="bg-slate-200 hover:bg-slate-300 text-slate-700 px-3 py-1.5 rounded text-xs font-medium transition"
                                                    >
                                                        Reassign
                                                    </button>
                                                )}
                                                {/* Pay button */}
                                                {(f.payment_status === 'unpaid' || f.payment_status === 'overdue') && (
                                                    <button
                                                        onClick={() => handlePay(f.id)}
                                                        className="bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 rounded text-xs font-medium transition"
                                                    >
                                                        {isPolice ? 'Mark Paid' : 'Pay Fine'}
                                                    </button>
                                                )}
                                                {/* Dispute button for citizens */}
                                                {!isPolice && (f.payment_status === 'unpaid' || f.payment_status === 'overdue') && !f.dispute_status && (
                                                    <button
                                                        onClick={() => { setDisputeId(f.id); setDisputeReason(''); }}
                                                        className="bg-amber-500 hover:bg-amber-600 text-white px-3 py-1.5 rounded text-xs font-medium transition flex items-center gap-1"
                                                    >
                                                        <MessageSquare className="w-3 h-3" /> Dispute
                                                    </button>
                                                )}
                                                {/* Accept/Reject for police on pending disputes */}
                                                {isPolice && f.dispute_status === 'pending' && (
                                                    <>
                                                        <button
                                                            onClick={() => handleDisputeAction(f.id, 'accept')}
                                                            className="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded text-xs font-medium"
                                                        >
                                                            Accept
                                                        </button>
                                                        <button
                                                            onClick={() => handleDisputeAction(f.id, 'reject')}
                                                            className="bg-red-600 hover:bg-red-700 text-white px-3 py-1.5 rounded text-xs font-medium"
                                                        >
                                                            Reject
                                                        </button>
                                                    </>
                                                )}
                                                {/* Download receipt for paid fines */}
                                                {f.payment_status === 'paid' && (
                                                    <button
                                                        onClick={() => handleDownloadReceipt(f.id)}
                                                        className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-1.5 rounded text-xs font-medium flex items-center gap-1"
                                                    >
                                                        <Download className="w-3 h-3" /> Receipt
                                                    </button>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>

                {/* Pagination */}
                {totalPages > 1 && (
                    <div className="flex items-center justify-between px-6 py-4 border-t border-slate-100">
                        <span className="text-sm text-slate-500">Total: {total} fines</span>
                        <div className="flex items-center gap-2">
                            <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1} className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50">
                                <ChevronLeft className="w-4 h-4" />
                            </button>
                            <span className="text-sm text-slate-600">Page {page} of {totalPages}</span>
                            <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages} className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50">
                                <ChevronRight className="w-4 h-4" />
                            </button>
                        </div>
                    </div>
                )}
            </div>

            {/* Assign Modal */}
            {assignFineId && (
                <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
                    <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6">
                        <h3 className="text-lg font-bold text-slate-800 mb-1">Assign Fine</h3>
                        <p className="text-sm text-slate-500 mb-4">Link this fine to a registered user or enter a license plate manually.</p>

                        {/* Mode toggle */}
                        <div className="flex rounded-lg border border-slate-300 overflow-hidden text-xs font-medium mb-4">
                            <button onClick={() => setAssignMode('user')} className={`flex-1 px-3 py-2 transition ${assignMode === 'user' ? 'bg-blue-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}>
                                Select User / Registry
                            </button>
                            <button onClick={() => setAssignMode('plate')} className={`flex-1 px-3 py-2 transition ${assignMode === 'plate' ? 'bg-blue-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}>
                                Enter Plate Manually
                            </button>
                        </div>

                        {assignMode === 'user' ? (
                            <div className="relative mb-4">
                                <input
                                    type="text"
                                    value={assignSearch}
                                    onChange={e => { setAssignSearch(e.target.value); setAssignDropdownOpen(true); }}
                                    onFocus={() => setAssignDropdownOpen(true)}
                                    placeholder="Search by name or plate..."
                                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                                />
                                {assignSelectedPlate && !assignDropdownOpen && (
                                    <div className="mt-1 text-xs text-blue-700 font-medium px-1">Selected: {assignSelectedPlate}</div>
                                )}
                                {assignDropdownOpen && (
                                    <div className="absolute z-50 top-full left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg max-h-52 overflow-y-auto">
                                        {assignOptions
                                            .filter(u => {
                                                const q = assignSearch.toLowerCase();
                                                return !q || u.name.toLowerCase().includes(q) || u.license_plate.toLowerCase().includes(q);
                                            })
                                            .map(u => (
                                                <button
                                                    key={u.license_plate}
                                                    type="button"
                                                    onClick={() => { setAssignSelectedPlate(u.license_plate); setAssignSearch(`${u.name} — ${u.license_plate}`); setAssignDropdownOpen(false); }}
                                                    className={`w-full text-left px-3 py-2 text-sm hover:bg-blue-50 flex items-center justify-between gap-2 ${assignSelectedPlate === u.license_plate ? 'bg-blue-50 text-blue-700' : 'text-slate-700'}`}
                                                >
                                                    <span>
                                                        <span className="font-medium">{u.name}</span>
                                                        <span className="text-slate-400 ml-2 font-mono text-xs">{u.license_plate}</span>
                                                    </span>
                                                    <span className={`text-xs px-1.5 py-0.5 rounded font-medium flex-shrink-0 ${u.source === 'user' ? 'bg-blue-100 text-blue-600' : 'bg-slate-100 text-slate-500'}`}>
                                                        {u.source === 'user' ? 'User' : 'Registry'}
                                                    </span>
                                                </button>
                                            ))
                                        }
                                        {assignOptions.filter(u => { const q = assignSearch.toLowerCase(); return !q || u.name.toLowerCase().includes(q) || u.license_plate.toLowerCase().includes(q); }).length === 0 && (
                                            <div className="px-3 py-2 text-sm text-slate-400">No matches found</div>
                                        )}
                                    </div>
                                )}
                            </div>
                        ) : (
                            <input
                                type="text"
                                value={assignPlate}
                                onChange={e => setAssignPlate(e.target.value.toUpperCase())}
                                placeholder="e.g. MH12AB1234"
                                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm mb-4 uppercase focus:outline-none focus:ring-2 focus:ring-blue-500"
                            />
                        )}

                        <div className="flex gap-3 mt-2">
                            <button onClick={handleAssign} disabled={assigning} className="flex-1 bg-violet-600 hover:bg-violet-700 text-white py-2 rounded-xl font-medium transition disabled:opacity-75">
                                {assigning ? 'Assigning...' : 'Assign Fine'}
                            </button>
                            <button onClick={() => setAssignFineId(null)} className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-700 py-2 rounded-xl font-medium">
                                Cancel
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Dispute Modal */}
            {disputeId && (
                <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
                    <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6">
                        <h3 className="text-lg font-bold text-slate-800 mb-4">Submit Dispute</h3>
                        <p className="text-sm text-slate-600 mb-4">Explain why you believe this fine is incorrect.</p>
                        <textarea
                            value={disputeReason}
                            onChange={e => setDisputeReason(e.target.value)}
                            className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm mb-4"
                            rows={4}
                            placeholder="Reason for dispute (optional)..."
                        />
                        <div className="flex gap-3">
                            <button
                                onClick={handleDisputeSubmit}
                                disabled={submitting}
                                className="flex-1 bg-amber-500 hover:bg-amber-600 text-white py-2 rounded-xl font-medium transition disabled:opacity-75"
                            >
                                {submitting ? 'Submitting...' : 'Submit Dispute'}
                            </button>
                            <button
                                onClick={() => setDisputeId(null)}
                                className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-700 py-2 rounded-xl font-medium"
                            >
                                Cancel
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default Fines;
