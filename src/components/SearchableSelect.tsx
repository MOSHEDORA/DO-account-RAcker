import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';

export interface SearchableOption {
  value: string;
  label: string;
  sublabel?: string;
  meta?: string;
  metaTone?: 'default' | 'emerald' | 'amber' | 'rose' | 'indigo';
  filterGroup?: string;
  keywords?: string;
  disabled?: boolean;
}

interface SearchableSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: SearchableOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  filterGroups?: Array<{ id: string; label: string }>;
  defaultFilterGroup?: string;
  className?: string;
  disabled?: boolean;
  ariaLabel?: string;
  clearableToValue?: string;
  resetSearchOnSelect?: boolean;
}

const META_TONE_CLS: Record<NonNullable<SearchableOption['metaTone']>, string> = {
  default: 'text-slate-600',
  emerald: 'text-emerald-700',
  amber: 'text-amber-700',
  rose: 'text-rose-700',
  indigo: 'text-indigo-700',
};

export const SearchableSelect: React.FC<SearchableSelectProps> = ({
  value,
  onChange,
  options,
  placeholder = 'Select option...',
  searchPlaceholder = 'Type to filter existing records...',
  emptyText = 'No matching records found.',
  filterGroups,
  defaultFilterGroup = 'all',
  className = '',
  disabled = false,
  ariaLabel,
  clearableToValue,
  resetSearchOnSelect = true,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeGroup, setActiveGroup] = useState(defaultFilterGroup);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setActiveGroup(defaultFilterGroup);
  }, [defaultFilterGroup]);

  useEffect(() => {
    if (!open) return;
    const tId = window.setTimeout(() => inputRef.current?.focus(), 10);
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(tId);
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value]
  );

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    return options.filter((opt) => {
      if (filterGroups && activeGroup !== 'all' && opt.filterGroup && opt.filterGroup !== activeGroup && opt.filterGroup !== 'always') {
        return false;
      }
      if (!q) return true;
      const haystack = `${opt.label} ${opt.sublabel ?? ''} ${opt.meta ?? ''} ${opt.keywords ?? ''}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [options, query, filterGroups, activeGroup]);

  const handleSelect = (opt: SearchableOption) => {
    if (opt.disabled) return;
    onChange(opt.value);
    if (resetSearchOnSelect) setQuery('');
    setOpen(false);
  };

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        type="button"
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-left flex items-center justify-between gap-2 hover:border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-600 disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
      >
        <div className="min-w-0 flex-1 truncate">
          {selectedOption ? (
            <span className="text-slate-900 font-medium">{selectedOption.label}</span>
          ) : (
            <span className="text-slate-400">{placeholder}</span>
          )}
          {selectedOption?.meta && (
            <span className={`ml-2 font-mono text-[11px] tabular-nums ${META_TONE_CLS[selectedOption.metaTone ?? 'default']}`}>
              {selectedOption.meta}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {clearableToValue !== undefined && value !== clearableToValue && !disabled && (
            <span
              role="button"
              tabIndex={-1}
              onClick={(e) => {
                e.stopPropagation();
                onChange(clearableToValue);
              }}
              className="p-0.5 text-slate-400 hover:text-slate-700 rounded"
              title="Reset selection"
            >
              <X className="w-3 h-3" />
            </span>
          )}
          <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
        </div>
      </button>

      {open && (
        <div className="absolute z-50 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden min-w-[260px]">
          <div className="p-2 border-b border-slate-100 bg-slate-50 space-y-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && filteredOptions.length > 0) {
                    const firstEnabled = filteredOptions.find((o) => !o.disabled);
                    if (firstEnabled) {
                      e.preventDefault();
                      handleSelect(firstEnabled);
                    }
                  }
                }}
                placeholder={searchPlaceholder}
                className="w-full pl-8 pr-7 py-1.5 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            {filterGroups && filterGroups.length > 0 && (
              <div className="flex flex-wrap items-center gap-1">
                {filterGroups.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setActiveGroup(g.id)}
                    className={`px-2 py-0.5 text-[11px] font-medium rounded border whitespace-nowrap transition-colors ${
                      activeGroup === g.id
                        ? 'bg-teal-700 text-white border-teal-700'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {g.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="max-h-60 overflow-y-auto divide-y divide-slate-50">
            {filteredOptions.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-slate-500">{emptyText}</div>
            ) : (
              filteredOptions.map((opt) => {
                const isSelected = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={opt.disabled}
                    onClick={() => handleSelect(opt)}
                    className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors ${
                      isSelected
                        ? 'bg-teal-50 text-teal-900'
                        : 'hover:bg-slate-50 text-slate-800'
                    } disabled:opacity-45 disabled:cursor-not-allowed`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-medium truncate flex items-center gap-1.5">
                        {isSelected && <Check className="w-3 h-3 text-teal-700 shrink-0" />}
                        <span className="truncate">{opt.label}</span>
                      </div>
                      {opt.sublabel && (
                        <div className="text-[11px] text-slate-500 truncate mt-0.5">{opt.sublabel}</div>
                      )}
                    </div>
                    {opt.meta && (
                      <span className={`font-mono text-[11px] font-semibold tabular-nums shrink-0 ${META_TONE_CLS[opt.metaTone ?? 'default']}`}>
                        {opt.meta}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};

interface ExistingSuggestInputProps {
  value: string;
  onChange: (value: string) => void;
  suggestions: Array<{ value: string; hint?: string }>;
  placeholder?: string;
  maxLength?: number;
  required?: boolean;
  className?: string;
  inputClassName?: string;
  ariaLabel?: string;
}

export const ExistingSuggestInput: React.FC<ExistingSuggestInputProps> = ({
  value,
  onChange,
  suggestions,
  placeholder,
  maxLength,
  required,
  className = '',
  inputClassName = '',
  ariaLabel,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [open]);

  const filtered = useMemo(() => {
    const q = value.trim().toLowerCase();
    if (!q) return suggestions;
    return suggestions.filter(
      (s) => s.value.toLowerCase().includes(q) || (s.hint ?? '').toLowerCase().includes(q)
    );
  }, [suggestions, value]);

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <div className="relative flex items-center">
        <input
          type="text"
          aria-label={ariaLabel}
          required={required}
          maxLength={maxLength}
          value={value}
          onFocus={() => {
            if (suggestions.length > 0) setOpen(true);
          }}
          onChange={(e) => {
            onChange(e.target.value);
            if (suggestions.length > 0) setOpen(true);
          }}
          placeholder={placeholder}
          className={`w-full pr-7 ${inputClassName}`}
        />
        {suggestions.length > 0 && (
          <button
            type="button"
            tabIndex={-1}
            onClick={() => setOpen((v) => !v)}
            className="absolute right-1.5 p-1 text-slate-400 hover:text-slate-700 rounded"
            title="Show existing values"
          >
            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
          </button>
        )}
      </div>

      {open && filtered.length > 0 && (
        <div className="absolute z-50 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg max-h-44 overflow-y-auto divide-y divide-slate-50">
          {filtered.map((item) => (
            <button
              key={`${item.value}_${item.hint ?? ''}`}
              type="button"
              onClick={() => {
                onChange(item.value);
                setOpen(false);
              }}
              className="w-full px-3 py-1.5 text-left text-xs hover:bg-teal-50 flex items-center justify-between gap-2"
            >
              <span className="font-medium text-slate-800 truncate">{item.value}</span>
              {item.hint && (
                <span className="text-[10px] font-mono text-slate-500 shrink-0">{item.hint}</span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
