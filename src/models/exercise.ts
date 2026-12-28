import { Schema, model, Document } from 'mongoose';
import { IExercise } from '../types';

export interface IExerciseDocument extends IExercise, Document {}

const exerciseSchema = new Schema<IExerciseDocument>({
  name: String,
  muscleGroupe: String,
  description: String,
  image: String,
  imageUrl: String,
  movement: String,
  weightStep: Number,
});

export const Exercise = model<IExerciseDocument>('exercices', exerciseSchema);
