import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/** to change the tables, add a migration: the number of migrations run is saved as the database's version */
const MIGRATIONS = [
    `CREATE TABLE messages (
        id INTEGER PRIMARY KEY,
        conversation_id TEXT NOT NULL,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        saved_at INTEGER NOT NULL
    );
    CREATE INDEX messages_by_conversation ON messages (conversation_id, saved_at);`,
];
/** how long to wait while another program, such as a backup, uses the file */
const BUSY_TIMEOUT_MS = 1_000;

/** creates the database if there is none, and brings its tables up to date */
export function openDatabase(databasePath: string) {
    let database: DatabaseSync | undefined;
    try {
        mkdirSync(path.dirname(databasePath), { recursive: true });
        database = new DatabaseSync(databasePath, { timeout: BUSY_TIMEOUT_MS });
        // overwrites deleted messages, which SQLite may otherwise leave readable in the file
        database.exec('PRAGMA secure_delete = ON');
        migrate(database);
        return database;
    } catch (error) {
        database?.close();
        throw new Error(
            `Cannot open the AI database at "${databasePath}" (AI_DATABASE_PATH): ${(error as Error).message}`,
            { cause: error }
        );
    }
}

export function runTransaction(database: DatabaseSync, action: () => void) {
    database.exec('BEGIN IMMEDIATE');
    try {
        action();
        database.exec('COMMIT');
    } catch (error) {
        database.exec('ROLLBACK');
        throw error;
    }
}

function migrate(database: DatabaseSync) {
    const { user_version: version } = database.prepare('PRAGMA user_version').get() as { user_version: number };
    if (version > MIGRATIONS.length) {
        throw new Error(`it is version ${version}, but this build supports up to ${MIGRATIONS.length}`);
    }
    if (version === MIGRATIONS.length) return;
    runTransaction(database, () => {
        for (const migration of MIGRATIONS.slice(version)) database.exec(migration);
        database.exec(`PRAGMA user_version = ${MIGRATIONS.length}`);
    });
}
