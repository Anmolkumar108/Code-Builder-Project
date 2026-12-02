"use client";

import React, { useState } from "react";
import { AlertTriangle, CheckCircle2, RefreshCw, ShieldAlert, X } from "lucide-react";
import { resolveLotDispute, verifyLotQuality } from "@/lib/api";
import type { FarmerLotItem } from "@/lib/types";

interface LotQualityDisputeModalProps {
  lot: FarmerLotItem;
  onClose: () => void;
  onUpdated: (updated: FarmerLotItem) => void;
}

export function LotQualityDisputeModal({
  lot,
  onClose,
  onUpdated,
}: LotQualityDisputeModalProps) {
  const [qualityStatus, setQualityStatus] = useState<
    "under_inspection" | "accepted" | "partially_accepted" | "rejected" | "disputed"
  >(
    lot.quality_status === "pending"
      ? "accepted"
      : (lot.quality_status as
          | "under_inspection"
          | "accepted"
          | "partially_accepted"
          | "rejected"
          | "disputed")
  );
  const [acceptedQty, setAcceptedQty] = useState(
    String(lot.accepted_qty_kg || lot.delivered_qty_kg || lot.agreed_qty_kg)
  );
  const [rejectionReason, setRejectionReason] = useState(lot.rejection_reason || "");
  const [inspectionNotes, setInspectionNotes] = useState(lot.inspection_notes || "");
  const [acknowledged, setAcknowledged] = useState(true);

  const [resolutionType, setResolutionType] = useState<
    "replace_lot" | "mutual_price_adjustment" | "return_refund" | "admin_review"
  >("replace_lot");
  const [proposedPrice, setProposedPrice] = useState(
    String(Math.max(1, Number((lot.agreed_price_per_kg * 0.9).toFixed(2))))
  );
  const [disputeComment, setDisputeComment] = useState("");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleVerifySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const updated = await verifyLotQuality(lot.id, {
        quality_status: qualityStatus,
        accepted_qty_kg:
          qualityStatus === "partially_accepted" ? Number(acceptedQty) : undefined,
        rejection_reason: rejectionReason.trim() || undefined,
        inspection_notes: inspectionNotes.trim() || undefined,
        buyer_acknowledged: acknowledged,
      });
      onUpdated(updated);
      if (qualityStatus === "accepted") {
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit quality check.");
    } finally {
      setBusy(false);
    }
  };

  const handleDisputeResolveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const updated = await resolveLotDispute(lot.id, {
        resolution_type: resolutionType,
        proposed_price_per_kg:
          resolutionType === "mutual_price_adjustment" ? Number(proposedPrice) : undefined,
        comment: disputeComment.trim() || undefined,
      });
      onUpdated(updated);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit resolution action.");
    } finally {
      setBusy(false);
    }
  };

  const showResolutionBox =
    lot.quality_status === "partially_accepted" ||
    lot.quality_status === "rejected" ||
    lot.quality_status === "disputed";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl border border-kisan-200 bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-gray-100 pb-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-kisan-700">
              Lot Quality Verification & Dispute Desk
            </p>
            <h3 className="mt-1 text-lg font-extrabold text-gray-900">
              {lot.farmer_name || lot.farmer_id} — {lot.crop_name} ({lot.agreed_qty_kg} kg @ ₹
              {lot.agreed_price_per_kg}/kg)
            </h3>
            <p className="text-xs text-gray-500">
              Lot ID: {lot.id} • Delivery: {lot.delivery_status} • Delivered:{" "}
              {lot.delivered_qty_kg ?? lot.agreed_qty_kg} kg
              {lot.weighment_slip_no ? ` • Slip #${lot.weighment_slip_no}` : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-gray-200 p-2 text-gray-500 hover:bg-gray-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleVerifySubmit} className="mt-4 space-y-4">
          <div>
            <label className="block text-xs font-bold text-gray-700">
              Quality Inspection Outcome
            </label>
            <select
              value={qualityStatus}
              onChange={(e) =>
                setQualityStatus(
                  e.target.value as
                    | "under_inspection"
                    | "accepted"
                    | "partially_accepted"
                    | "rejected"
                    | "disputed"
                )
              }
              className="mt-1 w-full rounded-xl border border-gray-300 px-3 py-2.5 text-sm font-semibold"
            >
              <option value="under_inspection">Under Inspection</option>
              <option value="accepted">Accept Full Lot (Unlock Independent Farmer Settlement)</option>
              <option value="partially_accepted">
                Partially Accept (Accept good qty, reject balance)
              </option>
              <option value="rejected">Reject Entire Lot (Quality mismatch / Spoilage)</option>
              <option value="disputed">Raise Formal Quality Dispute</option>
            </select>
          </div>

          {qualityStatus === "partially_accepted" && (
            <div>
              <label className="block text-xs font-bold text-gray-700">
                Accepted Quantity (kg) — Delivered/Agreed: {lot.delivered_qty_kg ?? lot.agreed_qty_kg} kg
              </label>
              <input
                type="number"
                step="0.5"
                min="0"
                max={lot.delivered_qty_kg ?? lot.agreed_qty_kg}
                value={acceptedQty}
                onChange={(e) => setAcceptedQty(e.target.value)}
                required
                className="mt-1 w-full rounded-xl border border-gray-300 px-3 py-2 text-sm"
              />
            </div>
          )}

          {(qualityStatus === "partially_accepted" ||
            qualityStatus === "rejected" ||
            qualityStatus === "disputed") && (
            <div>
              <label className="block text-xs font-bold text-gray-700">
                Reason for Rejection / Dispute
              </label>
              <input
                type="text"
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                placeholder="e.g., Grade B / sprouting observed in 15 kg crate"
                required
                className="mt-1 w-full rounded-xl border border-gray-300 px-3 py-2 text-sm"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-gray-700">Inspection Notes</label>
            <textarea
              rows={2}
              value={inspectionNotes}
              onChange={(e) => setInspectionNotes(e.target.value)}
              placeholder="Visual check, moisture, weighment remarks..."
              className="mt-1 w-full rounded-xl border border-gray-300 px-3 py-2 text-sm"
            />
          </div>

          <label className="flex items-center gap-2 text-xs font-semibold text-gray-700">
            <input
              type="checkbox"
              checked={acknowledged}
              onChange={(e) => setAcknowledged(e.target.checked)}
              className="h-4 w-4 accent-kisan-700"
            />
            I acknowledge lot weighment & physical inspection findings on delivery.
          </label>

          <button
            type="submit"
            disabled={busy}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-kisan-700 px-4 py-3 text-sm font-extrabold text-white hover:bg-kisan-800 disabled:opacity-60"
          >
            <CheckCircle2 className="h-4 w-4" />
            {busy ? "Saving..." : "Save Quality Verification"}
          </button>
        </form>

        {showResolutionBox && (
          <form
            onSubmit={handleDisputeResolveSubmit}
            className="mt-6 space-y-3 rounded-2xl border border-amber-200 bg-amber-50/70 p-4"
          >
            <div className="flex items-center gap-2 text-sm font-extrabold text-amber-900">
              <AlertTriangle className="h-4 w-4 text-amber-700" />
              Structured Lot Dispute Resolution (Does NOT freeze other farmers&apos; accepted lots)
            </div>

            {lot.dispute && (
              <p className="text-xs text-amber-800">
                Current Dispute Status: <strong>{lot.dispute.status}</strong>
                {lot.dispute.final_resolution ? ` — ${lot.dispute.final_resolution}` : ""}
              </p>
            )}

            <div>
              <label className="block text-xs font-bold text-gray-700">Resolution Action</label>
              <select
                value={resolutionType}
                onChange={(e) =>
                  setResolutionType(
                    e.target.value as
                      | "replace_lot"
                      | "mutual_price_adjustment"
                      | "return_refund"
                      | "admin_review"
                  )
                }
                className="mt-1 w-full rounded-xl border border-amber-300 bg-white px-3 py-2 text-sm font-semibold"
              >
                <option value="replace_lot">
                  Request Replacement Farmer for Rejected Quantity
                </option>
                <option value="mutual_price_adjustment">
                  Propose Mutual Price Adjustment (Requires Farmer Explicit Consent)
                </option>
                <option value="return_refund">
                  Return & Refund Rejected Quantity (Sandbox Refund Ledger)
                </option>
                <option value="admin_review">Escalate to KisanSetu Admin Review</option>
              </select>
            </div>

            {resolutionType === "mutual_price_adjustment" && (
              <div className="rounded-xl border border-amber-200 bg-white p-3">
                <label className="block text-xs font-bold text-gray-700">
                  Proposed Adjusted Rate (₹/kg) — Original: ₹{lot.agreed_price_per_kg}/kg
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="1"
                  value={proposedPrice}
                  onChange={(e) => setProposedPrice(e.target.value)}
                  required
                  className="mt-1 w-full rounded-xl border border-gray-300 px-3 py-2 text-sm"
                />
                <p className="mt-1 text-[11px] text-amber-800">
                  Farmer cannot be forced into a rate cut. This sends an explicit consent request to{" "}
                  {lot.farmer_name || "the farmer"}.
                </p>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-gray-700">Resolution Comment</label>
              <input
                type="text"
                value={disputeComment}
                onChange={(e) => setDisputeComment(e.target.value)}
                placeholder="Explain why this resolution is requested..."
                className="mt-1 w-full rounded-xl border border-gray-300 bg-white px-3 py-2 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 py-2.5 text-sm font-extrabold text-white hover:bg-amber-700 disabled:opacity-60"
            >
              {resolutionType === "replace_lot" ? (
                <RefreshCw className="h-4 w-4" />
              ) : (
                <ShieldAlert className="h-4 w-4" />
              )}
              {busy ? "Submitting..." : "Submit Structured Resolution"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
