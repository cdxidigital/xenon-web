"""Xenon Encrypt — FastAPI backend for text/file/RSA encryption."""
import base64
import json
import logging
import os
from pathlib import Path
from typing import Literal, Optional

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding as asym_padding, rsa
from cryptography.hazmat.primitives.ciphers.aead import AESGCM, ChaCha20Poly1305
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC
from dotenv import load_dotenv
from fastapi import APIRouter, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, Field
from starlette.middleware.cors import CORSMiddleware

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)
logger = logging.getLogger("xenon")

app = FastAPI(title="Xenon Encrypt API")
api_router = APIRouter(prefix="/api")

# ---------- Crypto helpers ----------

MAGIC = b"XENON1"
ALG_AES = 0x01
ALG_CHACHA = 0x02
PBKDF2_ITERATIONS = 200_000
SALT_LEN = 16
NONCE_LEN_AES = 12
NONCE_LEN_CHACHA = 12
KEY_LEN = 32


def _derive_key(password: str, salt: bytes) -> bytes:
    kdf = PBKDF2HMAC(
        algorithm=hashes.SHA256(),
        length=KEY_LEN,
        salt=salt,
        iterations=PBKDF2_ITERATIONS,
    )
    return kdf.derive(password.encode("utf-8"))


def _cipher_for(alg: str):
    alg = alg.lower()
    if alg in ("aes-256-gcm", "aes", "aes256"):
        return "aes-256-gcm", ALG_AES
    if alg in ("chacha20-poly1305", "chacha", "chacha20"):
        return "chacha20-poly1305", ALG_CHACHA
    raise HTTPException(status_code=400, detail=f"Unsupported algorithm: {alg}")


def _encrypt_bytes(plaintext: bytes, password: str, alg: str) -> bytes:
    """Return XENON1 binary token: MAGIC|alg(1)|salt(16)|nonce(12)|ciphertext+tag."""
    canonical, alg_byte = _cipher_for(alg)
    salt = os.urandom(SALT_LEN)
    key = _derive_key(password, salt)
    nonce = os.urandom(NONCE_LEN_AES)
    aead = AESGCM(key) if alg_byte == ALG_AES else ChaCha20Poly1305(key)
    ct = aead.encrypt(nonce, plaintext, None)
    return MAGIC + bytes([alg_byte]) + salt + nonce + ct


def _decrypt_bytes(blob: bytes, password: str) -> bytes:
    if len(blob) < len(MAGIC) + 1 + SALT_LEN + NONCE_LEN_AES + 16:
        raise HTTPException(status_code=400, detail="Ciphertext too short or malformed")
    if blob[: len(MAGIC)] != MAGIC:
        raise HTTPException(status_code=400, detail="Invalid Xenon ciphertext header")
    idx = len(MAGIC)
    alg_byte = blob[idx]
    idx += 1
    salt = blob[idx : idx + SALT_LEN]
    idx += SALT_LEN
    nonce = blob[idx : idx + NONCE_LEN_AES]
    idx += NONCE_LEN_AES
    ct = blob[idx:]
    key = _derive_key(password, salt)
    try:
        if alg_byte == ALG_AES:
            return AESGCM(key).decrypt(nonce, ct, None)
        if alg_byte == ALG_CHACHA:
            return ChaCha20Poly1305(key).decrypt(nonce, ct, None)
        raise HTTPException(status_code=400, detail="Unknown algorithm byte")
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=400,
            detail="Decryption failed — wrong password or corrupted payload.",
        )


# ---------- Schemas ----------

class TextEncryptIn(BaseModel):
    plaintext: str = Field(..., min_length=1)
    password: str = Field(..., min_length=1)
    algorithm: Literal["aes-256-gcm", "chacha20-poly1305"] = "aes-256-gcm"


class TextEncryptOut(BaseModel):
    ciphertext: str  # base64
    algorithm: str
    bytes_out: int


class TextDecryptIn(BaseModel):
    ciphertext: str
    password: str


class TextDecryptOut(BaseModel):
    plaintext: str
    algorithm: str


class RSAKeyOut(BaseModel):
    public_key_pem: str
    private_key_pem: str
    fingerprint: str
    key_size: int


class RSAEncryptIn(BaseModel):
    plaintext: str = Field(..., min_length=1)
    public_key_pem: str


class RSAEncryptOut(BaseModel):
    ciphertext: str


class RSADecryptIn(BaseModel):
    ciphertext: str
    private_key_pem: str
    passphrase: Optional[str] = None


class RSADecryptOut(BaseModel):
    plaintext: str


# ---------- Routes ----------

@api_router.get("/")
async def root():
    return {"app": "xenon-encrypt", "status": "online", "version": "1.0.0"}


@api_router.get("/algorithms")
async def algorithms():
    return {
        "symmetric": [
            {"id": "aes-256-gcm", "name": "AES-256-GCM", "key_derivation": "PBKDF2-SHA256", "iterations": PBKDF2_ITERATIONS},
            {"id": "chacha20-poly1305", "name": "ChaCha20-Poly1305", "key_derivation": "PBKDF2-SHA256", "iterations": PBKDF2_ITERATIONS},
        ],
        "asymmetric": [{"id": "rsa-2048", "name": "RSA-2048 + OAEP-SHA256"}],
    }


@api_router.post("/encrypt/text", response_model=TextEncryptOut)
async def encrypt_text(body: TextEncryptIn):
    blob = _encrypt_bytes(body.plaintext.encode("utf-8"), body.password, body.algorithm)
    return TextEncryptOut(
        ciphertext=base64.b64encode(blob).decode("ascii"),
        algorithm=body.algorithm,
        bytes_out=len(blob),
    )


@api_router.post("/decrypt/text", response_model=TextDecryptOut)
async def decrypt_text(body: TextDecryptIn):
    try:
        blob = base64.b64decode(body.ciphertext.strip(), validate=False)
    except Exception:
        raise HTTPException(status_code=400, detail="Ciphertext is not valid base64")
    plaintext = _decrypt_bytes(blob, body.password)
    alg_byte = blob[len(MAGIC)]
    alg_name = "aes-256-gcm" if alg_byte == ALG_AES else "chacha20-poly1305"
    try:
        decoded = plaintext.decode("utf-8")
    except UnicodeDecodeError:
        raise HTTPException(
            status_code=400,
            detail="Decrypted payload is not UTF-8 text (may be a file).",
        )
    return TextDecryptOut(plaintext=decoded, algorithm=alg_name)


@api_router.post("/encrypt/file")
async def encrypt_file(
    file: UploadFile = File(...),
    password: str = Form(...),
    algorithm: str = Form("aes-256-gcm"),
):
    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="Empty file")
    blob = _encrypt_bytes(data, password, algorithm)
    filename = f"{file.filename or 'payload'}.xenon"
    return Response(
        content=blob,
        media_type="application/octet-stream",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "X-Xenon-Algorithm": algorithm,
            "X-Xenon-Bytes-In": str(len(data)),
            "X-Xenon-Bytes-Out": str(len(blob)),
        },
    )


@api_router.post("/decrypt/file")
async def decrypt_file(file: UploadFile = File(...), password: str = Form(...)):
    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="Empty file")
    plaintext = _decrypt_bytes(data, password)
    original_name = (file.filename or "payload.xenon").removesuffix(".xenon")
    if original_name == file.filename:
        original_name = f"decrypted_{original_name}"
    return Response(
        content=plaintext,
        media_type="application/octet-stream",
        headers={
            "Content-Disposition": f'attachment; filename="{original_name}"',
            "X-Xenon-Bytes-Out": str(len(plaintext)),
        },
    )


@api_router.post("/keys/generate", response_model=RSAKeyOut)
async def generate_rsa_keys():
    private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    public_key = private_key.public_key()
    priv_pem = private_key.private_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption(),
    ).decode("ascii")
    pub_pem = public_key.public_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PublicFormat.SubjectPublicKeyInfo,
    ).decode("ascii")
    pub_der = public_key.public_bytes(
        encoding=serialization.Encoding.DER,
        format=serialization.PublicFormat.SubjectPublicKeyInfo,
    )
    digest = hashes.Hash(hashes.SHA256())
    digest.update(pub_der)
    fp_bytes = digest.finalize()
    fingerprint = ":".join(f"{b:02X}" for b in fp_bytes[:16])
    return RSAKeyOut(
        public_key_pem=pub_pem,
        private_key_pem=priv_pem,
        fingerprint=fingerprint,
        key_size=2048,
    )


@api_router.post("/encrypt/rsa", response_model=RSAEncryptOut)
async def encrypt_rsa(body: RSAEncryptIn):
    try:
        public_key = serialization.load_pem_public_key(body.public_key_pem.encode("utf-8"))
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid PEM public key")
    data = body.plaintext.encode("utf-8")
    if len(data) > 190:
        raise HTTPException(
            status_code=400,
            detail="RSA-OAEP-SHA256 with 2048-bit key supports max 190 bytes. Use AES for larger payloads.",
        )
    try:
        ct = public_key.encrypt(
            data,
            asym_padding.OAEP(
                mgf=asym_padding.MGF1(algorithm=hashes.SHA256()),
                algorithm=hashes.SHA256(),
                label=None,
            ),
        )
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"RSA encryption failed: {e}")
    return RSAEncryptOut(ciphertext=base64.b64encode(ct).decode("ascii"))


@api_router.post("/decrypt/rsa", response_model=RSADecryptOut)
async def decrypt_rsa(body: RSADecryptIn):
    try:
        password_bytes = body.passphrase.encode("utf-8") if body.passphrase else None
        private_key = serialization.load_pem_private_key(
            body.private_key_pem.encode("utf-8"),
            password=password_bytes,
        )
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid PEM private key or wrong passphrase")
    try:
        ct = base64.b64decode(body.ciphertext.strip())
    except Exception:
        raise HTTPException(status_code=400, detail="Ciphertext is not valid base64")
    try:
        pt = private_key.decrypt(
            ct,
            asym_padding.OAEP(
                mgf=asym_padding.MGF1(algorithm=hashes.SHA256()),
                algorithm=hashes.SHA256(),
                label=None,
            ),
        )
    except Exception:
        raise HTTPException(status_code=400, detail="RSA decryption failed — wrong key or corrupted payload.")
    try:
        return RSADecryptOut(plaintext=pt.decode("utf-8"))
    except UnicodeDecodeError:
        raise HTTPException(status_code=400, detail="Decrypted payload is not UTF-8 text.")


app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get("CORS_ORIGINS", "*").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=[
        "Content-Disposition",
        "X-Xenon-Algorithm",
        "X-Xenon-Bytes-In",
        "X-Xenon-Bytes-Out",
    ],
)
