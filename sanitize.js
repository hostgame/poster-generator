const sanitizeHtml = require('sanitize-html');

function sanitize(input) {

  if (typeof input !== 'string')
    return input;

  // нормализуем переносы
  let normalized = input
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');

  // заменяем переносы на <br/>
  normalized = normalized.replace(/\n/g, '<br/>');

  return sanitizeHtml(normalized, {

    allowedTags: ['br'],
    allowedAttributes: {},

    disallowedTagsMode: 'discard'

  });

}

module.exports = { sanitize };
