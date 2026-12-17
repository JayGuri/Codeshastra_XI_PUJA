"""photos stored in the database

Hosted free tiers (Render, Koyeb) have no persistent disk, so photo bytes move into the photos
table. Photos saved on disk by earlier versions are copied in; the files themselves are left alone.

Revision ID: b7e3c1a94d20
Revises: 5f0055212c44
Create Date: 2026-12-17 10:00:00.000000
"""
import secrets
from pathlib import Path

import sqlalchemy as sa
from alembic import op

revision = "b7e3c1a94d20"
down_revision = "5f0055212c44"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("photos") as b:
        b.add_column(sa.Column("data", sa.LargeBinary(), nullable=True))

    conn = op.get_bind()
    photos = sa.table("photos", sa.column("id"), sa.column("filename"), sa.column("data", sa.LargeBinary))
    rows = conn.execute(sa.select(photos.c.id, photos.c.filename)).all()
    if rows:
        from app.config import get_settings

        upload_dir = get_settings().data_dir / "uploads"
        for photo_id, name in rows:
            path = upload_dir / Path(name).name
            if path.is_file():
                conn.execute(photos.update().where(photos.c.id == photo_id).values(data=path.read_bytes()))
            else:  # the file was already gone, so the photo could not be shown anyway
                conn.execute(photos.delete().where(photos.c.id == photo_id))

    with op.batch_alter_table("photos") as b:
        b.alter_column("data", existing_type=sa.LargeBinary(), nullable=False)
        b.drop_column("filename")


def downgrade() -> None:  # writes the photos back out to disk
    with op.batch_alter_table("photos") as b:
        b.add_column(sa.Column("filename", sa.String(64), nullable=True))

    conn = op.get_bind()
    photos = sa.table("photos", sa.column("id"), sa.column("filename"), sa.column("data", sa.LargeBinary))
    rows = conn.execute(sa.select(photos.c.id, photos.c.data)).all()
    if rows:
        from app.config import get_settings

        upload_dir = get_settings().data_dir / "uploads"
        upload_dir.mkdir(parents=True, exist_ok=True)
        for photo_id, data in rows:
            name = f"{secrets.token_hex(16)}.webp"
            (upload_dir / name).write_bytes(data)
            conn.execute(photos.update().where(photos.c.id == photo_id).values(filename=name))

    with op.batch_alter_table("photos") as b:
        b.alter_column("filename", existing_type=sa.String(64), nullable=False)
        b.create_unique_constraint("uq_photos_filename", ["filename"])
        b.drop_column("data")
