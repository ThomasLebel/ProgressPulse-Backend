import express, { Request, Response } from 'express';
import { checkBody } from '../modules/checkBody';
import uid2 from 'uid2';
import bcrypt from 'bcrypt';
import { User } from '../models/user';
import crypto from 'crypto';
import nodemailer from 'nodemailer';

const router = express.Router();

router.get('/', function (req: Request, res: Response) {});

// Route pour inscription
router.post('/signup', (req: Request, res: Response) => {
  if (!checkBody(req.body as Record<string, unknown>, ['email', 'username', 'password'])) {
    res.json({ result: false, error: 'Missing or empty fields' });
    return;
  }
  User.findOne({ username: req.body.username }).then((data) => {
    if (data) {
      res.json({ result: false, error: 'Username already used' });
      return;
    } else {
      User.findOne({ email: req.body.email }).then((data) => {
        if (data) {
          res.json({ result: false, error: 'Email already used' });
          return;
        } else {
          const hash = bcrypt.hashSync(req.body.password, 10);
          const newUser = new User({
            token: uid2(32),
            email: req.body.email,
            username: req.body.username,
            password: hash,
          });
          newUser.save().then((data) => {
            res.json({
              result: true,
              userInfos: {
                token: data.token,
                email: data.email,
                username: data.username,
                sound: data.sound,
                weight: data.weight,
                target: data.target,
              },
            });
          });
        }
      });
    }
  });
});

// Route pour connexion
router.post('/signin', (req: Request, res: Response) => {
  if (!checkBody(req.body as Record<string, unknown>, ['email', 'password'])) {
    res.json({ result: false, error: 'Missing or empty fields' });
    return;
  }
  User.findOne({ email: req.body.email }).then((data) => {
    if (data && bcrypt.compareSync(req.body.password, data.password as string)) {
      res.json({
        result: true,
        userInfos: {
          token: data.token,
          email: data.email,
          username: data.username,
          sound: data.sound,
          weight: data.weight,
          target: data.target,
        },
      });
    } else {
      res.json({ result: false, error: 'User not found or wrong password' });
    }
  });
});

// Route pour changer le son
router.put('/changeSound', (req: Request, res: Response) => {
  if (!checkBody(req.body as Record<string, unknown>, ['token', 'newSound'])) {
    res.json({ result: false, error: 'Missing or empty fields' });
    return;
  }
  User.findOne({ token: req.body.token }).then((user) => {
    if (!user) {
      res.json({ result: false, error: 'User not found' });
      return;
    } else {
      user.sound = req.body.newSound;
      user.save().then((userUpdated) => {
        if (userUpdated) {
          res.json({ result: true, soundUpdated: userUpdated.sound });
          return;
        } else {
          res.json({
            result: false,
            error: "Une erreur s'est produite lors de la modification du son",
          });
        }
      });
    }
  });
});

// Route pour changer adresse email
router.put('/changeEmail', async (req: Request, res: Response) => {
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
  user.email = email;
  user.save().then((data) => res.json({ result: true, newEmail: data.email }));
});

// Pour changer de password
router.put('/changePassword', async (req: Request, res: Response) => {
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
  user.save().then(() => res.json({ result: true, error: user }));
});

// Pour changer le username
router.post('/changeUsername', async (req: Request, res: Response) => {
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
  user.save().then((data) => res.json({ result: true, newUsername: data.username }));
});

// Pour ajouter un poids
router.post('/addWeight', async (req: Request, res: Response) => {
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
  user.save().then(() => {
    res.json({ result: true, newWeight });
  });
});

// Route pour ajouter un objectif de poids
router.post('/weightTarget', async (req: Request, res: Response) => {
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
  user.save().then(() => {
    res.json({ result: true, weightTarget });
  });
});

// Route pour demander un changement de mot de passe et envoyer un mail avec un token
router.post('/forgotPassword', (req: Request, res: Response) => {
  const { email } = req.body as { email: string };
  User.find({ email }).then((user) => {
    if (user.length === 0) {
      res.json({ result: false, error: 'User not found with this email' });
    } else {
      const token = crypto.randomBytes(2).toString('hex');
      const hash = bcrypt.hashSync(token, 10);
      user[0].resetToken = hash;
      user[0].save().then(() => {
        const transporter = nodemailer.createTransport({
          service: 'gmail',
          auth: {
            user: process.env.GMAIL_MAIL,
            pass: process.env.GMAIL_PASSWORD,
          },
        });
        const mailOptions = {
          from: 'progress.pulse.app@gmail.com',
          to: email,
          subject: 'Reinitialisation du mot de passe',
          text: `Votre code pour réinitialiser le mot de passe : ${token}`,
        };
        transporter.sendMail(mailOptions, (error, info) => {
          if (error) {
            console.log(error);
            res.json({ result: false, error });
          } else {
            console.log(`Email sent: ${info.response}`);
            res.json({ result: true, message: 'Token envoyé' });
          }
        });
      });
    }
  });
});

// Route pour vérifier le token de l'utilisateur
router.post('/verifyResetToken', (req: Request, res: Response) => {
  const { email, token } = req.body as { email: string; token: string };
  User.findOne({ email }).then((user) => {
    if (!user) {
      res.json({ result: false, error: 'User not found' });
    } else {
      if (bcrypt.compareSync(token, user.resetToken as string)) {
        res.json({ result: true, data: 'Le token est ok' });
      } else {
        res.json({ result: false, data: 'Le token est pas ok' });
      }
    }
  });
});

// Route pour vérifier le token de l'utilisateur et changer le mot de passe
router.post('/changeForgottenPassword', (req: Request, res: Response) => {
  const { email, token, newPassword } = req.body as {
    email: string;
    token: string;
    newPassword: string;
  };
  User.findOne({ email }).then((user) => {
    if (!user) {
      res.json({ result: false, error: 'User not found' });
    } else {
      if (bcrypt.compareSync(token, user.resetToken as string)) {
        user.password = bcrypt.hashSync(newPassword, 10);
        user.resetToken = '';
        user.save().then(() => res.json({ result: true, message: 'Mot de passe modifié' }));
      } else {
        res.json({ result: false, data: 'Le token est pas ok' });
      }
    }
  });
});

export default router;
