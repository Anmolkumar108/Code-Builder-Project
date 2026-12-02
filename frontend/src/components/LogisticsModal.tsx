"use client";

import React, { useEffect, useState } from "react";
import { Truck, MapPin, CheckCircle2, X, Loader2 } from "lucide-react";
import { useT } from "@/i18n/LanguageContext";
import {
  bookLogistics,
  estimateLogistics,
  getLogisticsByDeal,
  updateLogisticsStatus,
} from "@/lib/api";
import type {
  CostPayerType,
  DealOut,
  DeliveryStatusType,
  LogisticsEstimateResponse,
  LogisticsOut,
  VehicleType,
} from "@/lib/types";

interface LogisticsModalProps {
  deal: DealOut;
  isOpen: boolean;
  onClose: () => void;
  onUpdated: (logistics: LogisticsOut) => void;
}

const TRACK_STEPS: DeliveryStatusType[] = [
  "pickup_scheduled",
  "picked_up",
  "in_transit",
  "delivered",
];

export function LogisticsModal({
  deal,
  isOpen,
  onClose,
  onUpdated,
}: LogisticsModalProps) {
  const { t } = useT();
  const [vehicleType, setVehicleType] = useState<VehicleType>(
    deal.agreed_qty_kg <= 300 ? "auto" : deal.agreed_qty_kg <= 1500 ? "tata_ace" : "mini_truck"
  );
  const [costPayer, setCostPayer] = useState<CostPayerType>("buyer");
  const [estimate, setEstimate] = useState<LogisticsEstimateResponse | null>(null);
  const [booking, setBooking] = useState<LogisticsOut | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    setError(null);
    setLoading(true);
    getLogisticsByDeal(deal.id)
      .then((res) => {
        if (active) {
          setBooking(res);
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) {
          setBooking(null);
          estimateLogistics({
            deal_id: deal.id,
            vehicle_type: vehicleType,
            cost_payer: costPayer,
          })
            .then((est) => {
              if (active) setEstimate(est);
            })
            .catch(() => {})
            .finally(() => {
              if (active) setLoading(false);
            });
        }
      });
    return () => {
      active = false;
    };
  }, [isOpen, deal.id, vehicleType, costPayer]);

  if (!isOpen) return null;

  const handleEstimate = async (nextVehicle: VehicleType, nextPayer: CostPayerType) => {
    setVehicleType(nextVehicle);
    setCostPayer(nextPayer);
    setError(null);
    try {
      const est = await estimateLogistics({
        deal_id: deal.id,
        vehicle_type: nextVehicle,
        cost_payer: nextPayer,
      });
      setEstimate(est);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errorGeneric"));
    }
  };

  const handleBook = async () => {
    setLoading(true);
    setError(null);
    try {
      const booked = await bookLogistics({
        deal_id: deal.id,
        vehicle_type: vehicleType,
        cost_payer: costPayer,
      });
      setBooking(booked);
      onUpdated(booked);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errorGeneric"));
    } finally {
      setLoading(false);
    }
  };

  const handleStatusChange = async (nextStatus: DeliveryStatusType) => {
    if (!booking) return;
    setLoading(true);
    setError(null);
    try {
      const updated = await updateLogisticsStatus(booking.id, nextStatus);
      setBooking(updated);
      onUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errorGeneric"));
    } finally {
      setLoading(false);
    }
  };

  const stepLabel = (s: DeliveryStatusType) => {
    if (s === "pickup_scheduled") return t("statusPickupScheduled");
    if (s === "picked_up") return t("statusPickedUp");
    if (s === "in_transit") return t("statusInTransit");
    return t("statusDelivered");
  };

  const currentIdx = booking ? TRACK_STEPS.indexOf(booking.delivery_status as DeliveryStatusType) : -1;
  const nextStep =
    currentIdx >= 0 && currentIdx < TRACK_STEPS.length - 1
      ? TRACK_STEPS[currentIdx + 1]
      : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      data-testid="logistics-modal"
    >
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-2xl">
        <div className="mb-4 flex items-center justify-between border-b pb-3">
          <div className="flex items-center gap-2">
            <Truck className="h-6 w-6 text-kisan-600" />
            <h2 className="text-lg font-bold text-gray-900">{t("logisticsTitle")}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-2 text-gray-500 hover:bg-gray-100"
            aria-label={t("close")}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {error && (
          <div className="mb-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {booking ? (
          <div className="space-y-4">
            <div className="space-y-2 rounded-2xl border border-kisan-200 bg-kisan-50 p-4 text-sm">
              <div className="flex items-start gap-2">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-kisan-700" />
                <div>
                  <span className="font-semibold text-gray-700">{t("pickupAddress")}: </span>
                  <span className="text-gray-900">{booking.pickup_address}</span>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <div>
                  <span className="font-semibold text-gray-700">{t("dropAddress")}: </span>
                  <span className="text-gray-900">{booking.drop_address}</span>
                </div>
              </div>
              <div className="flex flex-wrap justify-between gap-2 border-t border-kisan-200 pt-2 text-xs font-semibold text-kisan-900">
                <span>
                  {t("distanceLabel")}: {booking.distance_km} km
                </span>
                <span>
                  {t("estimatedFare")}: ₹{booking.transport_cost}
                </span>
              </div>
            </div>

            <div>
              <h3 className="mb-3 text-sm font-bold text-gray-800">{t("deliveryStatusLabel")}</h3>
              <div className="space-y-2">
                {TRACK_STEPS.map((step, idx) => {
                  const done = idx <= currentIdx;
                  return (
                    <div
                      key={step}
                      className={`flex items-center gap-3 rounded-xl border p-3 text-sm ${
                        done
                          ? "border-kisan-300 bg-kisan-50 font-semibold text-kisan-900"
                          : "border-gray-200 bg-gray-50 text-gray-500"
                      }`}
                    >
                      <CheckCircle2
                        className={`h-5 w-5 ${done ? "text-kisan-600" : "text-gray-300"}`}
                      />
                      <span>{stepLabel(step)}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {nextStep && (
              <button
                type="button"
                disabled={loading}
                onClick={() => void handleStatusChange(nextStep)}
                data-testid="advance-logistics-btn"
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-kisan-600 px-4 font-bold text-white shadow hover:bg-kisan-700 disabled:opacity-60"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>
                  {t("advanceStatus")}: {stepLabel(nextStep)}
                </span>
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <label className="mb-1.5 block text-sm font-bold text-gray-800">
                {t("selectVehicle")}
              </label>
              <div className="space-y-2">
                {(
                  [
                    { id: "auto", label: t("vehicleAuto") },
                    { id: "tata_ace", label: t("vehicleTataAce") },
                    { id: "mini_truck", label: t("vehicleMiniTruck") },
                  ] as const
                ).map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => void handleEstimate(v.id, costPayer)}
                    className={`flex min-h-12 w-full items-center justify-between rounded-xl border px-3.5 py-2 text-left text-sm font-medium transition ${
                      vehicleType === v.id
                        ? "border-kisan-600 bg-kisan-50 text-kisan-900 ring-2 ring-kisan-500/30"
                        : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
                    }`}
                  >
                    <span>{v.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-bold text-gray-800">
                {t("costPayerLabel")}
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: "buyer", label: t("payerBuyer") },
                    { id: "seller", label: t("payerSeller") },
                    { id: "split_50_50", label: t("payerSplit") },
                  ] as const
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => void handleEstimate(vehicleType, p.id)}
                    className={`min-h-12 rounded-xl border px-2 text-xs font-semibold ${
                      costPayer === p.id
                        ? "border-kisan-600 bg-kisan-600 text-white"
                        : "border-gray-200 bg-white text-gray-700"
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            {estimate && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm">
                <div className="flex justify-between">
                  <span className="text-gray-700">{t("distanceLabel")}:</span>
                  <span className="font-bold text-gray-900">{estimate.distance_km} km</span>
                </div>
                <div className="mt-1 flex justify-between text-base">
                  <span className="font-semibold text-gray-800">{t("estimatedFare")}:</span>
                  <span className="font-extrabold text-kisan-700">₹{estimate.estimated_cost}</span>
                </div>
              </div>
            )}

            <button
              type="button"
              disabled={loading}
              onClick={() => void handleBook()}
              data-testid="book-logistics-btn"
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-kisan-600 px-4 font-bold text-white shadow-md hover:bg-kisan-700 disabled:opacity-60"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{t("bookTransport")}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

