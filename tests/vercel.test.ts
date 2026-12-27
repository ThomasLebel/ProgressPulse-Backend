import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import net from 'net';
import request from 'supertest';

let mongod: MongoMemoryServer;
let port: number;
let relay: net.Server;
const sockets = new Set<net.Socket>();

/** Relais vers la base : le couper simule une base injoignable, sans changer de port. */
const openRelay = async () => {
  const target = Number(new URL(mongod.getUri()).port);
  relay = net.createServer((client) => {
    const server = net.connect(target, '127.0.0.1');
    [client, server].forEach((socket) => {
      sockets.add(socket);
      socket.on('error', () => {});
    });
    client.pipe(server).pipe(client);
  });
  await new Promise<void>((resolve) => relay.listen(port ?? 0, '127.0.0.1', resolve));
  port = (relay.address() as net.AddressInfo).port;
};

const cutRelay = async () => {
  const closed = new Promise((resolve) => relay.close(resolve));
  sockets.forEach((socket) => socket.destroy());
  sockets.clear();
  await closed;
};

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await openRelay();
  await cutRelay();
  process.env.CONNECTION_STRING = `mongodb://127.0.0.1:${port}/test`;
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(console, 'log').mockImplementation(() => {});
});

afterAll(async () => {
  await mongoose.disconnect();
  await cutRelay();
  await mongod.stop();
});

it('répond 503 sans la base, partage la tentative et se répare seul', async () => {
  const connect = jest.spyOn(mongoose, 'connect');
  const { default: server } = await import('../src/vercel');
  const get = () => request(server).get('/exercises');

  const failed = await Promise.all([get(), get(), get()]);
  failed.forEach(({ status, body }) => {
    expect(status).toBe(503);
    expect(body).toEqual({ result: false, error: 'Service momentanément indisponible' });
  });
  expect(connect).toHaveBeenCalledTimes(1);

  await openRelay();
  const repaired = await Promise.all([get(), get(), get()]);
  repaired.forEach(({ body }) => expect(body).toEqual({ result: true, data: [] }));
  expect(connect).toHaveBeenCalledTimes(2);

  // L'adresse du client vient de Vercel : le compteur de connexion doit la distinguer.
  const { default: app } = await import('../src/app');
  expect(app.enabled('trust proxy')).toBe(true);

  // Coupure après une connexion réussie : le même client se reconnecte.
  await cutRelay();
  while (mongoose.connection.readyState === mongoose.ConnectionStates.connected) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  const status = get().then((res) => res.status);
  await new Promise((resolve) => setTimeout(resolve, 1000));
  await openRelay();
  expect(await status).toBe(200);
  expect(connect).toHaveBeenCalledTimes(2);
}, 60_000);

it('app.ts seul ne se connecte pas', async () => {
  await mongoose.disconnect();
  const connect = jest.spyOn(mongoose, 'connect').mockClear();
  await import('../src/app');
  expect(connect).not.toHaveBeenCalled();
});
