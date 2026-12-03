from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles

from app.config import settings
from app.db import Base, engine, ensure_schema_migrations
from app.services.crop_visuals import ensure_all_crop_svgs
from app.models import (  # noqa: F401
    AuditLog,
    Chat,
    Deal,
    DealEvent,
    DealVersion,
    FarmerLot,
    FarmerSettlement,
    Listing,
    ListingReport,
    Logistics,
    LotDispute,
    MandiPrice,
    Message,
    OtpCode,
    PaymentTransaction,
    PoolActivityLog,
    PoolOffer,
    PoolOrder,
    Rating,
    StockReservation,
    User,
    UserKycPrivate,
    Vehicle,
    VehicleBooking,
)
from app.routers import admin, ai, auth, chats, deals, listings, logistics, lots_payments, pooling, prices, ratings, users


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Ensure database tables, schema migrations, and media directories exist on startup
    Base.metadata.create_all(bind=engine)
    ensure_schema_migrations()
    settings.public_media_path.mkdir(parents=True, exist_ok=True)
    settings.private_kyc_path.mkdir(parents=True, exist_ok=True)
    ensure_all_crop_svgs()
    yield


app = FastAPI(
    title="KisanSetu API",
    description="Smart Agriculture Farmer-to-Market Direct Platform Backend",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_origin_regex=r"^https://(?:kisansetu|code-builder-project)[a-z0-9-]*\.vercel\.app$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(Exception)
async def global_cors_safe_exception_handler(_request: Request, _exc: Exception):
    """Ensure unexpected errors return JSON inside CORSMiddleware rather than stripping CORS headers."""
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal server error. Please try again."},
    )


@app.middleware("http")
async def add_security_headers(request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("Referrer-Policy", "no-referrer")
    if request.url.path.startswith("/api/admin"):
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Cache-Control", "no-store")
    return response

# Mount ONLY public_media at /media — private_kyc is NEVER exposed statically
settings.public_media_path.mkdir(parents=True, exist_ok=True)
app.mount("/media", StaticFiles(directory=str(settings.public_media_path)), name="media")

app.include_router(auth.router)
app.include_router(users.router)
app.include_router(listings.router)
app.include_router(prices.router)
app.include_router(ai.router)
app.include_router(chats.router)
app.include_router(deals.router)
app.include_router(logistics.router)
app.include_router(ratings.router)
app.include_router(admin.router)
app.include_router(pooling.router)
app.include_router(lots_payments.router)


@app.get("/", include_in_schema=False)
def root_redirect():
    """Redirect browser root visits to interactive Swagger API docs."""
    return RedirectResponse(url="/docs")


@app.get("/health", tags=["health"])
def health_check():
    """Health check endpoint for monitoring and integration tests."""
    return {"status": "ok", "service": "kisansetu-backend"}
