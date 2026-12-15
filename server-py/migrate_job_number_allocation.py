import asyncio
import sys
import os

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from sqlalchemy import text
from app.db.session import engine
from app.db.base import Base
import app.models  # noqa: F401


async def run_migration():
    async with engine.begin() as conn:
        # 1. Create new tables if missing
        await conn.run_sync(Base.metadata.create_all)

        # 2. Check historical duplicates in jobs.job_no before adding unique index
        dup_res = await conn.execute(text("""
            SELECT LOWER(TRIM(job_no)) AS norm_job_no, COUNT(*) AS cnt
            FROM jobs
            WHERE job_no IS NOT NULL AND TRIM(job_no) <> ''
            GROUP BY LOWER(TRIM(job_no))
            HAVING COUNT(*) > 1
        """))
        dups = dup_res.fetchall()
        if dups:
            print("[MIGRATION WARNING] Found duplicate job numbers in jobs table; skipping unique index creation:")
            for row in dups:
                print(f"  - {row.norm_job_no} (count={row.cnt})")
        else:
            await conn.execute(text("""
                CREATE UNIQUE INDEX IF NOT EXISTS uq_jobs_job_no_lower
                ON jobs (LOWER(TRIM(job_no)))
            """))
            print("[MIGRATION OK] Unique index uq_jobs_job_no_lower ensured on jobs(LOWER(TRIM(job_no))).")

        # 3. Ensure unique indexes on job_number_reservations
        await conn.execute(text("""
            CREATE UNIQUE INDEX IF NOT EXISTS uq_job_num_res_job_no_lower
            ON job_number_reservations (LOWER(TRIM(job_no)))
        """))
        await conn.execute(text("""
            CREATE UNIQUE INDEX IF NOT EXISTS uq_job_num_res_series_serial
            ON job_number_reservations (LOWER(TRIM(prefix)), LOWER(TRIM(series_code)), serial_number)
        """))
        print("[MIGRATION OK] job_number_allocations and job_number_reservations tables & unique indexes ready.")


if __name__ == "__main__":
    asyncio.run(run_migration())
