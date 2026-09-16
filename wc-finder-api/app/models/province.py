from sqlalchemy import String, Integer, Float, ForeignKey
from sqlalchemy.orm import Mapped, mapped_column
from app.core.database import Base


class Province(Base):
    __tablename__ = "provinces"
    code: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    codename: Mapped[str] = mapped_column(String(255), nullable=True)
    division_type: Mapped[str] = mapped_column(String(100), nullable=True)
    phone_code: Mapped[int] = mapped_column(Integer, nullable=True)
    latitude: Mapped[float] = mapped_column(Float, nullable=True)
    longitude: Mapped[float] = mapped_column(Float, nullable=True)


class Ward(Base):
    __tablename__ = "wards"
    code: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    codename: Mapped[str] = mapped_column(String(255), nullable=True)
    division_type: Mapped[str] = mapped_column(String(100), nullable=True)
    province_code: Mapped[int] = mapped_column(
        Integer, ForeignKey("provinces.code"), nullable=False, index=True
    )
    latitude: Mapped[float] = mapped_column(Float, nullable=True)
    longitude: Mapped[float] = mapped_column(Float, nullable=True)
