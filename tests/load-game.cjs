'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Follow the offline build's load order, stopping just before DOM initialisation.
module.exports = function loadGame() {
  const game = vm.createContext({});
  const root = path.resolve(__dirname, '..');
  const scripts = fs.readFileSync(path.join(root, 'PLAY3.html'), 'utf8');
  for (const [, file] of scripts.matchAll(/<script src="(src\/.+?\.js)"><\/script>/g)) {
    if (file === 'src/main.js') break;
    vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), game, { filename: file });
  }
  return game;
};
