interface TbValueProps {
  value: number | string | null | undefined;
  unit?: string;
}

export function TbValue({ value, unit = '' }: TbValueProps) {
  if (value === null || value === undefined || value === '' || value === 'TO BE VALIDATED') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-300">
        TO BE VALIDATED
      </span>
    );
  }
  return (
    <span className="font-medium text-slate-900">
      {value} {unit}
    </span>
  );
}
