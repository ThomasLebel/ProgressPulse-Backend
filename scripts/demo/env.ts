/**
 * À importer EN PREMIER : dotenv ne remplace pas une variable déjà définie, donc le .env
 * ne peut plus apporter la vraie base, la vraie messagerie ni le vrai compte Cloudinary.
 */
process.env.CONNECTION_STRING = '';
process.env.GMAIL_MAIL = '';
process.env.GMAIL_PASSWORD = '';
process.env.CLOUDINARY_CLOUD_NAME = 'demo-progresspulse';
process.env.CLOUDINARY_API_KEY = 'demo-key';
process.env.CLOUDINARY_API_SECRET = 'demo-secret';
