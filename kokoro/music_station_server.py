import io
import asyncio
import edge_tts
import sys
import socket
import threading
import winreg
from pathlib import Path

ORIGIN = "https://carlomes12.github.io"
HOST = "127.0.0.1"
PORT = 8765

if "--install" not in sys.argv:
    with socket.socket() as sock:
        if sock.connect_ex((HOST, PORT)) == 0:
            print("Porta 8765 gia in uso. Kokoro potrebbe essere gia avviato.")
            sys.exit(0)

import numpy as np
import soundfile as sf
from kokoro import KPipeline
from fastapi import FastAPI, Request, HTTPException
from fastapi.responses import Response
from fastapi.middleware.cors import CORSMiddleware
import uvicorn

print("Caricamento Kokoro - Nicola...", flush=True)
pipeline = KPipeline(lang_code="i", repo_id="hexgrad/Kokoro-82M")
lock = threading.Lock()

async def edge_audio(text):
    out = bytearray()
    async for chunk in edge_tts.Communicate(text, "it-IT-IsabellaNeural").stream():
        if chunk["type"] == "audio":
            out.extend(chunk["data"])
    if not out:
        raise RuntimeError("Nessun audio Edge")
    return bytes(out)

def synthesize(text):
    with lock:
        chunks = [audio for _, _, audio in pipeline(text, voice="im_nicola", speed=0.95) if audio is not None]
    if not chunks:
        raise RuntimeError("Nessun audio generato")
    out = io.BytesIO()
    sf.write(out, np.concatenate(chunks), 24000, format="WAV", subtype="PCM_16")
    return out.getvalue()

if "--install" in sys.argv:
    print("Verifica della voce Isabella Neural...", flush=True)
    asyncio.run(asyncio.wait_for(edge_audio("Benvenuti a Carlo Mes Music Station."), timeout=25))
    keypath = r"Software\Classes\carlomes-kokoro"
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, keypath) as key:
        winreg.SetValueEx(key, "", 0, winreg.REG_SZ, "URL:Carlo.Mes Kokoro")
        winreg.SetValueEx(key, "URL Protocol", 0, winreg.REG_SZ, "")
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, keypath + r"\shell\open\command") as key:
        winreg.SetValueEx(key, "", 0, winreg.REG_SZ, f'"{sys.executable}" -u "{Path(__file__).resolve()}"')
    print("Voce e collegamento Chrome verificati.")
    sys.exit(0)

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(CORSMiddleware, allow_origins=[ORIGIN], allow_methods=["GET", "POST", "OPTIONS"], allow_headers=["Content-Type"])

@app.middleware("http")
async def local_access(request: Request, call_next):
    origin = request.headers.get("origin")
    if origin and origin != ORIGIN:
        return Response(status_code=403)
    if request.method == "POST" and origin != ORIGIN:
        return Response(status_code=403)
    response = await call_next(request)
    if origin == ORIGIN and request.headers.get("access-control-request-private-network") == "true":
        response.headers["Access-Control-Allow-Private-Network"] = "true"
    return response

@app.get("/")
def health():
    return {"online": True, "voice": "Isabella Neural"}

@app.post("/tts")
async def tts(request: Request):
    from starlette.concurrency import run_in_threadpool
    data = await request.json()
    text = data.get("testo", "")
    if not isinstance(text, str) or not 1 <= len(text.strip()) <= 500:
        raise HTTPException(400, "Testo non valido")
    try:
        audio = await asyncio.wait_for(edge_audio(text.strip()), timeout=20)
        return Response(audio, media_type="audio/mpeg")
    except Exception as exc:
        print(f"Edge non disponibile, uso Kokoro: {exc}", flush=True)
    audio = await run_in_threadpool(synthesize, text.strip())
    return Response(audio, media_type="audio/wav")

if __name__ == "__main__":
    print("Kokoro pronto. Lascia aperta questa finestra.", flush=True)
    uvicorn.run(app, host=HOST, port=PORT)
