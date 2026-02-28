import 'dotenv/config';
import './models/connection';

import express from 'express';
import path from 'path';
import cookieParser from 'cookie-parser';
import logger from 'morgan';
import cors from 'cors';

import indexRouter from './routes/index';
import usersRouter from './routes/users';
import exercisesRouter from './routes/exercises';
import historiesRouter from './routes/histories';
import usersWorkoutsRouter from './routes/usersWorkouts';
import workoutsRouter from './routes/workouts';

const app = express();

app.use(cors());

app.use(logger('dev'));
app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, '../public')));

app.use('/', indexRouter);
app.use('/users', usersRouter);
app.use('/exercises', exercisesRouter);
app.use('/histories', historiesRouter);
app.use('/usersWorkouts', usersWorkoutsRouter);
app.use('/workouts', workoutsRouter);

export default app;
