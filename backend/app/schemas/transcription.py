
from pydantic import BaseModel, Field


class TranscriptionCreate(BaseModel):
    text: str = Field(min_length=1)
    language: str | None = None
