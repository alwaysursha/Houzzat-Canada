"use client";

import { useEffect, useId, useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import {
  affordability,
  closingCosts,
  estimate,
  minimumDown,
  schedule,
  type MortgageInput,
} from "@/lib/mortgage/mortgage-engine";
import { mortgageCentreHref, type MortgageQuery } from "@/lib/mortgage/mortgage-query";
import {
  BANK_OF_CANADA_POSTED_RATES_URL,
  MORTGAGE_YEAR_OPTIONS,
  ONTARIO_LAND_TRANSFER_TAX_URL,
  TORONTO_LAND_TRANSFER_TAX_URL,
  type PublicMortgageRates,
  type RateTerm,
} from "@/lib/mortgage/mortgage-public";
import { interceptListingSheetExitClick } from "@/lib/listings/navigate-listing";
import styles from "./MortgageCentre.module.css";

type Tab = "Payment" | "Affordability" | "Closing costs" | "Compare";

const TABS: readonly Tab[] = ["Payment", "Affordability", "Closing costs", "Compare"];

type Props = {
  /** Editable starting price when a listing price is not supplied. */
  price?: number;
  annualPropertyTax?: number;
  condoFee?: number;
  sourcedTax?: boolean;
  sourcedCondo?: boolean;
  compact?: boolean;
  toronto?: boolean;
  initialQuery?: MortgageQuery | null;
  ratesHref?: string;
  theme?: CSSProperties;
};

const money = (value: number) =>
  new Intl.NumberFormat("en-CA", {
    style: "currency",
    currency: "CAD",
    maximumFractionDigits: 0,
  }).format(value);

function NumberField({
  label,
  value,
  onChange,
  step = 1,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  step?: number;
}) {
  return (
    <label className={styles.field}>
      {label}
      <input
        type="number"
        inputMode="decimal"
        min="0"
        step={step}
        value={Number.isFinite(value) ? value : ""}
        onChange={(event) => onChange(event.target.value === "" ? NaN : Number(event.target.value))}
      />
    </label>
  );
}

function safe<T>(fn: () => T): { value?: T; error?: string } {
  try {
    return { value: fn() };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Check your inputs." };
  }
}

function assertNever(value: never): never {
  throw new Error(`Unhandled mortgage tab: ${String(value)}`);
}

export function MortgageCentre({
  price = 800000,
  annualPropertyTax,
  condoFee,
  sourcedTax = false,
  sourcedCondo = false,
  compact = false,
  toronto: initialToronto = false,
  initialQuery = null,
  ratesHref = "/api/mortgage/rates",
  theme,
}: Props) {
  const id = useId();
  const [tab, setTab] = useState<Tab>("Payment");
  const [input, setInput] = useState<MortgageInput>(() => {
    const homePrice = initialQuery?.price ?? price;
    return {
      price: homePrice,
      down: initialQuery?.down ?? homePrice * 0.2,
      rate: initialQuery?.manual ? (initialQuery.rate ?? NaN) : NaN,
      years: initialQuery?.years ?? 25,
      tax:
        initialQuery?.tax ??
        (annualPropertyTax != null && annualPropertyTax > 0 ? annualPropertyTax / 12 : 450),
      insurance: initialQuery?.insurance ?? 150,
      utilities: initialQuery?.utilities ?? 300,
      condo: initialQuery?.condo ?? condoFee ?? 0,
      maintenance: initialQuery?.maintenance ?? 0,
    };
  });
  const [term, setTerm] = useState<RateTerm>("fiveYear");
  const [quotes, setQuotes] = useState<PublicMortgageRates["rates"]>([]);
  const [manual, setManual] = useState(Boolean(initialQuery?.manual));
  const [fallback, setFallback] = useState<number | null>(null);
  const [feed, setFeed] = useState<PublicMortgageRates["feed"] | "checking">("checking");
  const [status, setStatus] = useState("Checking published rates…");
  const [income, setIncome] = useState(150000);
  const [debt, setDebt] = useState(500);
  const [heat, setHeat] = useState(100);
  const [toronto, setToronto] = useState(initialToronto);
  const [eligible, setEligible] = useState(false);
  const [legal, setLegal] = useState(2000);
  const [inspection, setInspection] = useState(500);
  const [other, setOther] = useState(500);
  const [compareRate, setCompareRate] = useState(5);
  const [extra, setExtra] = useState(0);
  const [showSchedule, setShowSchedule] = useState(false);

  const update = (key: keyof MortgageInput, value: number) => {
    setInput((current) => ({ ...current, [key]: value }));
  };

  useEffect(() => {
    let cancelled = false;
    const refresh = async () => {
      try {
        const response = await fetch(ratesHref, { cache: "no-store" });
        if (!response.ok) throw new Error("Rate feed unavailable");
        const data = (await response.json()) as PublicMortgageRates;
        if (cancelled) return;
        setQuotes(Array.isArray(data.rates) ? data.rates : []);
        setFallback(typeof data.fallback === "number" && Number.isFinite(data.fallback) ? data.fallback : null);
        setFeed(data.feed === "ok" ? "ok" : "unavailable");
        setStatus("");
      } catch {
        if (!cancelled) {
          setFeed("unavailable");
          setStatus("Rate feed unavailable. Enter your own rate or use the last available reference.");
        }
      }
    };
    void refresh();
    const timer = window.setInterval(refresh, 60 * 60 * 1000);
    window.addEventListener("focus", refresh);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [ratesHref]);

  const quote = quotes.find((item) => item.term === term);
  const termLabel: Record<RateTerm, string> = {
    oneYear: "1-year",
    threeYear: "3-year",
    fiveYear: "5-year",
  };
  useEffect(() => {
    if (manual) return;
    setInput((current) => ({
      ...current,
      rate: quote?.rate ?? fallback ?? NaN,
    }));
  }, [fallback, manual, quote?.rate]);

  useEffect(() => {
    if (compact) return;
    const href = mortgageCentreHref({ ...input, manual });
    const current = `${window.location.pathname}${window.location.search}`;
    if (current !== href) window.history.replaceState(null, "", href);
  }, [compact, input, manual]);

  const rateNote = manual
    ? "Your entered rate"
    : quote
      ? `Bank of Canada ${termLabel[term]} posted benchmark · ${quote.observedOn}${quote.stale ? " · Stale reference" : ""} · Checked ${new Date(quote.checkedAt).toLocaleString("en-CA")}`
      : fallback != null
        ? "Configured fallback estimate — not a current lender rate"
        : status || "Enter a rate to calculate.";
  const feedNote =
    feed === "unavailable" && quote
      ? " Rate feed unavailable; showing the last verified reference."
      : "";

  const paymentResult = safe(() => estimate(input));
  const affordabilityResult = safe(() => affordability({ ...input, income, debt, heat }));
  const closingResult = safe(() =>
    closingCosts({ ...input, toronto, eligibleFirstTime: eligible, legal, inspection, other }),
  );
  const comparison = safe(() => estimate({ ...input, rate: compareRate }));
  const amortization = safe(() => schedule({ ...input, extra }));
  const labels: Record<string, string> = {
    mortgage: "Mortgage",
    tax: sourcedTax ? "Property tax" : "Property tax (est.)",
    insurance: "Home insurance (est.)",
    utilities: "Utilities (est.)",
    condo: sourcedCondo ? "Condo fees" : "Condo fees (est.)",
    maintenance: "Maintenance (est.)",
  };
  const rows = paymentResult.value
    ? Object.entries(paymentResult.value.costs).filter(([key, value]) => key === "mortgage" || value > 0)
    : [];
  const centreHref = mortgageCentreHref({ ...input, manual });

  const result = (label: string, value: number) => (
    <div className={styles.result}>
      <span>{label}</span>
      <strong>{money(value)}</strong>
    </div>
  );
  const line = (label: string, value: number) => (
    <div key={label} className={styles.line}>
      <span>{label}</span>
      <span>{money(value)}</span>
    </div>
  );

  function openCentre(event: MouseEvent<HTMLAnchorElement>) {
    interceptListingSheetExitClick(event, centreHref);
  }

  let tabPanel: ReactNode = null;
  if (!compact) {
    switch (tab) {
      case "Payment":
        tabPanel = (
          <div className={styles.panel}>
            <div className={styles.line}>
              <h3>Amortization preview</h3>
              <button type="button" onClick={() => setShowSchedule((value) => !value)}>
                {showSchedule ? "Show less" : "View full amortization"}
              </button>
            </div>
            <NumberField label="Additional monthly payment ($)" value={extra} onChange={setExtra} />
            {!manual && !Number.isFinite(input.rate) && feed === "checking" ? (
              <p>Checking published rates…</p>
            ) : amortization.value ? (
              <>
                <p>
                  Estimated interest: {money(amortization.value.interestTotal)} · Payoff in{" "}
                  {amortization.value.months} months
                </p>
                <div className={styles.tableWrap}>
                  <table>
                    <thead>
                      <tr>
                        <th>Year</th>
                        <th>Balance</th>
                        <th>Principal (year)</th>
                        <th>Interest (year)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {amortization.value.rows
                        .filter(
                          (row) =>
                            showSchedule ||
                            [1, 5, 10, input.years, amortization.value?.rows.at(-1)?.year].includes(row.year),
                        )
                        .map((row) => (
                          <tr key={row.year}>
                            <td>{row.year}</td>
                            <td>{money(row.balance)}</td>
                            <td>{money(row.principal)}</td>
                            <td>{money(row.interest)}</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <p>{amortization.error}</p>
            )}
            <small>
              Assumes the entered rate stays the same for the full amortization. Renewal rates and lender
              prepayment limits may differ. Insured mortgages in this estimate use up to 25 years. Eligible
              first-time and new-build buyers may qualify for 30 years with their lender. A conventional
              30-year estimate is available here with a down payment of at least 20%.
            </small>
          </div>
        );
        break;
      case "Affordability":
        tabPanel = (
          <div className={styles.panel}>
            <h3>Affordability estimate</h3>
            <div className={styles.fields}>
              <NumberField label="Gross household income ($/yr)" value={income} onChange={setIncome} />
              <NumberField label="Other debt payments ($/mo)" value={debt} onChange={setDebt} />
              <NumberField label="Heating ($/mo)" value={heat} onChange={setHeat} />
            </div>
            {affordabilityResult.value ? (
              <>
                {result(
                  "Estimated maximum mortgage, including financed premium",
                  affordabilityResult.value.maxLoan,
                )}
                <p>
                  Qualifying rate: {affordabilityResult.value.qualifiedRate.toFixed(2)}% · GDS{" "}
                  {(affordabilityResult.value.gds * 100).toFixed(1)}% · TDS{" "}
                  {(affordabilityResult.value.tds * 100).toFixed(1)}%
                </p>
                <p>
                  {affordabilityResult.value.withinGuidelines
                    ? "Within illustrative 39% GDS and 44% TDS thresholds."
                    : "Above illustrative 39% GDS or 44% TDS thresholds."}{" "}
                  This is not a lending decision. The qualifying payment uses the greater of the contract
                  rate plus 2 percentage points and 5.25%, with half of the condo fee.
                </p>
              </>
            ) : (
              <p>{affordabilityResult.error}</p>
            )}
          </div>
        );
        break;
      case "Closing costs":
        tabPanel = (
          <div className={styles.panel}>
            <h3>Ontario closing cost estimate</h3>
            <div className={styles.checks}>
              <label>
                <input
                  type="checkbox"
                  checked={toronto}
                  onChange={(event) => setToronto(event.target.checked)}
                />
                Property in the City of Toronto
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={eligible}
                  onChange={(event) => setEligible(event.target.checked)}
                />
                I qualify for the full applicable first-time buyer rebates
              </label>
            </div>
            <div className={styles.fields}>
              <NumberField label="Legal fees ($)" value={legal} onChange={setLegal} />
              <NumberField label="Inspection ($)" value={inspection} onChange={setInspection} />
              <NumberField label="Other costs ($)" value={other} onChange={setOther} />
            </div>
            {closingResult.value ? (
              <>
                {line("Ontario land transfer tax", closingResult.value.ontario)}
                {line("Toronto municipal tax", closingResult.value.municipal)}
                {line("Estimated rebates", -closingResult.value.rebate)}
                {line("Tax on default insurance, paid in cash", closingResult.value.premiumTax)}
                {line("Total estimated closing costs", closingResult.value.total)}
                {result("Estimated down payment + closing costs", closingResult.value.cashRequired)}
              </>
            ) : (
              <p>
                {closingResult.error}{" "}
                <a href={TORONTO_LAND_TRANSFER_TAX_URL} target="_blank" rel="noopener noreferrer">
                  Toronto calculator
                </a>
                {" · "}
                <a href={ONTARIO_LAND_TRANSFER_TAX_URL} target="_blank" rel="noopener noreferrer">
                  Ontario calculator
                </a>
              </p>
            )}
            <small>
              Standard Ontario residential transfer, and the City of Toronto up to $2 million. Rebates are
              included only when eligibility is confirmed above. Insurance tax is cash, not financed.
              Special taxes, new-build HST, adjustments, and fees you have not entered are excluded.
            </small>
          </div>
        );
        break;
      case "Compare":
        tabPanel = (
          <div className={styles.panel}>
            <h3>Compare interest rates</h3>
            <NumberField label="Alternative rate (%)" value={compareRate} step={0.01} onChange={setCompareRate} />
            {paymentResult.value && comparison.value ? (
              <div className={styles.fields}>
                {result("Scenario A / month", paymentResult.value.monthly)}
                {result("Scenario B / month", comparison.value.monthly)}
                {line("Monthly difference", comparison.value.monthly - paymentResult.value.monthly)}
              </div>
            ) : (
              <p>{comparison.error ?? paymentResult.error}</p>
            )}
          </div>
        );
        break;
      default:
        assertNever(tab);
    }
  }

  return (
    <section
      className={styles.root}
      data-mortgage-centre={compact ? "compact" : "full"}
      data-compact={compact ? "true" : "false"}
      style={theme}
      aria-labelledby={id}
    >
      <h2 id={id}>{compact ? "Mortgage calculator" : "Mortgage Centre"}</h2>
      {compact ? null : (
        <>
          <p>Estimate your monthly payments, ownership costs, and amortization.</p>
          <nav className={styles.tabs} aria-label="Mortgage tools">
            {TABS.map((item) => (
              <button
                type="button"
                key={item}
                aria-pressed={tab === item}
                onClick={() => setTab(item)}
              >
                {item}
              </button>
            ))}
          </nav>
        </>
      )}
      <div className={styles.layout}>
        <div className={styles.panel}>
          {compact ? null : <h3>Mortgage details</h3>}
          <div className={styles.fields}>
            <NumberField label="Home price ($)" value={input.price} onChange={(value) => update("price", value)} />
            <NumberField
              label="Down payment ($)"
              value={input.down}
              onChange={(value) => update("down", value)}
            />
            {compact ? null : (
              <NumberField
                label="Down payment (%)"
                value={Number.isFinite(input.price) && input.price > 0 ? Math.round((input.down / input.price) * 10000) / 100 : NaN}
                step={0.1}
                onChange={(value) => update("down", input.price * value / 100)}
              />
            )}
            <NumberField
              label="Interest rate (%)"
              value={input.rate}
              step={0.01}
              onChange={(value) => {
                setManual(true);
                update("rate", value);
              }}
            />
            <label className={styles.field}>
              Amortization
              <select
                value={input.years}
                onChange={(event) => update("years", Number(event.target.value))}
              >
                {MORTGAGE_YEAR_OPTIONS.map((years) => (
                  <option key={years} value={years}>
                    {years} years
                  </option>
                ))}
              </select>
            </label>
            {compact ? null : (
              <label className={styles.field}>
                Fixed rate reference
                <select
                  value={term}
                  onChange={(event) => {
                    setTerm(event.target.value as RateTerm);
                    setManual(false);
                  }}
                >
                  <option value="oneYear">1-year posted</option>
                  <option value="threeYear">3-year posted</option>
                  <option value="fiveYear">5-year posted</option>
                </select>
              </label>
            )}
          </div>
          {Number.isFinite(input.price) && input.price > 0 ? (
            <small>Minimum down payment: {money(minimumDown(input.price))}</small>
          ) : null}
          <p className={styles.note}>
            {rateNote}
            {feedNote}{" "}
            <a href={BANK_OF_CANADA_POSTED_RATES_URL} target="_blank" rel="noopener noreferrer">
              Source
            </a>
            {manual ? (
              <button type="button" onClick={() => setManual(false)}>
                Use reference rate
              </button>
            ) : null}
          </p>
          {compact ? null : (
            <details>
              <summary>Monthly ownership costs</summary>
              <div className={styles.fields}>
                {(["tax", "insurance", "utilities", "condo", "maintenance"] as const).map((key) => (
                  <NumberField
                    key={key}
                    label={`${labels[key]} ($/mo)`}
                    value={input[key] ?? 0}
                    onChange={(value) => update(key, value)}
                  />
                ))}
              </div>
            </details>
          )}
        </div>
        <div className={styles.panel} aria-live="polite">
          {!manual && !Number.isFinite(input.rate) && feed === "checking" ? (
            <p role="status">Checking published rates…</p>
          ) : paymentResult.value ? (
            <>
              <div className={styles.result}>
                <span>Estimated monthly mortgage payment</span>
                <strong>
                  {money(paymentResult.value.monthly)}
                  <small>/mo</small>
                </strong>
                <hr />
                <span>Estimated total monthly costs</span>
                <b>{money(paymentResult.value.total)}</b>
              </div>
              <h3>Monthly cost breakdown</h3>
              {rows.map(([key, value]) => (
                <div key={key}>
                  {line(labels[key] ?? key, value)}
                  <div className={styles.track}>
                    <i
                      style={{
                        width: `${paymentResult.value && paymentResult.value.total ? (100 * value) / paymentResult.value.total : 0}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
              {line("Mortgage default insurance (financed)", paymentResult.value.premium)}
            </>
          ) : (
            <p role="status">{paymentResult.error}</p>
          )}
          {compact ? (
            <a className={styles.link} href={centreHref} onClick={openCentre}>
              Explore full calculator →
            </a>
          ) : null}
        </div>
      </div>
      {tabPanel}
      <small>
        Estimates only, not a mortgage offer, advertised rate, or pre-approval. The 5-year figure follows
        the Bank of Canada posted conventional benchmark unless you enter your own rate. Property tax,
        insurance, utilities, and maintenance are editable estimates unless a listing supplies tax or
        condo fees. Confirm terms with a lender.
      </small>
    </section>
  );
}
