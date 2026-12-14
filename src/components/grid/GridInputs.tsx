import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { format, parseISO, isValid, parse } from 'date-fns';
import { ChevronDown, Check, X, Trash2 } from 'lucide-react';
import { cn } from '../../lib/utils';
import { getDecimalSeparator, parseAmount } from '../../lib/formatters';

export interface TypeAheadOption {
  id: number;
  name: string;
  icon?: React.ReactNode;
}

export interface TypeAheadSelectProps {
  options: TypeAheadOption[];
  value?: number;
  onChange: (id: number | undefined) => void;
  onKeyDown?: (e: React.KeyboardEvent) => void;
  onFocus?: () => void;
  onBlur?: () => void;
  placeholder?: string;
  className?: string;
  autoFocus?: boolean;
}

export function TypeAheadSelect({
  options,
  value,
  onChange,
  onKeyDown,
  onFocus,
  onBlur,
  placeholder,
  className,
  autoFocus,
}: TypeAheadSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [coords, setCoords] = useState<{ top?: number; bottom?: number; left: number; width: number } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const updateCoords = () => {
    if (containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      const spaceAbove = rect.top;
      const dropdownHeight = 240;

      if (spaceBelow < dropdownHeight && spaceAbove > spaceBelow) {
        setCoords({
          bottom: window.innerHeight - rect.top + 4,
          left: rect.left,
          width: rect.width,
        });
      } else {
        setCoords({
          top: rect.bottom + 4,
          left: rect.left,
          width: rect.width,
        });
      }
    }
  };

  useEffect(() => {
    if (isOpen) {
      updateCoords();
      window.addEventListener('scroll', updateCoords, true);
      window.addEventListener('resize', updateCoords);
      return () => {
        window.removeEventListener('scroll', updateCoords, true);
        window.removeEventListener('resize', updateCoords);
      };
    } else {
      setCoords(null);
    }
  }, [isOpen]);

  const selectedOption = options.find(o => o.id === value);
  const displayValue = isOpen ? search : (selectedOption?.name || '');

  const filteredOptions = options.filter(o =>
    o.name.toLowerCase().includes(search.toLowerCase())
  );

  const handleSelect = (id: number | undefined) => {
    onChange(id);
    setIsOpen(false);
  };

  const handleKeyDownLocal = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const maxIndex = search === '' ? filteredOptions.length : filteredOptions.length - 1;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
      } else if (maxIndex >= 0) {
        setHighlightedIndex(prev => (prev + 1) % (maxIndex + 1));
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (maxIndex >= 0) {
        setHighlightedIndex(prev => (prev - 1 + (maxIndex + 1)) % (maxIndex + 1));
      }
    } else if (e.key === 'Enter' && isOpen) {
      e.preventDefault();
      if (search === '') {
        if (highlightedIndex === 0) {
          handleSelect(undefined);
        } else if (filteredOptions[highlightedIndex - 1]) {
          handleSelect(filteredOptions[highlightedIndex - 1].id);
        }
      } else if (filteredOptions[highlightedIndex]) {
        handleSelect(filteredOptions[highlightedIndex].id);
      }
      if (onKeyDown) {
        const simulatedEvent = Object.assign({}, e, {
          key: 'ArrowRight',
          preventDefault: () => e.preventDefault(),
          stopPropagation: () => e.stopPropagation(),
        }) as React.KeyboardEvent;
        onKeyDown(simulatedEvent);
      }
    } else if (e.key === 'ArrowRight') {
      if (!isOpen && onKeyDown) {
        onKeyDown(e);
      }
    } else if (e.key === 'ArrowLeft') {
      if (!isOpen && onKeyDown) {
        onKeyDown(e);
      }
    } else if (e.key === 'Tab') {
      if (isOpen && filteredOptions.length > 0) {
        e.preventDefault();
        handleSelect(filteredOptions[0].id);
        onKeyDown?.(e);
      } else {
        onKeyDown?.(e);
      }
    } else if (e.key === 'Escape') {
      if (isOpen) {
        e.preventDefault();
        e.stopPropagation();
        setIsOpen(false);
      } else {
        onKeyDown?.(e);
      }
    } else {
      onKeyDown?.(e);
    }
  };

  return (
    <div className={cn("relative w-full group/select", className)} ref={containerRef}>
      <input
        ref={inputRef}
        autoFocus={autoFocus}
        type="text"
        className="w-full bg-transparent border-none p-0 pr-7 text-sm focus:outline-none dark:text-slate-100"
        placeholder={placeholder}
        value={displayValue}
        onChange={(e) => {
          setSearch(e.target.value);
          if (!isOpen) setIsOpen(true);
        }}
        onFocus={() => {
          setSearch('');
          setHighlightedIndex(0);
          onFocus?.();
        }}
        onBlur={(e) => {
          if (containerRef.current?.contains(e.relatedTarget as Node)) {
            return;
          }
          setIsOpen(false);
          onBlur?.();
        }}
        onKeyDown={handleKeyDownLocal}
      />
      <button
        type="button"
        onMouseDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (!isOpen) {
            setSearch('');
            setHighlightedIndex(0);
            updateCoords();
          }
          setIsOpen(!isOpen);
          if (!isOpen) inputRef.current?.focus();
        }}
        className="absolute right-0 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors"
      >
        <ChevronDown className={cn("w-4 h-4 transition-transform", isOpen && "rotate-180")} />
      </button>
      {isOpen && coords && createPortal(
        <div
          className="fixed bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg z-[9999] max-h-60 overflow-y-auto py-1"
          style={{
            top: coords.top,
            bottom: coords.bottom,
            left: coords.left,
            width: Math.max(coords.width, 200),
          }}
        >
          {search === '' && (
            <div
              className={cn(
                "px-3 py-1.5 text-sm cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-700 dark:text-slate-300",
                highlightedIndex === 0 && "bg-blue-50 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300"
              )}
              onMouseDown={() => handleSelect(undefined)}
              onMouseEnter={() => setHighlightedIndex(0)}
            >
              {placeholder || 'None'}
            </div>
          )}
          {filteredOptions.map((o, index) => (
            <div
              key={o.id}
              className={cn(
                "px-3 py-1.5 text-sm cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-700 dark:text-slate-300 flex items-center gap-2",
                highlightedIndex === (search === '' ? index + 1 : index) && "bg-blue-50 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300"
              )}
              onMouseDown={() => handleSelect(o.id)}
              onMouseEnter={() => setHighlightedIndex(search === '' ? index + 1 : index)}
            >
              {o.icon}
              <span className="truncate">{o.name}</span>
            </div>
          ))}
        </div>,
        document.body
      )}
    </div>
  );
}

export interface CustomSelectOption<T extends string | number> {
  value: T;
  label: string;
  icon?: React.ReactNode;
}

export function CustomSelect<T extends string | number>({
  value,
  onChange,
  options,
  className,
  onKeyDown,
  onBlur,
  variant = 'default',
}: {
  value: T;
  onChange: (val: T) => void;
  options: CustomSelectOption<T>[];
  className?: string;
  onKeyDown?: (e: React.KeyboardEvent) => void;
  onBlur?: () => void;
  variant?: 'default' | 'table';
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [coords, setCoords] = useState<{ top?: number; bottom?: number; left: number; width: number }>({
    top: 0,
    left: 0,
    width: 0,
  });
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const selectedOption = options.find(o => o.value === value);

  const updatePosition = () => {
    if (containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      const spaceAbove = rect.top;
      const dropdownHeight = 240;

      if (spaceBelow < dropdownHeight && spaceAbove > spaceBelow) {
        setCoords({
          bottom: window.innerHeight - rect.top,
          left: rect.left,
          width: rect.width,
        });
      } else {
        setCoords({
          top: rect.bottom,
          left: rect.left,
          width: rect.width,
        });
      }
    }
  };

  useEffect(() => {
    if (isOpen) {
      updatePosition();
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    window.addEventListener('scroll', updatePosition, true);
    window.addEventListener('resize', updatePosition);
    return () => {
      window.removeEventListener('scroll', updatePosition, true);
      window.removeEventListener('resize', updatePosition);
    };
  }, [isOpen]);

  return (
    <div className={cn("relative", className)} ref={containerRef}>
      <button
        ref={buttonRef}
        autoFocus
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        onBlur={(e) => {
          if (!isOpen && !containerRef.current?.contains(e.relatedTarget as Node)) {
            onBlur?.();
          }
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setIsOpen(!isOpen);
            return;
          }
          if (e.key === 'Escape' && isOpen) {
            e.preventDefault();
            e.stopPropagation();
            setIsOpen(false);
            return;
          }
          if (!isOpen && onKeyDown) onKeyDown(e);
        }}
        className={cn(
          "w-full flex items-center justify-between gap-2 bg-white dark:bg-slate-800 text-sm focus:outline-none dark:text-slate-100",
          variant === 'table' ? "h-full p-0" : "border rounded-lg px-3 py-2",
          variant === 'table'
            ? ""
            : isOpen
            ? "border-blue-500 ring-2 ring-blue-500/20"
            : "border-slate-200 dark:border-slate-700 focus:ring-2 focus:ring-accent/20"
        )}
      >
        <div className="flex items-center gap-2 truncate">
          {selectedOption?.icon}
          <span className="truncate">{selectedOption?.label}</span>
        </div>
        <ChevronDown className={cn("w-4 h-4 text-slate-400 transition-transform", isOpen && "rotate-180")} />
      </button>

      {isOpen &&
        createPortal(
          <>
            <div className="fixed inset-0 z-40" onClick={() => setIsOpen(false)} />
            <div
              className="fixed bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg shadow-xl z-50 py-1 max-h-60 overflow-auto animate-fade-in"
              style={{
                top: coords.top,
                bottom: coords.bottom,
                left: coords.left,
                width: Math.max(coords.width, 160),
                marginTop: coords.top ? '4px' : undefined,
                marginBottom: coords.bottom ? '4px' : undefined,
              }}
            >
              {options.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => {
                    onChange(option.value);
                    setIsOpen(false);
                  }}
                  className={cn(
                    "w-full flex items-center gap-2 px-3 py-2 text-sm text-left transition-colors",
                    value === option.value
                      ? "bg-accent/5 text-accent font-medium dark:bg-accent/10"
                      : "text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700"
                  )}
                >
                  {option.icon}
                  <span className="truncate">{option.label}</span>
                </button>
              ))}
            </div>
          </>,
          document.body
        )}
    </div>
  );
}

export function DateInput({
  value,
  onChange,
  onKeyDown,
  onFocus,
  onBlur,
  autoFocus,
  className,
}: {
  value?: string;
  onChange: (val: string) => void;
  onKeyDown: (e: React.KeyboardEvent) => void;
  onFocus?: () => void;
  onBlur?: () => void;
  autoFocus?: boolean;
  className?: string;
}) {
  const formatToDisplay = (val?: string) =>
    val && isValid(parseISO(val)) ? format(parseISO(val), 'dd.MM.yyyy') : (val || '');
  const [inputValue, setInputValue] = useState(() => formatToDisplay(value));

  useEffect(() => {
    setInputValue(formatToDisplay(value));
  }, [value]);

  const handleCommit = (val: string) => {
    const parsed = parse(val, 'dd.MM.yyyy', new Date());
    if (isValid(parsed)) {
      const newValue = format(parsed, 'yyyy-MM-dd');
      if (newValue !== value) {
        onChange(newValue);
      }
    }
  };

  const handleBlur = () => {
    handleCommit(inputValue);
    setInputValue(formatToDisplay(value));
    onBlur?.();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (['Enter', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
      handleCommit(inputValue);
    }
    onKeyDown(e);
  };

  return (
    <input
      autoFocus={autoFocus}
      type="text"
      className={cn("w-full bg-transparent border-none p-0 text-sm focus:outline-none dark:text-slate-100", className)}
      value={inputValue}
      onChange={(e) => setInputValue(e.target.value)}
      onFocus={onFocus}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
      placeholder="dd.mm.yyyy"
    />
  );
}

export function AmountInput({
  value,
  onChange,
  onKeyDown,
  onFocus,
  onBlur,
  autoFocus,
  className,
  numberFormat,
}: {
  value: number;
  onChange: (val: number) => void;
  onKeyDown: (e: React.KeyboardEvent) => void;
  onFocus?: () => void;
  onBlur?: () => void;
  autoFocus?: boolean;
  className?: string;
  numberFormat?: string;
}) {
  const decimalSeparator = getDecimalSeparator(numberFormat || 'default');
  const formatToDisplay = (val: number) => (val === 0 ? '' : val.toString().replace('.', decimalSeparator));
  const [inputValue, setInputValue] = useState(() => formatToDisplay(value));

  useEffect(() => {
    setInputValue(formatToDisplay(value));
  }, [value, decimalSeparator]);

  const handleCommit = (val: string) => {
    const parsed = parseAmount(val, numberFormat || 'default');
    if (parsed !== value) {
      onChange(parsed);
    }
  };

  const handleBlur = () => {
    handleCommit(inputValue);
    setInputValue(formatToDisplay(value));
    onBlur?.();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (['Enter', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
      handleCommit(inputValue);
    }
    onKeyDown(e);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value.replace(/[^0-9.,+-]/g, '');
    setInputValue(val);
  };

  return (
    <input
      autoFocus={autoFocus}
      type="text"
      inputMode="decimal"
      className={cn("w-full bg-transparent border-none p-0 text-sm focus:outline-none font-semibold", className)}
      value={inputValue}
      onChange={handleChange}
      onFocus={onFocus}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
    />
  );
}

export function DayInput({
  value,
  onChange,
  onKeyDown,
  onBlur,
  autoFocus,
  className,
}: {
  value: number;
  onChange: (val: number) => void;
  onKeyDown: (e: React.KeyboardEvent) => void;
  onBlur?: () => void;
  autoFocus?: boolean;
  className?: string;
}) {
  const [inputValue, setInputValue] = useState(value.toString());

  useEffect(() => {
    setInputValue(value.toString());
  }, [value]);

  const handleCommit = (val: string) => {
    const day = val === '' ? 1 : parseInt(val, 10);
    const clampedDay = Math.max(1, Math.min(31, isNaN(day) ? 1 : day));
    if (clampedDay !== value) {
      onChange(clampedDay);
    }
  };

  const handleBlur = () => {
    handleCommit(inputValue);
    onBlur?.();
  };

  const handleKeyDownInternal = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (['Enter', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
      handleCommit(inputValue);
    }
    onKeyDown(e);
  };

  return (
    <input
      autoFocus={autoFocus}
      type="text"
      inputMode="numeric"
      className={cn("w-full bg-transparent border-none p-0 text-sm focus:outline-none dark:text-slate-100 text-center", className)}
      value={inputValue}
      onChange={(e) => setInputValue(e.target.value.replace(/[^0-9]/g, ''))}
      onBlur={handleBlur}
      onKeyDown={handleKeyDownInternal}
    />
  );
}

export function TextInput({
  value,
  onChange,
  onKeyDown,
  onFocus,
  onBlur,
  onPaste,
  autoFocus,
  className,
  placeholder,
  inputRef,
}: {
  value: string;
  onChange: (val: string) => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  onFocus?: () => void;
  onBlur?: (e: React.FocusEvent<HTMLInputElement>) => void;
  onPaste?: (e: React.ClipboardEvent<HTMLInputElement>) => void;
  autoFocus?: boolean;
  className?: string;
  placeholder?: string;
  inputRef?: React.RefObject<HTMLInputElement | null>;
}) {
  const [inputValue, setInputValue] = useState(value);

  useEffect(() => {
    setInputValue(value);
  }, [value]);

  const handleCommit = (val: string) => {
    if (val !== value) {
      onChange(val);
    }
  };

  const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    handleCommit(inputValue);
    onBlur?.(e);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (['Enter', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
      handleCommit(inputValue);
    }
    onKeyDown?.(e);
  };

  return (
    <input
      ref={inputRef}
      autoFocus={autoFocus}
      type="text"
      className={cn(
        "w-full bg-transparent border-none p-0 text-sm focus:outline-none font-medium dark:text-slate-100",
        className
      )}
      value={inputValue}
      onChange={(e) => setInputValue(e.target.value)}
      onBlur={handleBlur}
      onFocus={onFocus}
      onKeyDown={handleKeyDown}
      onPaste={onPaste}
      placeholder={placeholder}
    />
  );
}

export function InlineDeleteButton({
  onDelete,
  size = 'sm',
}: {
  onDelete: () => void;
  size?: 'sm' | 'md';
}) {
  const [isConfirming, setIsConfirming] = useState(false);

  if (isConfirming) {
    return (
      <div className="flex items-center justify-center gap-1 animate-fade-in">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
            setIsConfirming(false);
          }}
          className="p-1 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/20 rounded"
          title="Confirm Delete"
        >
          <Check className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setIsConfirming(false);
          }}
          className="p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded"
          title="Cancel"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        setIsConfirming(true);
      }}
      className="p-1 text-slate-300 hover:text-rose-600 opacity-0 group-hover:opacity-100 transition-opacity"
      title="Delete"
    >
      <Trash2 className={size === 'md' ? 'w-4 h-4' : 'w-3.5 h-3.5'} />
    </button>
  );
}
