import { Schema, model, Document } from 'mongoose';
import { IUser, IWeightEntry } from '../types';

export interface IUserDocument extends IUser, Document {}

const weightSchema = new Schema<IWeightEntry>({
  weight: Number,
  date: Date,
});

const userSchema = new Schema<IUserDocument>({
  token: String,
  email: String,
  username: String,
  password: String,
  target: {
    weight: Number,
    date: Date,
    objectif: String,
    initialWeight: Number,
  },
  sound: { type: String, default: 'Alarm' },
  weight: { type: [weightSchema], default: [] },
  resetToken: String,
  resetTokenExpiresAt: Date,
  resetTokenAttempts: { type: Number, default: 0 },
  // Activé à la main en base. Aucune route ne doit permettre de le modifier.
  isAdmin: { type: Boolean, default: false },
});

export const User = model<IUserDocument>('users', userSchema);
