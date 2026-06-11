# Smart Home Dashboard

Interface web pour afficher l'état des capteurs connectés au Raspberry Pi.

## Installation

1. Installer Node.js sur votre ordinateur (ou directement sur le Raspberry Pi si vous souhaitez exécuter le serveur dessus).

2. Dans le dossier du projet :
   ```
   npm install
   ```

## Démarrage

1. Démarrer le serveur :
   ```
   npm start
   ```

2. Ouvrir le navigateur sur l'adresse du serveur :
   - Sur le même PC : `http://localhost:3000`
   - Sur un smartphone ou autre appareil : `http://<IP-du-Pi-ou-PC>:3000`

> Important : ne pas ouvrir `index.html` en `file://`. Le serveur doit être actif pour que la PWA et l'API fonctionnent correctement.

## Connexion avec Raspberry Pi

Ce projet est prêt pour un Raspberry Pi avec ou sans capteurs connectés. Le serveur peut démarrer sur le Pi et fournir l’interface à votre téléphone, même si les capteurs ne sont pas encore branchés.

### Si vous voulez juste connecter le Raspberry Pi pour l’instant

1. Copier le projet sur le Raspberry Pi.
2. Installer Node.js et npm :
   ```bash
   sudo apt update
   sudo apt install -y nodejs npm
   ```
3. Installer les dépendances de base :
   ```bash
   npm install
   ```
4. Lancer le serveur sur le Raspberry Pi :
   ```bash
   npm start
   ```
5. Sur votre téléphone ou autre appareil du même réseau Wi-Fi, ouvrir l’adresse du Pi :
   ```
   http://<IP-du-Pi>:3000
   ```
6. Dans l'application, ouvrez le panneau de configuration et mettez `piHost` sur l’IP de votre Pi et `piPort` sur `3000`.

> À ce stade, l’application affichera des données simulées si les capteurs ne sont pas branchés.

### Quand vous serez prêt à ajouter les capteurs

1. Installer les dépendances supplémentaires pour les capteurs :
   ```bash
   npm install rpi-gpio node-dht-sensor mcp3008
   ```
2. Brancher les capteurs :
   - LED : GPIO 17
   - PIR (mouvement) : GPIO 18
   - DHT11 : GPIO 4
   - MQ (gaz) via MCP3008 ADC channel 0
   - LDR (lumière) via MCP3008 ADC channel 1

3. Redémarrer le serveur sur le Pi :
   ```bash
   npm start
   ```

4. L’application utilisera alors les lectures matérielles lorsque les bibliothèques et le matériel seront disponibles.

### Ce que cela fait

- La LED sera commandée par GPIO 17.
- Le capteur PIR lira le mouvement sur GPIO 18.
- Le capteur DHT11 pourra retourner la température et l'humidité sur GPIO 4.
- Les capteurs gaz et lumière sont prévus pour un ADC MCP3008 ; si vous utilisez un MCP3008 ils seront lus automatiquement.

### Remarques

- Assurez-vous que le Raspberry Pi et votre téléphone sont sur le même réseau Wi-Fi.
- Si les bibliothèques matérielles ne sont pas installées ou si vous n'êtes pas sur un Raspberry Pi, l'application basculera automatiquement en mode simulation.
- Pour un usage PWA, utilisez Chrome / Edge sur Android et ajoutez à l'écran d'accueil pour un comportement proche d'une app native.
