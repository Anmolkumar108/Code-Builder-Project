import type { UnitType } from "./types";

export const KG_PER_QUINTAL = 100;

export function toKg(value: number, unit: UnitType | string): number {
  return unit === "quintal" ? value * KG_PER_QUINTAL : value;
}

export function fromKg(kg: number, unit: UnitType | string): number {
  return unit === "quintal" ? Number((kg / KG_PER_QUINTAL).toFixed(2)) : Number(kg.toFixed(2));
}

export function formatPriceByUnit(pricePerKg: number, unit: UnitType | string): number {
  return unit === "quintal"
    ? Math.round(pricePerKg * KG_PER_QUINTAL * 100) / 100
    : Math.round(pricePerKg * 100) / 100;
}

export function formatCurrency(amount: number): string {
  return `₹${amount.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

export function formatWeightBoth(kg: number): string {
  const q = Number((kg / KG_PER_QUINTAL).toFixed(2));
  return `${kg.toLocaleString("en-IN", { maximumFractionDigits: 1 })} kg (${q} qtl)`;
}

