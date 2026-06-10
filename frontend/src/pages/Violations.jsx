import React, { useState, useEffect, useCallback } from 'react';
import { Plus, Search, ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { SkeletonTable } from '../components/SkeletonRow';
import RiskBadge from '../components/RiskBadge';
import FilterChip from '../components/FilterChip';

const TABS = ['all', 'unresolved'];

const Violations = () => {
    const { user } = useAuth();
    const { showToast } = useToast();
    const isPolice = user?.role === 'police';

    const [tab, setTab] = useState('all');
    const [violations, setViolations] = useState([]);
    const [loading, setLoading] = useState(true);
    const [page, setPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);
    const [total, setTotal] = useState(0);

    // Filters
    const [filters, setFilters] = useState({ license_plate: '', type: '', vehicle_type: '', status: '', date_from: '', date_to: '' });

    // Manual entry modal
    const [showManual, setShowManual] = useState(false);
    const [manualForm, setManualForm] = useState({ license_plate: '', vehicle_type: 'Car', type: 'SIGNAL_JUMP', notes: '' });
    const [submitting, setSubmitting] = useState(false);

    // Registered users for resolve dropdown
    const [registeredUsers, setRegisteredUsers] = useState([]);

    // NL search
    const [nlQuery, setNlQuery] = useState('');
    const [nlSearching, setNlSearching] = useState(false);
    const [nlFilters, setNlFilters] = useState(null); // parsed filters from last NL search
    const [nlMode, setNlMode] = useState(false); // true = showing NL results

    // Resolve inline
    const [resolvingId, setResolvingId] = useState(null);
    const [resolveMode, setResolveMode] = useState('user'); // 'user' | 'plate'
    const [resolveSelectedPlate, setResolveSelectedPlate] = useState('');
    const [resolvePlate, setResolvePlate] = useState('');
    const [resolveSearch, setResolveSearch] = useState('');
    const [resolveDropdownOpen, setResolveDropdownOpen] = useState(false);

    const fetchViolations = useCallback(async () => {
        if (nlMode) return; // NL mode manages its own results
        setLoading(true);
        try {
            if (tab === 'unresolved') {
                const res = await api.get('/violations/unresolved');
                setViolations(res.data);
                setTotal(res.data.length);
                setTotalPages(1);
            } else {
                const params = new URLSearchParams({ page, page_size: 20 });
                Object.entries(filters).forEach(([k, v]) => { if (v) params.append(k, v); });
                const res = await api.get(`/violations?${params}`);
                setViolations(res.data.items);
                setTotal(res.data.total);
                setTotalPages(res.data.total_pages);
            }
        } catch (err) {
            showToast(err.response?.data?.detail || "Failed to fetch violations", 'error');
        } finally {
            setLoading(false);
        }
    }, [tab, page, filters]);

    useEffect(() => { fetchViolations(); }, [fetchViolations]);

    // Fetch registered users (citizens with a license plate) for the resolve dropdown
    useEffect(() => {
        if (isPolice) {
            api.get('/admin/resolve-options').then(res => {
                setRegisteredUsers(res.data);
            }).catch(() => {});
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
            const res = await api.post('/violations/search', { query: nlQuery });
            setViolations(res.data.items);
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
        fetchViolations();
    };

    const handleRemoveChip = (key) => {
        const updated = { ...nlFilters };
        delete updated[key];
        setNlFilters(updated);
    };

    const handleManualSubmit = async (e) => {
        e.preventDefault();
        setSubmitting(true);
        try {
            await api.post('/violations/manual', manualForm);
            showToast("Manual violation created", 'success');
            setShowManual(false);
            setManualForm({ license_plate: '', vehicle_type: 'Car', type: 'SIGNAL_JUMP', notes: '' });
            fetchViolations();
        } catch (err) {
            showToast(err.response?.data?.detail || "Failed to create violation", 'error');
        } finally {
            setSubmitting(false);
        }
    };

    const handleResolve = async (id) => {
        let plate = resolveMode === 'user' ? resolveSelectedPlate : resolvePlate.trim();
        if (!plate) { showToast(resolveMode === 'user' ? "Please select a user" : "Please enter a license plate", 'error'); return; }
        try {
            await api.put(`/violations/${id}/resolve`, { license_plate: plate });
            showToast("Violation resolved", 'success');
            setResolvingId(null);
            setResolvePlate('');
            setResolveSelectedPlate('');
            fetchViolations();
        } catch (err) {
            showToast(err.response?.data?.detail || "Failed to resolve", 'error');
        }
    };

    return (
        <div className="p-8">
            <div className="mb-6 flex justify-between items-end flex-wrap gap-4">
                <div>
                    <h2 className="text-2xl font-bold text-slate-800">Violations Audit Log</h2>
                    <p className="text-slate-500 mt-1">Review all automatically detected traffic offenses.</p>
                </div>
                {isPolice && (
                    <button
                        onClick={() => setShowManual(true)}
                        className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-xl font-medium transition"
                    >
                        <Plus className="w-4 h-4" /> Manual Violation
                    </button>
                )}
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
                                placeholder='AI search: "bikes without helmets this week"'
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

            {/* Tabs */}
            {isPolice && (
                <div className="flex gap-2 mb-4">
                    {TABS.map(t => (
                        <button
                            key={t}
                            onClick={() => { setTab(t); setPage(1); }}
                            className={`px-4 py-2 rounded-lg text-sm font-medium transition ${tab === t ? 'bg-blue-600 text-white' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'}`}
                        >
                            {t === 'all' ? 'All Violations' : 'Unresolved'}
                        </button>
                    ))}
                </div>
            )}

            {/* Filter bar */}
            {tab === 'all' && (
                <div className="bg-white rounded-xl border border-slate-200 p-4 mb-4 flex flex-wrap gap-3">
                    <div className="flex items-center gap-2 flex-1 min-w-[160px]">
                        <Search className="w-4 h-4 text-slate-400" />
                        <input
                            name="license_plate"
                            value={filters.license_plate}
                            onChange={handleFilterChange}
                            placeholder="License plate..."
                            className="text-sm outline-none w-full"
                        />
                    </div>
                    <select name="type" value={filters.type} onChange={handleFilterChange} className="text-sm border border-slate-200 rounded-lg px-3 py-1.5">
                        <option value="">All Types</option>
                        {['NO_HELMET', 'SIGNAL_JUMP', 'WRONG_WAY', 'NO_SEATBELT', 'SPEEDING', 'OVERLOAD'].map(t => (
                            <option key={t} value={t}>{t.replace('_', ' ')}</option>
                        ))}
                    </select>
                    <select name="vehicle_type" value={filters.vehicle_type} onChange={handleFilterChange} className="text-sm border border-slate-200 rounded-lg px-3 py-1.5">
                        <option value="">All Vehicles</option>
                        {['Car', 'Bike', 'Truck', 'Bus'].map(v => <option key={v} value={v}>{v}</option>)}
                    </select>
                    {isPolice && (
                        <select name="status" value={filters.status} onChange={handleFilterChange} className="text-sm border border-slate-200 rounded-lg px-3 py-1.5">
                            <option value="">All Status</option>
                            <option value="resolved">Resolved</option>
                            <option value="unresolved">Unresolved</option>
                        </select>
                    )}
                    <input type="date" name="date_from" value={filters.date_from} onChange={handleFilterChange} className="text-sm border border-slate-200 rounded-lg px-3 py-1.5" />
                    <input type="date" name="date_to" value={filters.date_to} onChange={handleFilterChange} className="text-sm border border-slate-200 rounded-lg px-3 py-1.5" />
                </div>
            )}

            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium text-sm">
                                <th className="p-4 pl-6">ID</th>
                                <th className="p-4">Timestamp</th>
                                <th className="p-4">Type</th>
                                <th className="p-4">Vehicle</th>
                                <th className="p-4">Plate</th>
                                <th className="p-4">Owner</th>
                                <th className="p-4">Risk</th>
                                <th className="p-4">Status</th>
                                <th className="p-4">Confidence</th>
                                {isPolice && tab === 'unresolved' && <th className="p-4">Action</th>}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-sm">
                            {loading ? (
                                <SkeletonTable rows={5} cols={isPolice && tab === 'unresolved' ? 9 : 8} />
                            ) : violations.length === 0 ? (
                                <tr>
                                    <td colSpan="8" className="p-8 text-center text-slate-500">No violations found.</td>
                                </tr>
                            ) : (
                                violations.map(v => (
                                    <React.Fragment key={v.id}>
                                        <tr className="hover:bg-slate-50 transition">
                                            <td className="p-4 pl-6 font-medium text-slate-900">#{v.id}</td>
                                            <td className="p-4 text-slate-600">{new Date(v.timestamp).toLocaleString()}</td>
                                            <td className="p-4">
                                                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-800">
                                                    {v.type?.replace('_', ' ')}
                                                </span>
                                            </td>
                                            <td className="p-4 text-slate-600">{v.vehicle_type || '-'}</td>
                                            <td className="p-4 font-mono text-slate-700">{v.license_plate || '-'}</td>
                                            <td className="p-4 text-slate-600 text-xs">{v.owner_name || <span className="text-slate-300">—</span>}</td>
                                            <td className="p-4">
                                                <RiskBadge score={v.risk_score} level={v.risk_level} />
                                            </td>
                                            <td className="p-4">
                                                <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${v.status === 'resolved' ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}`}>
                                                    {v.status || 'unresolved'}
                                                </span>
                                            </td>
                                            <td className="p-4 text-slate-600">{v.confidence_score ? `${(v.confidence_score * 100).toFixed(1)}%` : '-'}</td>
                                            {isPolice && tab === 'unresolved' && (
                                                <td className="p-4">
                                                    {resolvingId === v.id ? null : (
                                                        <button
                                                            onClick={() => { setResolvingId(v.id); setResolvePlate(''); setResolveSelectedPlate(''); setResolveMode('user'); setResolveSearch(''); setResolveDropdownOpen(false); }}
                                                            className="text-xs bg-blue-600 text-white px-3 py-1 rounded-lg hover:bg-blue-700"
                                                        >
                                                            Resolve
                                                        </button>
                                                    )}
                                                </td>
                                            )}
                                        </tr>
                                        {isPolice && tab === 'unresolved' && resolvingId === v.id && (
                                            <tr className="bg-blue-50">
                                                <td colSpan="9" className="px-6 py-3">
                                                    <div className="flex flex-wrap items-center gap-3">
                                                        {/* Mode toggle */}
                                                        <div className="flex rounded-lg border border-slate-300 overflow-hidden text-xs font-medium">
                                                            <button
                                                                onClick={() => setResolveMode('user')}
                                                                className={`px-3 py-1.5 transition ${resolveMode === 'user' ? 'bg-blue-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}
                                                            >
                                                                Select User
                                                            </button>
                                                            <button
                                                                onClick={() => setResolveMode('plate')}
                                                                className={`px-3 py-1.5 transition ${resolveMode === 'plate' ? 'bg-blue-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}
                                                            >
                                                                Enter Plate
                                                            </button>
                                                        </div>

                                                        {resolveMode === 'user' ? (
                                                            <div className="relative flex-1 max-w-xs">
                                                                {/* Search input */}
                                                                <input
                                                                    type="text"
                                                                    value={resolveSearch}
                                                                    onChange={e => { setResolveSearch(e.target.value); setResolveDropdownOpen(true); }}
                                                                    onFocus={() => setResolveDropdownOpen(true)}
                                                                    placeholder="Search by name or plate..."
                                                                    className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                                                />
                                                                {/* Selected badge */}
                                                                {resolveSelectedPlate && !resolveDropdownOpen && (
                                                                    <div className="mt-1 text-xs text-blue-700 font-medium px-1">
                                                                        Selected: {resolveSelectedPlate}
                                                                    </div>
                                                                )}
                                                                {/* Dropdown list */}
                                                                {resolveDropdownOpen && (
                                                                    <div className="absolute z-50 top-full left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg max-h-52 overflow-y-auto">
                                                                        {registeredUsers
                                                                            .filter(u => {
                                                                                const q = resolveSearch.toLowerCase();
                                                                                return !q || u.name.toLowerCase().includes(q) || u.license_plate.toLowerCase().includes(q);
                                                                            })
                                                                            .map(u => (
                                                                                <button
                                                                                    key={u.license_plate}
                                                                                    type="button"
                                                                                    onClick={() => {
                                                                                        setResolveSelectedPlate(u.license_plate);
                                                                                        setResolveSearch(`${u.name} — ${u.license_plate}`);
                                                                                        setResolveDropdownOpen(false);
                                                                                    }}
                                                                                    className={`w-full text-left px-3 py-2 text-sm hover:bg-blue-50 flex items-center justify-between gap-2 ${resolveSelectedPlate === u.license_plate ? 'bg-blue-50 text-blue-700' : 'text-slate-700'}`}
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
                                                                        {registeredUsers.filter(u => {
                                                                            const q = resolveSearch.toLowerCase();
                                                                            return !q || u.name.toLowerCase().includes(q) || u.license_plate.toLowerCase().includes(q);
                                                                        }).length === 0 && (
                                                                            <div className="px-3 py-2 text-sm text-slate-400">No matches found</div>
                                                                        )}
                                                                    </div>
                                                                )}
                                                            </div>
                                                        ) : (
                                                            <input
                                                                value={resolvePlate}
                                                                onChange={e => setResolvePlate(e.target.value.toUpperCase())}
                                                                placeholder="Enter license plate..."
                                                                className="border border-slate-300 rounded-lg px-3 py-1.5 text-sm flex-1 max-w-xs uppercase"
                                                            />
                                                        )}

                                                        <button
                                                            onClick={() => handleResolve(v.id)}
                                                            className="bg-emerald-600 text-white px-4 py-1.5 rounded-lg text-sm hover:bg-emerald-700"
                                                        >
                                                            Submit
                                                        </button>
                                                        <button
                                                            onClick={() => { setResolvingId(null); setResolvePlate(''); setResolveSelectedPlate(''); setResolveSearch(''); setResolveDropdownOpen(false); }}
                                                            className="text-slate-500 text-sm hover:text-slate-700"
                                                        >
                                                            Cancel
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        )}
                                    </React.Fragment>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>

                {/* Pagination */}
                {tab === 'all' && totalPages > 1 && (
                    <div className="flex items-center justify-between px-6 py-4 border-t border-slate-100">
                        <span className="text-sm text-slate-500">Total: {total} violations</span>
                        <div className="flex items-center gap-2">
                            <button
                                onClick={() => setPage(p => Math.max(1, p - 1))}
                                disabled={page === 1}
                                className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50"
                            >
                                <ChevronLeft className="w-4 h-4" />
                            </button>
                            <span className="text-sm text-slate-600">Page {page} of {totalPages}</span>
                            <button
                                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                                disabled={page === totalPages}
                                className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50"
                            >
                                <ChevronRight className="w-4 h-4" />
                            </button>
                        </div>
                    </div>
                )}
            </div>

            {/* Manual Violation Modal */}
            {showManual && (
                <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
                    <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6">
                        <h3 className="text-lg font-bold text-slate-800 mb-4">Add Manual Violation</h3>
                        <form onSubmit={handleManualSubmit} className="space-y-4">
                            <div>
                                <label className="block text-sm font-medium text-slate-700 mb-1">License Plate *</label>
                                <input
                                    required
                                    value={manualForm.license_plate}
                                    onChange={e => setManualForm(p => ({ ...p, license_plate: e.target.value }))}
                                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                                    placeholder="e.g. MH12AB1234"
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-slate-700 mb-1">Vehicle Type *</label>
                                <select
                                    value={manualForm.vehicle_type}
                                    onChange={e => setManualForm(p => ({ ...p, vehicle_type: e.target.value }))}
                                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                                >
                                    {['Car', 'Bike', 'Truck', 'Bus'].map(v => <option key={v} value={v}>{v}</option>)}
                                </select>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-slate-700 mb-1">Violation Type *</label>
                                <select
                                    value={manualForm.type}
                                    onChange={e => setManualForm(p => ({ ...p, type: e.target.value }))}
                                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                                >
                                    {['NO_HELMET', 'SIGNAL_JUMP', 'WRONG_WAY', 'NO_SEATBELT', 'SPEEDING', 'OVERLOAD'].map(t => (
                                        <option key={t} value={t}>{t.replace('_', ' ')}</option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-slate-700 mb-1">Notes</label>
                                <textarea
                                    value={manualForm.notes}
                                    onChange={e => setManualForm(p => ({ ...p, notes: e.target.value }))}
                                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                                    rows={3}
                                    placeholder="Optional notes..."
                                />
                            </div>
                            <div className="flex gap-3 pt-2">
                                <button
                                    type="submit"
                                    disabled={submitting}
                                    className="flex-1 bg-blue-600 hover:bg-blue-700 text-white py-2 rounded-xl font-medium transition disabled:opacity-75"
                                >
                                    {submitting ? 'Creating...' : 'Create Violation'}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setShowManual(false)}
                                    className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-700 py-2 rounded-xl font-medium transition"
                                >
                                    Cancel
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};

export default Violations;
