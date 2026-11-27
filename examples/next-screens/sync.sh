#!/bin/sh
# Copies the Fluxus sources into ./vendor, the same arrangement an app uses while the packages are not on npm.
cd "$(dirname "$0")"
rm -rf vendor && mkdir -p vendor/fluxus-core vendor/fluxus-react
cp -r ../../packages/core/src vendor/fluxus-core/src
cp -r ../../packages/react/src vendor/fluxus-react/src
# The packages declare no side effects; without this the bundler keeps every module of an entry.
echo '{ "name": "@fluxus-ui/core", "private": true, "sideEffects": false }' > vendor/fluxus-core/package.json
echo '{ "name": "@fluxus-ui/react", "private": true, "sideEffects": false }' > vendor/fluxus-react/package.json
