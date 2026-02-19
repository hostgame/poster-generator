# Poster Generator Bot

Телеграм-бот для генерации картинок по предварительно подготовленным HTML-шаблонам всего в пару кликов.

---

## Установка

1. Сконфигурирейте токен бота и список пользователей в `.env`
```
BOT_TOKEN=ваш_токен
TELEGRAM_WHITELIST=123456789,987654321
```

2. Добавьте пользователя для бота (если требуется) и создайте systemd сервис:

```bash
useradd poster
sudo cp postergen-bot.service /etc/systemd/system/postergen-bot.service
sudo cp -r poster-generator /home/poster/opt/poster-generator
sudo chown -R poster:poster /home/poster/opt/poster-generator
sudo systemctl restart postergen-bot.service
```

## Создание шаблона

Шаблоны хранятся в папке:

```
templates/<имя-шаблона>
```

Для подробной информации о создании и настройке шаблонов смотрите README.md движка шаблонов [poster-layout](https://github.com/hostgame/poster-layout).
