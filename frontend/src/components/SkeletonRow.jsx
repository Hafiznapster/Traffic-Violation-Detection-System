import React from 'react';

const SkeletonRow = ({ cols = 5 }) => (
    <tr className="animate-pulse">
        {Array.from({ length: cols }).map((_, i) => (
            <td key={i} className="p-4">
                <div className="h-4 bg-slate-200 rounded w-full" />
            </td>
        ))}
    </tr>
);

export const SkeletonTable = ({ rows = 5, cols = 5 }) => (
    <>
        {Array.from({ length: rows }).map((_, i) => (
            <SkeletonRow key={i} cols={cols} />
        ))}
    </>
);

export default SkeletonRow;
