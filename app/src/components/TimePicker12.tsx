"use client";

import { useEffect, useId, useState } from "react";
import { from12h, minuteOptions, to12h, type Period } from "@/lib/time12";

/**
 * 12-hour time picker (hour 1–12, minute, AM/PM) that reads and writes 24-hour "HH:MM".
 * Native <input type="time"> follows the browser/OS locale (24h on many Windows setups),
 * so this replaces it everywhere a time is entered.
 *
 * - Controlled: pass `value` + `onChange`.
 * - Form (server action): pass `name` (+ `defaultValue`); a hidden input submits "HH:MM".
 */
export function TimePicker12({
  value,
  defaultValue,
  onChange,
  name,
  required,
  disabled,
  minuteStep = 5,
  label,
  id,
  className,
}: {
  value?: string;
  defaultValue?: string;
  onChange?: (value24: string) => void;
  name?: string;
  required?: boolean;
  disabled?: boolean;
  minuteStep?: number;
  /** Accessible name, e.g. "Monday open". Each part gets "<label> hour/minute/AM or PM". */
  label: string;
  id?: string;
  className?: string;
}) {
  const autoId = useId();
  const baseId = id ?? autoId;
  const controlled = value !== undefined;
  const [inner, setInner] = useState<string>(defaultValue ?? value ?? "");
  const current = controlled ? value : inner;
  const parts = to12h(current) ?? { hour: 9, minute: 0, period: "AM" as Period };

  useEffect(() => {
    if (!controlled && defaultValue !== undefined) setInner(defaultValue);
  }, [controlled, defaultValue]);

  const emit = (next: string | null) => {
    if (!next) return;
    if (!controlled) setInner(next);
    onChange?.(next);
  };

  const minutes = minuteOptions(minuteStep, parts.minute);
  const hours = Array.from({ length: 12 }, (_, i) => i + 1);
  const submitted = to12h(current) ? current : "";

  return (
    <div className={`tp12${className ? ` ${className}` : ""}`} role="group" aria-label={label}>
      {name && <input type="hidden" name={name} value={submitted} />}
      <select
        id={`${baseId}-h`}
        aria-label={`${label} hour`}
        value={parts.hour}
        disabled={disabled}
        required={required}
        onChange={(e) => emit(from12h(Number(e.target.value), parts.minute, parts.period))}
      >
        {hours.map((h) => (
          <option key={h} value={h}>
            {h}
          </option>
        ))}
      </select>
      <span className="tp12-sep" aria-hidden="true">
        :
      </span>
      <select
        id={`${baseId}-m`}
        aria-label={`${label} minute`}
        value={parts.minute}
        disabled={disabled}
        onChange={(e) => emit(from12h(parts.hour, Number(e.target.value), parts.period))}
      >
        {minutes.map((m) => (
          <option key={m} value={m}>
            {String(m).padStart(2, "0")}
          </option>
        ))}
      </select>
      <select
        id={`${baseId}-p`}
        aria-label={`${label} AM or PM`}
        className="tp12-period"
        value={parts.period}
        disabled={disabled}
        onChange={(e) => emit(from12h(parts.hour, parts.minute, e.target.value as Period))}
      >
        <option value="AM">AM</option>
        <option value="PM">PM</option>
      </select>
    </div>
  );
}
