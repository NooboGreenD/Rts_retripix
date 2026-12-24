# Малая вода

Пиксельная тактика в реальном времени на приливных отмелях. Кампания из десяти
заданий, свободный бой на процедурных картах, осада на выживание и мастерская
с улучшениями на медали.

Игра в одном файле, без внешних запросов: все графика и звук генерируются в
коде, шрифты встроены в сборку.

Прогресс лежит в профиле приложения (в браузере — в localStorage) и
переносится между любыми изданиями кнопками на главном экране:
«Сохранить прогресс в файл» кладёт на диск шифрованный файл `.mvsave`
(содержимое выглядит как случайный шум, каждый раз новым), а
«Загрузить прогресс из файла» принимает его в вебе, установщике или
portable-версии — где угодно.

## Две версии

### Веб

Собирается в `dist/index.html` и публикуется на GitHub Pages:

```bash
npm install
npm run build:web
```

Деплой настроен в `.github/workflows/web.yml`. После первого push на `main`
включите Pages: **Settings → Pages → Build and deployment → GitHub Actions**.

### Для ПК (standalone)

Нативная версия на Electron. Она использует ту же самую сборку `dist/index.html`,
открывает её локально и хранит прогресс в профиле приложения — интернет не нужен.

```bash
npm install
npm run start:desktop   # запуск из исходников
npm run dist:win        # Windows: installer .exe и portable
npm run dist:mac        # macOS: .dmg и .zip
npm run dist:linux      # Linux: AppImage и .deb
```

Готовые файлы появляются в папке `release/`. Сборка для всех трёх систем
запускается по тегу `v*` (см. `.github/workflows/desktop.yml`) и прикрепляется
к GitHub Release.

Windows-версия также собирается при каждом push в `main` или ветку `arena/*`
(`.github/workflows/win-artifact.yml`) и публикуется в ветку `win-build`
вместе с `build.log`; exe разрезаны на части по 90 МБ из-за лимита GitHub
на размер файла.

Однострочный офлайн-вариант без установщика — `malaya-voda.html` в корне
репозитория. Он генерируется командой `npm run build:standalone` и открывается
двойным щелчком.

## Разработка

```bash
npm install
npm run dev          # локальный сервер
npm run typecheck    # проверка TypeScript
npm run verify:case  # регистр импортов и имён (ловит баги Windows-сборки)
npm run verify       # typecheck + verify:case + сборка веба + проверка dist
```

## Управление

| | Выбрать | Приказ | Карта |
|---|---|---|---|
| Клавиши | Q — все, Tab — следующий, пробел удерживать — рамка | Пробел, E — «в бой», U — путь | Стрелки / WASD |
| Мышь | Щёлчок или рамка | Щёлчок или ПКМ | ПКМ + движение, края экрана |
| Касание | Тап | Тап по цели | Проведите пальцем, щипок — масштаб |

Полный список — в игре, кнопка «Как играть».

## Структура

```text
src/                  игра: симуляция, ИИ, рендер, интерфейс
desktop/              Electron: main.cjs, preload.cjs, иконки
scripts/              сборка standalone и проверка dist
.github/workflows/     CI, Pages и релизы ПК-версий
malaya-voda.html      готовый офлайн-файл (генерируется)
```

## Публикация на GitHub

```bash
git remote add origin https://github.com/<ваш-пользователь>/malaya-voda.git
git push -u origin main
```

Затем создайте тег для первого релиза:

```bash
git tag v1.0.0
git push origin v1.0.0
```

## Лицензия

MIT — см. [LICENSE](LICENSE).
