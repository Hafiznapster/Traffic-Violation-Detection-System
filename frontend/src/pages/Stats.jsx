import React, { useState, useEffect, useCallback } from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, PieChart, Pie, Cell, ComposedChart, Line, Area } from 'recharts';
import api from '../services/api';
import { useToast } from '../context/ToastContext';
import RiskBadge from '../components/RiskBadge';

const COLORS = ['#0088FE', '#00C49F', '#FFBB28', '#FF8042', '#a855f7', '#ef4444'];

const StatCard = ({ label, value }) => (
    <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200">
        <p className="text-sm text-slate-500">{label}</p>
        <p className="text-3xl font-bold text-slate-800 mt-1">{value}</p>
    </div>
);

const Stats = () => {
    const { showToast } = useToast();
    const [stats, setStats] = useState(null);
    const [loading, setLoading] = useState(true);
    const [dateFrom, setDateFrom] = useState('');
    const [dateTo, setDateTo] = useState('');
    const [leaderboard, setLeaderboard] = useState([]);
    const [predictions, setPredictions] = useState({});
    const [selectedPredTypes, setSelectedPredTypes] = useState(['NO_HELMET', 'SIGNAL_JUMP']);

    const fetchStats = useCallback(async () => {
        setLoading(true);
        try {
            const params = new URLSearchParams();
            if (dateFrom) params.append('date_from', dateFrom);
            if (dateTo) params.append('date_to', dateTo);
            const [statsRes, leaderRes, predRes] = await Promise.all([
                api.get(`/stats?${params}`),
                api.get('/stats/risk-leaderboard'),
                api.get('/stats/predictions'),
            ]);
            setStats(statsRes.data);
            setLeaderboard(leaderRes.data);
            setPredictions(predRes.data);
        } catch (err) {
            showToast(err.response?.data?.detail || "Failed to fetch stats", 'error');
        } finally {
            setLoading(false);
        }
    }, [dateFrom, dateTo]);

    useEffect(() => { fetchStats(); }, [fetchStats]);

    const pieData = stats?.violations_by_type?.map(item => ({
        name: item.type?.replace('_', ' '),
        value: item.count,
    })) || [];

    const barData = stats?.violations_by_vehicle?.map(item => ({
        name: item.vehicle_type,
        Violations: item.count,
    })) || [];

    const fineStatusData = stats?.fines_by_status?.map(item => ({
        name: item.status?.charAt(0).toUpperCase() + item.status?.slice(1),
        Fines: item.count,
    })) || [];

    return (
        <div className="p-8">
            <div className="mb-6 flex justify-between items-end flex-wrap gap-4">
                <div>
                    <h2 className="text-2xl font-bold text-slate-800">Analytics & Statistics</h2>
                    <p className="text-slate-500 mt-1">System-wide traffic violation intelligence.</p>
                </div>
                <div className="flex items-center gap-3">
                    <input
                        type="date"
                        value={dateFrom}
                        onChange={e => setDateFrom(e.target.value)}
                        className="text-sm border border-slate-200 rounded-lg px-3 py-1.5"
                    />
                    <span className="text-slate-400 text-sm">to</span>
                    <input
                        type="date"
                        value={dateTo}
                        onChange={e => setDateTo(e.target.value)}
                        className="text-sm border border-slate-200 rounded-lg px-3 py-1.5"
                    />
                </div>
            </div>

            {loading ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
                    {[1, 2, 3].map(i => (
                        <div key={i} className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200 animate-pulse">
                            <div className="h-4 bg-slate-200 rounded w-1/2 mb-3" />
                            <div className="h-8 bg-slate-200 rounded w-1/3" />
                        </div>
                    ))}
                </div>
            ) : (
                <>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
                        <StatCard label="Total Violations" value={stats?.total_violations ?? 0} />
                        <StatCard label="Total Fines" value={stats?.total_fines ?? 0} />
                        <StatCard label="Total Collected" value={`₹${(stats?.total_collected ?? 0).toLocaleString()}`} />
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                        {/* Violations by type */}
                        <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
                            <h3 className="font-bold text-slate-700 mb-6">Violations by Type</h3>
                            <div className="h-72">
                                {pieData.length > 0 ? (
                                    <ResponsiveContainer width="100%" height="100%">
                                        <PieChart>
                                            <Pie data={pieData} cx="50%" cy="50%" outerRadius={90} dataKey="value"
                                                label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                                                labelLine={false}
                                            >
                                                {pieData.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                                            </Pie>
                                            <Tooltip />
                                            <Legend />
                                        </PieChart>
                                    </ResponsiveContainer>
                                ) : (
                                    <div className="h-full flex items-center justify-center text-slate-400">No data</div>
                                )}
                            </div>
                        </div>

                        {/* Violations by vehicle */}
                        <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
                            <h3 className="font-bold text-slate-700 mb-6">Violations by Vehicle Type</h3>
                            <div className="h-72">
                                {barData.length > 0 ? (
                                    <ResponsiveContainer width="100%" height="100%">
                                        <BarChart data={barData} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
                                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                                            <XAxis dataKey="name" stroke="#64748b" />
                                            <YAxis stroke="#64748b" />
                                            <Tooltip />
                                            <Bar dataKey="Violations" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                                        </BarChart>
                                    </ResponsiveContainer>
                                ) : (
                                    <div className="h-full flex items-center justify-center text-slate-400">No data</div>
                                )}
                            </div>
                        </div>

                        {/* Fines by status */}
                        <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
                            <h3 className="font-bold text-slate-700 mb-6">Fines by Payment Status</h3>
                            <div className="h-72">
                                {fineStatusData.length > 0 ? (
                                    <ResponsiveContainer width="100%" height="100%">
                                        <BarChart data={fineStatusData} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
                                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                                            <XAxis dataKey="name" stroke="#64748b" />
                                            <YAxis stroke="#64748b" />
                                            <Tooltip />
                                            <Bar dataKey="Fines" fill="#10b981" radius={[4, 4, 0, 0]} />
                                        </BarChart>
                                    </ResponsiveContainer>
                                ) : (
                                    <div className="h-full flex items-center justify-center text-slate-400">No data</div>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* Risk Leaderboard */}
                    {leaderboard.length > 0 && (
                        <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200 mt-6">
                            <h3 className="font-bold text-slate-700 mb-4">Top Risk Plates</h3>
                            <div className="overflow-x-auto">
                                <table className="w-full text-sm">
                                    <thead>
                                        <tr className="text-left text-xs text-slate-500 border-b border-slate-100">
                                            <th className="pb-2 pr-4">#</th>
                                            <th className="pb-2 pr-4">Plate</th>
                                            <th className="pb-2 pr-4">Owner</th>
                                            <th className="pb-2 pr-4">Vehicle</th>
                                            <th className="pb-2 pr-4">Risk Score</th>
                                            <th className="pb-2 pr-4">Violations</th>
                                            <th className="pb-2">Breakdown</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-50">
                                        {leaderboard.map((entry, i) => (
                                            <tr key={entry.license_plate} className="hover:bg-slate-50">
                                                <td className="py-2 pr-4 text-slate-400 font-mono">{i + 1}</td>
                                                <td className="py-2 pr-4 font-mono font-semibold text-slate-800">{entry.license_plate}</td>
                                                <td className="py-2 pr-4 text-slate-600">{entry.owner_name || '—'}</td>
                                                <td className="py-2 pr-4 text-slate-500">{entry.vehicle_type}</td>
                                                <td className="py-2 pr-4">
                                                    <RiskBadge score={entry.risk_score} level={entry.risk_level} />
                                                </td>
                                                <td className="py-2 pr-4 font-semibold text-slate-700">{entry.total_violations}</td>
                                                <td className="py-2 text-xs text-slate-400">
                                                    {entry.breakdown.map(b => `${b.type.replace('_',' ')}×${b.count}`).join(', ')}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}

                    {/* Trend Predictions */}
                    <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200 mt-6">
                        <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
                            <div>
                                <h3 className="font-bold text-slate-700">Predicted — Next 7 Days</h3>
                                <p className="text-xs text-slate-400 mt-0.5">Linear regression forecast per violation type</p>
                            </div>
                            <div className="flex flex-wrap gap-2">
                                {['NO_HELMET','SIGNAL_JUMP','WRONG_WAY','NO_SEATBELT','SPEEDING','OVERLOAD'].map(t => (
                                    <button
                                        key={t}
                                        onClick={() => setSelectedPredTypes(prev =>
                                            prev.includes(t) ? prev.filter(x => x !== t) : [...prev, t]
                                        )}
                                        className={`text-xs px-2.5 py-1 rounded-full border font-medium transition ${
                                            selectedPredTypes.includes(t)
                                                ? 'bg-blue-600 text-white border-blue-600'
                                                : 'bg-white text-slate-500 border-slate-200 hover:border-slate-400'
                                        }`}
                                    >
                                        {t.replace('_',' ')}
                                    </button>
                                ))}
                            </div>
                        </div>
                        <div className="space-y-6">
                            {selectedPredTypes.map(vtype => {
                                const pred = predictions[vtype];
                                if (!pred) return null;
                                if (pred.insufficient_data) {
                                    return (
                                        <div key={vtype} className="text-sm text-slate-400 italic">
                                            {vtype.replace('_',' ')}: insufficient data ({pred.days_available || 0} days available, need 7+)
                                        </div>
                                    );
                                }
                                const chartData = pred.forecast.map(f => ({
                                    date: f.date.slice(5), // MM-DD
                                    predicted: f.predicted_count,
                                    lower: f.lower,
                                    upper: f.upper,
                                }));
                                return (
                                    <div key={vtype}>
                                        <p className="text-xs font-semibold text-slate-500 mb-2 uppercase tracking-wide">
                                            {vtype.replace('_',' ')}
                                            <span className="ml-2 font-normal normal-case text-slate-400">
                                                (based on {pred.days_of_data} days of data)
                                            </span>
                                        </p>
                                        <div className="h-48">
                                            <ResponsiveContainer width="100%" height="100%">
                                                <ComposedChart data={chartData} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
                                                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                                                    <XAxis dataKey="date" stroke="#64748b" tick={{ fontSize: 11 }} />
                                                    <YAxis stroke="#64748b" tick={{ fontSize: 11 }} />
                                                    <Tooltip />
                                                    <Area type="monotone" dataKey="upper" fill="#bfdbfe" stroke="none" name="Upper bound" />
                                                    <Area type="monotone" dataKey="lower" fill="#ffffff" stroke="none" name="Lower bound" />
                                                    <Line type="monotone" dataKey="predicted" stroke="#3b82f6" strokeWidth={2} dot={{ r: 3 }} name="Predicted" />
                                                </ComposedChart>
                                            </ResponsiveContainer>
                                        </div>
                                    </div>
                                );
                            })}
                            {selectedPredTypes.length === 0 && (
                                <p className="text-slate-400 text-sm text-center py-4">Select violation types above to view forecasts.</p>
                            )}
                        </div>
                    </div>
                </>
            )}
        </div>
    );
};

export default Stats;
