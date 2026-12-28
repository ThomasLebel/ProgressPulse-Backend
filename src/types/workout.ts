import mongoose from 'mongoose';

export interface ISet {
  weight?: number;
  rep?: number;
}

export interface IWorkoutExercise {
  exercice: mongoose.Types.ObjectId;
  rest?: number;
  sets: ISet[];
}

export interface IWorkout {
  name: string;
  difficulty?: string;
  image?: string;
  exercices: IWorkoutExercise[];
}

export interface ICustomSet {
  weight?: number;
  reps?: number;
}

export interface IUserWorkoutExercise {
  exercise: mongoose.Types.ObjectId;
  rest?: number;
  customSets: ICustomSet[];
  /** Pas de charge choisi par l'utilisateur, en kg. Absent : celui de l'exercice. */
  weightStep?: number;
  /** Séances de suite loin de l'objectif actuel. */
  missedCount?: number;
}

export interface IUserWorkout {
  user_id: mongoose.Types.ObjectId;
  name: string;
  image?: string;
  exercises: IUserWorkoutExercise[];
}
