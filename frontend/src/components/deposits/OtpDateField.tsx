import { useState } from 'react';
import { OtpDateInput } from '@/components/ui/otp-date-input';

const DATE_DIGIT_COUNT = 8;

function toDateDigits(date: Date | undefined): string {
  if (!date || Number.isNaN(date.getTime())) return '';
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${day}${month}${date.getFullYear()}`;
}

function parseDateDigits(digits: string): Date | undefined {
  if (!new RegExp(`^\\d{${DATE_DIGIT_COUNT}}$`).test(digits)) return undefined;
  const day = Number(digits.slice(0, 2));
  const month = Number(digits.slice(2, 4));
  const year = Number(digits.slice(4, 8));
  const date = new Date(Date.UTC(year, month - 1, day));
  const isRealCalendarDate =
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return isRealCalendarDate ? date : undefined;
}

interface OtpDateFieldProps {
  value: Date | undefined;
  onChange: (date: Date | undefined) => void;
}

export function OtpDateField({ value, onChange }: OtpDateFieldProps) {
  const [digits, setDigits] = useState(() => toDateDigits(value));

  return (
    <OtpDateInput
      value={digits}
      onChange={(nextDigits) => {
        setDigits(nextDigits);
        onChange(parseDateDigits(nextDigits));
      }}
      className="justify-start"
    />
  );
}
