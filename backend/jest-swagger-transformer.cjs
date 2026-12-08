const transformer = require('@nestjs/swagger/plugin');

module.exports.name = 'nestjs-swagger-transformer';
module.exports.version = 1;

module.exports.factory = (cs) => {
  return transformer.before(
    {
      dtoFileNameSuffix: ['.dto.ts', '.entity.ts'],
      controllerFileNameSuffix: ['.controller.ts'],
      classValidatorShim: true,
      introspectComments: true,
    },
    cs.program,
  );
};