"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Truck, PlusCircle, CheckCircle2, Clock, PackageCheck, ShieldAlert } from "lucide-react";
import {
  bookVehicleFreight,
  createVehicleListing,
  fetchMyVehicleBookings,
  fetchVehicles,
  getStoredUser,
  recordVehicleLoadingCheck,
  updateVehicleWaitStatus,
} from "@/lib/api";
import type { VehicleBookingOut, VehicleOut } from "@/lib/types";
import { useAppLanguage } from "@/i18n/LanguageContext";

export default function FreightPage() {
  const { language } = useAppLanguage();
  const hi = language === "hi";

  const [vehicles, setVehicles] = useState<VehicleOut[]>([]);
  const [bookings, setBookings] = useState<VehicleBookingOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [userLoggedIn, setUserLoggedIn] = useState(false);

  // Filter & booking controls
  const [fromFilter, setFromFilter] = useState("");
  const [toFilter, setToFilter] = useState("");
  const [bookQtyQtl, setBookQtyQtl] = useState("5");
  const [bookDistKm, setBookDistKm] = useState("25");
  const [bookMode, setBookMode] = useState<"shared" | "full">("shared");

  // Vehicle Owner form
  const [showAddForm, setShowAddForm] = useState(false);
  const [vType, setVType] = useState("tata_ace");
  const [vNumber, setVNumber] = useState("");
  const [vCapQtl, setVCapQtl] = useState("15");
  const [vFrom, setVFrom] = useState("Patna");
  const [vTo, setVTo] = useState("Patna");
  const [vDate, setVDate] = useState(() => new Date(Date.now() + 86400000).toISOString().slice(0, 10));
  const [vRateKm, setVRateKm] = useState("22");
  const [vShared, setVShared] = useState(true);
  const [vWaitMins, setVWaitMins] = useState("90");

  // Loading-point verification state
  const [checkBookingId, setCheckBookingId] = useState<string | null>(null);
  const [measuredKg, setMeasuredKg] = useState("500");
  const [qualityOk, setQualityOk] = useState(true);
  const [checkNote, setCheckNote] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchVehicles({
        from_district: fromFilter || undefined,
        to_district: toFilter || undefined,
      });
      setVehicles(list);
      const u = getStoredUser();
      setUserLoggedIn(Boolean(u));
      if (u) {
        const myB = await fetchMyVehicleBookings();
        setBookings(myB);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load vehicles");
    } finally {
      setLoading(false);
    }
  }, [fromFilter, toFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleAddVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    try {
      await createVehicleListing({
        vehicle_type: vType,
        vehicle_number: vNumber || undefined,
        capacity_quintal: Number(vCapQtl),
        route_from_district: vFrom,
        route_to_district: vTo,
        available_date: vDate,
        rate_per_km: Number(vRateKm),
        allow_shared_load: vShared,
        wait_minutes_limit: Number(vWaitMins),
      });
      setShowAddForm(false);
      setSuccessMsg(hi ? "वाहन सफलतापूर्वक जोड़ा गया!" : "Vehicle listed successfully!");
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to list vehicle");
    }
  };

  const handleBookVehicle = async (vehicleId: string) => {
    setError(null);
    setSuccessMsg(null);
    try {
      const b = await bookVehicleFreight(vehicleId, {
        cargo_qty_quintal: Number(bookQtyQtl),
        distance_km: Number(bookDistKm),
        load_mode: bookMode,
      });
      setSuccessMsg(
        hi
          ? `गाड़ी बुक हो गई! आपका भाड़ा हिस्सा: ₹${b.allocated_fare} (${b.quintal_km} क्विंटल-किमी, अनुपात ${(b.fare_share_ratio * 100).toFixed(0)}%)`
          : `Booked! Proportional fare: ₹${b.allocated_fare} (${b.quintal_km} quintal-km)`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Booking failed");
    }
  };

  const handleSubmitLoadingCheck = async (bookingId: string) => {
    setError(null);
    try {
      await recordVehicleLoadingCheck(bookingId, {
        quality_ok: qualityOk,
        measured_qty_kg: Number(measuredKg),
        notes: checkNote || undefined,
      });
      setCheckBookingId(null);
      setSuccessMsg(hi ? "लोडिंग तौल और गुणवत्ता जाँच रिकॉर्ड हो गई।" : "Loading check saved.");
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save loading check");
    }
  };

  const handleWaitReschedule = async (bookingId: string, status: "waiting" | "rescheduled") => {
    setError(null);
    try {
      await updateVehicleWaitStatus(bookingId, {
        wait_status: status,
        reason:
          status === "waiting"
            ? "Pickup point arrival marked; wait timer active."
            : "Buyer/Farmer requested pickup reschedule inside wait rule window.",
      });
      setSuccessMsg(hi ? "प्रतीक्षा / रीशेड्यूल स्थिति अपडेट हुई।" : "Wait / reschedule updated.");
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update wait status");
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-3xl border border-kisan-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-extrabold text-amber-800">
              <ShieldAlert className="h-3.5 w-3.5" />
              {hi ? "SANDBOX / डेमो — क्विंटल-किमी शेयर्ड भाड़ा" : "SANDBOX / Demo — Quintal-Km Freight Split"}
            </span>
            <h1 className="mt-2 text-2xl font-black text-kisan-900">
              {hi ? "माल ढुलाई व गाड़ी बुकिंग (बिना लाइव GPS ट्रैकिंग)" : "Freight & Truck-Trolley Booking"}
            </h1>
            <p className="mt-1 text-sm text-gray-600">
              {hi
                ? "वाहन मालिक रूट और क्षमता डालें; खरीदार/किसान फुल या शेयर्ड लोड चुनें (क्विंटल × किमी आनुपातिक भाड़ा) और लोडिंग पॉइंट पर गुणवत्ता व तौल पक्की करें।"
                : "Vehicle owners list route/capacity; book full or shared load with proportional quintal-km split and loading-point quality/weighment check."}
            </p>
          </div>
          {userLoggedIn ? (
            <button
              type="button"
              onClick={() => setShowAddForm((v) => !v)}
              className="inline-flex items-center gap-2 rounded-2xl bg-kisan-700 px-5 py-3 text-base font-bold text-white hover:bg-kisan-800"
            >
              <PlusCircle className="h-5 w-5" />
              {hi ? "मेरी गाड़ी जोड़ें (वाहन मालिक)" : "List My Vehicle"}
            </button>
          ) : (
            <Link
              href="/auth"
              className="rounded-2xl bg-kisan-700 px-5 py-3 text-base font-bold text-white"
            >
              {hi ? "गाड़ी जोड़ने/बुक करने को लॉगिन करें" : "Login to Book/List"}
            </Link>
          )}
        </div>

        {error && (
          <div className="mt-4 rounded-2xl border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-700">
            {error}
          </div>
        )}
        {successMsg && (
          <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-sm font-semibold text-emerald-800">
            {successMsg}
          </div>
        )}

        {showAddForm && (
          <form onSubmit={handleAddVehicle} className="mt-5 grid gap-3 rounded-2xl border border-kisan-200 bg-kisan-50/50 p-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-bold text-gray-700">{hi ? "वाहन प्रकार" : "Vehicle Type"}</label>
              <select value={vType} onChange={(e) => setVType(e.target.value)} className="mt-1 w-full rounded-xl border bg-white px-3 py-2 text-sm">
                <option value="tata_ace">Tata Ace / छोटा हाथी</option>
                <option value="tractor_trolley">Tractor Trolley / ट्रैक्टर ट्रॉली</option>
                <option value="mini_truck">Mini Truck / मिनी ट्रक</option>
                <option value="auto">Auto / ऑटो</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-700">{hi ? "गाड़ी नंबर" : "Vehicle No."}</label>
              <input value={vNumber} onChange={(e) => setVNumber(e.target.value)} placeholder="BR-01-XX-1234" className="mt-1 w-full rounded-xl border bg-white px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-700">{hi ? "क्षमता (क्विंटल)" : "Capacity (Quintal)"}</label>
              <input type="number" min="1" step="0.5" value={vCapQtl} onChange={(e) => setVCapQtl(e.target.value)} className="mt-1 w-full rounded-xl border bg-white px-3 py-2 text-sm" required />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-700">{hi ? "कहाँ से (जिला)" : "From District"}</label>
              <input value={vFrom} onChange={(e) => setVFrom(e.target.value)} className="mt-1 w-full rounded-xl border bg-white px-3 py-2 text-sm" required />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-700">{hi ? "कहाँ तक (जिला)" : "To District"}</label>
              <input value={vTo} onChange={(e) => setVTo(e.target.value)} className="mt-1 w-full rounded-xl border bg-white px-3 py-2 text-sm" required />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-700">{hi ? "उपलब्ध तारीख" : "Available Date"}</label>
              <input type="date" value={vDate} onChange={(e) => setVDate(e.target.value)} className="mt-1 w-full rounded-xl border bg-white px-3 py-2 text-sm" required />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-700">{hi ? "दर (₹/किमी)" : "Rate (₹/km)"}</label>
              <input type="number" min="5" value={vRateKm} onChange={(e) => setVRateKm(e.target.value)} className="mt-1 w-full rounded-xl border bg-white px-3 py-2 text-sm" required />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-700">{hi ? "अधिकतम प्रतीक्षा (मिनट)" : "Wait Limit (mins)"}</label>
              <input type="number" min="15" value={vWaitMins} onChange={(e) => setVWaitMins(e.target.value)} className="mt-1 w-full rounded-xl border bg-white px-3 py-2 text-sm" required />
            </div>
            <label className="flex items-center gap-2 pt-5 text-sm font-semibold text-gray-800">
              <input type="checkbox" checked={vShared} onChange={(e) => setVShared(e.target.checked)} />
              {hi ? "शेयर्ड लोड (Shared Load) स्वीकार" : "Allow Shared Load"}
            </label>
            <div className="sm:col-span-3">
              <button type="submit" className="rounded-xl bg-kisan-700 px-6 py-2.5 text-sm font-bold text-white">
                {hi ? "वाहन लिस्टिंग सहेजें" : "Save Vehicle Listing"}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Filters & booking inputs */}
      <div className="grid gap-3 rounded-3xl border border-gray-200 bg-white p-4 shadow-sm sm:grid-cols-5">
        <input
          value={fromFilter}
          onChange={(e) => setFromFilter(e.target.value)}
          placeholder={hi ? "कहाँ से (जिला)" : "From district"}
          className="rounded-xl border px-3 py-2 text-sm"
        />
        <input
          value={toFilter}
          onChange={(e) => setToFilter(e.target.value)}
          placeholder={hi ? "कहाँ तक (जिला)" : "To district"}
          className="rounded-xl border px-3 py-2 text-sm"
        />
        <input
          type="number"
          min="0.5"
          step="0.5"
          value={bookQtyQtl}
          onChange={(e) => setBookQtyQtl(e.target.value)}
          placeholder={hi ? "वजन (क्विंटल)" : "Weight (Qtl)"}
          className="rounded-xl border px-3 py-2 text-sm"
        />
        <input
          type="number"
          min="1"
          value={bookDistKm}
          onChange={(e) => setBookDistKm(e.target.value)}
          placeholder={hi ? "दूरी (किमी)" : "Distance (km)"}
          className="rounded-xl border px-3 py-2 text-sm"
        />
        <select
          value={bookMode}
          onChange={(e) => setBookMode(e.target.value as "shared" | "full")}
          className="rounded-xl border bg-white px-3 py-2 text-sm font-semibold"
        >
          <option value="shared">{hi ? "शेयर्ड लोड (क्विंटल-किमी)" : "Shared Load (Quintal-km)"}</option>
          <option value="full">{hi ? "फुल गाड़ी लोड" : "Full Vehicle Load"}</option>
        </select>
      </div>

      {/* Vehicle cards */}
      <div className="grid gap-4 md:grid-cols-2">
        {loading ? (
          <p className="text-sm text-gray-500">{hi ? "वाहन लोड हो रहे हैं..." : "Loading vehicles..."}</p>
        ) : vehicles.length === 0 ? (
          <p className="rounded-2xl border bg-white p-6 text-sm text-gray-500">
            {hi ? "इस रूट पर अभी कोई उपलब्ध वाहन नहीं है।" : "No available vehicles found for this route."}
          </p>
        ) : (
          vehicles.map((v) => (
            <div key={v.id} className="rounded-3xl border border-kisan-200 bg-white p-5 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-kisan-100 px-2.5 py-1 text-xs font-bold text-kisan-800">
                    <Truck className="h-3.5 w-3.5" /> {v.vehicle_type} {v.vehicle_number ? `• ${v.vehicle_number}` : ""}
                  </span>
                  <h3 className="mt-2 text-lg font-extrabold text-gray-900">
                    {v.route_from_district} → {v.route_to_district}
                  </h3>
                  <p className="text-xs text-gray-600">
                    {hi ? "मालिक" : "Owner"}: {v.owner_name || "Vehicle Partner"} • {hi ? "तारीख" : "Date"}: {v.available_date}
                  </p>
                </div>
                <span className="rounded-xl bg-emerald-50 px-3 py-1.5 text-sm font-black text-emerald-800">
                  ₹{v.rate_per_km}/km
                </span>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2 rounded-2xl bg-gray-50 p-3 text-xs">
                <div>
                  <span className="text-gray-500">{hi ? "क्षमता" : "Capacity"}</span>
                  <p className="font-bold">{(v.capacity_kg / 100).toFixed(1)} {hi ? "क्विंटल" : "Qtl"}</p>
                </div>
                <div>
                  <span className="text-gray-500">{hi ? "शेयरिंग" : "Mode"}</span>
                  <p className="font-bold">{v.allow_shared_load ? (hi ? "फुल / शेयर्ड" : "Full/Shared") : (hi ? "सिर्फ़ फुल" : "Full Only")}</p>
                </div>
                <div>
                  <span className="text-gray-500">{hi ? "प्रतीक्षा नियम" : "Wait Limit"}</span>
                  <p className="font-bold">{v.wait_minutes_limit} min</p>
                </div>
              </div>

              <button
                type="button"
                disabled={!userLoggedIn}
                onClick={() => handleBookVehicle(v.id)}
                className="mt-4 w-full rounded-2xl bg-kisan-700 py-3 text-base font-bold text-white hover:bg-kisan-800 disabled:opacity-50"
              >
                {hi
                  ? `${bookMode === "shared" ? "शेयर्ड" : "फुल"} लोड बुक करें (${bookQtyQtl} क्विंटल)`
                  : `Book ${bookMode} Load (${bookQtyQtl} Qtl)`}
              </button>
            </div>
          ))
        )}
      </div>

      {/* Bookings & loading checks */}
      {bookings.length > 0 && (
        <div className="rounded-3xl border border-gray-200 bg-white p-6 shadow-sm">
          <h2 className="text-xl font-black text-gray-900">
            {hi ? "मेरी ढुलाई बुकिंग व लोडिंग जाँच" : "My Freight Bookings & Loading Checks"}
          </h2>
          <div className="mt-4 space-y-3">
            {bookings.map((b) => (
              <div key={b.id} className="rounded-2xl border border-gray-200 p-4 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-extrabold text-gray-900">
                      {(b.cargo_qty_kg / 100).toFixed(2)} {hi ? "क्विंटल" : "Qtl"} • {b.distance_km} km ({b.quintal_km} Qtl-km) •{" "}
                      <span className="text-kisan-700">₹{b.allocated_fare}</span> ({(b.fare_share_ratio * 100).toFixed(0)}% {hi ? "हिस्सा" : "share"})
                    </p>
                    <p className="text-xs text-gray-600">
                      {hi ? "स्थिति" : "Wait Status"}: <strong>{b.wait_status}</strong>
                      {b.buyer_loading_quality_ok !== null && (
                        <> • {hi ? "लोडिंग तौल" : "Weighed"}: <strong>{b.loading_measured_kg} kg</strong> ({b.buyer_loading_quality_ok ? "OK" : "Issue"})</>
                      )}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setCheckBookingId(b.id);
                        setMeasuredKg(String(b.cargo_qty_kg));
                      }}
                      className="inline-flex items-center gap-1 rounded-xl bg-emerald-700 px-3 py-2 text-xs font-bold text-white"
                    >
                      <PackageCheck className="h-4 w-4" />
                      {hi ? "लोडिंग गुणवत्ता/तौल जाँच" : "Loading Check"}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleWaitReschedule(b.id, "waiting")}
                      className="inline-flex items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800"
                    >
                      <Clock className="h-4 w-4" />
                      {hi ? "प्रतीक्षा शुरू" : "Mark Waiting"}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleWaitReschedule(b.id, "rescheduled")}
                      className="inline-flex items-center gap-1 rounded-xl border border-gray-300 px-3 py-2 text-xs font-bold text-gray-700"
                    >
                      {hi ? "रीशेड्यूल" : "Reschedule"}
                    </button>
                  </div>
                </div>

                {checkBookingId === b.id && (
                  <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl bg-gray-50 p-3">
                    <input
                      type="number"
                      value={measuredKg}
                      onChange={(e) => setMeasuredKg(e.target.value)}
                      placeholder="Measured kg"
                      className="w-36 rounded-lg border bg-white px-2.5 py-1.5 text-sm"
                    />
                    <label className="flex items-center gap-1.5 text-xs font-bold">
                      <input type="checkbox" checked={qualityOk} onChange={(e) => setQualityOk(e.target.checked)} />
                      {hi ? "गुणवत्ता और तौल सही" : "Quality & Weighment OK"}
                    </label>
                    <input
                      value={checkNote}
                      onChange={(e) => setCheckNote(e.target.value)}
                      placeholder={hi ? "टिप्पणी (वैकल्पिक)" : "Notes"}
                      className="flex-1 rounded-lg border bg-white px-2.5 py-1.5 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => handleSubmitLoadingCheck(b.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-kisan-700 px-3 py-1.5 text-xs font-bold text-white"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      {hi ? "सत्यापित करें" : "Confirm"}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
