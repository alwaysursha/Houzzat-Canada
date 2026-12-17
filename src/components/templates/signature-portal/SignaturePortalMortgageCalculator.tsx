"use client";

import { useMemo, useState } from "react";
import { formatPrice } from "@/lib/listings/constants";
import { monthlyMortgagePayment } from "@/lib/market/affordability";

export function SignaturePortalMortgageCalculator({
  homePrice,
}: {
  homePrice?: number | null;
}) {
  const [price, setPrice] = useState(
    homePrice && homePrice > 0 ? String(Math.round(homePrice)) : "",
  );
  const [down, setDown] = useState("");
  const [rate, setRate] = useState("");
  const [years, setYears] = useState("25");

  const payment = useMemo(() => {
    const principal = Math.max(0, (Number(price) || 0) - (Number(down) || 0));
    return monthlyMortgagePayment(principal, Number(rate) || 0, Number(years) || 0);
  }, [down, price, rate, years]);

  return (
    <section aria-labelledby="sp-mortgage-heading" className="rounded-2xl border border-[#DADCE0] bg-white p-5 shadow-[0_2px_8px_rgb(16_27_45/8%)]">
      <h2 id="sp-mortgage-heading" className="font-[family-name:var(--sp-font-head)] text-xl font-semibold text-[#101B2D]">
        Mortgage Calculator
      </h2>
      <p className="mt-1 text-sm text-[#5D6873]">
        Illustrative monthly principal and interest. This is not a pre-approval.
      </p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Field id="sp-price" label="Home price" value={price} onChange={setPrice} />
        <Field id="sp-down" label="Down payment" value={down} onChange={setDown} />
        <Field id="sp-rate" label="Interest rate (%)" value={rate} onChange={setRate} />
        <label className="block text-sm text-[#101B2D]" htmlFor="sp-years">
          Amortization
          <select
            id="sp-years"
            value={years}
            onChange={(event) => setYears(event.target.value)}
            className="mt-1 h-10 w-full rounded-lg border border-[#DADCE0] px-2"
          >
            {["15", "20", "25", "30"].map((value) => (
              <option key={value} value={value}>{value} years</option>
            ))}
          </select>
        </label>
      </div>
      <p className="mt-4 text-sm text-[#5D6873]">Estimated monthly payment</p>
      <p className="font-[family-name:var(--sp-font-head)] text-3xl font-semibold text-[#142B42]">
        {price && rate ? formatPrice(Math.round(payment)) : "—"}
      </p>
    </section>
  );
}

function Field({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="block text-sm text-[#101B2D]" htmlFor={id}>
      {label}
      <input
        id={id}
        inputMode="decimal"
        value={value}
        onChange={(event) => onChange(event.target.value.replace(/[^\d.]/g, ""))}
        className="mt-1 h-10 w-full rounded-lg border border-[#DADCE0] px-2"
      />
    </label>
  );
}
