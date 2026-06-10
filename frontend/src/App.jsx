import React, { useState, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, Link, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Violations from './pages/Violations';
import Fines from './pages/Fines';
import Stats from './pages/Stats';
import Register from './pages/Register';
import FineConfig from './pages/FineConfig';
import AdminUsers from './pages/AdminUsers';
import api from './services/api';

const PoliceRoute = ({ children }) => {
    const { user, loading } = useAuth();
    if (loading) return <div className="h-screen flex items-center justify-center">Loading...</div>;
    if (!user || user.role !== 'police') return <Navigate to="/my-fines" />;
    return children;
};

const UserRoute = ({ children }) => {
    const { user, loading } = useAuth();
    if (loading) return <div className="h-screen flex items-center justify-center">Loading...</div>;
    if (!user) return <Navigate to="/login" />;
    return children;
};

const SidebarLink = ({ to, children, onClick }) => {
    const location = useLocation();
    const active = location.pathname === to;
    return (
        <Link
            to={to}
            onClick={onClick}
            className={`block px-6 py-3 hover:bg-slate-800 hover:text-white transition ${active ? 'bg-slate-800 text-white' : ''}`}
        >
            {children}
        </Link>
    );
};

const Layout = ({ children }) => {
    const { user, logout } = useAuth();
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const [anomalyCount, setAnomalyCount] = useState(0);
    const location = useLocation();

    useEffect(() => {
        setSidebarOpen(false);
    }, [location.pathname]);

    // Poll anomaly count for police users
    useEffect(() => {
        if (user?.role !== 'police') return;
        const fetch = () => api.get('/stats/anomalies').then(r => setAnomalyCount(r.data.length)).catch(() => {});
        fetch();
        const id = setInterval(fetch, 60000);
        return () => clearInterval(id);
    }, [user]);

    const closeSidebar = () => setSidebarOpen(false);

    return (
        <div className="min-h-screen bg-slate-50 flex">
            {/* Mobile overlay */}
            {sidebarOpen && (
                <div
                    className="fixed inset-0 bg-black/50 z-20 md:hidden"
                    onClick={closeSidebar}
                />
            )}

            {/* Sidebar */}
            <div className={`
                fixed md:static inset-y-0 left-0 z-30
                w-64 bg-slate-900 text-slate-300 flex flex-col
                transform transition-transform duration-300
                ${sidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}
            `}>
                <div className="h-16 flex items-center justify-between px-6 font-bold text-white tracking-wider text-xl border-b border-slate-800">
                    Traffic AI
                    <button onClick={closeSidebar} className="md:hidden text-slate-400 hover:text-white">
                        <X className="w-5 h-5" />
                    </button>
                </div>
                <div className="flex-1 py-6 space-y-1">
                    {user?.role === 'police' ? (
                        <>
                            <SidebarLink to="/dashboard" onClick={closeSidebar}>AI Analysis</SidebarLink>
                            <SidebarLink to="/violations" onClick={closeSidebar}>All Violations</SidebarLink>
                            <SidebarLink to="/fines" onClick={closeSidebar}>All Fines</SidebarLink>
                            <SidebarLink to="/stats" onClick={closeSidebar}>
                                Analytics
                                {anomalyCount > 0 && (
                                    <span className="ml-2 inline-flex items-center justify-center w-4 h-4 text-xs font-bold bg-red-500 text-white rounded-full">
                                        {anomalyCount}
                                    </span>
                                )}
                            </SidebarLink>
                            <SidebarLink to="/fine-config" onClick={closeSidebar}>Fine Config</SidebarLink>
                            <SidebarLink to="/admin/users" onClick={closeSidebar}>Users</SidebarLink>
                        </>
                    ) : (
                        <>
                            <SidebarLink to="/my-fines" onClick={closeSidebar}>My Fines</SidebarLink>
                            <SidebarLink to="/my-violations" onClick={closeSidebar}>My Violations</SidebarLink>
                        </>
                    )}
                </div>
                <div className="p-6 border-t border-slate-800">
                    <button onClick={logout} className="w-full text-left hover:text-white transition">Sign Out</button>
                </div>
            </div>

            {/* Main Content */}
            <div className="flex-1 flex flex-col overflow-hidden min-w-0">
                <header className="h-16 bg-white shadow-sm border-b border-slate-200 flex items-center justify-between px-4 md:px-8 z-10">
                    <div className="flex items-center gap-3">
                        {/* Hamburger — visible on mobile only */}
                        <button
                            onClick={() => setSidebarOpen(true)}
                            className="md:hidden text-slate-600 hover:text-slate-900 p-1"
                        >
                            <Menu className="w-6 h-6" />
                        </button>
                        <h1 className="font-semibold text-slate-800">Control Panel</h1>
                    </div>
                    <div className="flex items-center gap-4">
                        <span className="text-sm font-medium text-slate-600 hidden sm:block">{user?.name} ({user?.role})</span>
                        <div className="h-8 w-8 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center font-bold">
                            {user?.name?.charAt(0) || 'U'}
                        </div>
                    </div>
                </header>
                <main className="flex-1 overflow-y-auto">
                    {children}
                </main>
            </div>
        </div>
    );
};

function App() {
    return (
        <AuthProvider>
            <Router>
                <Routes>
                    <Route path="/login" element={<Login />} />
                    <Route path="/register" element={<Register />} />
                    <Route path="/" element={<Navigate to="/dashboard" />} />

                    {/* Police Routes */}
                    <Route path="/dashboard" element={
                        <PoliceRoute><Layout><Dashboard /></Layout></PoliceRoute>
                    } />
                    <Route path="/violations" element={
                        <PoliceRoute><Layout><Violations /></Layout></PoliceRoute>
                    } />
                    <Route path="/fines" element={
                        <PoliceRoute><Layout><Fines /></Layout></PoliceRoute>
                    } />
                    <Route path="/stats" element={
                        <PoliceRoute><Layout><Stats /></Layout></PoliceRoute>
                    } />
                    <Route path="/fine-config" element={
                        <PoliceRoute><Layout><FineConfig /></Layout></PoliceRoute>
                    } />
                    <Route path="/admin/users" element={
                        <PoliceRoute><Layout><AdminUsers /></Layout></PoliceRoute>
                    } />

                    {/* Citizen Routes */}
                    <Route path="/my-fines" element={
                        <UserRoute><Layout><Fines /></Layout></UserRoute>
                    } />
                    <Route path="/my-violations" element={
                        <UserRoute><Layout><Violations /></Layout></UserRoute>
                    } />
                </Routes>
            </Router>
        </AuthProvider>
    );
}

export default App;
