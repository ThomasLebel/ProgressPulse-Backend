import bcrypt from 'bcrypt';
import express from 'express';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app';
import { requireAdmin } from '../src/middlewares/requireAdmin';
import { Exercise } from '../src/models/exercise';
import { User } from '../src/models/user';
import adminRouter from '../src/routes/admin';
import { signParams } from '../src/modules/cloudinary';
import * as db from './helpers/dbSetup';

const ADMIN_TOKEN = 'admin-token';
const USER_TOKEN = 'user-token';
const SECRET = 'secret-a-ne-jamais-montrer';
const IMAGE_URL = 'https://res.cloudinary.com/test-cloud/image/upload/v123/exercises/abc.gif';
const UNKNOWN_ID = '0123456789abcdef01234567';

type Method = 'get' | 'post' | 'put';
const ROUTES: [Method, string][] = [
  ['get', '/admin/api/me'],
  ['post', '/admin/api/exercises'],
  ['put', `/admin/api/exercises/${UNKNOWN_ID}`],
  ['post', '/admin/api/upload-signature'],
  ['get', '/admin/api/route-inconnue'],
];

const send = (method: Method, url: string, body?: object, token = ADMIN_TOKEN) =>
  request(app)[method](url).set('Authorization', `Bearer ${token}`).send(body);
const create = (body: object) => send('post', '/admin/api/exercises', body);
const update = (id: unknown, body: object) => send('put', `/admin/api/exercises/${id}`, body);

function setCloudinaryEnv() {
  process.env.CLOUDINARY_CLOUD_NAME = 'test-cloud';
  process.env.CLOUDINARY_API_KEY = 'test-key';
  process.env.CLOUDINARY_API_SECRET = SECRET;
}

beforeAll(async () => {
  await db.connect();
  await User.create([
    { token: ADMIN_TOKEN, email: 'admin@test.com', username: 'admin', isAdmin: true },
    { token: USER_TOKEN, email: 'user@test.com', username: 'user' },
  ]);
  // Écrits sans Mongoose, pour obtenir des valeurs qu'il aurait converties.
  await User.collection.insertMany([
    { token: 'text-token', username: 'texte', isAdmin: 'true' },
    { token: 'old-token', username: 'ancien' },
    { token: '', username: 'vide', isAdmin: true },
  ] as never[]);
});

beforeEach(setCloudinaryEnv);
afterEach(() => jest.restoreAllMocks());
afterAll(() => db.disconnect());

describe('accès', () => {
  it('couvre toutes les routes du routeur', () => {
    const layers = adminRouter.stack.filter((layer) => layer.route);
    expect(layers).toHaveLength(ROUTES.length - 1);
  });

  describe.each(ROUTES)('%s %s', (method, url) => {
    it('refuse sans en-tête, même avec le token dans l’URL, le corps ou un cookie', async () => {
      const res = await request(app)
        [method](`${url}?token=${ADMIN_TOKEN}`)
        .set('Cookie', `token=${ADMIN_TOKEN}`)
        .send({ token: ADMIN_TOKEN });
      expect(res.status).toBe(401);
      expect(res.body).toEqual({ result: false, error: expect.any(String) });
      expect(res.headers['cache-control']).toBe('no-store');
    });

    it.each([
      ['token inconnu', 'Bearer inconnu'],
      ['token vide', 'Bearer '],
      ['token vide sans espace', 'Bearer'],
      ['schéma absent', ADMIN_TOKEN],
      ['autre schéma', `Basic ${ADMIN_TOKEN}`],
      ['deux tokens', `Bearer ${ADMIN_TOKEN} ${USER_TOKEN}`],
      ['objet Mongo', 'Bearer {"$ne":null}'],
    ])('401 : %s', async (_label, header) => {
      const res = await request(app)[method](url).set('Authorization', header);
      expect(res.status).toBe(401);
    });

    it.each([USER_TOKEN, 'text-token', 'old-token'])('403 sans isAdmin : %s', async (token) => {
      const res = await send(method, url, {}, token);
      expect(res.status).toBe(403);
      expect(res.body).toEqual({ result: false, error: expect.any(String) });
    });
  });

  it('relit isAdmin à chaque requête', async () => {
    await User.create({ token: 'temp-token', username: 'temp', isAdmin: true });
    expect((await send('get', '/admin/api/me', undefined, 'temp-token')).status).toBe(200);
    await User.updateOne({ token: 'temp-token' }, { isAdmin: false });
    expect((await send('get', '/admin/api/me', undefined, 'temp-token')).status).toBe(403);
  });

  it('protège aussi les variantes de l’URL', async () => {
    for (const url of ['/ADMIN/API/me', '/admin/api/me/', '/admin//api/me', '//admin/api/me']) {
      const res = await request(app).get(url);
      expect([401, 404]).toContain(res.status);
    }
  });

  it('GET /me retourne seulement le nom', async () => {
    const res = await send('get', '/admin/api/me');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ result: true, username: 'admin' });
  });

  it('404 en JSON sur une route inconnue', async () => {
    const res = await send('get', '/admin/api/route-inconnue');
    expect(res.status).toBe(404);
    expect(res.body.result).toBe(false);
  });
});

describe('création', () => {
  it('crée un exercice et l’expose dans GET /exercises', async () => {
    const fields = {
      name: '  Développé test ',
      muscleGroupe: 'Pectoraux',
      description: 'Pousser.',
      imageUrl: IMAGE_URL,
      movement: 'Développé  Couché !',
    };
    const res = await create(fields);
    expect(res.status).toBe(201);
    const expected = { ...fields, name: 'Développé test', movement: 'developpe-couche' };
    expect(res.body).toEqual({ result: true, exercise: expect.objectContaining(expected) });

    const all = await request(app).get('/exercises');
    expect(all.body).toEqual({
      result: true,
      data: expect.arrayContaining([expect.objectContaining(expected)]),
    });
  });

  it('laisse absents les champs vides et ignore les champs interdits', async () => {
    const res = await create({
      name: 'Minimal',
      muscleGroupe: 'Dos',
      description: '',
      movement: '  ',
      _id: UNKNOWN_ID,
      image: 'pirate',
      isAdmin: true,
      $set: { image: 'pirate' },
    });
    expect(res.status).toBe(201);
    const stored = await Exercise.findById(res.body.exercise._id).lean();
    expect(Object.keys(stored!).sort()).toEqual(['__v', '_id', 'muscleGroupe', 'name']);
    expect(res.body.exercise._id).not.toBe(UNKNOWN_ID);
  });

  it.each([
    ['corps vide', {}],
    ['tableau', [{ name: 'A', muscleGroupe: 'Dos' }]],
    ['nom absent', { muscleGroupe: 'Dos' }],
    ['nom blanc', { name: '  ', muscleGroupe: 'Dos' }],
    ['muscle absent', { name: 'A' }],
    ['muscle inconnu', { name: 'A', muscleGroupe: 'epaules' }],
    ['nom objet', { name: { $gt: '' }, muscleGroupe: 'Dos' }],
    ['nom nombre', { name: 12, muscleGroupe: 'Dos' }],
    ['description null', { name: 'A', muscleGroupe: 'Dos', description: null }],
    ['nom trop long', { name: 'a'.repeat(101), muscleGroupe: 'Dos' }],
    ['description trop longue', { name: 'A', muscleGroupe: 'Dos', description: 'a'.repeat(5001) }],
    ['groupe sans lettre', { name: 'A', muscleGroupe: 'Dos', movement: '!!!' }],
  ])('400 : %s', async (_label, body) => {
    const count = await Exercise.countDocuments();
    const res = await create(body);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ result: false, error: expect.any(String) });
    expect(await Exercise.countDocuments()).toBe(count);
  });

  it.each([
    'http://res.cloudinary.com/test-cloud/image/upload/v1/a.gif',
    'https://res.cloudinary.com.evil.com/test-cloud/image/upload/v1/a.gif',
    'https://evil.com/res.cloudinary.com/test-cloud/image/upload/v1/a.gif',
    'https://res.cloudinary.com@evil.com/test-cloud/image/upload/v1/a.gif',
    'https://user:pass@res.cloudinary.com/test-cloud/image/upload/v1/a.gif',
    'https://res.cloudinary.com:8443/test-cloud/image/upload/v1/a.gif',
    'https://res.cloudinary.com:443/test-cloud/image/upload/v1/a.gif',
    'https://res.cloudinary.com/autre-cloud/image/upload/v1/a.gif',
    'https://res.cloudinary.com/test-cloud/image/upload/../../../autre/image/upload/a.gif',
    'https://res.cloudinary.com/test-cloud/image/upload/%2e%2e/%2e%2e/a.gif',
    'https://res.cloudinary.com/test-cloud/image/upload/%2e%2e%2fa.gif',
    'https://res.cloudinary.com\\test-cloud\\image\\upload\\v1\\a.gif',
    'https://res.cloudinary.com/test-cloud/raw/upload/v1/a.gif',
    'https://res.cloudinary.com/test-cloud/image/fetch/https://evil.com/a.gif',
    'https://res.cloudinary.com/test-cloud/image/upload/v1/a.svg',
    'https://res.cloudinary.com/test-cloud/image/upload/v1/a.svg?x=.gif',
    'https://res.cloudinary.com/test-cloud/image/upload/v1/a.svg#.gif',
    'https://res.cloudinary.com/test-cloud/image/upload/.gif',
    'https://res.cloudinary.com/test-cloud/image/upload/exercises/sans-version.gif',
    'https://res.cloudinary.com/test-cloud/image/upload/w_10/v1/a.gif',
    'https://res.cloudinary.com/test-cloud/image/upload/v/a.gif',
    'https://res.cloudinary.com/test-cloud/image/upload/v1/"><script>.gif',
    'javascript:alert(1)//.gif',
    'data:image/gif;base64,R0lGOD.gif',
    'a.gif',
  ])('refuse l’URL %s', async (imageUrl) => {
    const res = await create({ name: 'A', muscleGroupe: 'Dos', imageUrl });
    expect(res.status).toBe(400);
  });

  it('accepte un WebP', async () => {
    const imageUrl = IMAGE_URL.replace('.gif', '.webp');
    expect((await create({ name: 'A', muscleGroupe: 'Dos', imageUrl })).status).toBe(201);
  });
});

describe('modification', () => {
  const original = {
    name: 'Squat',
    muscleGroupe: 'Quadriceps',
    description: 'Descendre.',
    image: 'squat',
    imageUrl: IMAGE_URL,
    movement: 'squat',
  };

  it('ne change que les champs envoyés et jamais image ni _id', async () => {
    const { _id } = await Exercise.create(original);
    const res = await update(_id, { name: 'Squat barre', image: 'pirate', _id: UNKNOWN_ID });
    expect(res.status).toBe(200);
    expect(res.body.exercise).toMatchObject({ ...original, name: 'Squat barre', _id: `${_id}` });
  });

  it('une chaîne vide efface description, imageUrl et movement', async () => {
    const { _id } = await Exercise.create(original);
    const res = await update(_id, { description: '', imageUrl: '', movement: '' });
    expect(res.status).toBe(200);
    const stored = await Exercise.findById(_id).lean();
    expect(Object.keys(stored!).sort()).toEqual(['__v', '_id', 'image', 'muscleGroupe', 'name']);
  });

  it('accepte un corps sans champ connu, sans rien changer', async () => {
    const { _id } = await Exercise.create(original);
    const res = await update(_id, { image: 'pirate' });
    expect(res.status).toBe(200);
    expect(res.body.exercise).toMatchObject(original);
  });

  it.each([{ name: '' }, { muscleGroupe: '' }, { movement: { $gt: '' } }, { imageUrl: 'x' }])(
    '400 : %j',
    async (body) => {
      const { _id } = await Exercise.create(original);
      expect((await update(_id, body)).status).toBe(400);
      expect(await Exercise.findById(_id).lean()).toMatchObject(original);
    },
  );

  it.each([UNKNOWN_ID, 'abc', 'douze-lettre', '%7B%22$ne%22:1%7D'])('404 : %s', async (id) => {
    const res = await update(id, { name: 'A' });
    expect(res.status).toBe(404);
    expect(res.body.result).toBe(false);
  });
});

describe('erreurs', () => {
  it.each([
    ['JSON invalide', '{"name":', 400],
    ['corps trop gros', JSON.stringify({ name: 'a'.repeat(200_000) }), 413],
  ])('%s : réponse JSON sans trace', async (_label, body, status) => {
    const res = await request(app)
      .post('/admin/api/exercises')
      .set('Authorization', `Bearer ${ADMIN_TOKEN}`)
      .set('Content-Type', 'application/json')
      .send(body);
    expect(res.status).toBe(status);
    expect(res.body).toEqual({ result: false, error: expect.any(String) });
    expect(res.text).not.toMatch(/node_modules|\.ts|SyntaxError/);
  });

  it('identifiant mal encodé : 400 en JSON', async () => {
    const res = await send('put', '/admin/api/exercises/%E0%A4%A', {});
    expect(res.status).toBe(400);
    expect(res.body.result).toBe(false);
  });

  it('panne de la base : 500 en JSON sans détail', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(Exercise, 'create').mockRejectedValueOnce(new Error('détail interne'));
    const res = await create({ name: 'A', muscleGroupe: 'Dos' });
    expect(res.status).toBe(500);
    expect(res.text).not.toContain('détail interne');

    jest.spyOn(User, 'findOne').mockImplementationOnce(() => {
      throw new Error('détail interne');
    });
    expect((await send('get', '/admin/api/me')).status).toBe(500);
  });
});

describe('signature Cloudinary', () => {
  // Exemples de https://cloudinary.com/documentation/authentication_signatures
  it('reproduit les exemples de la documentation', () => {
    const params = {
      timestamp: '1315060510',
      public_id: 'sample_image',
      eager: 'w_400,h_300,c_pad|w_260,h_200,c_crop',
    };
    const expected = 'bfd09f95f331f558cbd1320e67aa8d488770583e';
    expect(signParams(params, 'abcd')).toBe(expected);
    const unsigned = { file: 'x', cloud_name: 'x', resource_type: 'x', api_key: 'x' };
    expect(signParams({ ...params, ...unsigned }, 'abcd')).toBe(expected);
    expect(signParams({ timestamp: '1315060510' }, 'abcd')).toBe(
      'a21ad0f63beb4de2e5575204b79ab90bffb02c10',
    );
  });

  it('retourne les champs du contrat, sans le secret ni choix du client', async () => {
    const logged = jest.spyOn(console, 'log');
    const res = await send('post', '/admin/api/upload-signature', { public_id: 'pirate' });
    expect(res.status).toBe(200);
    const { fields } = res.body;
    expect(res.body).toEqual({
      result: true,
      uploadUrl: 'https://api.cloudinary.com/v1_1/test-cloud/image/upload',
      fields: {
        api_key: 'test-key',
        allowed_formats: 'gif,webp',
        overwrite: 'false',
        public_id: expect.stringMatching(/^exercises\/[0-9a-f-]{36}$/),
        timestamp: expect.stringMatching(/^\d{10}$/),
        signature: expect.any(String),
      },
    });
    const { signature, ...params } = fields;
    expect(signature).toBe(signParams(params, SECRET));
    expect(res.text).not.toContain(SECRET);
    expect(JSON.stringify(logged.mock.calls)).not.toContain(SECRET);

    const second = await send('post', '/admin/api/upload-signature');
    expect(second.body.fields.public_id).not.toBe(fields.public_id);
  });

  it.each(['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'])(
    '503 sans %s',
    async (name) => {
      delete process.env[name];
      expect((await send('post', '/admin/api/upload-signature')).status).toBe(503);
      const res = await create({ name: 'A', muscleGroupe: 'Dos', imageUrl: IMAGE_URL });
      expect(res.status).toBe(503);
      expect((await create({ name: 'A', muscleGroupe: 'Dos' })).status).toBe(201);
    },
  );
});

describe('isAdmin ne peut pas être obtenu par l’API', () => {
  const password = 'motdepasse';
  const injected = { isAdmin: true, $set: { isAdmin: true }, 'target.isAdmin': true };

  it('par aucune route utilisateur, qui ne l’exposent pas non plus', async () => {
    const email = 'pirate@test.com';
    const signup = await request(app)
      .post('/users/signup')
      .send({ email, username: 'pirate', password, ...injected });
    expect(signup.body.result).toBe(true);
    const { token } = signup.body.userInfos;

    const calls: [Method, string, object][] = [
      ['post', '/users/signin', { email, password }],
      ['put', '/users/changeSound', { token, newSound: 'Gong' }],
      ['put', '/users/changeEmail', { token, email, password }],
      ['post', '/users/changeUsername', { token, email, password, username: 'pirate2' }],
      ['post', '/users/addWeight', { token, weight: 80 }],
      [
        'post',
        '/users/weightTarget',
        { token, weight: 70, date: '2027-01-01', objectif: 'perte', initialWeight: 80 },
      ],
      ['put', '/users/changePassword', { token, email, password, newPassword: 'nouveau' }],
    ];
    const responses = [signup];
    for (const [method, url, body] of calls) {
      const res = await request(app)[method](url).send({ ...body, ...injected });
      expect([url, res.body.result]).toEqual([url, true]);
      responses.push(res);
    }
    responses.forEach((res) => expect(res.text).not.toMatch(/isAdmin|\$2b\$/));

    const stored = await User.collection.findOne({ email });
    expect(stored?.isAdmin).toBe(false);
    expect((await send('get', '/admin/api/me', undefined, token)).status).toBe(403);
  });

  it('PUT /users/changePassword ne retourne que le résultat', async () => {
    const hash = bcrypt.hashSync(password, 10);
    await User.create({ token: 'pw-token', email: 'pw@test.com', username: 'pw', password: hash });
    const res = await request(app)
      .put('/users/changePassword')
      .send({ token: 'pw-token', email: 'pw@test.com', password, newPassword: 'autre' });
    expect(res.body).toEqual({ result: true });
  });
});

describe('page /admin', () => {
  it.each(['/admin/', '//admin/', '/%61dmin/', '/admin/main.js'])(
    'sert %s avec les en-têtes de sécurité',
    async (url) => {
      const res = await request(app).get(url);
      expect(res.status).toBe(200);
      const csp = res.headers['content-security-policy'];
      expect(csp).toContain("default-src 'self'");
      expect(csp).toContain("frame-ancestors 'none'");
      expect(csp).not.toContain('unsafe');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['referrer-policy']).toBe('no-referrer');
    },
  );

  it('GET /admin redirige vers la page', async () => {
    const res = await request(app).get('/admin').redirects(1);
    expect(res.text).toContain('login-form');
  });
});

it('le middleware protège une route ajoutée plus tard', async () => {
  const other = express();
  other.use('/admin/api', requireAdmin, (_req, res) => void res.json({ result: true }));
  expect((await request(other).delete('/admin/api/nouvelle')).status).toBe(401);
  expect(mongoose.connection.readyState).toBe(1);
});
