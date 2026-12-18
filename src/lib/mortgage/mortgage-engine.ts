// Pure Canadian residential mortgage estimates. Rates are nominal percentages.
export type MortgageInput = {
  price: number;
  down: number;
  rate: number;
  years: number;
  tax?: number;
  insurance?: number;
  utilities?: number;
  condo?: number;
  maintenance?: number;
  extra?: number;
};

const nonnegative = (n: number) => {
  if (!Number.isFinite(n) || n < 0) throw new Error("Enter a valid non-negative amount.");
  return n;
};

export function minimumDown(price: number) {
  nonnegative(price);
  return price >= 1500000 ? price * 0.2 : Math.min(price, 500000) * 0.05 + Math.max(0, price - 500000) * 0.1;
}

export function monthlyRate(rate: number) {
  nonnegative(rate);
  if (rate > 30) throw new Error("Rate is out of range.");
  return Math.expm1(Math.log1p(rate / 200) / 6);
}

export function payment(principal: number, rate: number, years: number) {
  nonnegative(principal);
  if (!Number.isInteger(years) || years < 1 || years > 30) throw new Error("Choose 1–30 years.");
  const r = monthlyRate(rate);
  const n = years * 12;
  return r === 0 ? principal / n : principal * r / -Math.expm1(-n * Math.log1p(r));
}

export function loan(price: number, down: number, years = 25) {
  nonnegative(price);
  nonnegative(down);
  if (price <= 0 || down > price || down + 0.005 < minimumDown(price)) {
    throw new Error("Down payment is below the minimum or exceeds the price.");
  }
  const base = price - down;
  const ltv = base / price;
  // Initial release: standard traditional down payment, insured amortization up to 25 years.
  // Eligible first-time and new-build buyers may qualify for 30 years with their lender.
  if (ltv > 0.8 + 1e-10 && years > 25) {
    throw new Error(
      "This estimate supports insured amortization up to 25 years. Eligible first-time and new-build buyers may qualify for 30 years with their lender; that option is not prohibited. A conventional 30-year estimate is available with a down payment of at least 20%.",
    );
  }
  const premiumPercent = ltv <= 0.8 + 1e-10 ? 0 : ltv <= 0.85 + 1e-10 ? 2.8 : ltv <= 0.9 + 1e-10 ? 3.1 : 4;
  const premium = (base * premiumPercent) / 100;
  return { base, premium, premiumPercent, principal: base + premium, ltv };
}

export function estimate(input: MortgageInput) {
  const financed = loan(input.price, input.down, input.years);
  const monthly = payment(financed.principal, input.rate, input.years);
  const costs = {
    mortgage: monthly,
    tax: nonnegative(input.tax ?? 0),
    insurance: nonnegative(input.insurance ?? 0),
    utilities: nonnegative(input.utilities ?? 0),
    condo: nonnegative(input.condo ?? 0),
    maintenance: nonnegative(input.maintenance ?? 0),
  };
  return {
    ...financed,
    monthly,
    costs,
    total: Object.values(costs).reduce((sum, value) => sum + value, 0),
  };
}

export function schedule(input: MortgageInput) {
  const current = estimate(input);
  const r = monthlyRate(input.rate);
  const extra = nonnegative(input.extra ?? 0);
  let balance = current.principal;
  let interestTotal = 0;
  let yearInterest = 0;
  let yearPrincipal = 0;
  let months = 0;
  const rows: { year: number; balance: number; principal: number; interest: number }[] = [];
  while (balance > 1e-7 && months < input.years * 12) {
    const interest = balance * r;
    const principalPaid = Math.min(balance, current.monthly + extra - interest);
    balance = Math.max(0, balance - principalPaid);
    interestTotal += interest;
    yearInterest += interest;
    yearPrincipal += principalPaid;
    months += 1;
    if (months % 12 === 0 || balance < 1e-7 || months === input.years * 12) {
      rows.push({
        year: Math.ceil(months / 12),
        balance: balance < 1e-7 ? 0 : balance,
        principal: yearPrincipal,
        interest: yearInterest,
      });
      yearInterest = 0;
      yearPrincipal = 0;
    }
  }
  return { rows, months, interestTotal };
}

export const stressRate = (rate: number) => Math.max(5.25, rate + 2);

export function affordability(
  input: MortgageInput & { income: number; debt: number; heat: number },
) {
  const current = estimate(input);
  const income = nonnegative(input.income) / 12;
  if (!income) throw new Error("Enter household income.");
  const qualifiedRate = stressRate(input.rate);
  const stressedPayment = payment(current.principal, qualifiedRate, input.years);
  const otherHousing =
    nonnegative(input.tax ?? 0) + nonnegative(input.heat) + nonnegative(input.condo ?? 0) * 0.5;
  const debt = nonnegative(input.debt);
  const gds = (stressedPayment + otherHousing) / income;
  const tds = (stressedPayment + otherHousing + debt) / income;
  const budget = Math.max(0, Math.min(income * 0.39 - otherHousing, income * 0.44 - otherHousing - debt));
  const maxLoan = budget / payment(1, qualifiedRate, input.years);
  return {
    qualifiedRate,
    stressedPayment,
    gds,
    tds,
    maxLoan,
    withinGuidelines: gds <= 0.39 && tds <= 0.44,
  };
}

function graduated(price: number, tiers: [number, number][]) {
  let previous = 0;
  let total = 0;
  for (const [cap, rate] of tiers) {
    total += Math.max(0, Math.min(price, cap) - previous) * rate;
    previous = cap;
    if (price <= cap) break;
  }
  return total;
}

export function closingCosts(
  input: MortgageInput & {
    toronto: boolean;
    eligibleFirstTime: boolean;
    legal: number;
    inspection: number;
    other: number;
  },
) {
  const current = estimate(input);
  // Ontario / Toronto standard one- or two-single-family residential transfers.
  const tiers: [number, number][] = [
    [55000, 0.005],
    [250000, 0.01],
    [400000, 0.015],
    [2000000, 0.02],
    [Infinity, 0.025],
  ];
  const ontario = graduated(input.price, tiers);
  // High-value Toronto rates and special/foreign-buyer taxes are deliberately out of scope.
  if (input.toronto && input.price > 2000000) {
    throw new Error(
      "For Toronto above $2 million, use the municipal calculator and obtain a legal estimate.",
    );
  }
  const municipal = input.toronto ? graduated(input.price, tiers) : 0;
  const rebate = input.eligibleFirstTime ? Math.min(ontario, 4000) + Math.min(municipal, 4475) : 0;
  const premiumTax = current.premium * 0.08;
  const total =
    ontario +
    municipal -
    rebate +
    premiumTax +
    nonnegative(input.legal) +
    nonnegative(input.inspection) +
    nonnegative(input.other);
  return { ontario, municipal, rebate, premiumTax, total, cashRequired: input.down + total };
}
