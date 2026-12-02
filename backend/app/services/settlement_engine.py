from datetime import datetime, timezone
import uuid
from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models.pooling import FarmerLot, FarmerSettlement, LotDispute
from app.services.payment_provider import get_payment_provider


PLATFORM_COMMISSION_RATE = 0.015  # 1.5% transparent marketplace facilitation
GST_ON_COMMISSION_RATE = 0.18     # 18% GST on platform fee only
PROVIDER_FEE_RATE = 0.005         # 0.5% payment gateway settlement fee


def calculate_lot_settlement_amounts(
    agreed_price_per_kg: float,
    accepted_qty_kg: float,
    approved_deductions: float = 0.0,
) -> dict:
    """Calculate transparent farmer-wise settlement strictly on accepted quantity."""
    if accepted_qty_kg <= 0:
        return {
            "gross_accepted_amount": 0.0,
            "approved_deductions": 0.0,
            "platform_commission": 0.0,
            "taxes_and_charges": 0.0,
            "provider_fee": 0.0,
            "net_payable_amount": 0.0,
        }

    gross = round(agreed_price_per_kg * accepted_qty_kg, 2)
    deductions = round(max(0.0, min(approved_deductions, gross)), 2)
    taxable_base = max(0.0, gross - deductions)
    commission = round(taxable_base * PLATFORM_COMMISSION_RATE, 2)
    taxes = round(commission * GST_ON_COMMISSION_RATE, 2)
    provider_fee = round(taxable_base * PROVIDER_FEE_RATE, 2)
    net = round(max(0.0, taxable_base - commission - taxes - provider_fee), 2)

    return {
        "gross_accepted_amount": gross,
        "approved_deductions": deductions,
        "platform_commission": commission,
        "taxes_and_charges": taxes,
        "provider_fee": provider_fee,
        "net_payable_amount": net,
    }


def sync_lot_settlement_record(
    lot: FarmerLot,
    db: Session,
    approved_deductions: float = 0.0,
) -> FarmerSettlement:
    """Create or update independent settlement record for a single farmer lot."""
    settlement = db.query(FarmerSettlement).filter(FarmerSettlement.lot_id == lot.id).first()
    if not settlement:
        settlement = FarmerSettlement(
            lot_id=lot.id,
            pool_order_id=lot.pool_order_id,
            farmer_id=lot.farmer_id,
            is_simulated=True,
        )
        db.add(settlement)

    # Never overwrite an already paid settlement
    if settlement.status == "paid":
        return settlement

    if lot.quality_status in {"accepted", "partially_accepted"} and lot.accepted_qty_kg > 0:
        calc = calculate_lot_settlement_amounts(
            agreed_price_per_kg=lot.agreed_price_per_kg,
            accepted_qty_kg=lot.accepted_qty_kg,
            approved_deductions=approved_deductions,
        )
        settlement.gross_accepted_amount = calc["gross_accepted_amount"]
        settlement.approved_deductions = calc["approved_deductions"]
        settlement.platform_commission = calc["platform_commission"]
        settlement.taxes_and_charges = calc["taxes_and_charges"]
        settlement.provider_fee = calc["provider_fee"]
        settlement.net_payable_amount = calc["net_payable_amount"]
        settlement.status = "eligible"
        lot.settlement_status = "eligible"
    elif lot.quality_status == "rejected":
        active_dispute = lot.dispute or db.query(LotDispute).filter(LotDispute.lot_id == lot.id).first()
        settlement.gross_accepted_amount = 0.0
        settlement.net_payable_amount = 0.0
        settlement.status = "disputed" if active_dispute and active_dispute.status != "resolved" else "refunded"
        lot.settlement_status = settlement.status
    elif lot.quality_status == "disputed":
        settlement.gross_accepted_amount = 0.0
        settlement.net_payable_amount = 0.0
        settlement.status = "disputed"
        lot.settlement_status = "disputed"
    elif lot.delivery_status == "delivered":
        calc = calculate_lot_settlement_amounts(lot.agreed_price_per_kg, lot.agreed_qty_kg)
        settlement.gross_accepted_amount = calc["gross_accepted_amount"]
        settlement.net_payable_amount = calc["net_payable_amount"]
        settlement.status = "awaiting_acceptance"
        lot.settlement_status = "awaiting_acceptance"
    else:
        calc = calculate_lot_settlement_amounts(lot.agreed_price_per_kg, lot.agreed_qty_kg)
        settlement.gross_accepted_amount = calc["gross_accepted_amount"]
        settlement.net_payable_amount = calc["net_payable_amount"]
        settlement.status = "pending_delivery"
        lot.settlement_status = "pending_delivery"

    return settlement


def execute_idempotent_farmer_payout(
    settlement: FarmerSettlement,
    lot: FarmerLot,
    idempotency_key: str,
    db: Session,
) -> FarmerSettlement:
    """Execute farmer payout once with strict idempotency & duplicate payout prevention."""
    if settlement.status == "paid":
        if settlement.idempotency_key == idempotency_key:
            return settlement
        raise HTTPException(
            status_code=409,
            detail="Duplicate payout prevented: this lot has already been paid.",
        )

    if settlement.status != "eligible" or lot.quality_status not in {"accepted", "partially_accepted"}:
        raise HTTPException(
            status_code=400,
            detail="Settlement is only allowed for accepted/undisputed lots.",
        )

    if settlement.net_payable_amount <= 0:
        raise HTTPException(status_code=400, detail="Net payable amount must be greater than zero.")

    # Check if another settlement already used this idempotency key
    existing_key = (
        db.query(FarmerSettlement)
        .filter(
            FarmerSettlement.idempotency_key == idempotency_key,
            FarmerSettlement.id != settlement.id,
        )
        .first()
    )
    if existing_key:
        raise HTTPException(status_code=409, detail="Idempotency key already used for another payout.")

    provider = get_payment_provider()
    payout = provider.initiate_farmer_payout(
        settlement_id=settlement.id,
        farmer_id=settlement.farmer_id,
        net_amount_inr=settlement.net_payable_amount,
        idempotency_key=idempotency_key,
    )
    settlement.idempotency_key = idempotency_key or f"pay_{uuid.uuid4().hex[:12]}"
    settlement.payout_reference = payout["payout_reference"]
    settlement.is_simulated = provider.is_simulated
    settlement.status = "paid"
    settlement.settled_at = datetime.now(timezone.utc)
    lot.settlement_status = "settled"
    return settlement
