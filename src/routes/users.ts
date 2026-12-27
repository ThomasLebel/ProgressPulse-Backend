/// <reference path="../types/uid2.d.ts" />
import express, { Request, Response } from 'express';
import { asyncHandler } from '../middlewares/errors';
import { checkBody } from '../modules/checkBody';
import { createResetCode, findUserByResetCode } from '../modules/resetCode';
import { forgetSigninAttempt, getSigninWait } from '../modules/signinLimit';
import uid2 from 'uid2';
import bcrypt from 'bcrypt';
import { IUserDocument, User } from '../models/user';
import nodemailer from 'nodemailer';

const router = express.Router();

/** Informations envoyées à l'app après l'inscription ou la connexion. */
function getUserInfos({ token, email, username, sound, weight, target }: IUserDocument) {
  return { token, email, username, sound, weight, target };
}

router.get('/', (req: Request, res: Response) => {
  res.json({ result: true });
});

// Route pour inscription
router.post(
  '/signup',
  asyncHandler(async (req: Request, res: Response) => {
    if (!checkBody(req.body as Record<string, unknown>, ['email', 'username', 'password'])) {
      res.json({ result: false, error: 'Missing or empty fields' });
      return;
    }
    const { email, username, password } = req.body as Record<string, string>;
    if (await User.findOne({ username })) {
      res.json({ result: false, error: 'Username already used' });
      return;
    }
    if (await User.findOne({ email })) {
      res.json({ result: false, error: 'Email already used' });
      return;
    }
    const newUser = new User({
      token: uid2(32),
      email,
      username,
      password: bcrypt.hashSync(password as string, 10),
    });
    await newUser.save();
    res.json({ result: true, userInfos: getUserInfos(newUser) });
  }),
);

// Route pour connexion
router.post(
  '/signin',
  asyncHandler(async (req: Request, res: Response) => {
    if (!checkBody(req.body as Record<string, unknown>, ['email', 'password'])) {
      res.json({ result: false, error: 'Missing or empty fields' });
      return;
    }
    const { email, password } = req.body as { email: string; password: string };
    const ip = req.ip ?? '';
    const waitSeconds = await getSigninWait(ip, email);
    if (waitSeconds > 0) {
      const minutes = Math.ceil(waitSeconds / 60);
      res
        .status(429)
        .set('Retry-After', String(waitSeconds))
        .json({ result: false, error: `Trop d’essais. Réessaie dans ${minutes} min.` });
      return;
    }
    const user = await User.findOne({ email });
    if (!user || !bcrypt.compareSync(password, user.password)) {
      res.json({ result: false, error: 'User not found or wrong password' });
      return;
    }
    await forgetSigninAttempt(ip, email);
    res.json({ result: true, userInfos: getUserInfos(user) });
  }),
);

// Route pour changer le son
router.put(
  '/changeSound',
  asyncHandler(async (req: Request, res: Response) => {
    if (!checkBody(req.body as Record<string, unknown>, ['token', 'newSound'])) {
      res.json({ result: false, error: 'Missing or empty fields' });
      return;
    }
    const { token, newSound } = req.body as { token: string; newSound: string };
    const user = await User.findOne({ token });
    if (!user) {
      res.json({ result: false, error: 'User not found' });
      return;
    }
    user.sound = newSound;
    await user.save();
    res.json({ result: true, soundUpdated: user.sound });
  }),
);

// Route pour changer adresse email
router.put(
  '/changeEmail',
  asyncHandler(async (req: Request, res: Response) => {
    const { email, password, token } = req.body as {
      email: string;
      password: string;
      token: string;
    };
    if (!email || !password || !token) {
      res.json({ result: false, error: 'Missing or empty fields' });
      return;
    }
    const user = await User.findOne({ token });
    if (!user) {
      res.json({ result: false, error: 'User not found' });
      return;
    }
    if (!bcrypt.compareSync(password, user.password as string)) {
      res.json({ result: false, error: 'Password invalid' });
      return;
    }
    if (await User.findOne({ email, _id: { $ne: user._id } })) {
      res.json({ result: false, error: 'Email already used' });
      return;
    }
    user.email = email;
    await user.save();
    res.json({ result: true, newEmail: user.email });
  }),
);

// Pour changer de password
router.put(
  '/changePassword',
  asyncHandler(async (req: Request, res: Response) => {
    const { email, password, token, newPassword } = req.body as {
      email: string;
      password: string;
      token: string;
      newPassword: string;
    };
    if (!email || !password || !token || !newPassword) {
      res.json({ result: false, error: 'Missing or empty fields' });
      return;
    }
    const user = await User.findOne({ token });
    if (!user) {
      res.json({ result: false, error: 'User not found' });
      return;
    }
    if (!bcrypt.compareSync(password, user.password as string)) {
      res.json({ result: false, error: 'Password invalid' });
      return;
    }
    if (bcrypt.compareSync(newPassword, user.password as string)) {
      res.json({ result: false, error: 'Password has not changed' });
      return;
    }
    user.password = bcrypt.hashSync(newPassword, 10);
    await user.save();
    res.json({ result: true });
  }),
);

// Pour changer le username
router.post(
  '/changeUsername',
  asyncHandler(async (req: Request, res: Response) => {
    const { email, password, token, username } = req.body as {
      email: string;
      password: string;
      token: string;
      username: string;
    };
    if (!email || !password || !token || !username) {
      res.json({ result: false, error: 'Missing or empty fields' });
      return;
    }
    const user = await User.findOne({ token });
    if (!user) {
      res.json({ result: false, error: 'User not found' });
      return;
    }
    if (!bcrypt.compareSync(password, user.password as string)) {
      res.json({ result: false, error: 'Password invalid' });
      return;
    }
    if (username === user.username) {
      res.json({ result: false, error: 'Username has not changed' });
      return;
    }
    const usernameList = await User.findOne({ username });
    if (usernameList) {
      res.json({ result: false, error: 'Username already used' });
      return;
    }
    user.username = username;
    await user.save();
    res.json({ result: true, newUsername: user.username });
  }),
);

// Pour ajouter un poids
router.post(
  '/addWeight',
  asyncHandler(async (req: Request, res: Response) => {
    let { weight, token } = req.body as { weight: unknown; token: string };
    if (!weight || !token) {
      res.json({ result: false, error: 'Missing or empty fields' });
      return;
    }
    const user = await User.findOne({ token });

    const weightNum = parseFloat(weight!.toString().replace(',', '.'));
    if (isNaN(weightNum)) {
      res.json({ result: false, error: 'Invalid weight value' });
      return;
    }

    if (!user) {
      res.json({ result: false, error: 'User not founds' });
      return;
    }

    const newWeight = {
      weight: weightNum,
      date: new Date(),
    };
    user.weight.push(newWeight);
    await user.save();
    res.json({ result: true, newWeight });
  }),
);

// Route pour ajouter un objectif de poids
router.post(
  '/weightTarget',
  asyncHandler(async (req: Request, res: Response) => {
    let { token, weight, date, objectif, initialWeight } = req.body as {
      token: string;
      weight: unknown;
      date: string;
      objectif: string;
      initialWeight: unknown;
    };
    if (!token || !weight || !date || !objectif || !initialWeight) {
      res.json({ result: false, error: 'Missing or empty fields' });
      return;
    }

    const weightNum = parseFloat(weight!.toString().replace(',', '.'));
    if (isNaN(weightNum)) {
      res.json({ result: false, error: 'Invalid weight value' });
      return;
    }

    const initialWeightNum = parseFloat(initialWeight!.toString().replace(',', '.'));
    if (isNaN(initialWeightNum)) {
      res.json({ result: false, error: 'Invalid initial weight value' });
      return;
    }

    const user = await User.findOne({ token });

    if (!user) {
      res.json({ result: false, error: 'User not found' });
      return;
    }

    const weightTarget = {
      weight: weightNum,
      date: new Date(date),
      objectif,
      initialWeight: initialWeightNum,
    };
    user.target = weightTarget;
    user.weight.push({ weight: initialWeightNum, date: new Date() });
    await user.save();
    res.json({ result: true, weightTarget });
  }),
);

// Route pour demander un changement de mot de passe et envoyer un mail avec un code
router.post(
  '/forgotPassword',
  asyncHandler(async (req: Request, res: Response) => {
    const { email } = req.body as { email: unknown };
    const user = typeof email === 'string' ? await User.findOne({ email }) : null;
    if (!user) {
      res.json({ result: false, error: 'User not found with this email' });
      return;
    }

    const code = await createResetCode(user);
    const transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: process.env.GMAIL_MAIL,
        pass: process.env.GMAIL_PASSWORD,
      },
    });
    const mailOptions = {
      from: 'progress.pulse.app@gmail.com',
      to: user.email,
      subject: 'Reinitialisation du mot de passe',
      text: `Votre code pour réinitialiser le mot de passe : ${code}\nIl est valable 15 minutes.`,
    };
    try {
      await transporter.sendMail(mailOptions);
    } catch (error) {
      // Le code seulement : le message peut contenir l'adresse du destinataire.
      console.error('Email not sent:', (error as { code?: string }).code);
      res.json({ result: false, error: "L'email n'a pas pu être envoyé" });
      return;
    }
    res.json({ result: true, message: 'Token envoyé' });
  }),
);

// Route pour vérifier le code reçu par mail
router.post(
  '/verifyResetToken',
  asyncHandler(async (req: Request, res: Response) => {
    const { email, token } = req.body as { email: unknown; token: unknown };
    const user = await findUserByResetCode(email, token);
    if (user) {
      res.json({ result: true, data: 'Le token est ok' });
    } else {
      res.json({ result: false, data: 'Le token est pas ok' });
    }
  }),
);

// Route pour vérifier le code et changer le mot de passe
router.post(
  '/changeForgottenPassword',
  asyncHandler(async (req: Request, res: Response) => {
    const { email, token, newPassword } = req.body as {
      email: unknown;
      token: unknown;
      newPassword: unknown;
    };
    if (typeof newPassword !== 'string' || !newPassword) {
      res.json({ result: false, error: 'Missing or empty fields' });
      return;
    }
    const user = await findUserByResetCode(email, token);
    if (!user) {
      res.json({ result: false, data: 'Le token est pas ok' });
      return;
    }
    user.password = bcrypt.hashSync(newPassword, 10);
    // Déconnecte les appareils qui utilisaient l'ancien token.
    user.token = uid2(32);
    user.resetToken = '';
    user.resetTokenExpiresAt = undefined;
    await user.save();
    res.json({ result: true, message: 'Mot de passe modifié' });
  }),
);

export default router;
