import 'dotenv/config';

import express from 'express';
import path from 'path';
import cookieParser from 'cookie-parser';
import cors from 'cors';

import { adminApiHeaders, adminPageHeaders } from './middlewares/adminHeaders';
import { adminNotFound, errorHandler } from './middlewares/errors';
import { requestLogger } from './middlewares/requestLogger';
import { requireAdmin } from './middlewares/requireAdmin';
import { requireTextFields } from './middlewares/requireTextFields';
import adminRouter from './routes/admin';
import indexRouter from './routes/index';
import usersRouter from './routes/users';
import exercisesRouter from './routes/exercises';
import historiesRouter from './routes/histories';
import usersWorkoutsRouter from './routes/usersWorkouts';
import workoutsRouter from './routes/workouts';

const app = express();

app.use(cors());

app.use(requestLogger());
// Avant express.json(), pour couvrir aussi les réponses aux JSON invalides.
app.use('/admin/api', adminApiHeaders);
app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, '../public'), { setHeaders: adminPageHeaders }));

// requireAdmin est appliqué ici, une seule fois : toute route admin est protégée par défaut.
app.use('/admin/api', requireAdmin, adminRouter, adminNotFound);

app.use('/', indexRouter);
app.use(['/users', '/histories', '/usersWorkouts'], requireTextFields);
app.use('/users', usersRouter);
app.use('/exercises', exercisesRouter);
app.use('/histories', historiesRouter);
app.use('/usersWorkouts', usersWorkoutsRouter);
app.use('/workouts', workoutsRouter);

app.use(errorHandler);

export default app;
