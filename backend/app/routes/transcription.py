
import asyncio
import time

from collections import defaultdict, deque

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from google.genai import types

from app.services.gemini_service import GeminiTranscriptionService


router = APIRouter()


# WebSocket connection rate-limit configuration
WS_MAX_CONNECTIONS = 3
WS_WINDOW_SECONDS = 60

# Store connection timestamps for each client IP
connection_attempts = defaultdict(deque)


def is_websocket_rate_limited(client_ip: str) -> bool:
    current_time = time.monotonic()

    attempts = connection_attempts[client_ip]

    # Remove attempts older than the configured time window
    while attempts and current_time - attempts[0] >= WS_WINDOW_SECONDS:
        attempts.popleft()

    # Reject clients that exceed the connection limit
    if len(attempts) >= WS_MAX_CONNECTIONS:
        return True

    # Record the current connection attempt
    attempts.append(current_time)

    return False


async def forward_transcription(
    session,
    websocket: WebSocket,
    final_received: asyncio.Event,
):
    async for response in session.receive():

        server_content = response.server_content

        if server_content is None:
            continue

        interim = server_content.interim_input_transcription
        final = server_content.input_transcription

        # Send interim transcription to frontend
        if interim and interim.text:
            await websocket.send_json({
                "type": "interim",
                "text": interim.text,
            })

        # Send finalized transcription to frontend
        if final and final.text:
            await websocket.send_json({
                "type": "final",
                "text": final.text,
            })

            final_received.set()

        # Stop receiving when Gemini completes the turn
        if server_content.turn_complete:
            break


@router.websocket("/ws/transcribe")
async def transcribe_audio(websocket: WebSocket):

    # Identify the connecting client
    client_ip = (
        websocket.client.host
        if websocket.client
        else "unknown"
    )

    # Apply WebSocket connection rate limit
    if is_websocket_rate_limited(client_ip):
        await websocket.close(
            code=1008,
            reason="Too many connection attempts. Try again later.",
        )
        return

    await websocket.accept()

    service = GeminiTranscriptionService()

    final_received = asyncio.Event()

    try:
        async with service.connect() as session:

            receiver = asyncio.create_task(
                forward_transcription(
                    session,
                    websocket,
                    final_received,
                )
            )

            try:
                while True:

                    message = await websocket.receive()

                    # Client disconnected
                    if message["type"] == "websocket.disconnect":
                        print("Client disconnected.")
                        break

                    # Client finished recording
                    if message.get("text") == "END_OF_AUDIO":

                        print("Audio input completed.")

                        await session.send_realtime_input(
                            audio_stream_end=True
                        )

                        try:
                            # Wait for final transcription
                            await asyncio.wait_for(
                                final_received.wait(),
                                timeout=10,
                            )

                            # Allow additional final segments
                            await asyncio.sleep(1.5)

                            await websocket.send_json({
                                "type": "status",
                                "status": "completed",
                            })

                            print("Transcription completed.")

                        except asyncio.TimeoutError:

                            await websocket.send_json({
                                "type": "status",
                                "status": "no_final_transcription",
                            })

                            print("No final transcription received.")

                        break

                    # Receive audio chunks
                    audio_chunk = message.get("bytes")

                    if audio_chunk:

                        await session.send_realtime_input(
                            audio=types.Blob(
                                data=audio_chunk,
                                mime_type="audio/pcm;rate=16000",
                            )
                        )

            finally:

                # Stop the receiver task
                if not receiver.done():
                    receiver.cancel()

                try:
                    await receiver

                except asyncio.CancelledError:
                    pass

    except WebSocketDisconnect:
        print("Client disconnected.")

    except Exception as error:
        print(f"Transcription error: {error}")
