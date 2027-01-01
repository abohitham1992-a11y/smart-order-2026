import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { format, parseISO } from "date-fns";
import { arSA } from "date-fns/locale";
import { CalendarIcon } from "lucide-react";

import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

function DateField({ label, value, before, after, onChange }: {
  label: string;
  value: string;
  before: string;
  after: string;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const selected = value ? parseISO(value) : undefined;
  const month = selected ?? (before ? parseISO(before) : after ? parseISO(after) : undefined);
  return (
    <div className="date-range-field">
      <span>{label}</span>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button type="button" className="btn date-range-button" aria-label={`${label}: ${value || "اختاري التاريخ"}`}>
            <CalendarIcon size={18} aria-hidden="true" />
            <span dir={value ? "ltr" : "rtl"}>{value || "اختاري التاريخ"}</span>
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0 date-range-calendar" align="start" dir="rtl" aria-label={label}>
          <Calendar
            mode="single"
            locale={arSA}
            dir="rtl"
            captionLayout="dropdown"
            startMonth={parseISO("1900-01-01")}
            endMonth={parseISO("2100-12-01")}
            formatters={{ formatMonthDropdown: (date) => format(date, "MMMM", { locale: arSA }) }}
            labels={{
              labelNav: () => "التنقل بين الأشهر",
              labelPrevious: () => "الشهر السابق",
              labelNext: () => "الشهر التالي",
              labelMonthDropdown: () => "اختيار الشهر",
              labelYearDropdown: () => "اختيار السنة",
            }}
            selected={selected}
            {...(month ? { defaultMonth: month } : {})}
            disabled={[
              ...(before ? [{ before: parseISO(before) }] : []),
              ...(after ? [{ after: parseISO(after) }] : []),
            ]}
            onSelect={(date) => {
              if (!date) return;
              onChange(format(date, "yyyy-MM-dd"));
              setOpen(false);
            }}
            autoFocus
            className="p-3 pointer-events-auto"
          />
        </PopoverContent>
      </Popover>
    </div>
  );
}

/** Only this slot is React-owned; the imported scripts still own the records and totals. */
export function OrderDateFilter() {
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  useEffect(() => { setTarget(document.getElementById("orderDateRangeControls")); }, []);

  function update(nextStart: string, nextEnd: string) {
    setStart(nextStart);
    setEnd(nextEnd);
    const startInput = document.getElementById("orderDateFilter");
    const endInput = document.getElementById("orderDateEndFilter");
    if (startInput instanceof HTMLInputElement) startInput.value = nextStart;
    if (endInput instanceof HTMLInputElement) endInput.value = nextEnd;
    window.onOrderDateFilterChange?.();
  }

  if (!target) return null;
  return createPortal(<>
    <strong className="date-range-title">فترة تاريخ الطلب</strong>
    <DateField label="تاريخ البداية" value={start} before="" after={end} onChange={(value) => update(value, end)} />
    <DateField label="تاريخ النهاية" value={end} before={start} after="" onChange={(value) => update(start, value)} />
    <button type="button" className="btn btn-sm" onClick={() => update("", "")}>كل التواريخ</button>
  </>, target);
}