require('dotenv').config();

const fs = require('fs');
const path = require('path');
const TelegramBot = require('node-telegram-bot-api');

const { generatePoster } = require('poster-layout');
const { extractSchema } = require('poster-layout/templateSchema');
const { getSession, resetSession } = require('./botState');

const { sanitize } = require('./sanitize');

const token = process.env.BOT_TOKEN;

const bot = new TelegramBot(token, { polling: true });

console.log('🤖 Interactive bot started');

const TMP_DIR = path.join(__dirname, 'tmp');
const TEMPLATES_DIR = path.join(__dirname, 'templates');

if (!fs.existsSync(TMP_DIR))
  fs.mkdirSync(TMP_DIR);

// 🔒 Telegram whitelist (только эти chatId могут использовать бота)
const WHITELIST = (process.env.TELEGRAM_WHITELIST || '')
  .split(',')
  .map(id => id.trim())
  .filter(Boolean)
  .map(Number);

/**
 * Проверка доступа
 */
function isAllowed(chatId) {
  return WHITELIST.includes(chatId);
}


/**
 * utils
 */

function setDeep(obj, pathStr, value) {

  const keys = pathStr.split('.');
  let cur = obj;

  for (let i = 0; i < keys.length - 1; i++) {

    if (!cur[keys[i]])
      cur[keys[i]] = {};

    cur = cur[keys[i]];
  }

  cur[keys[keys.length - 1]] = value;
}


function getDeep(obj, pathStr) {

  const keys = pathStr.split('.');
  let cur = obj;

  for (const k of keys) {

    if (!cur)
      return undefined;

    cur = cur[k];
  }

  return cur;
}



/**
 * Load templates
 */

function loadTemplates() {

  return fs.readdirSync(TEMPLATES_DIR, { withFileTypes: true })
    .filter(d => d.isDirectory())
    .map(d => {

      const schema = extractSchema(d.name);

      return {

        id: d.name,
        title: schema.title || d.name

      };

    });

}



/**
 * Fill defaults from schema
 */

function fillDefaults(session) {

  for (const field of session.schema.fields) {

    if (field.default !== undefined) {

      setDeep(
        session.data,
        field.key,
        field.default
      );

    }

  }

}



/**
 * Build keyboard with current values
 */
function buildKeyboard(session) {

  const rows = [];
  let currentRow = [];

  for (const field of session.schema.fields) {

    let value = getDeep(session.data, field.key);

    if ((field.type === 'image' || field.type === 'select-image') && value)
      value = path.basename(value);

    currentRow.push({

      text: `${field.label || field.key}: ${value ?? '—'}`,
      callback_data: `edit:${field.key}`

    });

    // когда 2 кнопки — добавляем строку
    if (currentRow.length === 2) {

      rows.push(currentRow);
      currentRow = [];

    }

  }

  // если осталась одна кнопка
  if (currentRow.length > 0)
    rows.push(currentRow);


  // export отдельной строкой
  rows.push([
    {
      text: '📤 Экспорт',
      callback_data: 'export'
    }
  ]);

  return {
    inline_keyboard: rows
  };

}





/**
 * Generate poster
 */

async function generatePosterFile(chatId, session) {
  const safeData = {};

  for (const key in session.data)
    safeData[key] = sanitize(session.data[key]);
  const outputPath =
    path.join(TMP_DIR, `${chatId}.png`);

  const config = {

    template: session.template,
    output: outputPath,
    ...safeData

  };

  await generatePoster(config);

  return outputPath;
}



/**
 * Send poster with keyboard
 */

async function sendPosterUI(chatId) {

  const session = getSession(chatId);

  const file =
    await generatePosterFile(chatId, session);

  await bot.sendPhoto(

    chatId,
    file,
    {
      reply_markup:
        buildKeyboard(session)
    }

  );

  fs.unlinkSync(file);
}



/**
 * START
 */

bot.onText(/\/start/, async msg => {
  const chatId = msg.chat.id;

  if (!isAllowed(chatId)) {
    return bot.sendMessage(chatId, '❌ Доступ запрещён.');
  }

  resetSession(chatId);

  const templates =
    loadTemplates();

  await bot.sendMessage(

    chatId,
    'Выберите шаблон:',
    {
      reply_markup: {
        inline_keyboard:
          templates.map(t => [{

            text: t.title,
            callback_data:
              `template:${t.id}`

          }])
      }
    }

  );

});



/**
 * MESSAGE handler
 */

bot.on('message', async msg => {

  const chatId = msg.chat.id;

  if (!isAllowed(chatId)) return; // игнорируем неразрешённых

  if (msg.text?.startsWith('/'))
    return;

  const session =
    getSession(chatId);

  if (!session.editField)
    return;

  const field =
    session.schema.fields
      .find(f => f.key === session.editField);

  if (!field)
    return;


  /**
   * TEXT
   */

  if (field.type === 'text' && msg.text) {

    setDeep(
      session.data,
      field.key,
      sanitize(msg.text)
    );

    session.editField = null;

    return sendPosterUI(chatId);
  }


  /**
   * IMAGE PHOTO
   */

  if (field.type === 'image' && msg.photo) {

    const file =
      await bot.getFile(
        msg.photo.pop().file_id
      );

    return saveImage(chatId, session, field, file.file_path);
  }


  /**
   * IMAGE DOCUMENT (no compression)
   */

  if (field.type === 'image' && msg.document) {

    const file =
      await bot.getFile(
        msg.document.file_id
      );

    return saveImage(chatId, session, field, file.file_path);
  }

});



async function saveImage(chatId, session, field, file_path) {
  const url = `https://api.telegram.org/file/bot${token}/${file_path}`;
  const res = await fetch(url);
  const buffer = Buffer.from(await res.arrayBuffer());

  const ext = path.extname(file_path);
  const fileName = `${chatId}_${Date.now()}${ext}`;
  const fileFullPath = path.join(TMP_DIR, fileName);

  fs.writeFileSync(fileFullPath, buffer);

  // Сохраняем только относительный путь относительно TMP_DIR
  const relativePath = path.join('tmp', fileName);

  setDeep(session.data, field.key, relativePath);

  session.editField = null;

  await sendPosterUI(chatId);
}




/**
 * CALLBACK handler
 */
bot.on('callback_query', async query => {
  const chatId = query.message.chat.id;

  if (!isAllowed(chatId)) {
    bot.answerCallbackQuery(query.id, { text: '❌ Доступ запрещён', show_alert: true });
    return;
  }

  const session = getSession(chatId);
  const data = query.data;

  try {

    // TEMPLATE
    if (data.startsWith('template:')) {
      const template = data.split(':')[1];
      const schema = extractSchema(template);

      session.template = template;
      session.schema = schema;
      session.data = {};

      fillDefaults(session);

      await sendPosterUI(chatId);
    }

    // EDIT FIELD
    else if (data.startsWith('edit:')) {
      const key = data.split(':')[1];
      const field = session.schema.fields.find(f => f.key === key);
      session.editField = key;

      if (field.type === 'text') {
        await bot.sendMessage(chatId, `Введите ${field.label || key}`);
      } else if (field.type === 'image') {
        await bot.sendMessage(chatId, `Загрузите изображение (как фото или документ)`);
      } else if (field.type === 'select' || field.type === 'select-image') {
        await bot.sendMessage(chatId, `Выберите ${field.label || key}`, {
          reply_markup: {
            inline_keyboard: field.options.map(opt => [{
              text: opt,
              callback_data: `set:${key}:${opt}`
            }])
          }
        });
      }
    }

    // SET SELECT VALUE
    else if (data.startsWith('set:')) {
      const [, key, value] = data.split(':');
      setDeep(session.data, key, sanitize(value));
      session.editField = null;
      await sendPosterUI(chatId);
    }

    // EXPORT poster as document
    else if (data === 'export') {
      const filePath = await generatePosterFile(chatId, session);

      await bot.sendDocument(chatId, filePath, {
        caption: '📄 Постер экспортирован'
      });

      fs.unlinkSync(filePath);
      resetSession(chatId);
    }

  } catch (err) {
    console.error(err);
    bot.sendMessage(chatId, '❌ Ошибка');
  }

  bot.answerCallbackQuery(query.id);
});
