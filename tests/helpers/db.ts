import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

let mongod: MongoMemoryServer | undefined;

/** Spins up an in-memory MongoDB and connects mongoose to it. */
export async function connectMemoryDb(): Promise<void> {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
}

/** Disconnects and tears down the in-memory server. */
export async function closeMemoryDb(): Promise<void> {
  await mongoose.disconnect();
  await mongod?.stop();
}

/** Clears all collections between tests. */
export async function clearDb(): Promise<void> {
  const collections = await mongoose.connection.db!.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
}
