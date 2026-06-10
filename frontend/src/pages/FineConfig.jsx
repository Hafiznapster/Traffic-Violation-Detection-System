import React, { useState, useEffect } from 'react';
import { Save } from 'lucide-react';
import api from '../services/api';
import { useToast } from '../context/ToastContext';

const FineConfig = () => {
    const { showToast } = useToast();
    const [configs, setConfigs] = useState([]);
    const [loading, setLoading] = useState(true);
    const [editValues, setEditValues] = useState({});
    const [saving, setSaving] = useState({});

    useEffect(() => {
        fetchConfigs();
    }, []);

    const fetchConfigs = async () => {
        setLoading(true);
        try {
            const res = await api.get('/fine-config');
            setConfigs(res.data);
            const vals = {};
            res.data.forEach(c => { vals[c.violation_type] = c.fine_amount; });
            setEditValues(vals);
        } catch (err) {
            showToast(err.response?.data?.detail || "Failed to load fine configs", 'error');
        } finally {
            setLoading(false);
        }
    };

    const handleSave = async (violationType) => {
        const amount = parseFloat(editValues[violationType]);
        if (!amount || amount <= 0) {
            showToast("Fine amount must be a positive number", 'error');
            return;
        }
        setSaving(prev => ({ ...prev, [violationType]: true }));
        try {
            await api.put(`/fine-config/${violationType}`, { fine_amount: amount });
            showToast(`Updated ${violationType.replace('_', ' ')} fine to ₹${amount}`, 'success');
            fetchConfigs();
        } catch (err) {
            showToast(err.response?.data?.detail || "Failed to update fine config", 'error');
        } finally {
            setSaving(prev => ({ ...prev, [violationType]: false }));
        }
    };

    return (
        <div className="p-8">
            <div className="mb-6">
                <h2 className="text-2xl font-bold text-slate-800">Fine Configuration</h2>
                <p className="text-slate-500 mt-1">Manage fine amounts per violation type.</p>
            </div>

            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium text-sm">
                                <th className="p-4 pl-6">Violation Type</th>
                                <th className="p-4">Fine Amount (₹)</th>
                                <th className="p-4 text-right pr-6">Action</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-sm">
                            {loading ? (
                                <tr>
                                    <td colSpan="3" className="p-8 text-center text-slate-500">Loading...</td>
                                </tr>
                            ) : configs.map(config => (
                                <tr key={config.violation_type} className="hover:bg-slate-50">
                                    <td className="p-4 pl-6 font-medium text-slate-800">
                                        <span className="px-2.5 py-1 bg-slate-100 rounded-lg text-xs font-mono">
                                            {config.violation_type}
                                        </span>
                                    </td>
                                    <td className="p-4">
                                        <div className="flex items-center gap-2">
                                            <span className="text-slate-500">₹</span>
                                            <input
                                                type="number"
                                                min="1"
                                                value={editValues[config.violation_type] ?? config.fine_amount}
                                                onChange={e => setEditValues(prev => ({ ...prev, [config.violation_type]: e.target.value }))}
                                                className="border border-slate-300 rounded-lg px-3 py-1.5 text-sm w-32 focus:outline-none focus:ring-2 focus:ring-blue-500"
                                            />
                                        </div>
                                    </td>
                                    <td className="p-4 text-right pr-6">
                                        <button
                                            onClick={() => handleSave(config.violation_type)}
                                            disabled={saving[config.violation_type]}
                                            className="flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white px-4 py-1.5 rounded-lg text-sm font-medium transition disabled:opacity-75 ml-auto"
                                        >
                                            <Save className="w-3.5 h-3.5" />
                                            {saving[config.violation_type] ? 'Saving...' : 'Save'}
                                        </button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
};

export default FineConfig;
