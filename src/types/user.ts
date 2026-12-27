export interface IWeightEntry {
  weight: number;
  date: Date;
}

export interface IUserTarget {
  weight?: number;
  date?: Date;
  objectif?: string;
  initialWeight?: number;
}

export interface IUser {
  token: string;
  email: string;
  username: string;
  password: string;
  target?: IUserTarget;
  sound: string;
  weight: IWeightEntry[];
  resetToken?: string;
  resetTokenExpiresAt?: Date;
  resetTokenAttempts?: number;
  isAdmin?: boolean;
}
