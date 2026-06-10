import React, { useState, useEffect } from 'react';
import { UserX } from 'lucide-react';
import api from '../services/api';
import { useToast } from '../context/ToastContext';
import { SkeletonTable } from '../components/SkeletonRow';

const AdminUsers = () => {
    const { showToast } = useToast();
    const [users, setUsers] = useState([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        fetchUsers();
    }, []);

    const fetchUsers = async () => {
        setLoading(true);
        try {
            const res = await api.get('/admin/users');
            setUsers(res.data);
        } catch (err) {
            showToast(err.response?.data?.detail || "Failed to load users", 'error');
        } finally {
            setLoading(false);
        }
    };

    const handleDeactivate = async (userId, email) => {
        if (!window.confirm(`Deactivate account for ${email}?`)) return;
        try {
            await api.put(`/admin/users/${userId}/deactivate`);
            showToast(`User ${email} deactivated`, 'success');
            fetchUsers();
        } catch (err) {
            showToast(err.response?.data?.detail || "Failed to deactivate user", 'error');
        }
    };

    return (
        <div className="p-8">
            <div className="mb-6">
                <h2 className="text-2xl font-bold text-slate-800">User Management</h2>
                <p className="text-slate-500 mt-1">View and manage all registered accounts.</p>
            </div>

            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium text-sm">
                                <th className="p-4 pl-6">Name</th>
                                <th className="p-4">Email</th>
                                <th className="p-4">Role</th>
                                <th className="p-4">License Plate</th>
                                <th className="p-4">Status</th>
                                <th className="p-4 text-right pr-6">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-sm">
                            {loading ? (
                                <SkeletonTable rows={5} cols={6} />
                            ) : users.length === 0 ? (
                                <tr>
                                    <td colSpan="6" className="p-8 text-center text-slate-500">No users found.</td>
                                </tr>
                            ) : (
                                users.map(u => (
                                    <tr key={u.id} className="hover:bg-slate-50 transition">
                                        <td className="p-4 pl-6 font-medium text-slate-900">{u.name}</td>
                                        <td className="p-4 text-slate-600">{u.email}</td>
                                        <td className="p-4">
                                            <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${u.role === 'police' ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-700'}`}>
                                                {u.role}
                                            </span>
                                        </td>
                                        <td className="p-4 font-mono text-slate-600">{u.license_plate || '-'}</td>
                                        <td className="p-4">
                                            <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${u.is_active ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
                                                {u.is_active ? 'Active' : 'Deactivated'}
                                            </span>
                                        </td>
                                        <td className="p-4 text-right pr-6">
                                            {u.is_active && (
                                                <button
                                                    onClick={() => handleDeactivate(u.id, u.email)}
                                                    className="flex items-center gap-1.5 bg-red-50 hover:bg-red-100 text-red-600 px-3 py-1.5 rounded-lg text-xs font-medium transition ml-auto"
                                                >
                                                    <UserX className="w-3.5 h-3.5" /> Deactivate
                                                </button>
                                            )}
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
};

export default AdminUsers;
