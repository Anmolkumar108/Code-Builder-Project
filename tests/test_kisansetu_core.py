import os
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pytest
from fastapi import HTTPException

ROOT = Path(__file__).resolve().parents[1]
BACKEND_DIR = ROOT / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

TEST_DB_PATH = ROOT / "tests" / "_pytest_kisansetu.db"
os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB_PATH.as_posix()}"

from app.db import Base, SessionLocal, engine, ensure_schema_migrations  # noqa: E402
from app.models.listing import Listing  # noqa: E402
from app.models.user import User  # noqa: E402
from app.routers.auth import send_otp, verify_otp  # noqa: E402
from app.routers.chats import get_or_create_chat  # noqa: E402
from app.routers.deals import (  # noqa: E402
    create_versioned_deal_draft,
    download_deal_summary_html,
    lock_deal,
    transition_deal_state,
)
from app.routers.listings import report_listing  # noqa: E402
from app.routers.logistics import (  # noqa: E402
    book_vehicle_freight,
    record_loading_point_check,
    register_vehicle_listing,
)
from app.routers.lots_payments import (  # noqa: E402
    buyer_confirm_loaded_and_settle_farmer,
    handle_buyer_loading_shortfall,
    initiate_pool_payment,
    list_buyer_pool_lots_and_settlements,
    sandbox_confirm_payment,
)
from app.routers.pooling import (  # noqa: E402
    confirm_pooled_order,
    create_pool_order,
    dispatch_strategy_offers,
    respond_to_pool_offer,
)
from app.routers.users import (  # noqa: E402
    delete_or_anonymize_my_account,
    get_dpdp_privacy_notice,
    get_public_user_profile,
)
from app.schemas.listing import ListingReportRequest  # noqa: E402
from app.schemas.pooling import (  # noqa: E402
    BuyerLoadingConfirmRequest,
    BuyerShortfallActionRequest,
    FarmerOfferRespondRequest,
    PaymentInitiateRequest,
    PoolOrderCreateRequest,
    SandboxPaymentConfirmRequest,
)
from app.schemas.trade import (  # noqa: E402
    ChatCreateRequest,
    DealCreateRequest,
    DealDraftRequest,
    DealTransitionRequest,
    LoadingQualityCheckRequest,
    VehicleBookRequest,
    VehicleCreateRequest,
)
from app.schemas.user import SendOtpRequest, VerifyOtpRequest  # noqa: E402
from app.seed import seed_database  # noqa: E402
from app.services.geo_logistics import compute_quintal_km_fare_split  # noqa: E402
from app.services.listing_guard import enforce_fake_listing_guards  # noqa: E402
from app.services.pool_lifecycle import reserve_listing_stock_or_raise  # noqa: E402
from app.services.pool_matcher import compute_landed_cost_components  # noqa: E402
from app.services.pricing_units import (  # noqa: E402
    compute_role_trust_score,
    per_kg_to_per_quintal,
    price_to_per_kg,
    to_kg,
)


@pytest.fixture(scope="module")
def db_session():
    for p in (TEST_DB_PATH, ROOT / "tests" / "_pytest_diag.db", ROOT / "tests" / "_d2.db"):
        if p.exists():
            p.unlink()
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    ensure_schema_migrations()
    db = SessionLocal()
    seed_database(db)
    yield db
    db.close()
    engine.dispose()
    if TEST_DB_PATH.exists():
        TEST_DB_PATH.unlink()


def _user(db, uid: str) -> User:
    u = db.query(User).filter(User.id == uid).first()
    assert u is not None, f"Seeded user {uid} missing"
    return u


def test_unit_conversion_and_landed_cost_math():
    assert to_kg(2.5, "quintal") == 250.0
    assert price_to_per_kg(2200, "quintal") == 22.0
    assert per_kg_to_per_quintal(22.0) == 2200.0

    single = compute_landed_cost_components(100.0, 20.0, 20.0, "vegetables", farmer_count=1)
    multi = compute_landed_cost_components(100.0, 20.0, 20.0, "vegetables", farmer_count=3)
    assert single["estimated_spoilage_loss"] > 0
    assert multi["split_penalty_amount"] > single["split_penalty_amount"]
    assert multi["landed_per_quintal"] > 2000.0


def test_t_score_neutral_starter_and_penalties():
    starter = compute_role_trust_score()
    assert starter == 50  # New users start neutral, never low
    good = compute_role_trust_score(
        is_aadhaar_verified=True,
        verification_tier="business_fpo",
        total_value_inr=50000,
        total_deals=5,
        avg_rating=4.8,
        rating_count=5,
        on_time_count=5,
    )
    bad = compute_role_trust_score(cancellation_count=2, dispute_lost_count=1, complaint_count=1)
    assert good > starter > bad


def test_zero_leak_privacy_and_dpdp_notice(db_session):
    notice = get_dpdp_privacy_notice()
    assert notice["is_sandbox"] is True

    pub = get_public_user_profile("usr_ramesh", db=db_session).model_dump()
    assert "aadhaar_number" not in str(pub)
    assert "phone_private" not in str(pub)
    assert pub["user"]["seller_trust_score"] >= 50


def test_smart_pool_5_farmers_and_loading_settlement_with_shortfall(db_session):
    buyer = _user(db_session, "usr_priya")

    pool_out = create_pool_order(
        PoolOrderCreateRequest(
            crop_name="Potato",
            category="vegetables",
            required_qty=180,
            unit="kg",
            max_price=21,
            price_unit="kg",
            required_grade="A",
            delivery_address="Kankarbagh Mandi, Patna",
            delivery_district="Patna",
            delivery_state="Bihar",
            max_distance_km=150,
            required_delivery_date="2026-12-30",
            strategy="lowest_cost",
            auto_send_offers=True,
        ),
        current_user=buyer,
        db=db_session,
    )
    assert pool_out.lead_aggregator_id == "usr_fpo_01"
    assert len(pool_out.offers) >= 5
    assert sum(o.requested_qty_kg for o in pool_out.offers) == 180.0
    assert pool_out.combinations[0].landed_per_quintal > 0

    for offer in pool_out.offers:
        farmer = _user(db_session, offer.farmer_id)
        respond_to_pool_offer(
            offer.id,
            FarmerOfferRespondRequest(action="accept"),
            current_user=farmer,
            db=db_session,
        )

    confirmed = confirm_pooled_order(pool_out.id, current_user=buyer, db=db_session)
    assert confirmed.status == "confirmed"
    assert len(confirmed.lots) >= 5

    # Appears in Buyer Pool Offer & Lot Settlement hub immediately
    buyer_hub = list_buyer_pool_lots_and_settlements(current_user=buyer, db=db_session)
    target_grp = next(g for g in buyer_hub["items"] if g["pool_order_id"] == pool_out.id)
    assert target_grp["payment_deposited"] is False
    first_lot_id = target_grp["lots"][0]["id"]

    # Loading confirmation MUST fail until Buyer deposits full payment into Sandbox first
    with pytest.raises(HTTPException) as exc:
        buyer_confirm_loaded_and_settle_farmer(
            first_lot_id,
            BuyerLoadingConfirmRequest(loaded_qty_kg=15.0),
            current_user=buyer,
            db=db_session,
        )
    assert exc.value.status_code == 400

    # Buyer deposits full payment into platform SANDBOX
    pay_tx = initiate_pool_payment(
        pool_out.id,
        PaymentInitiateRequest(idempotency_key=f"idem_{pool_out.id}", provider_name="sandbox_pg"),
        current_user=buyer,
        db=db_session,
    )
    assert pay_tx.is_simulated is True
    cap = sandbox_confirm_payment(
        pay_tx.id,
        SandboxPaymentConfirmRequest(simulate_outcome="captured", payment_method_label="Sandbox UPI"),
        current_user=buyer,
        db=db_session,
    )
    assert cap.status == "captured"

    # Buyer confirms partial loading (15 kg of 20 kg) -> immediate Aadhaar-seeded sandbox payout
    loaded = buyer_confirm_loaded_and_settle_farmer(
        first_lot_id,
        BuyerLoadingConfirmRequest(loaded_qty_kg=15.0, notes="15 kg loaded at farm"),
        current_user=buyer,
        db=db_session,
    )
    assert loaded["settlement"]["status"] == "paid"
    assert str(loaded["settlement"]["payout_reference"]).startswith("AADHAAR-SBX-")
    assert loaded["shortfall_kg"] > 0

    # Buyer opts for remaining balance refund in Sandbox
    refund = handle_buyer_loading_shortfall(
        first_lot_id,
        BuyerShortfallActionRequest(action="refund_remaining"),
        current_user=buyer,
        db=db_session,
    )
    assert refund["refunded_amount"] > 0
    assert refund["is_simulated"] is True

    # Double shortfall refund MUST be rejected (idempotency guard)
    with pytest.raises(HTTPException) as dup_ref:
        handle_buyer_loading_shortfall(
            first_lot_id,
            BuyerShortfallActionRequest(action="refund_remaining"),
            current_user=buyer,
            db=db_session,
        )
    assert dup_ref.value.status_code == 400


def test_versioned_digital_deal_phone_reveal_and_html_summary(db_session):
    buyer = _user(db_session, "usr_priya")
    seller = _user(db_session, "usr_ramesh")

    chat = get_or_create_chat(ChatCreateRequest(listing_id="lst_brinjal_01"), current_user=buyer, db=db_session)
    draft = create_versioned_deal_draft(
        DealDraftRequest(
            chat_id=chat.chat_id,
            listing_id="lst_brinjal_01",
            qty_kg=25,
            price_per_kg=24,
            pickup_location="Bihta",
            delivery_date="2026-12-28",
            share_phone_after_accept=True,
            submit_immediately=True,
        ),
        current_user=buyer,
        db=db_session,
    )
    assert draft.partner_phone_revealed is None

    countered = transition_deal_state(
        draft.id,
        DealTransitionRequest(action="counter", qty_kg=25, price_per_kg=25, note="Counter v2"),
        current_user=seller,
        db=db_session,
    )
    assert countered.current_version_no == 2
    assert len(countered.versions) == 2

    accepted = transition_deal_state(
        draft.id,
        DealTransitionRequest(action="accept"),
        current_user=buyer,
        db=db_session,
    )
    assert accepted.workflow_state == "ACCEPTED"
    assert accepted.partner_phone_revealed == "9800000001"

    html_resp = download_deal_summary_html(draft.id, current_user=buyer, db=db_session)
    assert html_resp.status_code == 200
    assert "SANDBOX" in html_resp.body.decode("utf-8")


def test_atomic_concurrent_stock_reservation_no_double_booking(db_session):
    suresh = _user(db_session, "usr_suresh")
    lst = Listing(
        id="lst_race_01",
        seller_id=suresh.id,
        listing_type="sell",
        crop_name="Tomato",
        category="vegetables",
        quality_grade="A",
        quantity_kg=40.0,
        display_unit="kg",
        price_per_kg=30.0,
        min_order_kg=5.0,
        mandi_ref_price_per_kg=28.0,
        status="active",
    )
    db_session.add(lst)
    db_session.commit()

    def _try_reserve():
        s = SessionLocal()
        try:
            row = s.query(Listing).filter(Listing.id == "lst_race_01").first()
            reserve_listing_stock_or_raise(row, 30.0, db=s)
            s.commit()
            return 201
        except HTTPException:
            s.rollback()
            return 400
        finally:
            s.close()

    with ThreadPoolExecutor(max_workers=2) as pool_exec:
        results = sorted([f.result() for f in (pool_exec.submit(_try_reserve), pool_exec.submit(_try_reserve))])
    assert results == [201, 400]


def test_freight_shared_load_quintal_km_and_loading_check(db_session):
    veh_owner = _user(db_session, "usr_vehicle_01")
    buyer = _user(db_session, "usr_priya")

    alloc, ratio, qkm = compute_quintal_km_fare_split(
        total_trip_fare=1000.0, new_cargo_kg=500.0, new_distance_km=20.0, existing_quintal_kms=100.0
    )
    assert qkm == 100.0 and ratio == 0.5 and alloc == 500.0

    v = register_vehicle_listing(
        VehicleCreateRequest(
            vehicle_type="tata_ace",
            vehicle_number="BR-01-TEST-99",
            capacity_quintal=15,
            route_from_district="Patna",
            route_to_district="Patna",
            available_date="2026-12-28",
            rate_per_km=22,
            allow_shared_load=True,
            wait_minutes_limit=90,
        ),
        current_user=veh_owner,
        db=db_session,
    )
    booking = book_vehicle_freight(
        v.id,
        VehicleBookRequest(cargo_qty_quintal=5, distance_km=30, load_mode="shared"),
        current_user=buyer,
        db=db_session,
    )
    checked = record_loading_point_check(
        booking.id,
        LoadingQualityCheckRequest(quality_ok=True, measured_qty_kg=498.5, notes="Clean weight verified"),
        current_user=buyer,
        db=db_session,
    )
    assert checked.wait_status == "loaded"

    # Unrelated user cannot mutate someone else's freight booking (IDOR protection)
    outsider = _user(db_session, "usr_ramesh")
    with pytest.raises(HTTPException) as idor_exc:
        record_loading_point_check(
            booking.id,
            LoadingQualityCheckRequest(quality_ok=False, measured_qty_kg=10.0),
            current_user=outsider,
            db=db_session,
        )
    assert idor_exc.value.status_code == 403


def test_anti_fake_guards_report_and_dpdp_delete(db_session):
    suresh = _user(db_session, "usr_suresh")
    buyer = _user(db_session, "usr_priya")

    with pytest.raises(HTTPException) as exc:
        enforce_fake_listing_guards(
            db=db_session,
            seller=suresh,
            quantity_kg=1200.0,
            price_per_kg=30.0,
            mandi_ref_price_per_kg=28.0,
            primary_photo_hash=None,
            listing_type="sell",
        )
    assert exc.value.status_code == 400

    rep = report_listing(
        "lst_brinjal_01",
        ListingReportRequest(reason="Suspected duplicate price/photo check"),
        current_user=buyer,
        db=db_session,
    )
    assert rep.status == "open"

    otp = send_otp(SendOtpRequest(identifier="9811112222", channel="phone", purpose="register"), db=db_session)
    ver = verify_otp(
        VerifyOtpRequest(identifier="9811112222", channel="phone", purpose="register", otp=otp.demo_otp),
        db=db_session,
    )
    assert ver.verified is True

    # Test DPDP account erasure
    res = delete_or_anonymize_my_account(current_user=suresh, db=db_session)
    assert res["erased"] is True


def test_smart_pool_hindi_search_and_partial_confirm_flow(db_session):
    buyer = _user(db_session, "usr_priya")

    # 1. Hindi Devanagari crop name ("आलू") must match Potato listings cleanly
    hi_pool = create_pool_order(
        PoolOrderCreateRequest(
            crop_name="आलू",
            category="vegetables",
            required_qty=20,
            unit="kg",
            max_price=25,
            price_unit="kg",
            required_grade="A",
            delivery_address="Kankarbagh, Patna",
            delivery_district="Patna",
            delivery_state="Bihar",
            max_distance_km=150,
            required_delivery_date="2026-12-30",
            strategy="lowest_cost",
            auto_send_offers=True,
        ),
        current_user=buyer,
        db=db_session,
    )
    assert len(hi_pool.offers) >= 1
    first_off = hi_pool.offers[0]
    farmer = _user(db_session, first_off.farmer_id)

    # Farmer accepts only partial (10 kg out of 20 kg) -> can confirm partially without getting stuck
    respond_to_pool_offer(
        first_off.id,
        FarmerOfferRespondRequest(action="partial", accepted_qty_kg=10.0),
        current_user=farmer,
        db=db_session,
    )
    confirmed_partial = confirm_pooled_order(
        hi_pool.id, accept_partial=True, current_user=buyer, db=db_session
    )
    assert confirmed_partial.status == "confirmed"
    assert confirmed_partial.required_qty_kg == 10.0
    assert len(confirmed_partial.lots) == 1

    # 2. Too-low price gives clear diagnostics; relaxing via dispatch_strategy_offers immediately finds sellers
    strict_pool = create_pool_order(
        PoolOrderCreateRequest(
            crop_name="Desi Potato",
            category="vegetables",
            required_qty=20,
            unit="kg",
            max_price=5,
            price_unit="kg",
            required_grade="A",
            delivery_address="Kankarbagh, Patna",
            delivery_district="Patna",
            delivery_state="Bihar",
            max_distance_km=500,
            required_delivery_date="30-12-2026",
            strategy="lowest_cost",
            auto_send_offers=False,
        ),
        current_user=buyer,
        db=db_session,
    )
    assert len(strict_pool.offers) == 0
    assert strict_pool.diagnostics is not None and "कीमत" in strict_pool.diagnostics

    relaxed = dispatch_strategy_offers(
        strict_pool.id,
        strategy="lowest_cost",
        offer_timeout_minutes=720,
        max_price_per_kg=25.0,
        max_distance_km=500.0,
        current_user=buyer,
        db=db_session,
    )
    assert len(relaxed.offers) >= 1
    assert relaxed.status == "collecting_consent"

