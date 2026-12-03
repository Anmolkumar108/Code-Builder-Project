from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Literal, Optional
import uuid

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, WebSocket, WebSocketDisconnect, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session, joinedload

from app.config import settings
from app.db import SessionLocal, get_db
from app.deps import build_listing_out, build_user_public, get_current_user
from app.models.listing import Listing
from app.models.trade import Chat, Message
from app.models.user import User
from app.schemas.trade import (
    CallRequestPayload,
    ChatCreateRequest,
    ChatDetailOut,
    ChatSummaryOut,
    MessageOut,
    OfferActionRequest,
)
from app.services.security import decode_access_token


router = APIRouter(tags=["chats"])


class ConnectionManager:
    """In-memory WebSocket room manager keyed by chat_id."""

    def __init__(self) -> None:
        self.rooms: Dict[str, List[WebSocket]] = {}

    async def connect(self, chat_id: str, websocket: WebSocket) -> None:
        await websocket.accept()
        self.rooms.setdefault(chat_id, []).append(websocket)

    def disconnect(self, chat_id: str, websocket: WebSocket) -> None:
        conns = self.rooms.get(chat_id, [])
        if websocket in conns:
            conns.remove(websocket)
        if not conns and chat_id in self.rooms:
            del self.rooms[chat_id]

    async def broadcast(self, chat_id: str, payload: dict) -> None:
        conns = list(self.rooms.get(chat_id, []))
        for ws in conns:
            try:
                await ws.send_json(payload)
            except Exception:
                self.disconnect(chat_id, ws)


manager = ConnectionManager()


class MessageCreateRestRequest(BaseModel):
    message_type: Literal["text", "offer", "call_signal", "voice_note", "photo"] = "text"
    content: str = Field(..., min_length=1, max_length=2000)
    source_lang: Optional[str] = None
    media_url: Optional[str] = None
    media_type: Optional[Literal["audio", "image"]] = None
    offer_qty_kg: Optional[float] = Field(default=None, gt=0)
    offer_price_per_kg: Optional[float] = Field(default=None, gt=0)


def _get_chat_for_participant(chat_id: str, user_id: str, db: Session) -> Chat:
    chat = (
        db.query(Chat)
        .options(
            joinedload(Chat.listing).joinedload(Listing.seller),
            joinedload(Chat.buyer),
            joinedload(Chat.seller),
        )
        .filter(Chat.id == chat_id)
        .first()
    )
    if not chat:
        raise HTTPException(status_code=404, detail="Chat not found")
    if user_id not in {chat.buyer_id, chat.seller_id}:
        raise HTTPException(status_code=403, detail="Not authorized for this chat")
    return chat


def _serialize_chat_detail(chat: Chat, current_user_id: str, db: Session) -> ChatDetailOut:
    other_user = chat.seller if current_user_id == chat.buyer_id else chat.buyer
    messages = (
        db.query(Message)
        .filter(Message.chat_id == chat.id)
        .order_by(Message.created_at.asc())
        .all()
    )
    return ChatDetailOut(
        chat_id=chat.id,
        listing=build_listing_out(chat.listing),
        other_user=build_user_public(other_user),
        messages=[MessageOut.model_validate(m) for m in messages],
    )


def _create_and_save_message(
    db: Session,
    chat: Chat,
    sender_id: str,
    message_type: str,
    content: str,
    source_lang: str,
    offer_qty_kg: Optional[float] = None,
    offer_price_per_kg: Optional[float] = None,
    media_url: Optional[str] = None,
    media_type: Optional[str] = None,
) -> Message:
    allowed_types = {"text", "offer", "call_signal", "voice_note", "photo"}
    if message_type not in allowed_types:
        raise HTTPException(status_code=400, detail=f"Unsupported message_type: {message_type}")
    clean_content = content.strip()
    if not clean_content or len(clean_content) > 2000:
        raise HTTPException(status_code=400, detail="Message content must be between 1 and 2000 characters")
    msg_type = message_type
    if msg_type == "offer":
        if offer_qty_kg is None or offer_qty_kg <= 0 or offer_price_per_kg is None or offer_price_per_kg <= 0:
            raise HTTPException(
                status_code=400,
                detail="Offer messages require positive offer_qty_kg and offer_price_per_kg",
            )
    offer_status = "pending" if msg_type == "offer" else None

    msg = Message(
        chat_id=chat.id,
        sender_id=sender_id,
        message_type=msg_type,
        content=clean_content,
        source_lang=source_lang,
        media_url=media_url,
        media_type=media_type,
        offer_qty_kg=offer_qty_kg if msg_type == "offer" else None,
        offer_price_per_kg=offer_price_per_kg if msg_type == "offer" else None,
        offer_status=offer_status,
    )
    chat.last_message_at = datetime.now(timezone.utc)
    db.add(msg)
    db.commit()
    db.refresh(msg)
    return msg


@router.get("/api/chats", response_model=List[ChatSummaryOut])
def list_my_chats(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """List all active chat rooms for the authenticated user."""
    chats = (
        db.query(Chat)
        .options(joinedload(Chat.listing), joinedload(Chat.buyer), joinedload(Chat.seller))
        .filter((Chat.buyer_id == current_user.id) | (Chat.seller_id == current_user.id))
        .order_by(Chat.last_message_at.desc())
        .all()
    )
    summaries: List[ChatSummaryOut] = []
    for chat in chats:
        other = chat.seller if current_user.id == chat.buyer_id else chat.buyer
        last_msg = (
            db.query(Message)
            .filter(Message.chat_id == chat.id)
            .order_by(Message.created_at.desc())
            .first()
        )
        summaries.append(
            ChatSummaryOut(
                chat_id=chat.id,
                listing_id=chat.listing_id,
                crop_name=chat.listing.crop_name if chat.listing else "Crop",
                other_user=build_user_public(other),
                last_message_at=chat.last_message_at,
                last_message=last_msg.content if last_msg else None,
            )
        )
    return summaries


@router.post("/api/chats", response_model=ChatDetailOut)
def get_or_create_chat(
    payload: ChatCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Open or create a buyer-seller chat room for a listing."""
    listing = (
        db.query(Listing)
        .options(joinedload(Listing.seller))
        .filter(Listing.id == payload.listing_id)
        .first()
    )
    if not listing:
        raise HTTPException(status_code=404, detail="Listing not found")

    if listing.seller_id == current_user.id:
        raise HTTPException(status_code=400, detail="Cannot start a chat on your own listing")

    existing = (
        db.query(Chat)
        .options(
            joinedload(Chat.listing).joinedload(Listing.seller),
            joinedload(Chat.buyer),
            joinedload(Chat.seller),
        )
        .filter(
            Chat.listing_id == listing.id,
            Chat.buyer_id == current_user.id,
            Chat.seller_id == listing.seller_id,
        )
        .first()
    )
    if existing:
        return _serialize_chat_detail(existing, current_user.id, db)

    chat = Chat(
        listing_id=listing.id,
        buyer_id=current_user.id,
        seller_id=listing.seller_id,
    )
    db.add(chat)
    db.commit()
    db.refresh(chat)
    chat = _get_chat_for_participant(chat.id, current_user.id, db)
    return _serialize_chat_detail(chat, current_user.id, db)


@router.get("/api/chats/{chat_id}", response_model=ChatDetailOut)
def get_chat_detail(
    chat_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Fetch chat room metadata and message history for a participant."""
    chat = _get_chat_for_participant(chat_id, current_user.id, db)
    return _serialize_chat_detail(chat, current_user.id, db)


@router.post("/api/chats/{chat_id}/messages", response_model=MessageOut, status_code=status.HTTP_201_CREATED)
async def send_chat_message_rest(
    chat_id: str,
    payload: MessageCreateRestRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Send a chat message or price offer over REST and broadcast to connected WS clients."""
    chat = _get_chat_for_participant(chat_id, current_user.id, db)
    msg = _create_and_save_message(
        db=db,
        chat=chat,
        sender_id=current_user.id,
        message_type=payload.message_type,
        content=payload.content,
        source_lang=payload.source_lang or current_user.preferred_language,
        offer_qty_kg=payload.offer_qty_kg,
        offer_price_per_kg=payload.offer_price_per_kg,
        media_url=payload.media_url,
        media_type=payload.media_type,
    )
    out = MessageOut.model_validate(msg)
    await manager.broadcast(chat_id, out.model_dump(mode="json"))
    return out


@router.post("/api/chats/{chat_id}/media", response_model=MessageOut, status_code=status.HTTP_201_CREATED)
async def upload_chat_media_message(
    chat_id: str,
    file: UploadFile = File(...),
    media_type: Literal["audio", "image"] = Form("image"),
    caption: Optional[str] = Form(None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Upload a voice note (audio) or crop/weighment photo into the chat room."""
    chat = _get_chat_for_participant(chat_id, current_user.id, db)
    raw = await file.read()
    if not raw or len(raw) > 5 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Media file must be between 1 byte and 5 MB")

    if media_type == "image":
        is_valid_img = (
            raw.startswith(b"\xff\xd8\xff")  # JPEG
            or raw.startswith(b"\x89PNG\r\n\x1a\n")  # PNG
            or (raw.startswith(b"RIFF") and b"WEBP" in raw[:16])  # WEBP
        )
        if not is_valid_img:
            raise HTTPException(status_code=400, detail="Unsupported or corrupted image file")
    elif b"<script" in raw[:512].lower() or b"<html" in raw[:512].lower():
        raise HTTPException(status_code=400, detail="Invalid audio file payload")

    ext = Path(file.filename or ("voice.webm" if media_type == "audio" else "photo.jpg")).suffix.lower()
    allowed_exts = {".webm", ".ogg", ".mp3", ".wav", ".m4a"} if media_type == "audio" else {".jpg", ".jpeg", ".png", ".webp"}
    if ext not in allowed_exts:
        ext = ".webm" if media_type == "audio" else ".jpg"

    settings.public_media_path.mkdir(parents=True, exist_ok=True)
    fname = f"chat_{media_type}_{uuid.uuid4().hex[:12]}{ext}"
    (settings.public_media_path / fname).write_bytes(raw)
    media_url = f"/media/{fname}"
    msg_type = "voice_note" if media_type == "audio" else "photo"
    default_caption = "Voice note message" if media_type == "audio" else "Shared photo"

    msg = _create_and_save_message(
        db=db,
        chat=chat,
        sender_id=current_user.id,
        message_type=msg_type,
        content=(caption or default_caption).strip(),
        source_lang=current_user.preferred_language,
        media_url=media_url,
        media_type=media_type,
    )
    out = MessageOut.model_validate(msg)
    await manager.broadcast(chat_id, out.model_dump(mode="json"))
    return out


@router.post("/api/chats/{chat_id}/call-request", response_model=MessageOut, status_code=status.HTTP_201_CREATED)
async def request_masked_call(
    chat_id: str,
    payload: Optional[CallRequestPayload] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Trigger a masked in-app voice call signal without exposing private phone numbers."""
    chat = _get_chat_for_participant(chat_id, current_user.id, db)
    content = (payload.note if payload and payload.note else None) or "Requested masked in-app voice call"
    msg = _create_and_save_message(
        db=db,
        chat=chat,
        sender_id=current_user.id,
        message_type="call_signal",
        content=content,
        source_lang=current_user.preferred_language,
    )
    out = MessageOut.model_validate(msg)
    await manager.broadcast(chat_id, out.model_dump(mode="json"))
    return out


@router.post("/api/chats/{chat_id}/offers/{message_id}/respond", response_model=MessageOut)
async def respond_to_offer(
    chat_id: str,
    message_id: str,
    payload: OfferActionRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Accept or reject a structured price offer inside a chat."""
    _get_chat_for_participant(chat_id, current_user.id, db)
    msg = db.query(Message).filter(Message.id == message_id, Message.chat_id == chat_id).first()
    if not msg or msg.message_type != "offer":
        raise HTTPException(status_code=404, detail="Offer message not found")
    if msg.sender_id == current_user.id:
        raise HTTPException(status_code=403, detail="Cannot respond to your own offer")
    if msg.offer_status != "pending":
        raise HTTPException(status_code=400, detail=f"Offer is already {msg.offer_status}")
    msg.offer_status = payload.action
    db.commit()
    db.refresh(msg)
    out = MessageOut.model_validate(msg)
    await manager.broadcast(chat_id, out.model_dump(mode="json"))
    return out


@router.websocket("/ws/chats/{chat_id}")
async def chat_websocket(websocket: WebSocket, chat_id: str, token: Optional[str] = None):
    """Real-time WebSocket chat room authenticated via ?token=<jwt>."""
    if not token:
        await websocket.close(code=1008)
        return

    user_id = decode_access_token(token)
    if not user_id:
        await websocket.close(code=1008)
        return

    db = SessionLocal()
    try:
        chat = db.query(Chat).filter(Chat.id == chat_id).first()
        sender = db.query(User).filter(User.id == user_id).first()
        if not chat or not sender or not sender.is_active or user_id not in {chat.buyer_id, chat.seller_id}:
            await websocket.close(code=1008)
            return
        sender_lang = sender.preferred_language
    finally:
        db.close()

    await manager.connect(chat_id, websocket)
    try:
        while True:
            raw = await websocket.receive_json()
            msg_type = str(raw.get("message_type", "text")).strip()
            if msg_type not in {"text", "offer", "call_signal"}:
                await websocket.send_json({"error": "Invalid message_type"})
                continue

            content = str(raw.get("content", "")).strip()
            if not content and msg_type == "offer":
                qty = raw.get("offer_qty_kg", 0)
                price = raw.get("offer_price_per_kg", 0)
                content = f"Offer: {qty} kg @ ₹{price}/kg"
            if not content:
                continue
            if len(content) > 2000:
                await websocket.send_json({"error": "Message content exceeds 2000 characters"})
                continue

            source_lang = str(raw.get("source_lang") or sender_lang or "hi")
            offer_qty = raw.get("offer_qty_kg")
            offer_price = raw.get("offer_price_per_kg")
            try:
                parsed_qty = float(offer_qty) if offer_qty is not None else None
                parsed_price = float(offer_price) if offer_price is not None else None
            except (TypeError, ValueError):
                await websocket.send_json({"error": "Invalid numeric offer values"})
                continue
            if msg_type == "offer" and (
                parsed_qty is None or parsed_qty <= 0 or parsed_price is None or parsed_price <= 0
            ):
                await websocket.send_json({"error": "Offer requires positive offer_qty_kg and offer_price_per_kg"})
                continue

            db_sess = SessionLocal()
            try:
                chat_obj = db_sess.query(Chat).filter(Chat.id == chat_id).first()
                if not chat_obj:
                    break
                saved = _create_and_save_message(
                    db=db_sess,
                    chat=chat_obj,
                    sender_id=user_id,
                    message_type=msg_type,
                    content=content,
                    source_lang=source_lang,
                    offer_qty_kg=parsed_qty,
                    offer_price_per_kg=parsed_price,
                )
                out_payload = MessageOut.model_validate(saved).model_dump(mode="json")
            finally:
                db_sess.close()

            await manager.broadcast(chat_id, out_payload)
    except WebSocketDisconnect:
        manager.disconnect(chat_id, websocket)
    except Exception:
        manager.disconnect(chat_id, websocket)
