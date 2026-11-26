
from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.transcription import Transcription
from app.schemas.transcription import TranscriptionCreate
from app.rate_limiter import limiter


router = APIRouter(
    prefix="/api/transcriptions",
    tags=["Transcriptions"],
)


# Get all transcription records
@router.get("/")
@limiter.limit("30/minute")
async def get_transcriptions(
    request: Request,
    db: Session = Depends(get_db),
):
    transcriptions = (
        db.query(Transcription)
        .order_by(Transcription.created_at.desc())
        .all()
    )

    return transcriptions


# Create a transcription
@router.post("/")
@limiter.limit("10/minute")
async def create_transcription(
    request: Request,
    transcription: TranscriptionCreate,
    db: Session = Depends(get_db),
):
    text = transcription.text.strip()

    if not text:
        raise HTTPException(
            status_code=400,
            detail="Transcription text cannot be empty",
        )

    new_transcription = Transcription(
        text=text,
        language=transcription.language,
    )

    db.add(new_transcription)
    db.commit()
    db.refresh(new_transcription)

    return new_transcription


# Update a transcription
@router.put("/{transcription_id}")
@limiter.limit("10/minute")
async def update_transcription(
    request: Request,
    transcription_id: int,
    transcription: TranscriptionCreate,
    db: Session = Depends(get_db),
):
    existing_transcription = (
        db.query(Transcription)
        .filter(Transcription.id == transcription_id)
        .first()
    )

    if existing_transcription is None:
        raise HTTPException(
            status_code=404,
            detail="Transcription not found",
        )

    text = transcription.text.strip()

    if not text:
        raise HTTPException(
            status_code=400,
            detail="Transcription text cannot be empty",
        )

    existing_transcription.text = text
    existing_transcription.language = transcription.language

    db.commit()
    db.refresh(existing_transcription)

    return existing_transcription


# Delete a transcription
@router.delete("/{transcription_id}")
@limiter.limit("10/minute")
async def delete_transcription(
    request: Request,
    transcription_id: int,
    db: Session = Depends(get_db),
):
    existing_transcription = (
        db.query(Transcription)
        .filter(Transcription.id == transcription_id)
        .first()
    )

    if existing_transcription is None:
        raise HTTPException(
            status_code=404,
            detail="Transcription not found",
        )

    db.delete(existing_transcription)
    db.commit()

    return {
        "message": "Transcription deleted successfully",
        "id": transcription_id,
    }
