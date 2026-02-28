import { Schema, model, Document } from 'mongoose';
import { IWorkout } from '../types';

export interface IWorkoutDocument extends IWorkout, Document {}

const workoutSchema = new Schema<IWorkoutDocument>({
  name: String,
  difficulty: String,
  image: String,
  exercices: [
    {
      exercice: { type: Schema.Types.ObjectId, ref: 'exercices' },
      rest: Number,
      sets: [
        {
          weight: Number,
          rep: Number,
        },
      ],
    },
  ],
});

export const Workout = model<IWorkoutDocument>('workouts', workoutSchema);
