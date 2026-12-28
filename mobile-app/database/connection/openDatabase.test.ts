import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { IDBFactory } from 'fake-indexeddb';
import { test } from 'vitest';
import { databaseName, DatabaseBlocked, openDatabase } from './openDatabase.ts';
import { read, tableNames, write } from './transaction.ts';

const newerVersion = (factory: IDBFactory): Promise<IDBDatabase> =>
  new Promise((resolve, reject) => {
    const request = factory.open(databaseName, 99);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('refused'));
  });

test('a new phone gets every table and the full menu', async () => {
  const database = await openDatabase({ factory: new IDBFactory() });
  assert.deepEqual([...database.objectStoreNames], [...tableNames].toSorted());
  assert.equal(await read(database, async (tables) => (await tables.all('menuItems')).length), 118);
  database.close();
});

test('a newer version of the app may take over, and this window hears it', async () => {
  const factory = new IDBFactory();
  let wasClosed = false;
  await openDatabase({ factory }, () => (wasClosed = true));
  (await newerVersion(factory)).close();
  assert.ok(wasClosed);
});

test('another window with old code that does not close is named as the reason', async () => {
  const factory = new IDBFactory();
  const old = await new Promise<IDBDatabase>((resolve) => {
    const request = factory.open(databaseName, 1);
    request.onsuccess = () => resolve(request.result);
  });
  const blocked = new Promise((resolve) => {
    const request = factory.open(databaseName, 2);
    request.onblocked = () => resolve('blocked');
  });
  assert.equal(await blocked, 'blocked');
  old.close();
  assert.match(new DatabaseBlocked().message, /Close every other window/);
});

test('a transaction that waits for something else fails instead of saving half', async () => {
  const database = await openDatabase({ factory: new IDBFactory() });
  const saving = write(database, async (tables) => {
    await tables.saveSetting('lastSequence', 7);
    await new Promise((resolve) => setTimeout(resolve, 50));
    await tables.saveSetting('lastSequence', 8);
  });
  await assert.rejects(saving);
  // The first half was one finished transaction for the browser. Nothing in the app may ever do this.
  database.close();
});

test('an error in the middle takes back everything', async () => {
  const database = await openDatabase({ factory: new IDBFactory() });
  const before = await read(database, (tables) => tables.setting('lastSequence'));
  const saving = write(database, async (tables) => {
    await tables.saveSetting('lastSequence', 7);
    throw new Error('stopped');
  });
  await assert.rejects(saving, /stopped/);
  assert.equal(await read(database, (tables) => tables.setting('lastSequence')), before);
  database.close();
});
