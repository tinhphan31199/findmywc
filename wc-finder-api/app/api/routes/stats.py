from fastapi import APIRouter, Depends, Request
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.rate_limit import limiter
from app.models.toilet import Toilet

router = APIRouter(prefix="/stats", tags=["stats"])


@router.get("/overview")
@limiter.limit("60/minute")
def stats_overview(request: Request, db: Session = Depends(get_db)):
    total = db.execute(
        select(func.count())
        .select_from(Toilet)
        .where(or_(Toilet.status == "ACTIVE", Toilet.status.is_(None)))
    ).scalar_one()
    return {"total_toilets": int(total or 0)}
