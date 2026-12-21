export interface SegmentedOption<TValue extends string> {
  value: TValue;
  label: string;
}

export interface SegmentedControlProps<TValue extends string> {
  value: TValue;
  options: readonly SegmentedOption<TValue>[];
  onChange: (value: TValue) => void;
  ariaLabel: string;
}

export function SegmentedControl<TValue extends string>({
  value,
  options,
  onChange,
  ariaLabel,
}: SegmentedControlProps<TValue>) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-[#EFF1F2] p-1 dark:bg-[#18211D]"
    >
      {options.map((option) => {
        const isActive = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={isActive}
            onClick={() => onChange(option.value)}
            className={[
              'min-h-[36px] rounded-md px-3.5 py-1.5 text-sm font-medium whitespace-nowrap shrink-0',
              'transition-colors duration-150 cursor-pointer',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#064E3B] dark:focus-visible:outline-emerald-400',
              isActive
                ? 'bg-white text-[#0B120F] shadow-xs dark:bg-[#121916] dark:text-[#F4F7F5]'
                : 'text-[#596460] hover:text-[#0B120F] dark:text-[#9CA8A3] dark:hover:text-[#F4F7F5]',
            ].join(' ')}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
