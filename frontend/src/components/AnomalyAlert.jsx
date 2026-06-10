import { AlertTriangle, X } from 'lucide-react';

const AnomalyAlert = ({ anomalies, onDismiss }) => {
    if (!anomalies || anomalies.length === 0) return null;

    return (
        <div className="space-y-2 mb-6">
            {anomalies.map((a, i) => {
                const isCritical = a.severity === 'critical';
                return (
                    <div
                        key={i}
                        className={`flex items-start justify-between gap-3 px-4 py-3 rounded-xl border text-sm ${
                            isCritical
                                ? 'bg-red-50 border-red-200 text-red-800'
                                : 'bg-amber-50 border-amber-200 text-amber-800'
                        }`}
                    >
                        <div className="flex items-start gap-2">
                            <AlertTriangle className={`w-4 h-4 mt-0.5 flex-shrink-0 ${isCritical ? 'text-red-500' : 'text-amber-500'}`} />
                            <div>
                                <span className="font-semibold">{a.type.replace('_', ' ')}</span>
                                {' '}violations up{' '}
                                <span className="font-bold">{a.percent_change > 0 ? '+' : ''}{a.percent_change}%</span>
                                {' '}today
                                <span className="text-xs ml-2 opacity-70">
                                    ({a.today_count} vs avg {a.baseline_mean})
                                </span>
                                <span className={`ml-2 text-xs font-semibold uppercase px-1.5 py-0.5 rounded ${
                                    isCritical ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'
                                }`}>
                                    {a.severity}
                                </span>
                            </div>
                        </div>
                        <button onClick={() => onDismiss(i)} className="opacity-50 hover:opacity-100 flex-shrink-0">
                            <X className="w-4 h-4" />
                        </button>
                    </div>
                );
            })}
        </div>
    );
};

export default AnomalyAlert;
