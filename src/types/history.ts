import mongoose from 'mongoose';

export interface IPerformanceSet {
  weight?: number;
  reps?: number;
  rest?: number;
}

export interface IPerformance {
  exercise: mongoose.Types.ObjectId;
  sets: IPerformanceSet[];
}

export interface IHistory {
  user: mongoose.Types.ObjectId;
  name?: string;
  performances: IPerformance[];
  date?: Date;
  note?: number;
  ressenti?: string;
  workoutName?: string;
  workoutID?: mongoose.Types.ObjectId;
}
