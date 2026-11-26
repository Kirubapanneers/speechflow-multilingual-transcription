
import asyncio
import json

import sounddevice as sd
import websockets


SAMPLE_RATE = 16000
CHUNK_DURATION_MS = 100
CHUNK_SIZE = SAMPLE_RATE * CHUNK_DURATION_MS // 1000

RECORDING_DURATION_SECONDS = 15

WEBSOCKET_URL = "ws://localhost:8000/ws/transcribe"


async def receive_transcription(websocket, completion_event):
    try:
        async for message in websocket:
            data = json.loads(message)

            message_type = data.get("type")
            text = data.get("text")

            if message_type == "interim":
                print(f"\nInterim: {text}")

            elif message_type == "final":
                print(f"\nFinal: {text}")

            elif message_type == "status":
                print(f"\nStatus: {data.get('status')}")
                completion_event.set()

    except websockets.ConnectionClosed:
        print("\nWebSocket connection closed.")


async def send_microphone_audio(websocket):
    total_chunks = (
        RECORDING_DURATION_SECONDS * 1000
        // CHUNK_DURATION_MS
    )

    print(
        f"Speak now. Recording for "
        f"{RECORDING_DURATION_SECONDS} seconds..."
    )

    with sd.RawInputStream(
        samplerate=SAMPLE_RATE,
        channels=1,
        dtype="int16",
        blocksize=CHUNK_SIZE,
    ) as microphone:

        for _ in range(total_chunks):
            audio_chunk, overflowed = await asyncio.to_thread(
                microphone.read,
                CHUNK_SIZE,
            )

            if overflowed:
                print("Warning: microphone buffer overflow")

            await websocket.send(bytes(audio_chunk))

    print("\nRecording stopped.")

    await websocket.send("END_OF_AUDIO")

    print("End-of-recording signal sent.")


async def main():
    completion_event = asyncio.Event()

    async with websockets.connect(WEBSOCKET_URL) as websocket:
        print("Connected to FastAPI WebSocket!")

        receiver = asyncio.create_task(
            receive_transcription(websocket, completion_event)
        )

        try:
            await send_microphone_audio(websocket)

            try:
                await asyncio.wait_for(
                    completion_event.wait(),
                    timeout=15,
                )
            except asyncio.TimeoutError:
                print("\nTimed out waiting for completion status.")

        finally:
            receiver.cancel()

            try:
                await receiver
            except asyncio.CancelledError:
                pass

    print("WebSocket transcription test finished.")


if __name__ == "__main__":
    asyncio.run(main())
