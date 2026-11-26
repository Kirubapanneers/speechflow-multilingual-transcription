import asyncio

import sounddevice as sd
from google.genai import types

from app.services.gemini_service import GeminiTranscriptionService


SAMPLE_RATE = 16000
CHUNK_DURATION_MS = 100
CHUNK_SIZE = SAMPLE_RATE * CHUNK_DURATION_MS // 1000
RECORDING_DURATION_SECONDS = 15


async def receive_transcription(session):
    async for response in session.receive():
        server_content = response.server_content

        if server_content is None:
            continue

        interim = server_content.interim_input_transcription
        final = server_content.input_transcription

        if interim and interim.text:
            print(f"\r{interim.text}", end="", flush=True)

        if final and final.text:
            print(f"\nFinal: {final.text}")


async def stream_microphone(session):
    print(f"Speak now. Recording for {RECORDING_DURATION_SECONDS} seconds...")

    total_chunks = (
        SAMPLE_RATE * RECORDING_DURATION_SECONDS // CHUNK_SIZE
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

            audio_chunk = bytes(audio_chunk)

            if overflowed:
                print("\nWarning: microphone buffer overflow")

            await session.send_realtime_input(
                audio=types.Blob(
                    data=audio_chunk,
                    mime_type=f"audio/pcm;rate={SAMPLE_RATE}",
                )
            )

            await asyncio.sleep(CHUNK_DURATION_MS / 1000)


async def main():
    service = GeminiTranscriptionService()

    async with service.connect() as session:
        receiver = asyncio.create_task(
            receive_transcription(session)
        )

        try:
            await stream_microphone(session)

        finally:
            receiver.cancel()

            try:
                await receiver
            except asyncio.CancelledError:
                pass

    print("\nTranscription test finished.")


if __name__ == "__main__":
    asyncio.run(main())