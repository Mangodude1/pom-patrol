#!/bin/sh
cat dev/parts/world-dev/src/*.js > dev/parts/world.js
node -e "new Function(require('fs').readFileSync('dev/parts/world.js','utf8'))" && echo "syntax ok" && wc -l dev/parts/world.js
