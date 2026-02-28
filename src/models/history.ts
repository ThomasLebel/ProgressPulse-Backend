import { Schema, model, Document } from 'mongoose';
import { IHistory } from '../types';

export interface IHistoryDocument extends IHistory, Document {}

const historySchema = new Schema<IHistoryDocument>({
  user: { type: Schema.Types.ObjectId, ref: 'users' },
  name: String,
  performances: [
    {
      exercise: { type: Schema.Types.ObjectId, ref: 'exercices' },
      sets: [
        {
          weight: Number,
          reps: Number,
          rest: Number,
        },
      ],
    },
  ],
  date: Date,
  note: Number,
  ressenti: String,
  workoutName: String,
  workoutID: { type: Schema.Types.ObjectId, ref: 'userworkouts' },
});

export const History = model<IHistoryDocument>('histories', historySchema);
