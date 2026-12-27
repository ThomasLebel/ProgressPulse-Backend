import { Schema, model } from 'mongoose';

export interface ISigninAttempt {
  _id: string;
  count: number;
  expiresAt: Date;
}

const signinAttemptSchema = new Schema<ISigninAttempt>({
  _id: String,
  count: Number,
  // Index TTL : Mongo supprime le compteur une fois la date passée.
  expiresAt: { type: Date, expires: 0 },
});

export const SigninAttempt = model<ISigninAttempt>('signinattempts', signinAttemptSchema);
