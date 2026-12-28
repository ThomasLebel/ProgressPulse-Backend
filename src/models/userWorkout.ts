import { Schema, model, Document } from 'mongoose';
import { IUserWorkout } from '../types';

export interface IUserWorkoutDocument extends IUserWorkout, Document {}

const userWorkoutSchema = new Schema<IUserWorkoutDocument>({
  user_id: { type: Schema.Types.ObjectId, ref: 'users' },
  name: String,
  image: String,
  exercises: [
    {
      exercise: { type: Schema.Types.ObjectId, ref: 'exercices' },
      rest: Number,
      customSets: [
        {
          weight: Number,
          reps: Number,
        },
      ],
      weightStep: Number,
      missedCount: Number,
    },
  ],
});

export const UserWorkout = model<IUserWorkoutDocument>('userworkouts', userWorkoutSchema);
