from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse
from fastapi.staticfiles import StaticFiles

from app.config import settings
from app.db import Base, engine
from app.models import Chat, Deal, Listing, Logistics, Message, Rating, User, UserKycPrivate  # noqa: F401
from app.routers import ai, auth, chats, deals, listings, logistics, prices, ratings, users


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Ensure database tables and media directories exist on startup
    Base.metadata.create_all(bind=engine)
    settings.public_media_path.mkdir(parents=True, exist_ok=True)
    settings.private_kyc_path.mkdir(parents=True, exist_ok=True)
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
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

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


@app.get("/", include_in_schema=False)
def root_redirect():
    """Redirect browser root visits to interactive Swagger API docs."""
    return RedirectResponse(url="/docs")


@app.get("/health", tags=["health"])
def health_check():
    """Health check endpoint for monitoring and integration tests."""
    return {"status": "ok", "service": "kisansetu-backend"}
