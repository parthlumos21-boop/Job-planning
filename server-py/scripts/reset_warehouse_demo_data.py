"""Remove demo-seeded warehouse materials, inventory, transactions, and alerts while preserving configurable warehouse records."""
import asyncio
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy import delete
from app.db.session import AsyncSessionLocal
from app.models.warehouse import (
    Material,
    WarehouseInventory,
    MaterialTransaction,
    MaterialRequest,
    MaterialAllocation,
    StockAlert,
)


async def reset_demo():
    async with AsyncSessionLocal() as db:
        await db.execute(delete(StockAlert))
        await db.execute(delete(MaterialAllocation))
        await db.execute(delete(MaterialRequest))
        await db.execute(delete(MaterialTransaction))
        await db.execute(delete(WarehouseInventory))
        await db.execute(delete(Material))
        await db.commit()
    print("Demo warehouse inventory, materials, transactions, and alerts cleared. Configurable warehouses preserved.")


if __name__ == "__main__":
    asyncio.run(reset_demo())
