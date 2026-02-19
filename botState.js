const sessions = new Map();

function getSession(chatId) {
  if (!sessions.has(chatId)) {
    sessions.set(chatId, {
      step: 'choose_template',
      data: {
        template: null,
        backgroundVariant: 1,
        logoVariant: 1,
        imagePath: null,
        texts: {}
      }
    });
  }
  return sessions.get(chatId);
}

function resetSession(chatId) {
  sessions.delete(chatId);
}

module.exports = {
  getSession,
  resetSession
};
