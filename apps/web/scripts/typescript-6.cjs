const Module = require('node:module');
const path = require('node:path');

const typescript6 = path.dirname(
  require.resolve('typescript/package.json', { paths: [__dirname] }),
);
const resolve = Module._resolveFilename;

Module._resolveFilename = function resolveTypescript(request, ...rest) {
  if (request === 'typescript' || request.startsWith('typescript/')) {
    return resolve.call(this, request.replace('typescript', typescript6), ...rest);
  }
  return resolve.call(this, request, ...rest);
};
