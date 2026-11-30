"""
Main FastAPI Application Entrypoint
"""
from contextlib import asynccontextmanager
import logging
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.app.api.v1 import api_router
from backend.app.core.config import settings
from backend.app.core.security import get_password_hash
from backend.app.db.base import Base
from backend.app.db.session import SessionLocal, engine
from backend.app.hardware.manager import scale_manager
from backend.app.models.user import User

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup actions
    logger.info("Initializing database tables...")
    Base.metadata.create_all(bind=engine)

    # Bootstrap initial admin if database is empty
    with SessionLocal() as db:
        admin_exists = db.query(User).filter(User.role == "ADMINISTRATOR").first()
        if not admin_exists:
            admin = User(
                name="System Administrator",
                email="admin@smartscale.com",
                password_hash=get_password_hash("admin123"),
                role="ADMINISTRATOR",
                is_active=True,
            )
            db.add(admin)
            db.commit()
            logger.info("Created initial Administrator account: admin@smartscale.com / admin123")

    logger.info("Starting ScaleManager...")
    scale_manager.start()

    yield

    # Shutdown actions
    logger.info("Stopping ScaleManager...")
    scale_manager.stop()


app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    openapi_url=f"{settings.API_V1_STR}/openapi.json",
    docs_url=f"{settings.API_V1_STR}/docs",
    redoc_url=f"{settings.API_V1_STR}/redoc",
    lifespan=lifespan,
)

# CORS configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.BACKEND_CORS_ORIGINS,
    allow_origin_regex=r"https://.*\.vercel\.app",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router, prefix=settings.API_V1_STR)


@app.get("/health", tags=["Health"])
def health_check():
    reading = scale_manager.get_latest_reading(1)
    return {
        "status": "healthy",
        "version": settings.VERSION,
        "database": "connected",
        "scale_status": reading.status.value,
        "scale_weight_g": reading.gross_weight_g,
    }
