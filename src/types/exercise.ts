export interface IExercise {
  name: string;
  muscleGroupe: string;
  description?: string;
  image?: string;
  imageUrl?: string;
  movement?: string;
  /** Augmentation de charge conseillée entre deux paliers, en kg. */
  weightStep?: number;
}
