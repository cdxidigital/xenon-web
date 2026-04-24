"""Xenon Messenger — FastAPI backend.

Features:
- BBM-style PIN authentication (8-char alphanumeric, unambiguous chars)
- Contacts add/remove by PIN
- 1-to-1 and group conversations
- E2E-encrypted messages (client supplies ciphertext + per-recipient AES-key envelopes)
- File/image/voice attachments (stored in MongoDB as base64)
- Real-time delivery via WebSocket (presence, typing, new messages, read receipts)
- Disappearing messages via TTL (MongoDB TTL index on expires_at)
"""
from __future__ import annotations

import asyncio
import base64
import json
import logging
import os
import random
import string
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Literal, Optional, Set

import bcrypt
import jwt
from dotenv import load_dotenv
from fastapi import (
    APIRouter,
    Depends,
    FastAPI,
    File,
    HTTPException,
    Request,
    UploadFile,
    WebSocket,
    WebSocketDisconnect,
)
from fastapi.responses import Response
from fastapi.security import HTTPBearer
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field
from starlette.middleware.cors import CORSMiddleware

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)
logger = logging.getLogger("xenon-messenger")

# ------------- Config -------------

JWT_SECRET = os.environ["JWT_SECRET"]
JWT_ALGORITHM = "HS256"
JWT_EXP_DAYS = 7
PIN_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # no 0/O/1/I
PIN_LENGTH = 8
MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB per attachment

mongo_url = os.environ["MONGO_URL"]
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ["DB_NAME"]]

app = FastAPI(title="Xenon Messenger")
api_router = APIRouter(prefix="/api")
bearer_scheme = HTTPBearer(auto_error=False)

# ------------- Helpers -------------

def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt(rounds=10)).decode("utf-8")


def verify_password(plain: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(plain.encode("utf-8"), hashed.encode("utf-8"))
    except Exception:
        return False


def create_token(user_id: str, pin: str) -> str:
    payload = {
        "sub": user_id,
        "pin": pin,
        "iat": int(now_utc().timestamp()),
        "exp": int((now_utc() + timedelta(days=JWT_EXP_DAYS)).timestamp()),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


def decode_token(token: str) -> Dict[str, Any]:
    try:
        return jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token expired")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid token")


def gen_pin() -> str:
    return "".join(random.choices(PIN_ALPHABET, k=PIN_LENGTH))


def gen_avatar_color() -> str:
    palette = [
        "#F5A524", "#F87171", "#60A5FA", "#34D399", "#A78BFA",
        "#F472B6", "#FBBF24", "#22D3EE", "#FB923C", "#4ADE80",
    ]
    return random.choice(palette)


def user_public(u: dict) -> dict:
    return {
        "id": u["id"],
        "username": u["username"],
        "pin": u["pin"],
        "public_key": u.get("public_key", ""),
        "avatar_color": u.get("avatar_color", "#F5A524"),
        "created_at": u.get("created_at"),
        "last_seen": u.get("last_seen"),
    }


async def get_current_user(request: Request) -> dict:
    auth = request.headers.get("Authorization", "")
    if not auth.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Not authenticated")
    token = auth[7:].strip()
    payload = decode_token(token)
    user_id = payload.get("sub")
    user = await db.users.find_one({"id": user_id}, {"_id": 0})
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    return user


async def get_ws_user(token: str) -> Optional[dict]:
    try:
        payload = decode_token(token)
    except HTTPException:
        return None
    user = await db.users.find_one({"id": payload.get("sub")}, {"_id": 0})
    return user


# ------------- Schemas -------------

class RegisterIn(BaseModel):
    username: str = Field(..., min_length=2, max_length=24)
    password: str = Field(..., min_length=6, max_length=128)
    public_key: str = Field(..., min_length=10, max_length=4096)


class LoginIn(BaseModel):
    pin: str = Field(..., min_length=PIN_LENGTH, max_length=PIN_LENGTH)
    password: str = Field(..., min_length=1)


class AddContactIn(BaseModel):
    pin: str = Field(..., min_length=PIN_LENGTH, max_length=PIN_LENGTH)


class CreateDMIn(BaseModel):
    pin: str = Field(..., min_length=PIN_LENGTH, max_length=PIN_LENGTH)


class CreateGroupIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=60)
    member_pins: List[str] = Field(..., min_length=1, max_length=49)


class SendMessageIn(BaseModel):
    ciphertext: str  # base64 (client-side encrypted)
    iv: str  # base64 nonce
    encrypted_keys: Dict[str, str]  # {user_id: b64_rsa_encrypted_aes_key}
    kind: Literal["text", "image", "file", "voice"] = "text"
    attachment_id: Optional[str] = None
    attachment_name: Optional[str] = None
    attachment_size: Optional[int] = None
    duration_ms: Optional[int] = None
    disappearing_seconds: Optional[int] = None


class UpdateDisappearingIn(BaseModel):
    disappearing_seconds: Optional[int] = Field(None, ge=0, le=7 * 24 * 3600)


# ------------- Startup: indexes -------------

@app.on_event("startup")
async def on_start():
    await db.users.create_index("id", unique=True)
    await db.users.create_index("pin", unique=True)
    await db.users.create_index("username")
    await db.contacts.create_index([("owner_id", 1), ("contact_id", 1)], unique=True)
    await db.conversations.create_index("id", unique=True)
    await db.conversations.create_index("members")
    await db.messages.create_index("id", unique=True)
    await db.messages.create_index([("conversation_id", 1), ("created_at", 1)])
    # Disappearing messages: TTL on expires_at
    await db.messages.create_index("expires_at", expireAfterSeconds=0)
    await db.attachments.create_index("id", unique=True)
    logger.info("MongoDB indexes ready.")


@app.on_event("shutdown")
async def on_stop():
    client.close()


# ------------- Auth -------------

@api_router.post("/auth/register")
async def register(body: RegisterIn):
    # Generate unique PIN
    for _ in range(25):
        pin = gen_pin()
        exists = await db.users.find_one({"pin": pin})
        if not exists:
            break
    else:
        raise HTTPException(status_code=500, detail="Failed to generate PIN")

    user_id = str(uuid.uuid4())
    doc = {
        "id": user_id,
        "username": body.username.strip(),
        "pin": pin,
        "password_hash": hash_password(body.password),
        "public_key": body.public_key,
        "avatar_color": gen_avatar_color(),
        "created_at": now_iso(),
        "last_seen": now_iso(),
    }
    await db.users.insert_one(doc)
    doc.pop("_id", None)
    token = create_token(user_id, pin)
    return {"token": token, "user": user_public(doc)}


@api_router.post("/auth/login")
async def login(body: LoginIn):
    pin = body.pin.upper().strip()
    user = await db.users.find_one({"pin": pin}, {"_id": 0})
    if not user or not verify_password(body.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid PIN or password")
    await db.users.update_one({"id": user["id"]}, {"$set": {"last_seen": now_iso()}})
    token = create_token(user["id"], user["pin"])
    return {"token": token, "user": user_public(user)}


@api_router.get("/auth/me")
async def me(user: dict = Depends(get_current_user)):
    return user_public(user)


@api_router.get("/users/by-pin/{pin}")
async def user_by_pin(pin: str, _user: dict = Depends(get_current_user)):
    pin = pin.upper().strip()
    u = await db.users.find_one({"pin": pin}, {"_id": 0})
    if not u:
        raise HTTPException(status_code=404, detail="No user with that PIN")
    return user_public(u)


# ------------- Contacts -------------

@api_router.get("/contacts")
async def list_contacts(user: dict = Depends(get_current_user)):
    rows = await db.contacts.find({"owner_id": user["id"]}, {"_id": 0}).to_list(500)
    if not rows:
        return []
    contact_ids = [r["contact_id"] for r in rows]
    users_list = await db.users.find(
        {"id": {"$in": contact_ids}}, {"_id": 0}
    ).to_list(500)
    users_map = {u["id"]: u for u in users_list}
    out = []
    for r in rows:
        c = users_map.get(r["contact_id"])
        if c:
            out.append({**user_public(c), "added_at": r.get("added_at")})
    return out


@api_router.post("/contacts/add")
async def add_contact(body: AddContactIn, user: dict = Depends(get_current_user)):
    pin = body.pin.upper().strip()
    if pin == user["pin"]:
        raise HTTPException(status_code=400, detail="You cannot add yourself")
    target = await db.users.find_one({"pin": pin}, {"_id": 0})
    if not target:
        raise HTTPException(status_code=404, detail="No user with that PIN")
    existing = await db.contacts.find_one({"owner_id": user["id"], "contact_id": target["id"]})
    if existing:
        return {**user_public(target), "added_at": existing.get("added_at")}
    rec = {
        "id": str(uuid.uuid4()),
        "owner_id": user["id"],
        "contact_id": target["id"],
        "added_at": now_iso(),
    }
    await db.contacts.insert_one(rec)
    rec.pop("_id", None)
    # Auto-reciprocate (BBM-style: add goes both ways)
    reverse = await db.contacts.find_one({"owner_id": target["id"], "contact_id": user["id"]})
    if not reverse:
        await db.contacts.insert_one({
            "id": str(uuid.uuid4()),
            "owner_id": target["id"],
            "contact_id": user["id"],
            "added_at": now_iso(),
        })
    return {**user_public(target), "added_at": rec["added_at"]}


@api_router.delete("/contacts/{contact_id}")
async def remove_contact(contact_id: str, user: dict = Depends(get_current_user)):
    await db.contacts.delete_one({"owner_id": user["id"], "contact_id": contact_id})
    return {"ok": True}


# ------------- Conversations -------------

async def _serialize_conversation(conv: dict, current_user_id: str) -> dict:
    member_users = await db.users.find({"id": {"$in": conv["members"]}}, {"_id": 0}).to_list(50)
    members_pub = [user_public(m) for m in member_users]
    last = await db.messages.find(
        {"conversation_id": conv["id"]}, {"_id": 0}
    ).sort("created_at", -1).limit(1).to_list(1)
    last_msg = last[0] if last else None
    # unread count
    unread = await db.messages.count_documents({
        "conversation_id": conv["id"],
        "sender_id": {"$ne": current_user_id},
        "read_by": {"$nin": [current_user_id]},
    })
    return {
        "id": conv["id"],
        "type": conv["type"],
        "name": conv.get("name"),
        "members": members_pub,
        "admin_id": conv.get("admin_id"),
        "disappearing_seconds": conv.get("disappearing_seconds", 0),
        "created_at": conv.get("created_at"),
        "last_message_at": conv.get("last_message_at"),
        "last_message_preview": {
            "kind": last_msg["kind"],
            "sender_id": last_msg["sender_id"],
            "created_at": last_msg["created_at"],
        } if last_msg else None,
        "unread_count": unread,
    }


@api_router.get("/conversations")
async def list_conversations(user: dict = Depends(get_current_user)):
    rows = await db.conversations.find(
        {"members": user["id"]}, {"_id": 0}
    ).sort("last_message_at", -1).to_list(200)
    if not rows:
        return []

    # Batch fetch all unique members in one query
    all_member_ids = list({m for c in rows for m in c["members"]})
    users_list = await db.users.find(
        {"id": {"$in": all_member_ids}}, {"_id": 0}
    ).to_list(1000)
    users_map = {u["id"]: u for u in users_list}

    # Batch fetch last message per conversation via aggregation
    conv_ids = [c["id"] for c in rows]
    last_msgs_map: Dict[str, dict] = {}
    async for row in db.messages.aggregate([
        {"$match": {"conversation_id": {"$in": conv_ids}}},
        {"$sort": {"created_at": -1}},
        {"$group": {
            "_id": "$conversation_id",
            "kind": {"$first": "$kind"},
            "sender_id": {"$first": "$sender_id"},
            "created_at": {"$first": "$created_at"},
        }},
    ]):
        last_msgs_map[row["_id"]] = {
            "kind": row["kind"],
            "sender_id": row["sender_id"],
            "created_at": row["created_at"],
        }

    # Batch fetch unread counts per conversation via aggregation
    unread_map: Dict[str, int] = {}
    async for row in db.messages.aggregate([
        {"$match": {
            "conversation_id": {"$in": conv_ids},
            "sender_id": {"$ne": user["id"]},
            "read_by": {"$nin": [user["id"]]},
        }},
        {"$group": {"_id": "$conversation_id", "count": {"$sum": 1}}},
    ]):
        unread_map[row["_id"]] = row["count"]

    out = []
    for c in rows:
        members_pub = [user_public(users_map[m]) for m in c["members"] if m in users_map]
        out.append({
            "id": c["id"],
            "type": c["type"],
            "name": c.get("name"),
            "members": members_pub,
            "admin_id": c.get("admin_id"),
            "disappearing_seconds": c.get("disappearing_seconds", 0),
            "created_at": c.get("created_at"),
            "last_message_at": c.get("last_message_at"),
            "last_message_preview": last_msgs_map.get(c["id"]),
            "unread_count": unread_map.get(c["id"], 0),
        })
    return out


@api_router.post("/conversations/dm")
async def create_dm(body: CreateDMIn, user: dict = Depends(get_current_user)):
    pin = body.pin.upper().strip()
    if pin == user["pin"]:
        raise HTTPException(status_code=400, detail="Cannot DM yourself")
    target = await db.users.find_one({"pin": pin}, {"_id": 0})
    if not target:
        raise HTTPException(status_code=404, detail="No user with that PIN")
    # Look for existing DM
    existing = await db.conversations.find_one(
        {"type": "dm", "members": {"$all": [user["id"], target["id"]], "$size": 2}},
        {"_id": 0},
    )
    if existing:
        return await _serialize_conversation(existing, user["id"])
    conv = {
        "id": str(uuid.uuid4()),
        "type": "dm",
        "name": None,
        "members": [user["id"], target["id"]],
        "admin_id": None,
        "disappearing_seconds": 0,
        "created_at": now_iso(),
        "last_message_at": now_iso(),
    }
    await db.conversations.insert_one(conv)
    # auto-add as contact both ways
    for owner, contact in [(user["id"], target["id"]), (target["id"], user["id"])]:
        if not await db.contacts.find_one({"owner_id": owner, "contact_id": contact}):
            await db.contacts.insert_one({
                "id": str(uuid.uuid4()),
                "owner_id": owner,
                "contact_id": contact,
                "added_at": now_iso(),
            })
    await broadcast_conversation_update(conv)
    return await _serialize_conversation(conv, user["id"])


@api_router.post("/conversations/group")
async def create_group(body: CreateGroupIn, user: dict = Depends(get_current_user)):
    pins = list({p.upper().strip() for p in body.member_pins if p.strip()})
    if not pins:
        raise HTTPException(status_code=400, detail="Add at least one member")
    members = await db.users.find({"pin": {"$in": pins}}, {"_id": 0}).to_list(50)
    member_ids = [m["id"] for m in members]
    if user["id"] not in member_ids:
        member_ids.append(user["id"])
    if len(member_ids) < 2:
        raise HTTPException(status_code=400, detail="Group needs at least 2 members")
    conv = {
        "id": str(uuid.uuid4()),
        "type": "group",
        "name": body.name.strip(),
        "members": member_ids,
        "admin_id": user["id"],
        "disappearing_seconds": 0,
        "created_at": now_iso(),
        "last_message_at": now_iso(),
    }
    await db.conversations.insert_one(conv)
    conv.pop("_id", None)
    await broadcast_conversation_update(conv)
    return await _serialize_conversation(conv, user["id"])


@api_router.get("/conversations/{conv_id}")
async def get_conversation(conv_id: str, user: dict = Depends(get_current_user)):
    conv = await db.conversations.find_one({"id": conv_id, "members": user["id"]}, {"_id": 0})
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found")
    return await _serialize_conversation(conv, user["id"])


@api_router.patch("/conversations/{conv_id}/disappearing")
async def set_disappearing(
    conv_id: str,
    body: UpdateDisappearingIn,
    user: dict = Depends(get_current_user),
):
    conv = await db.conversations.find_one({"id": conv_id, "members": user["id"]})
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found")
    seconds = int(body.disappearing_seconds or 0)
    await db.conversations.update_one(
        {"id": conv_id}, {"$set": {"disappearing_seconds": seconds}}
    )
    updated = await db.conversations.find_one({"id": conv_id}, {"_id": 0})
    await broadcast_conversation_update(updated)
    return await _serialize_conversation(updated, user["id"])


# ------------- Messages -------------

@api_router.get("/conversations/{conv_id}/messages")
async def list_messages(
    conv_id: str,
    limit: int = 100,
    user: dict = Depends(get_current_user),
):
    conv = await db.conversations.find_one({"id": conv_id, "members": user["id"]})
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found")
    rows = await db.messages.find(
        {"conversation_id": conv_id}, {"_id": 0}
    ).sort("created_at", 1).to_list(max(1, min(500, limit)))
    return rows


@api_router.post("/conversations/{conv_id}/messages")
async def send_message(
    conv_id: str,
    body: SendMessageIn,
    user: dict = Depends(get_current_user),
):
    conv = await db.conversations.find_one({"id": conv_id, "members": user["id"]})
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found")
    # Validate encrypted_keys covers all members
    member_ids: List[str] = conv["members"]
    missing = [m for m in member_ids if m not in body.encrypted_keys]
    if missing:
        raise HTTPException(
            status_code=400,
            detail=f"encrypted_keys missing for members: {missing}",
        )
    msg_id = str(uuid.uuid4())
    created_at = now_iso()
    disappearing = body.disappearing_seconds or conv.get("disappearing_seconds", 0) or 0
    expires_at = None
    if disappearing > 0:
        expires_at = now_utc() + timedelta(seconds=disappearing)
    doc = {
        "id": msg_id,
        "conversation_id": conv_id,
        "sender_id": user["id"],
        "kind": body.kind,
        "ciphertext": body.ciphertext,
        "iv": body.iv,
        "encrypted_keys": body.encrypted_keys,
        "attachment_id": body.attachment_id,
        "attachment_name": body.attachment_name,
        "attachment_size": body.attachment_size,
        "duration_ms": body.duration_ms,
        "created_at": created_at,
        "read_by": [user["id"]],
        "disappearing_seconds": disappearing,
    }
    if expires_at is not None:
        doc["expires_at"] = expires_at  # MongoDB TTL will purge
    await db.messages.insert_one(doc)
    doc.pop("_id", None)
    await db.conversations.update_one(
        {"id": conv_id}, {"$set": {"last_message_at": created_at}}
    )
    # Return a serializable copy (no raw datetime)
    out = {**doc}
    if "expires_at" in out and isinstance(out["expires_at"], datetime):
        out["expires_at"] = out["expires_at"].isoformat()
    await broadcast_message(conv, out)
    return out


@api_router.post("/conversations/{conv_id}/read")
async def mark_read(conv_id: str, user: dict = Depends(get_current_user)):
    conv = await db.conversations.find_one({"id": conv_id, "members": user["id"]})
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found")
    await db.messages.update_many(
        {"conversation_id": conv_id, "read_by": {"$nin": [user["id"]]}},
        {"$addToSet": {"read_by": user["id"]}},
    )
    await broadcast_read_receipt(conv, user["id"])
    return {"ok": True}


# ------------- Attachments -------------

@api_router.post("/uploads")
async def upload_file(
    file: UploadFile = File(...),
    user: dict = Depends(get_current_user),
):
    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="Empty file")
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail=f"Max {MAX_UPLOAD_BYTES // (1024*1024)}MB")
    att_id = str(uuid.uuid4())
    await db.attachments.insert_one({
        "id": att_id,
        "owner_id": user["id"],
        "mime": file.content_type or "application/octet-stream",
        "filename": file.filename or "upload.bin",
        "size": len(data),
        "data_b64": base64.b64encode(data).decode("ascii"),
        "created_at": now_iso(),
    })
    return {
        "id": att_id,
        "mime": file.content_type,
        "filename": file.filename,
        "size": len(data),
    }


@api_router.get("/uploads/{att_id}")
async def get_upload(att_id: str, user: dict = Depends(get_current_user)):
    att = await db.attachments.find_one({"id": att_id}, {"_id": 0})
    if not att:
        raise HTTPException(status_code=404, detail="Not found")
    # Access check: must be in a conversation that references this attachment OR be owner
    if att["owner_id"] != user["id"]:
        # Check if user is in any conversation that references this attachment
        conv_ids = [
            m["conversation_id"]
            async for m in db.messages.find({"attachment_id": att_id}, {"conversation_id": 1})
        ]
        if conv_ids:
            has_access = await db.conversations.find_one({"id": {"$in": conv_ids}, "members": user["id"]})
            if not has_access:
                raise HTTPException(status_code=403, detail="Forbidden")
        else:
            raise HTTPException(status_code=403, detail="Forbidden")
    raw = base64.b64decode(att["data_b64"])
    return Response(
        content=raw,
        media_type=att["mime"],
        headers={
            "Content-Disposition": f'inline; filename="{att["filename"]}"',
            "Cache-Control": "private, max-age=3600",
        },
    )


# ------------- WebSocket manager -------------

class WSManager:
    def __init__(self):
        self.connections: Dict[str, Set[WebSocket]] = {}
        self.lock = asyncio.Lock()

    async def connect(self, user_id: str, ws: WebSocket):
        async with self.lock:
            self.connections.setdefault(user_id, set()).add(ws)

    async def disconnect(self, user_id: str, ws: WebSocket):
        async with self.lock:
            if user_id in self.connections:
                self.connections[user_id].discard(ws)
                if not self.connections[user_id]:
                    self.connections.pop(user_id, None)

    def online_ids(self) -> Set[str]:
        return set(self.connections.keys())

    async def send_to_users(self, user_ids: List[str], event: dict):
        payload = json.dumps(event, default=str)
        dead: List = []
        for uid in user_ids:
            for ws in list(self.connections.get(uid, [])):
                try:
                    await ws.send_text(payload)
                except Exception:
                    dead.append((uid, ws))
        for uid, ws in dead:
            await self.disconnect(uid, ws)


manager = WSManager()


async def broadcast_message(conv: dict, msg: dict):
    await manager.send_to_users(conv["members"], {"type": "message.new", "conversation_id": conv["id"], "message": msg})


async def broadcast_conversation_update(conv: dict):
    await manager.send_to_users(conv["members"], {"type": "conversation.update", "conversation_id": conv["id"]})


async def broadcast_read_receipt(conv: dict, reader_id: str):
    await manager.send_to_users(conv["members"], {
        "type": "message.read",
        "conversation_id": conv["id"],
        "reader_id": reader_id,
    })


async def broadcast_typing(conv: dict, user_id: str, active: bool):
    await manager.send_to_users(conv["members"], {
        "type": "typing",
        "conversation_id": conv["id"],
        "user_id": user_id,
        "active": active,
    })


async def broadcast_presence(user_id: str, presence_status: str):
    # Find all conversations this user is in, notify their peers
    conv_members: Set[str] = set()
    async for c in db.conversations.find({"members": user_id}, {"members": 1}):
        for m in c.get("members", []):
            if m != user_id:
                conv_members.add(m)
    if conv_members:
        await manager.send_to_users(list(conv_members), {
            "type": "presence",
            "user_id": user_id,
            "status": presence_status,
            "last_seen": now_iso(),
        })


@app.websocket("/api/ws")
async def ws_endpoint(ws: WebSocket, token: str):
    user = await get_ws_user(token)
    if not user:
        await ws.close(code=4401)
        return
    await ws.accept()
    await manager.connect(user["id"], ws)
    await db.users.update_one({"id": user["id"]}, {"$set": {"last_seen": now_iso()}})
    await broadcast_presence(user["id"], "online")
    try:
        # Send initial online list
        await ws.send_text(json.dumps({
            "type": "presence.snapshot",
            "online": list(manager.online_ids()),
        }))
        while True:
            raw = await ws.receive_text()
            try:
                evt = json.loads(raw)
            except Exception:
                continue
            etype = evt.get("type")
            if etype == "typing":
                conv_id = evt.get("conversation_id")
                active = bool(evt.get("active"))
                conv = await db.conversations.find_one({"id": conv_id, "members": user["id"]})
                if conv:
                    await broadcast_typing(conv, user["id"], active)
            elif etype == "ping":
                await ws.send_text(json.dumps({"type": "pong"}))
    except WebSocketDisconnect:
        pass
    except Exception as e:
        logger.warning(f"WS error: {e}")
    finally:
        await manager.disconnect(user["id"], ws)
        await db.users.update_one({"id": user["id"]}, {"$set": {"last_seen": now_iso()}})
        await broadcast_presence(user["id"], "offline")


# ------------- Health -------------

@api_router.get("/")
async def root():
    return {"app": "xenon-messenger", "status": "online", "version": "1.0.0"}


@api_router.get("/health")
async def health():
    return {"ok": True, "online_users": len(manager.online_ids())}


# ------------- Wire up -------------

app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get("CORS_ORIGINS", "*").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition"],
)

