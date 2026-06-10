import React, { useEffect } from 'react';
import { CheckCircle, XCircle, X } from 'lucide-react';

const Toast = ({ id, message, type = 'success', onDismiss }) => {
    const duration = type === 'error' ? 5000 : 3000;

    useEffect(() => {
        const timer = setTimeout(() => onDismiss(id), duration);
        return () => clearTimeout(timer);
    }, [id, duration, onDismiss]);

    const styles = {
        success: 'bg-emerald-600 text-white',
        error: 'bg-red-600 text-white',
    };

    const Icon = type === 'success' ? CheckCircle : XCircle;

    return (
        <div className={`flex items-start gap-3 px-4 py-3 rounded-xl shadow-lg min-w-[280px] max-w-sm ${styles[type]}`}>
            <Icon className="w-5 h-5 flex-shrink-0 mt-0.5" />
            <p className="text-sm flex-1">{message}</p>
            <button onClick={() => onDismiss(id)} className="flex-shrink-0 opacity-70 hover:opacity-100">
                <X className="w-4 h-4" />
            </button>
        </div>
    );
};

export default Toast;
