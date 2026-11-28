"use client";

import { eur } from "@/lib/finance/calc";
import { useAmountsHidden } from "@/lib/finance/hidden";

/** Betrag auf dem Dashboard — respektiert „Beträge verbergen“ aus den Finanzen. */
export function FinanceAmount({ value }: { value: number }) {
  const [hidden] = useAmountsHidden();
  if (hidden) return <span>•••</span>;
  return <span className={value < 0 ? "text-[#E0603A]" : "text-[var(--good)]"}>{eur(value, true)}</span>;
}
