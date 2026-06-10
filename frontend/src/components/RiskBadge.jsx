const RISK_STYLES = {
    critical: 'bg-red-100 text-red-800 border border-red-300',
    high:     'bg-orange-100 text-orange-800 border border-orange-300',
    medium:   'bg-amber-100 text-amber-800 border border-amber-200',
    low:      'bg-green-100 text-green-700 border border-green-200',
};

const RiskBadge = ({ score, level }) => {
    if (score == null || score === 0) return null;
    const style = RISK_STYLES[level] || RISK_STYLES.low;
    return (
        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${style}`}>
            <span className="w-1.5 h-1.5 rounded-full bg-current opacity-70" />
            {score.toFixed(0)}
        </span>
    );
};

export default RiskBadge;
