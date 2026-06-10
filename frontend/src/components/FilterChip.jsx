import { X } from 'lucide-react';

const LABEL_MAP = {
    plate: 'Plate',
    violation_type: 'Type',
    vehicle_type: 'Vehicle',
    status: 'Status',
    from_date: 'From',
    to_date: 'To',
    min_amount: 'Min ₹',
    max_amount: 'Max ₹',
};

const FilterChip = ({ filters, onRemove }) => {
    const entries = Object.entries(filters).filter(([, v]) => v != null && v !== '');
    if (!entries.length) return null;

    return (
        <div className="flex flex-wrap gap-2 mt-2">
            {entries.map(([key, value]) => (
                <span
                    key={key}
                    className="inline-flex items-center gap-1.5 bg-blue-50 text-blue-700 border border-blue-200 px-2.5 py-1 rounded-full text-xs font-medium"
                >
                    <span className="text-blue-400">{LABEL_MAP[key] || key}:</span>
                    {String(value)}
                    <button
                        onClick={() => onRemove(key)}
                        className="text-blue-400 hover:text-blue-700 ml-0.5"
                    >
                        <X className="w-3 h-3" />
                    </button>
                </span>
            ))}
        </div>
    );
};

export default FilterChip;
