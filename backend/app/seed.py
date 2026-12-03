import argparse
from datetime import datetime, timedelta, timezone
import json

from sqlalchemy.orm import Session

from app.config import settings
from app.db import Base, SessionLocal, engine, ensure_schema_migrations
from app.models.listing import Listing, MandiPrice
from app.models.pooling import PoolOffer, PoolOrder
from app.models.trade import Chat, Deal, Logistics, Message, Rating, Vehicle
from app.models.user import User, UserKycPrivate
from app.services.crop_visuals import resolve_default_crop_photo
from app.services.security import hash_aadhaar, hash_password, hash_phone_login


def _ensure_demo_svg(filename: str, label: str, bg: str) -> str:
    """Create a lightweight local SVG asset in public_media so /media/* URLs resolve 200 OK."""
    settings.public_media_path.mkdir(parents=True, exist_ok=True)
    target = settings.public_media_path / filename
    if not target.exists():
        svg = (
            f'<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">'
            f'<rect width="400" height="300" rx="16" fill="{bg}"/>'
            f'<text x="200" y="155" font-family="sans-serif" font-size="24" font-weight="bold" '
            f'fill="#ffffff" text-anchor="middle">{label}</text></svg>'
        )
        target.write_text(svg, encoding="utf-8")
    return f"/media/{filename}"


def seed_database(db: Session) -> None:
    """Idempotently populate realistic Indian farmers, buyers, listings, deals, and ratings."""
    demo_pw_hash = hash_password("demo1234")
    now = datetime.now(timezone.utc)

    ramesh_avatar = _ensure_demo_svg("ramesh.svg", "Ramesh Kumar", "#2e7d32")
    priya_avatar = _ensure_demo_svg("priya.svg", "Priya Fresh Mart", "#1565c0")
    suresh_avatar = _ensure_demo_svg("suresh.svg", "Suresh Yadav", "#ef6c00")
    anita_avatar = _ensure_demo_svg("anita.svg", "Anita Devi", "#6a1b9a")

    brinjal_img = resolve_default_crop_photo("brinjal", "vegetables")
    tomato_img = resolve_default_crop_photo("tomato", "vegetables")
    potato_img = resolve_default_crop_photo("potato", "vegetables")
    wheat_img = resolve_default_crop_photo("wheat", "grains")
    turmeric_img = resolve_default_crop_photo("turmeric", "spices")
    mango_img = resolve_default_crop_photo("mango", "fruits")

    users_seed = [
        {
            "id": "usr_ramesh",
            "name": "Ramesh Kumar",
            "email": "ramesh@kisansetu.demo",
            "phone": "9800000001",
            "role": "farmer",
            "preferred_language": "hi",
            "photo_url": ramesh_avatar,
            "address_line": "Bihta Village",
            "district": "Patna",
            "state": "Bihar",
            "pincode": "801103",
            "latitude": 25.5667,
            "longitude": 84.8667,
            "is_aadhaar_verified": True,
            "trust_score": 88,
            "avg_rating": 4.8,
            "rating_count": 14,
            "total_sold_kg": 2450.0,
            "total_bought_kg": 0.0,
            "total_deals": 14,
            "masked_aadhaar": "XXXX-XXXX-9012",
            "aadhaar_seed": "999988889012",
        },
        {
            "id": "usr_priya",
            "name": "Priya Fresh Mart",
            "email": "priya@kisansetu.demo",
            "phone": "9800000002",
            "role": "buyer",
            "preferred_language": "en",
            "photo_url": priya_avatar,
            "address_line": "Kankarbagh Main Road",
            "district": "Patna",
            "state": "Bihar",
            "pincode": "800020",
            "latitude": 25.6000,
            "longitude": 85.1500,
            "is_aadhaar_verified": True,
            "trust_score": 78,
            "avg_rating": 4.9,
            "rating_count": 5,
            "total_sold_kg": 0.0,
            "total_bought_kg": 1200.0,
            "total_deals": 5,
            "masked_aadhaar": "XXXX-XXXX-4521",
            "aadhaar_seed": "999988884521",
        },
        {
            "id": "usr_suresh",
            "name": "Suresh Yadav",
            "email": "suresh@kisansetu.demo",
            "phone": "9800000003",
            "role": "farmer",
            "preferred_language": "hi",
            "photo_url": suresh_avatar,
            "address_line": "Danapur Road",
            "district": "Patna",
            "state": "Bihar",
            "pincode": "801503",
            "latitude": 25.6300,
            "longitude": 85.0400,
            "is_aadhaar_verified": False,
            "trust_score": 15,
            "avg_rating": 0.0,
            "rating_count": 0,
            "total_sold_kg": 0.0,
            "total_bought_kg": 0.0,
            "total_deals": 0,
            "masked_aadhaar": None,
            "aadhaar_seed": None,
        },
        {
            "id": "usr_anita",
            "name": "Anita Devi",
            "email": "anita@kisansetu.demo",
            "phone": "9800000004",
            "role": "farmer",
            "preferred_language": "hi",
            "photo_url": anita_avatar,
            "address_line": "Hajipur Farm Cluster",
            "district": "Vaishali",
            "state": "Bihar",
            "pincode": "844101",
            "latitude": 25.6924,
            "longitude": 85.2083,
            "is_aadhaar_verified": True,
            "trust_score": 74,
            "avg_rating": 4.7,
            "rating_count": 6,
            "total_sold_kg": 980.0,
            "total_bought_kg": 0.0,
            "total_deals": 6,
            "masked_aadhaar": "XXXX-XXXX-3108",
            "aadhaar_seed": "999988883108",
        },
        {
            "id": "usr_admin",
            "name": "KisanSetu Admin",
            "email": "admin@kisansetu.demo",
            "phone": "9800000099",
            "role": "admin",
            "preferred_language": "en",
            "photo_url": priya_avatar,
            "address_line": "KisanSetu Command Center",
            "district": "Patna",
            "state": "Bihar",
            "pincode": "800001",
            "latitude": 25.5941,
            "longitude": 85.1376,
            "is_aadhaar_verified": True,
            "trust_score": 100,
            "avg_rating": 5.0,
            "rating_count": 1,
            "total_sold_kg": 0.0,
            "total_bought_kg": 0.0,
            "total_deals": 0,
            "masked_aadhaar": "XXXX-XXXX-0099",
            "aadhaar_seed": "999988880099",
            "custom_pw": "Admin@1234",
        },
        {
            "id": "usr_mohan",
            "name": "Mohan Singh",
            "email": "mohan@kisansetu.demo",
            "phone": "9800000005",
            "role": "farmer",
            "preferred_language": "hi",
            "photo_url": ramesh_avatar,
            "address_line": "Phulwari Sharif",
            "district": "Patna",
            "state": "Bihar",
            "pincode": "801505",
            "latitude": 25.5762,
            "longitude": 85.0725,
            "is_aadhaar_verified": True,
            "trust_score": 84,
            "avg_rating": 4.7,
            "rating_count": 9,
            "total_sold_kg": 1100.0,
            "total_bought_kg": 0.0,
            "total_deals": 9,
            "masked_aadhaar": "XXXX-XXXX-5511",
            "aadhaar_seed": "999988885511",
        },
        {
            "id": "usr_kavita",
            "name": "Kavita Farms",
            "email": "kavita@kisansetu.demo",
            "phone": "9800000006",
            "role": "farmer",
            "preferred_language": "hi",
            "photo_url": anita_avatar,
            "address_line": "Fatuha Agri Zone",
            "district": "Patna",
            "state": "Bihar",
            "pincode": "803201",
            "latitude": 25.5090,
            "longitude": 85.3050,
            "is_aadhaar_verified": True,
            "trust_score": 81,
            "avg_rating": 4.6,
            "rating_count": 7,
            "total_sold_kg": 860.0,
            "total_bought_kg": 0.0,
            "total_deals": 7,
            "masked_aadhaar": "XXXX-XXXX-6622",
            "aadhaar_seed": "999988886622",
        },
    ]

    for u in users_seed:
        existing_user = db.query(User).filter(User.id == u["id"]).first()
        if not existing_user:
            pw_hash = hash_password(u["custom_pw"]) if u.get("custom_pw") else demo_pw_hash
            user = User(
                id=u["id"],
                name=u["name"],
                email=u["email"],
                phone_login_hash=hash_phone_login(u["phone"]),
                password_hash=pw_hash,
                role=u["role"],
                preferred_language=u["preferred_language"],
                photo_url=u["photo_url"],
                address_line=u["address_line"],
                district=u["district"],
                state=u["state"],
                pincode=u["pincode"],
                latitude=u["latitude"],
                longitude=u["longitude"],
                is_aadhaar_verified=u["is_aadhaar_verified"],
                trust_score=u["trust_score"],
                avg_rating=u["avg_rating"],
                rating_count=u["rating_count"],
                total_sold_kg=u["total_sold_kg"],
                total_bought_kg=u["total_bought_kg"],
                total_deals=u["total_deals"],
            )
            db.add(user)
            db.flush()

            kyc = UserKycPrivate(
                user_id=u["id"],
                phone_private=u["phone"],
                masked_aadhaar=u["masked_aadhaar"],
                aadhaar_hash=hash_aadhaar(u["aadhaar_seed"]) if u["aadhaar_seed"] else None,
                aadhaar_photo_path=f"private_kyc/{u['id']}_aadhaar.jpg" if u["is_aadhaar_verified"] else None,
                kyc_status="verified" if u["is_aadhaar_verified"] else "not_submitted",
                verified_at=now - timedelta(days=30) if u["is_aadhaar_verified"] else None,
            )
            db.add(kyc)

    listings_seed = [
        {
            "id": "lst_brinjal_01",
            "seller_id": "usr_ramesh",
            "listing_type": "sell",
            "crop_name": "Brinjal (Baingan)",
            "category": "vegetables",
            "quality_grade": "A",
            "quantity_kg": 500.0,
            "display_unit": "quintal",
            "price_per_kg": 25.0,
            "min_order_kg": 25.0,
            "mandi_ref_price_per_kg": 21.0,
            "harvest_date": "2026-12-01",
            "photos": [brinjal_img],
            "description": "Fresh morning harvest purple brinjal directly from Bihta farm.",
        },
        {
            "id": "lst_tomato_01",
            "seller_id": "usr_ramesh",
            "listing_type": "sell",
            "crop_name": "Tomato (Tamatar)",
            "category": "vegetables",
            "quality_grade": "A",
            "quantity_kg": 200.0,
            "display_unit": "kg",
            "price_per_kg": 24.0,
            "min_order_kg": 20.0,
            "mandi_ref_price_per_kg": 20.0,
            "harvest_date": "2026-12-02",
            "photos": [tomato_img],
            "description": "Firm red desi tomatoes packed in crates.",
        },
        {
            "id": "lst_potato_01",
            "seller_id": "usr_suresh",
            "listing_type": "sell",
            "crop_name": "Potato (Aloo)",
            "category": "vegetables",
            "quality_grade": "B",
            "quantity_kg": 300.0,
            "display_unit": "quintal",
            "price_per_kg": 20.0,
            "min_order_kg": 25.0,
            "mandi_ref_price_per_kg": 18.0,
            "harvest_date": "2026-11-28",
            "photos": [potato_img],
            "description": "Cleaned table potatoes from Danapur.",
        },
        {
            "id": "lst_wheat_01",
            "seller_id": "usr_anita",
            "listing_type": "sell",
            "crop_name": "Wheat (Gehun)",
            "category": "grains",
            "quality_grade": "A",
            "quantity_kg": 1200.0,
            "display_unit": "quintal",
            "price_per_kg": 27.0,
            "min_order_kg": 100.0,
            "mandi_ref_price_per_kg": 24.0,
            "harvest_date": "2026-11-20",
            "photos": [wheat_img],
            "description": "Dry cleaned Sharbati wheat, moisture < 12%.",
        },
        {
            "id": "lst_turmeric_01",
            "seller_id": "usr_anita",
            "listing_type": "sell",
            "crop_name": "Turmeric (Haldi)",
            "category": "spices",
            "quality_grade": "Organic",
            "quantity_kg": 150.0,
            "display_unit": "kg",
            "price_per_kg": 122.0,
            "min_order_kg": 10.0,
            "mandi_ref_price_per_kg": 110.0,
            "harvest_date": "2026-11-25",
            "photos": [turmeric_img],
            "description": "High-curcumin organic turmeric fingers.",
        },
        {
            "id": "lst_mango_demand_01",
            "seller_id": "usr_priya",
            "listing_type": "buy",
            "crop_name": "Mango (Aam)",
            "category": "fruits",
            "quality_grade": "A",
            "quantity_kg": 400.0,
            "display_unit": "quintal",
            "price_per_kg": 62.0,
            "min_order_kg": 50.0,
            "mandi_ref_price_per_kg": 55.0,
            "harvest_date": "2026-12-05",
            "photos": [mango_img],
            "description": "Retail mart demand: looking for Grade-A ripe mangoes.",
        },
        {
            "id": "lst_potato_pool_ramesh",
            "seller_id": "usr_ramesh",
            "listing_type": "sell",
            "crop_name": "Potato (Aloo)",
            "category": "vegetables",
            "quality_grade": "A",
            "quantity_kg": 35.0,
            "display_unit": "kg",
            "price_per_kg": 18.0,
            "min_order_kg": 10.0,
            "mandi_ref_price_per_kg": 18.0,
            "harvest_date": "2026-12-02",
            "photos": [potato_img],
            "description": "Grade-A fresh washed potatoes from Bihta.",
        },
        {
            "id": "lst_potato_pool_anita",
            "seller_id": "usr_anita",
            "listing_type": "sell",
            "crop_name": "Potato (Aloo)",
            "category": "vegetables",
            "quality_grade": "A",
            "quantity_kg": 40.0,
            "display_unit": "kg",
            "price_per_kg": 19.0,
            "min_order_kg": 10.0,
            "mandi_ref_price_per_kg": 18.0,
            "harvest_date": "2026-12-02",
            "photos": [potato_img],
            "description": "Sorted Grade-A potatoes ready for pooled dispatch.",
        },
        {
            "id": "lst_potato_pool_mohan",
            "seller_id": "usr_mohan",
            "listing_type": "sell",
            "crop_name": "Potato (Aloo)",
            "category": "vegetables",
            "quality_grade": "A",
            "quantity_kg": 30.0,
            "display_unit": "kg",
            "price_per_kg": 19.0,
            "min_order_kg": 10.0,
            "mandi_ref_price_per_kg": 18.0,
            "harvest_date": "2026-12-02",
            "photos": [potato_img],
            "description": "Clean Grade-A Phulwari potatoes.",
        },
        {
            "id": "lst_potato_pool_kavita",
            "seller_id": "usr_kavita",
            "listing_type": "sell",
            "crop_name": "Potato (Aloo)",
            "category": "vegetables",
            "quality_grade": "A",
            "quantity_kg": 40.0,
            "display_unit": "kg",
            "price_per_kg": 19.5,
            "min_order_kg": 10.0,
            "mandi_ref_price_per_kg": 18.0,
            "harvest_date": "2026-12-02",
            "photos": [potato_img],
            "description": "Fatuha farm Grade-A backup potato stock.",
        },
    ]

    for item in listings_seed:
        if not db.query(Listing).filter(Listing.id == item["id"]).first():
            db.add(
                Listing(
                    id=item["id"],
                    seller_id=item["seller_id"],
                    listing_type=item["listing_type"],
                    crop_name=item["crop_name"],
                    category=item["category"],
                    quality_grade=item["quality_grade"],
                    quantity_kg=item["quantity_kg"],
                    display_unit=item["display_unit"],
                    price_per_kg=item["price_per_kg"],
                    min_order_kg=item["min_order_kg"],
                    mandi_ref_price_per_kg=item["mandi_ref_price_per_kg"],
                    harvest_date=item["harvest_date"],
                    photos_json=json.dumps(item["photos"]),
                    description=item["description"],
                    status="active",
                )
            )

    db.flush()

    # Seed historical completed deal + rating for Ramesh's Public Trust Profile
    if not db.query(Chat).filter(Chat.id == "cht_history_01").first():
        db.add(
            Chat(
                id="cht_history_01",
                listing_id="lst_brinjal_01",
                buyer_id="usr_priya",
                seller_id="usr_ramesh",
                last_message_at=now - timedelta(days=5),
            )
        )
        db.flush()
        db.add(
            Message(
                id="msg_history_01",
                chat_id="cht_history_01",
                sender_id="usr_priya",
                message_type="text",
                content="Namaste Ramesh ji, 400 kg fresh brinjal chahiye.",
                source_lang="hi",
                created_at=now - timedelta(days=5),
            )
        )
        db.add(
            Deal(
                id="dl_history_01",
                listing_id="lst_brinjal_01",
                chat_id="cht_history_01",
                buyer_id="usr_priya",
                seller_id="usr_ramesh",
                agreed_qty_kg=400.0,
                agreed_price_per_kg=25.0,
                total_amount=10000.0,
                escrow_status="released",
                deal_status="completed",
                is_rated=True,
                created_at=now - timedelta(days=5),
            )
        )
        db.flush()
        db.add(
            Logistics(
                id="log_history_01",
                deal_id="dl_history_01",
                pickup_address="Bihta Village, Patna, Bihar",
                drop_address="Kankarbagh Main Road, Patna, Bihar",
                distance_km=28.7,
                vehicle_type="tata_ace",
                transport_cost=631.4,
                cost_payer="buyer",
                delivery_status="delivered",
                updated_at=now - timedelta(days=4),
            )
        )
        db.add(
            Rating(
                id="rat_history_01",
                deal_id="dl_history_01",
                buyer_id="usr_priya",
                seller_id="usr_ramesh",
                stars=5,
                review_text="Fresh quality, clean sorting, and on-time dispatch from Bihta!",
                created_at=now - timedelta(days=4),
            )
        )

    db.commit()
    seed_hackathon_demo_pack(db)


def seed_hackathon_demo_pack(db: Session) -> None:
    """Populate 5 Farmers (A-E, 20 kg @ ₹20/kg = 100 kg pool), 1 FPO Lead Aggregator, and 1 Vehicle Owner."""
    demo_pw_hash = hash_password("demo1234")
    now = datetime.now(timezone.utc)
    potato_img = resolve_default_crop_photo("potato", "vegetables")
    avatar = _ensure_demo_svg("demo_farmer.svg", "Kisan Pool", "#1b5e20")

    fpo_user = db.query(User).filter(User.id == "usr_fpo_01").first()
    if not fpo_user:
        fpo_user = User(
            id="usr_fpo_01",
            name="Patna Kisan FPO Sangh",
            email="fpo@kisansetu.demo",
            phone_login_hash=hash_phone_login("9800000100"),
            password_hash=demo_pw_hash,
            role="fpo",
            preferred_language="hi",
            photo_url=avatar,
            village="Danapur",
            address_line="Danapur FPO Hub",
            district="Patna",
            state="Bihar",
            pincode="801503",
            latitude=25.63,
            longitude=85.05,
            is_aadhaar_verified=True,
            verification_tier="business_fpo",
            trust_score=86,
            buyer_trust_score=84,
            seller_trust_score=88,
            dpdp_consent_at=now,
        )
        db.add(fpo_user)

    veh_owner = db.query(User).filter(User.id == "usr_vehicle_01").first()
    if not veh_owner:
        veh_owner = User(
            id="usr_vehicle_01",
            name="Mahendra Transport (वाहन मालिक)",
            email="vehicle@kisansetu.demo",
            phone_login_hash=hash_phone_login("9800000101"),
            password_hash=demo_pw_hash,
            role="vehicle_owner",
            preferred_language="hi",
            photo_url=avatar,
            village="Bihta",
            address_line="Bihta Truck Stand",
            district="Patna",
            state="Bihar",
            pincode="801103",
            latitude=25.56,
            longitude=84.87,
            is_aadhaar_verified=True,
            verification_tier="photo_kyc",
            trust_score=76,
            buyer_trust_score=76,
            seller_trust_score=76,
            dpdp_consent_at=now,
        )
        db.add(veh_owner)

    farmers_spec = [
        ("usr_farmer_a", "Kisan A (Ramu)", "farm_a@kisansetu.demo", "9800000201", "lst_pool_a", 25.56, 84.88),
        ("usr_farmer_b", "Kisan B (Mohan)", "farm_b@kisansetu.demo", "9800000202", "lst_pool_b", 25.57, 84.89),
        ("usr_farmer_c", "Kisan C (Sohan)", "farm_c@kisansetu.demo", "9800000203", "lst_pool_c", 25.58, 84.90),
        ("usr_farmer_d", "Kisan D (Geeta)", "farm_d@kisansetu.demo", "9800000204", "lst_pool_d", 25.59, 84.91),
        ("usr_farmer_e", "Kisan E (Lakshmi)", "farm_e@kisansetu.demo", "9800000205", "lst_pool_e", 25.60, 84.92),
    ]
    for idx, (uid, name, email, phone, lid, lat, lng) in enumerate(farmers_spec):
        if not db.query(User).filter(User.id == uid).first():
            db.add(
                User(
                    id=uid,
                    name=name,
                    email=email,
                    phone_login_hash=hash_phone_login(phone),
                    password_hash=demo_pw_hash,
                    role="farmer",
                    preferred_language="hi",
                    photo_url=avatar,
                    village=f"Bihta Ward {idx + 1}",
                    address_line=f"Kisan Pool Plot {idx + 1}",
                    district="Patna",
                    state="Bihar",
                    pincode="801103",
                    latitude=lat,
                    longitude=lng,
                    is_aadhaar_verified=True,
                    verification_tier="photo_kyc",
                    trust_score=68,
                    buyer_trust_score=65,
                    seller_trust_score=70,
                    dpdp_consent_at=now,
                )
            )
            db.flush()
            db.add(
                UserKycPrivate(
                    user_id=uid,
                    phone_private=phone,
                    masked_aadhaar=f"XXXX-XXXX-820{idx + 1}",
                    aadhaar_hash=hash_aadhaar(f"99997777820{idx + 1}"),
                    kyc_status="verified",
                )
            )
        if not db.query(Listing).filter(Listing.id == lid).first():
            db.add(
                Listing(
                    id=lid,
                    seller_id=uid,
                    listing_type="sell",
                    crop_name="Potato",
                    category="vegetables",
                    quality_grade="A",
                    quantity_kg=20.0,
                    display_unit="kg",
                    price_per_kg=20.0,
                    min_price_per_kg=18.5,
                    min_order_kg=5.0,
                    mandi_ref_price_per_kg=19.0,
                    harvest_date=now.strftime("%Y-%m-%d"),
                    available_from=now.strftime("%Y-%m-%d"),
                    district="Patna",
                    state="Bihar",
                    photos_json=json.dumps([potato_img]),
                    description=f"Pool demo lot from {name}: 20 kg Grade-A Potato @ ₹20/kg.",
                    status="active",
                )
            )

    if not db.query(Vehicle).filter(Vehicle.id == "veh_patna_01").first():
        db.add(
            Vehicle(
                id="veh_patna_01",
                owner_id="usr_vehicle_01",
                vehicle_type="tata_ace",
                vehicle_number="BR-01-KS-2026",
                capacity_kg=1500.0,
                route_from_district="Patna",
                route_to_district="Patna",
                available_date=(now + timedelta(days=1)).strftime("%Y-%m-%d"),
                rate_per_km=22.0,
                allow_shared_load=True,
                wait_minutes_limit=90,
                status="available",
            )
        )

    db.commit()


def main() -> None:
    parser = argparse.ArgumentParser(description="Seed or reset KisanSetu demo database")
    parser.add_argument("--reset", action="store_true", help="Drop & recreate all tables before seeding")
    args = parser.parse_args()

    if args.reset:
        Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    ensure_schema_migrations()
    db = SessionLocal()
    try:
        seed_database(db)
        print("KisanSetu demo database + hackathon 5-farmer pool pack seeded successfully.")
    finally:
        db.close()


if __name__ == "__main__":
    main()
