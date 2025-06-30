import asyncio
import asyncpg
import os
import dotenv

dotenv.load_dotenv()

# Make sure this points to your database
DATABASE_URL = os.getenv("DATABASE_URL")

async def verify_table_schema():
    """
    Connects to the database and verifies the schema of the 
    'optimization_tasks' table by querying the information_schema.
    """
    conn = None
    try:
        conn = await asyncpg.connect(DATABASE_URL)
        print("✅ Successfully connected to PostgreSQL.")

        # This query inspects the database's internal metadata catalog.
        schema_query = """
        SELECT
            column_name,
            data_type,
            udt_name, -- User-Defined Type name, useful for custom types like UUID
            is_nullable,
            column_default
        FROM
            information_schema.columns
        WHERE
            table_schema = 'public' AND table_name = 'optimization_tasks'
        ORDER BY
            ordinal_position;
        """

        print("\n🔎 Verifying schema for 'optimization_tasks' table...")
        records = await conn.fetch(schema_query)

        if not records:
            print("❌ Table 'optimization_tasks' not found in the 'public' schema.")
            return

        # --- Print a formatted header for the output ---
        print("-" * 100)
        print(f"{'Column Name':<20} | {'Data Type':<20} | {'Is Nullable?':<15} | {'Default Value'}")
        print("-" * 100)

        # --- Loop through the columns and print their properties ---
        for rec in records:
            column_name = rec['column_name']
            # Use udt_name for a more specific type (e.g., 'uuid', 'jsonb')
            data_type = rec['udt_name']
            is_nullable = rec['is_nullable']
            # Display the default value if it exists
            column_default = rec['column_default'] if rec['column_default'] else 'None'
            
            print(f"{column_name:<20} | {data_type:<20} | {is_nullable:<15} | {column_default}")

        print("-" * 100)

    except Exception as e:
        print(f"❌ An error occurred while verifying schema: {e}")
    finally:
        if conn:
            await conn.close()
            print("\n🔌 Connection closed.")

# To run the async function
if __name__ == "__main__":
    asyncio.run(verify_table_schema())