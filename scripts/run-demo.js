// Lance le serveur en mode démo (fonctionne même sous Windows, sans variable d'environnement à régler)
process.env.DEMO = '1';
require('../server/index.js');
