import asyncio
import asyncpg
import os
import dotenv

dotenv.load_dotenv()

# Assume your DATABASE_URL is stored as an environment variable
# Example: "postgres://user:password@host:port/database"
DATABASE_URL = os.getenv("DATABASE_URL", "postgres://postgres:password@localhost/testdb")

async def create_optimization_table():
    """
    Connects to the database and creates the 'optimization_tasks' table.
    """
    conn = None
    try:
        # Establish a connection to the database
        conn = await asyncpg.connect(DATABASE_URL)
        print("✅ Successfully connected to PostgreSQL.")

        # The SQL query to create the table
        # Using "IF NOT EXISTS" prevents an error if the table already exists.
        create_table_query = """
        CREATE TABLE IF NOT EXISTS optimization_tasks (
            id UUID PRIMARY KEY,
            status VARCHAR(20) NOT NULL,
            result JSONB,
            created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        );
        """

        # Execute the CREATE TABLE query
        await conn.execute(create_table_query)
        
        print("✅ Table 'optimization_tasks' created successfully or already exists.")

    except Exception as e:
        print(f"❌ An error occurred: {e}")
    finally:
        if conn:
            # Close the connection
            await conn.close()
            print("🔌 Connection closed.")

# To run the async function
if __name__ == "__main__":
    asyncio.run(create_optimization_table())