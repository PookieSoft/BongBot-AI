import { describe, it, expect } from 'vitest';
import { existsSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openDatabase } from '../../src/helpers/open_database.js';
import { createTemporaryFolder } from '../mocks/temporary_folder.js';

describe('openDatabase', () => {
    it('creates the file and its folder, with the tables in place', () => {
        const file = path.join(createTemporaryFolder(), 'new', 'folder', 'ai.db');
        const database = openDatabase(file);
        expect(existsSync(file)).toBe(true);
        expect(database.prepare('SELECT * FROM messages').all()).toEqual([]);
        expect(database.prepare('PRAGMA user_version').get()).toEqual({ user_version: 1 });
        database.close();
    });

    it('opens an existing database without losing its contents', () => {
        const file = path.join(createTemporaryFolder(), 'ai.db');
        const first = openDatabase(file);
        first.exec("INSERT INTO messages (conversation_id, role, content, saved_at) VALUES ('chat', 'user', 'hi', 1)");
        first.close();
        const second = openDatabase(file);
        expect(second.prepare('SELECT content FROM messages').all()).toEqual([{ content: 'hi' }]);
        second.close();
    });

    it('refuses a database from a newer version, and leaves it unchanged', () => {
        const file = path.join(createTemporaryFolder(), 'ai.db');
        runSql(file, 'PRAGMA user_version = 99');
        expect(() => openDatabase(file)).toThrow(
            `Cannot open the AI database at "${file}" (AI_DATABASE_PATH): it is version 99, but this build supports up to 1`
        );
        const database = new DatabaseSync(file);
        expect(database.prepare('PRAGMA user_version').get()).toEqual({ user_version: 99 });
        expect(database.prepare('SELECT name FROM sqlite_schema').all()).toEqual([]);
        database.close();
    });

    it('undoes a migration that fails', () => {
        const file = path.join(createTemporaryFolder(), 'ai.db');
        runSql(file, 'CREATE TABLE other (id INTEGER); CREATE INDEX messages_by_conversation ON other (id)');
        expect(() => openDatabase(file)).toThrow(/Cannot open the AI database.*messages_by_conversation/);
        const database = new DatabaseSync(file);
        expect(database.prepare("SELECT name FROM sqlite_schema WHERE name = 'messages'").all()).toEqual([]);
        expect(database.prepare('PRAGMA user_version').get()).toEqual({ user_version: 0 });
        database.close();
    });

    it('says which path is wrong when it cannot be opened', () => {
        const folder = createTemporaryFolder();
        writeFileSync(path.join(folder, 'file'), '');
        const file = path.join(folder, 'file', 'ai.db');
        expect(() => openDatabase(file)).toThrow(`Cannot open the AI database at "${file}" (AI_DATABASE_PATH)`);
    });
});

function runSql(file: string, sql: string) {
    const database = new DatabaseSync(file);
    database.exec(sql);
    database.close();
}
